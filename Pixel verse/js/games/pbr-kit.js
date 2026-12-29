/* PIXELVERSE — Reusable 3D PBR, Atmospheric Sky, GPU Particles & Speed FX Kit
   Loaded lazily by PV.loadPbrKit() for 3D games (Obby, future Pixel Kart & Pixel Soccer).
   Zero external dependencies; accepts THREE instance explicitly for clean isolation & testing. */
(function () {
  'use strict';

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  /* Deterministic fast PRNG (Mulberry32) */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb01(hex) {
    const n = typeof hex === 'string'
      ? parseInt(hex.replace('#', ''), 16)
      : (Number(hex) || 0xffffff);
    return [
      ((n >> 16) & 255) / 255,
      ((n >> 8) & 255) / 255,
      (n & 255) / 255
    ];
  }

  /* Detect adaptive quality tier for PC vs mobile / perf-mode */
  function detectQuality(opts) {
    const o = opts || {};
    const doc = typeof document !== 'undefined' ? document : null;
    const win = typeof window !== 'undefined' ? window : null;
    const perfMode = o.perfMode != null
      ? !!o.perfMode
      : !!(doc && doc.body && doc.body.classList && doc.body.classList.contains('perf-mode'));

    let isMobile = false;
    if (o.isMobile != null) {
      isMobile = !!o.isMobile;
    } else if (win) {
      const coarse = typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches;
      const narrow = typeof win.innerWidth === 'number' && win.innerWidth > 0 && win.innerWidth <= 820;
      isMobile = !!(coarse || narrow);
    }

    const lowCores = typeof navigator !== 'undefined' &&
      typeof navigator.hardwareConcurrency === 'number' &&
      navigator.hardwareConcurrency > 0 &&
      navigator.hardwareConcurrency <= 4;

    const isLow = perfMode || isMobile || (lowCores && !o.forceHigh);
    const tier = isLow ? 'low' : 'high';
    const rawDpr = (win && win.devicePixelRatio) ? Number(win.devicePixelRatio) : 1;
    const dpr = perfMode ? 1 : Math.min(rawDpr || 1, isLow ? 1.25 : 1.75);

    return {
      tier,
      perfMode,
      isMobile,
      texSize: isLow ? 128 : 256,
      dpr,
      antialias: !perfMode,
      shadows: !perfMode,
      shadowMapSize: isLow ? 512 : 1024,
      maxParticles: isLow ? 140 : 420,
      bumpScale: isLow ? 0.08 : 0.14,
      toneMapping: true
    };
  }

  /* Configure Three.js WebGLRenderer with ACES filmic tone mapping & sRGB output */
  function configureRenderer(THREE, renderer, quality) {
    if (!renderer || !THREE) return;
    const q = quality || detectQuality();
    if (typeof renderer.setPixelRatio === 'function') {
      renderer.setPixelRatio(q.dpr);
    }
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = !!q.shadows;
      if (THREE.PCFSoftShadowMap) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    } else if ('outputEncoding' in renderer && THREE.sRGBEncoding) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }
    if (q.toneMapping !== false && THREE.ACESFilmicToneMapping != null && 'toneMapping' in renderer) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
    }
  }

  function makeCanvas(size) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    return cv;
  }

  function finalizeTex(THREE, cv, isSRGB, repeatX, repeatY) {
    if (!cv || !THREE.CanvasTexture) return null;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.RepeatWrapping != null) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    if (tex.repeat && typeof tex.repeat.set === 'function') {
      tex.repeat.set(repeatX || 1, repeatY || 1);
    }
    if (isSRGB) {
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function drawGrain(ctx, size, rng, count, darkCol, lightCol, maxA) {
    if (!ctx) return;
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      const w = 1 + Math.floor(rng() * Math.max(2, size * 0.025));
      const h = 1 + Math.floor(rng() * Math.max(2, size * 0.025));
      ctx.globalAlpha = rng() * (maxA || 0.2);
      ctx.fillStyle = rng() > 0.5 ? lightCol : darkCol;
      ctx.fillRect(x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }

  /* Procedural tileable PBR texture set generator using Canvas 2D primitives */
  function createPBRTextureSet(THREE, kind, opts) {
    const o = opts || {};
    const size = clamp(o.size || 256, 64, 512);
    const repeatX = o.repeatX || 1;
    const repeatY = o.repeatY || 1;
    const seed = o.seed || (kind.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 17));
    const rng = mulberry32(seed);

    const cMap = makeCanvas(size);
    const cBump = makeCanvas(size);
    const cRough = makeCanvas(size);
    const needsEmissive = kind === 'neon' || kind === 'lava' || kind === 'gold';
    const cEm = needsEmissive ? makeCanvas(size) : null;

    const ctxM = cMap && cMap.getContext ? cMap.getContext('2d') : null;
    const ctxB = cBump && cBump.getContext ? cBump.getContext('2d') : null;
    const ctxR = cRough && cRough.getContext ? cRough.getContext('2d') : null;
    const ctxE = cEm && cEm.getContext ? cEm.getContext('2d') : null;

    const fill = (ctx, col) => {
      if (!ctx) return;
      ctx.fillStyle = col;
      ctx.fillRect(0, 0, size, size);
    };

    if (kind === 'stone') {
      fill(ctxM, '#2c3652');
      fill(ctxB, '#202020');
      fill(ctxR, '#d8d8d8');
      const rows = 4;
      const rh = size / rows;
      const mortar = Math.max(2, Math.round(size * 0.024));
      for (let r = 0; r < rows; r++) {
        const cols = 2;
        const cw = size / cols;
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const bx = c * cw + off + mortar;
          const by = r * rh + mortar;
          const bw = cw - mortar * 2;
          const bh = rh - mortar * 2;
          const shade = 52 + Math.floor(rng() * 28);
          const blue = 88 + Math.floor(rng() * 34);
          if (ctxM) {
            ctxM.fillStyle = 'rgb(' + shade + ',' + (shade + 14) + ',' + blue + ')';
            ctxM.fillRect(bx, by, bw, bh);
            ctxM.fillStyle = 'rgba(255,255,255,0.09)';
            ctxM.fillRect(bx, by, bw, Math.max(2, bh * 0.12));
            ctxM.fillStyle = 'rgba(5,10,24,0.28)';
            ctxM.fillRect(bx, by + bh - Math.max(2, bh * 0.12), bw, Math.max(2, bh * 0.12));
          }
          if (ctxB) {
            const bVal = 175 + Math.floor(rng() * 50);
            ctxB.fillStyle = 'rgb(' + bVal + ',' + bVal + ',' + bVal + ')';
            ctxB.fillRect(bx, by, bw, bh);
            ctxB.fillStyle = '#f2f2f2';
            ctxB.fillRect(bx + 2, by + 2, bw - 4, Math.max(2, bh * 0.1));
          }
          if (ctxR) {
            const rv = 155 + Math.floor(rng() * 48);
            ctxR.fillStyle = 'rgb(' + rv + ',' + rv + ',' + rv + ')';
            ctxR.fillRect(bx, by, bw, bh);
          }
        }
      }
      drawGrain(ctxM, size, rng, Math.round(size * 0.8), '#0f172a', '#cbd5e1', 0.16);
      drawGrain(ctxB, size, rng, Math.round(size * 0.9), '#555555', '#ffffff', 0.22);
      drawGrain(ctxR, size, rng, Math.round(size * 0.6), '#888888', '#efefef', 0.18);
    } else if (kind === 'metal') {
      fill(ctxM, '#8c9bb8');
      fill(ctxB, '#9a9a9a');
      fill(ctxR, '#666666');
      /* Brushed horizontal streaks */
      const streaks = Math.round(size * 0.9);
      for (let i = 0; i < streaks; i++) {
        const y = Math.floor(rng() * size);
        const h = 1 + (i % 2);
        const light = rng() > 0.5;
        if (ctxM) {
          ctxM.globalAlpha = 0.06 + rng() * 0.1;
          ctxM.fillStyle = light ? '#e2e8f0' : '#334155';
          ctxM.fillRect(0, y, size, h);
        }
        if (ctxB) {
          ctxB.globalAlpha = 0.12 + rng() * 0.12;
          ctxB.fillStyle = light ? '#d8d8d8' : '#707070';
          ctxB.fillRect(0, y, size, h);
        }
        if (ctxR) {
          ctxR.globalAlpha = 0.15 + rng() * 0.15;
          ctxR.fillStyle = light ? '#424242' : '#969696';
          ctxR.fillRect(0, y, size, h);
        }
      }
      if (ctxM) ctxM.globalAlpha = 1;
      if (ctxB) ctxB.globalAlpha = 1;
      if (ctxR) ctxR.globalAlpha = 1;

      /* Panel seams */
      const pad = Math.round(size * 0.04);
      const seam = Math.max(2, Math.round(size * 0.015));
      if (ctxM) {
        ctxM.strokeStyle = '#334155';
        ctxM.lineWidth = seam;
        ctxM.strokeRect(seam, seam, size - seam * 2, size - seam * 2);
        ctxM.strokeStyle = 'rgba(255,255,255,0.22)';
        ctxM.strokeRect(seam * 2, seam * 2, size - seam * 4, size - seam * 4);
      }
      if (ctxB) {
        ctxB.strokeStyle = '#303030';
        ctxB.lineWidth = seam * 1.4;
        ctxB.strokeRect(seam, seam, size - seam * 2, size - seam * 2);
      }
      if (ctxR) {
        ctxR.strokeStyle = '#c8c8c8';
        ctxR.lineWidth = seam * 1.4;
        ctxR.strokeRect(seam, seam, size - seam * 2, size - seam * 2);
      }
      /* Corner rivets */
      const rOff = Math.max(pad * 2, 10);
      const rRad = Math.max(2.5, size * 0.024);
      [[rOff, rOff], [size - rOff, rOff], [rOff, size - rOff], [size - rOff, size - rOff],
       [size * 0.5, rOff], [size * 0.5, size - rOff]].forEach(([rx, ry]) => {
        if (ctxM) {
          ctxM.fillStyle = '#475569';
          ctxM.beginPath(); ctxM.arc(rx, ry, rRad + 1, 0, Math.PI * 2); ctxM.fill();
          ctxM.fillStyle = '#e2e8f0';
          ctxM.beginPath(); ctxM.arc(rx - 0.8, ry - 0.8, rRad * 0.72, 0, Math.PI * 2); ctxM.fill();
        }
        if (ctxB) {
          ctxB.fillStyle = '#ffffff';
          ctxB.beginPath(); ctxB.arc(rx, ry, rRad, 0, Math.PI * 2); ctxB.fill();
        }
        if (ctxR) {
          ctxR.fillStyle = '#2d2d2d';
          ctxR.beginPath(); ctxR.arc(rx, ry, rRad, 0, Math.PI * 2); ctxR.fill();
        }
      });
    } else if (kind === 'neon') {
      const accent = o.accent || '#00e5ff';
      fill(ctxM, '#0d152a');
      fill(ctxB, '#8a8a8a');
      fill(ctxR, '#606060');
      fill(ctxE, '#000000');

      const step = Math.round(size / 4);
      if (ctxM) {
        ctxM.strokeStyle = '#1e2c52';
        ctxM.lineWidth = Math.max(2, size * 0.015);
        for (let i = 0; i <= 4; i++) {
          ctxM.beginPath(); ctxM.moveTo(i * step, 0); ctxM.lineTo(i * step, size); ctxM.stroke();
          ctxM.beginPath(); ctxM.moveTo(0, i * step); ctxM.lineTo(size, i * step); ctxM.stroke();
        }
      }
      /* Outer beveled emissive frame + inner circuit cross */
      const b = Math.round(size * 0.06);
      const lw = Math.max(3, Math.round(size * 0.032));
      if (ctxM) {
        ctxM.strokeStyle = accent;
        ctxM.lineWidth = lw;
        ctxM.strokeRect(b, b, size - b * 2, size - b * 2);
        ctxM.fillStyle = 'rgba(255,255,255,0.08)';
        ctxM.fillRect(b * 2, b * 2, size - b * 4, size - b * 4);
      }
      if (ctxB) {
        ctxB.fillStyle = '#e8e8e8';
        ctxB.fillRect(b, b, size - b * 2, size - b * 2);
        ctxB.fillStyle = '#909090';
        ctxB.fillRect(b * 2, b * 2, size - b * 4, size - b * 4);
      }
      if (ctxR) {
        ctxR.fillStyle = '#383838';
        ctxR.fillRect(b, b, size - b * 2, size - b * 2);
        ctxR.fillStyle = '#787878';
        ctxR.fillRect(b * 2, b * 2, size - b * 4, size - b * 4);
      }
      if (ctxE) {
        ctxE.strokeStyle = accent;
        ctxE.lineWidth = lw;
        ctxE.strokeRect(b, b, size - b * 2, size - b * 2);
        ctxE.lineWidth = Math.max(2, lw * 0.55);
        ctxE.beginPath();
        ctxE.moveTo(size * 0.25, size * 0.5); ctxE.lineTo(size * 0.75, size * 0.5);
        ctxE.moveTo(size * 0.5, size * 0.25); ctxE.lineTo(size * 0.5, size * 0.75);
        ctxE.stroke();
        ctxE.fillStyle = '#ffffff';
        ctxE.beginPath();
        ctxE.arc(size * 0.5, size * 0.5, lw * 0.9, 0, Math.PI * 2);
        ctxE.fill();
      }
    } else if (kind === 'lava') {
      fill(ctxM, '#2d0b04');
      fill(ctxB, '#303030');
      fill(ctxR, '#d8d8d8');
      fill(ctxE, '#7c1a00');

      /* Glowing magma pools (seamless wrap via extra copies) */
      const veins = 14;
      for (let i = 0; i < veins; i++) {
        const cx = rng() * size;
        const cy = rng() * size;
        const rad = size * (0.12 + rng() * 0.16);
        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            const x = cx + ox, y = cy + oy;
            if (x < -rad || x > size + rad || y < -rad || y > size + rad) continue;
            if (ctxM && typeof ctxM.createRadialGradient === 'function') {
              const g = ctxM.createRadialGradient(x, y, rad * 0.08, x, y, rad);
              g.addColorStop(0, '#fff4b0');
              g.addColorStop(0.32, '#ff7b00');
              g.addColorStop(0.7, '#c22200');
              g.addColorStop(1, 'rgba(45,11,4,0)');
              ctxM.fillStyle = g;
              ctxM.beginPath(); ctxM.arc(x, y, rad, 0, Math.PI * 2); ctxM.fill();
            }
            if (ctxE && typeof ctxE.createRadialGradient === 'function') {
              const ge = ctxE.createRadialGradient(x, y, rad * 0.05, x, y, rad * 0.9);
              ge.addColorStop(0, '#ffffff');
              ge.addColorStop(0.3, '#ffb020');
              ge.addColorStop(0.68, '#ff3b00');
              ge.addColorStop(1, 'rgba(120,20,0,0)');
              ctxE.fillStyle = ge;
              ctxE.beginPath(); ctxE.arc(x, y, rad * 0.9, 0, Math.PI * 2); ctxE.fill();
            }
            if (ctxR) {
              ctxR.fillStyle = 'rgba(42,42,42,0.55)';
              ctxR.beginPath(); ctxR.arc(x, y, rad * 0.45, 0, Math.PI * 2); ctxR.fill();
            }
          }
        }
      }
      /* Dark cooling basalt crust islands */
      for (let i = 0; i < 20; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rw = size * (0.06 + rng() * 0.11);
        const rh = size * (0.05 + rng() * 0.09);
        if (ctxM) {
          ctxM.fillStyle = i % 3 === 0 ? '#1b0907' : '#31140d';
          ctxM.fillRect(x - rw * 0.5, y - rh * 0.5, rw, rh);
        }
        if (ctxB) {
          ctxB.fillStyle = '#f0f0f0';
          ctxB.fillRect(x - rw * 0.5, y - rh * 0.5, rw, rh);
        }
        if (ctxE) {
          ctxE.fillStyle = 'rgba(22,6,2,0.78)';
          ctxE.fillRect(x - rw * 0.45, y - rh * 0.45, rw * 0.9, rh * 0.9);
        }
      }
    } else if (kind === 'gold') {
      /* Faceted gleaming golden panels for summit / crown */
      fill(ctxM, '#eab308');
      fill(ctxB, '#909090');
      fill(ctxR, '#4a4a4a');
      fill(ctxE, '#2a1600');
      const cells = 2;
      const cs = size / cells;
      const pad = Math.round(size * 0.03);
      for (let r = 0; r < cells; r++) {
        for (let c = 0; c < cells; c++) {
          const x = c * cs, y = r * cs;
          if (ctxM) {
            ctxM.fillStyle = (r + c) % 2 === 0 ? '#facc15' : '#eab308';
            ctxM.fillRect(x + pad, y + pad, cs - pad * 2, cs - pad * 2);
            ctxM.fillStyle = '#fef9c3';
            ctxM.beginPath();
            ctxM.moveTo(x + pad, y + pad);
            ctxM.lineTo(x + cs - pad, y + pad);
            ctxM.lineTo(x + cs * 0.5, y + cs * 0.5);
            ctxM.closePath();
            ctxM.fill();
            ctxM.fillStyle = '#a16207';
            ctxM.beginPath();
            ctxM.moveTo(x + pad, y + cs - pad);
            ctxM.lineTo(x + cs - pad, y + cs - pad);
            ctxM.lineTo(x + cs * 0.5, y + cs * 0.5);
            ctxM.closePath();
            ctxM.fill();
          }
          if (ctxB) {
            ctxB.fillStyle = '#e5e5e5';
            ctxB.fillRect(x + pad, y + pad, cs - pad * 2, cs - pad * 2);
            ctxB.fillStyle = '#ffffff';
            ctxB.fillRect(x + cs * 0.25, y + cs * 0.25, cs * 0.5, cs * 0.5);
          }
          if (ctxR) {
            ctxR.fillStyle = (r + c) % 2 === 0 ? '#303030' : '#525252';
            ctxR.fillRect(x + pad, y + pad, cs - pad * 2, cs - pad * 2);
          }
          if (ctxE) {
            ctxE.fillStyle = '#78350f';
            ctxE.fillRect(x + cs * 0.35, y + cs * 0.35, cs * 0.3, cs * 0.3);
          }
        }
      }
      drawGrain(ctxR, size, rng, Math.round(size * 0.4), '#1f1f1f', '#787878', 0.2);
    } else {
      /* 'platform' — bright neutral architectural tile designed to multiply with material color */
      fill(ctxM, '#bfc7d6');
      fill(ctxB, '#404040');
      fill(ctxR, '#b8b8b8');
      const tiles = 2;
      const ts = size / tiles;
      const gap = Math.max(3, Math.round(size * 0.03));
      for (let r = 0; r < tiles; r++) {
        for (let c = 0; c < tiles; c++) {
          const x = c * ts + gap;
          const y = r * ts + gap;
          const w = ts - gap * 2;
          const h = ts - gap * 2;
          if (ctxM) {
            ctxM.fillStyle = (r + c) % 2 === 0 ? '#f4f7fc' : '#e6ecf6';
            ctxM.fillRect(x, y, w, h);
            ctxM.fillStyle = '#ffffff';
            ctxM.fillRect(x, y, w, Math.max(3, h * 0.09));
            ctxM.fillStyle = 'rgba(15,23,42,0.16)';
            ctxM.fillRect(x, y + h - Math.max(3, h * 0.09), w, Math.max(3, h * 0.09));
            /* Subtle inner bevel frame */
            ctxM.strokeStyle = 'rgba(255,255,255,0.65)';
            ctxM.lineWidth = Math.max(1.5, size * 0.01);
            ctxM.strokeRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
          }
          if (ctxB) {
            ctxB.fillStyle = '#dcdcdc';
            ctxB.fillRect(x, y, w, h);
            ctxB.fillStyle = '#ffffff';
            ctxB.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
          }
          if (ctxR) {
            ctxR.fillStyle = (r + c) % 2 === 0 ? '#888888' : '#a0a0a0';
            ctxR.fillRect(x, y, w, h);
            ctxR.fillStyle = '#686868';
            ctxR.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
          }
        }
      }
      drawGrain(ctxM, size, rng, Math.round(size * 0.45), '#94a3b8', '#ffffff', 0.14);
      drawGrain(ctxR, size, rng, Math.round(size * 0.4), '#555555', '#d0d0d0', 0.16);
    }

    const map = finalizeTex(THREE, cMap, true, repeatX, repeatY);
    const bumpMap = finalizeTex(THREE, cBump, false, repeatX, repeatY);
    const roughnessMap = finalizeTex(THREE, cRough, false, repeatX, repeatY);
    const emissiveMap = cEm ? finalizeTex(THREE, cEm, true, repeatX, repeatY) : null;
    const textures = [map, bumpMap, roughnessMap, emissiveMap].filter(Boolean);

    return {
      kind,
      map,
      bumpMap,
      roughnessMap,
      emissiveMap,
      textures,
      update(time) {
        if (kind !== 'lava') return;
        const t = Number(time) || 0;
        const ox = (t * 0.045) % 1;
        const oy = (t * 0.025 + Math.sin(t * 0.5) * 0.02) % 1;
        for (let i = 0; i < textures.length; i++) {
          const tx = textures[i];
          if (tx && tx.offset && typeof tx.offset.set === 'function') {
            tx.offset.set(ox, oy);
          }
        }
      },
      dispose() {
        for (let i = 0; i < textures.length; i++) {
          if (textures[i] && typeof textures[i].dispose === 'function') {
            textures[i].dispose();
          }
        }
      }
    };
  }

  /* Atmospheric sky dome with Rayleigh/Mie procedural GLSL shader + coherent fog */
  function createAtmosphericSky(THREE, opts) {
    const o = opts || {};
    const radius = o.radius || 175;
    const fogColor = o.fogColor != null ? o.fogColor : 0x3b2f7a;
    const sunDirArr = o.sunDir || [0.48, 0.42, -0.77];
    const sl = Math.hypot(sunDirArr[0], sunDirArr[1], sunDirArr[2]) || 1;
    const sunDir = { x: sunDirArr[0] / sl, y: sunDirArr[1] / sl, z: sunDirArr[2] / sl };

    const fog = THREE.FogExp2
      ? new THREE.FogExp2(fogColor, o.fogDensity != null ? o.fogDensity : 0.0072)
      : (THREE.Fog ? new THREE.Fog(fogColor, 40, 145) : null);

    const canShader = !!(THREE.ShaderMaterial && THREE.SphereGeometry && THREE.Mesh);
    if (canShader) {
      const geo = new THREE.SphereGeometry(radius, 32, 20);
      const uniforms = {
        uTime: { value: 0 },
        uSunDir: { value: THREE.Vector3 ? new THREE.Vector3(sunDir.x, sunDir.y, sunDir.z) : sunDir },
        uZenith: { value: THREE.Color ? new THREE.Color(o.zenithColor != null ? o.zenithColor : 0x09133d) : 0x09133d },
        uMidSky: { value: THREE.Color ? new THREE.Color(o.midColor != null ? o.midColor : 0x283593) : 0x283593 },
        uHorizon: { value: THREE.Color ? new THREE.Color(o.horizonColor != null ? o.horizonColor : 0xb84a8e) : 0xb84a8e },
        uGroundGlow: { value: THREE.Color ? new THREE.Color(o.groundGlow != null ? o.groundGlow : 0xff6b35) : 0xff6b35 },
        uSunColor: { value: THREE.Color ? new THREE.Color(o.sunColor != null ? o.sunColor : 0xffe8a3) : 0xffe8a3 }
      };

      const mat = new THREE.ShaderMaterial({
        uniforms,
        side: THREE.BackSide != null ? THREE.BackSide : 1,
        depthWrite: false,
        fog: false,
        vertexShader: [
          'varying vec3 vWorldDir;',
          'void main() {',
          '  vWorldDir = normalize(position);',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime;',
          'uniform vec3 uSunDir;',
          'uniform vec3 uZenith;',
          'uniform vec3 uMidSky;',
          'uniform vec3 uHorizon;',
          'uniform vec3 uGroundGlow;',
          'uniform vec3 uSunColor;',
          'varying vec3 vWorldDir;',
          'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
          'float noise(vec2 p) {',
          '  vec2 i = floor(p); vec2 f = fract(p);',
          '  f = f * f * (3.0 - 2.0 * f);',
          '  float a = hash(i); float b = hash(i + vec2(1.0, 0.0));',
          '  float c = hash(i + vec2(0.0, 1.0)); float d = hash(i + vec2(1.0, 1.0));',
          '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
          '}',
          'void main() {',
          '  vec3 d = normalize(vWorldDir);',
          '  float h = clamp(d.y, -1.0, 1.0);',
          '  float up = max(h, 0.0);',
          '  vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.34, up));',
          '  col = mix(col, uZenith, smoothstep(0.26, 0.92, up));',
          '  /* Subtle warm volcanic glow under horizon */',
          '  float down = clamp(-h, 0.0, 1.0);',
          '  col = mix(col, uGroundGlow * 0.72, smoothstep(0.0, 0.32, down) * 0.85);',
          '  col = mix(col, vec3(0.18, 0.04, 0.02), smoothstep(0.28, 0.95, down));',
          '  /* Rayleigh horizon haze band */',
          '  float band = exp(-abs(h) * 6.5);',
          '  col += mix(uHorizon, uGroundGlow, 0.45) * band * 0.28;',
          '  /* Mie sun halo & solar disc */',
          '  float sunDot = max(dot(d, normalize(uSunDir)), 0.0);',
          '  float mieHalo = pow(sunDot, 10.0) * 0.42 + pow(sunDot, 64.0) * 0.48;',
          '  float sunDisc = smoothstep(0.9965, 0.999, sunDot);',
          '  col += uSunColor * (mieHalo + sunDisc * 1.45);',
          '  /* Soft drifting cirrus clouds above horizon */',
          '  if (d.y > 0.06) {',
          '    vec2 uv = d.xz / (d.y + 0.16) * 1.55 + vec2(uTime * 0.014, uTime * 0.006);',
          '    float n = noise(uv) * 0.6 + noise(uv * 2.3 + vec2(4.1, 1.7)) * 0.4;',
          '    float cloud = smoothstep(0.54, 0.84, n) * smoothstep(0.06, 0.28, d.y) * 0.32;',
          '    vec3 cloudCol = mix(vec3(0.75, 0.82, 1.0), uSunColor, pow(sunDot, 3.0) * 0.7 + 0.18);',
          '    col = mix(col, cloudCol, cloud);',
          '  }',
          '  /* Subtle high-altitude stars */',
          '  if (d.y > 0.32) {',
          '    vec2 suv = floor(d.xz / (d.y + 0.35) * 140.0);',
          '    float st = step(0.996, hash(suv));',
          '    col += vec3(0.85, 0.92, 1.0) * st * smoothstep(0.32, 0.82, d.y) * 0.55;',
          '  }',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = -1000;
      mesh.frustumCulled = false;

      return {
        mesh,
        background: THREE.Color ? new THREE.Color(o.zenithColor != null ? o.zenithColor : 0x09133d) : null,
        fog,
        sunDir,
        update(cameraPos, time) {
          if (cameraPos && mesh.position && typeof mesh.position.set === 'function') {
            mesh.position.set(cameraPos.x, cameraPos.y, cameraPos.z);
          }
          if (uniforms.uTime) uniforms.uTime.value = Number(time) || 0;
        },
        dispose() {
          if (geo && typeof geo.dispose === 'function') geo.dispose();
          if (mat && typeof mat.dispose === 'function') mat.dispose();
        }
      };
    }

    /* Fallback CanvasTexture atmospheric gradient for lightweight mocks */
    let bgTex = null;
    const cv = makeCanvas(256);
    const ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    if (ctx && typeof ctx.createLinearGradient === 'function') {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, '#09133d');
      grad.addColorStop(0.35, '#283593');
      grad.addColorStop(0.68, '#7e3ca8');
      grad.addColorStop(0.9, '#d6528f');
      grad.addColorStop(1.0, '#ff6b35');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      if (typeof ctx.createRadialGradient === 'function') {
        const sg = ctx.createRadialGradient(184, 72, 4, 184, 72, 56);
        sg.addColorStop(0, 'rgba(255,244,180,0.95)');
        sg.addColorStop(0.3, 'rgba(255,200,110,0.35)');
        sg.addColorStop(1, 'rgba(255,200,110,0)');
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.arc(184, 72, 56, 0, Math.PI * 2); ctx.fill();
      }
      bgTex = finalizeTex(THREE, cv, true, 1, 1);
    }

    return {
      mesh: null,
      background: bgTex || (THREE.Color ? new THREE.Color(0x1b2b74) : null),
      fog,
      sunDir,
      update() {},
      dispose() {
        if (bgTex && typeof bgTex.dispose === 'function') bgTex.dispose();
      }
    };
  }

  /* GPU-accelerated Points particle system with preallocated typed arrays (zero per-frame GC) */
  function createGPUParticleSystem(THREE, opts) {
    const o = opts || {};
    const max = Math.max(16, Math.floor(o.maxParticles || 320));
    const canPoints = !!(
      THREE && THREE.Points && THREE.BufferGeometry && THREE.BufferAttribute && THREE.ShaderMaterial
    );

    if (!canPoints) {
      return {
        supported: false,
        points: null,
        get activeCount() { return 0; },
        emitBurst() {},
        emitTrail() {},
        update() {},
        dispose() {}
      };
    }

    const posArr = new Float32Array(max * 3);
    const colArr = new Float32Array(max * 3);
    const sizeArr = new Float32Array(max);
    const alphaArr = new Float32Array(max);

    const vx = new Float32Array(max);
    const vy = new Float32Array(max);
    const vz = new Float32Array(max);
    const life = new Float32Array(max);
    const maxLife = new Float32Array(max);
    const baseSize = new Float32Array(max);
    const grav = new Float32Array(max);
    const drag = new Float32Array(max);

    for (let i = 0; i < max; i++) {
      posArr[i * 3 + 1] = -9999;
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(posArr, 3);
    const colAttr = new THREE.BufferAttribute(colArr, 3);
    const sizeAttr = new THREE.BufferAttribute(sizeArr, 1);
    const alphaAttr = new THREE.BufferAttribute(alphaArr, 1);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('aColor', colAttr);
    geo.setAttribute('aSize', sizeAttr);
    geo.setAttribute('aAlpha', alphaAttr);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: o.pointScale != null ? o.pointScale : 260.0 }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending != null ? THREE.AdditiveBlending : 2,
      vertexShader: [
        'attribute vec3 aColor;',
        'attribute float aSize;',
        'attribute float aAlpha;',
        'uniform float uScale;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  vColor = aColor;',
        '  vAlpha = aAlpha;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = clamp(aSize * (uScale / max(1.0, -mv.z)), 1.0, 48.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  if (vAlpha <= 0.01) discard;',
        '  vec2 uv = gl_PointCoord - vec2(0.5);',
        '  float d = length(uv);',
        '  if (d > 0.5) discard;',
        '  float halo = smoothstep(0.5, 0.04, d);',
        '  float core = smoothstep(0.22, 0.0, d);',
        '  vec3 c = vColor * halo + vec3(1.0) * core * 0.65;',
        '  gl_FragColor = vec4(c, halo * vAlpha);',
        '}'
      ].join('\n')
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;

    let cursor = 0;
    let activeCount = 0;

    function spawnOne(x, y, z, r, g, b, pvx, pvy, pvz, pLife, pSize, pGrav, pDrag) {
      const i = cursor;
      cursor = (cursor + 1) % max;
      const i3 = i * 3;
      posArr[i3] = x;
      posArr[i3 + 1] = y;
      posArr[i3 + 2] = z;
      colArr[i3] = r;
      colArr[i3 + 1] = g;
      colArr[i3 + 2] = b;
      vx[i] = pvx;
      vy[i] = pvy;
      vz[i] = pvz;
      life[i] = pLife;
      maxLife[i] = pLife;
      baseSize[i] = pSize;
      sizeArr[i] = pSize;
      alphaArr[i] = 1;
      grav[i] = pGrav;
      drag[i] = pDrag;
    }

    function emitBurst(x, y, z, colorHex, count, cfg) {
      const c = cfg || {};
      const [r, g, b] = hexToRgb01(colorHex);
      const n = Math.max(1, Math.min(max, Math.floor(count || 10)));
      const spread = c.spread != null ? c.spread : 5.5;
      const up = c.upSpeed != null ? c.upSpeed : 2.8;
      const pSize = c.size != null ? c.size : 0.65;
      const pLife = c.life != null ? c.life : 0.55;
      const pGrav = c.gravity != null ? c.gravity : -14.0;
      const pDrag = c.drag != null ? c.drag : 1.4;
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = spread * (0.35 + Math.random() * 0.75);
        spawnOne(
          x + (Math.random() - 0.5) * 0.25,
          y + (Math.random() - 0.5) * 0.2,
          z + (Math.random() - 0.5) * 0.25,
          clamp(r + (Math.random() - 0.5) * 0.14, 0, 1),
          clamp(g + (Math.random() - 0.5) * 0.14, 0, 1),
          clamp(b + (Math.random() - 0.5) * 0.14, 0, 1),
          Math.cos(ang) * spd,
          up + Math.random() * spread * 0.65,
          Math.sin(ang) * spd,
          pLife * (0.65 + Math.random() * 0.65),
          pSize * (0.7 + Math.random() * 0.6),
          pGrav,
          pDrag
        );
      }
    }

    function emitTrail(x, y, z, colorHex, cfg) {
      const c = cfg || {};
      const [r, g, b] = hexToRgb01(colorHex);
      const count = Math.max(1, Math.min(8, Math.floor(c.count || 1)));
      const pSize = c.size != null ? c.size : 0.48;
      const pLife = c.life != null ? c.life : 0.42;
      const pGrav = c.gravity != null ? c.gravity : 1.8;
      const pDrag = c.drag != null ? c.drag : 0.9;
      const jitter = c.jitter != null ? c.jitter : 0.3;
      const pvy = c.vy != null ? c.vy : 0.8;
      for (let i = 0; i < count; i++) {
        spawnOne(
          x + (Math.random() - 0.5) * jitter,
          y + (Math.random() - 0.5) * jitter * 0.6,
          z + (Math.random() - 0.5) * jitter,
          r, g, b,
          (c.vx || 0) + (Math.random() - 0.5) * 0.9,
          pvy + Math.random() * 1.1,
          (c.vz || 0) + (Math.random() - 0.5) * 0.9,
          pLife * (0.7 + Math.random() * 0.55),
          pSize * (0.75 + Math.random() * 0.5),
          pGrav,
          pDrag
        );
      }
    }

    function update(dt) {
      const safeDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
      let alive = 0;
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) continue;
        life[i] -= safeDt;
        if (life[i] <= 0) {
          alphaArr[i] = 0;
          sizeArr[i] = 0;
          posArr[i * 3 + 1] = -9999;
          continue;
        }
        alive++;
        const damp = Math.max(0, 1 - drag[i] * safeDt);
        vx[i] *= damp;
        vz[i] *= damp;
        vy[i] += grav[i] * safeDt;
        const i3 = i * 3;
        posArr[i3] += vx[i] * safeDt;
        posArr[i3 + 1] += vy[i] * safeDt;
        posArr[i3 + 2] += vz[i] * safeDt;
        const t = life[i] / Math.max(0.001, maxLife[i]);
        alphaArr[i] = t * t;
        sizeArr[i] = baseSize[i] * (0.35 + 0.65 * t);
      }
      activeCount = alive;
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }

    return {
      supported: true,
      points,
      get activeCount() { return activeCount; },
      emitBurst,
      emitTrail,
      update,
      dispose() {
        if (geo && typeof geo.dispose === 'function') geo.dispose();
        if (mat && typeof mat.dispose === 'function') mat.dispose();
      }
    };
  }

  /* Lightweight GPU-composited radial speed lines / subtle motion blur overlay */
  function createSpeedLinesEffect(container, opts) {
    const o = opts || {};
    if (!container || typeof document === 'undefined' || !document.createElement) {
      return { el: null, update() {}, dispose() {} };
    }
    const el = document.createElement('div');
    el.className = 'pbr-speed-fx' + (o.className ? ' ' + o.className : '');
    el.setAttribute('aria-hidden', 'true');
    if (el.style && typeof el.style.setProperty === 'function') {
      el.style.setProperty('--spd', '0');
    }
    if (typeof container.appendChild === 'function') {
      container.appendChild(el);
    }

    let lastVal = 0;
    return {
      el,
      update(intensity) {
        const v = clamp(Number(intensity) || 0, 0, 1);
        if (Math.abs(v - lastVal) < 0.015) return;
        lastVal = v;
        if (el.style && typeof el.style.setProperty === 'function') {
          el.style.setProperty('--spd', v.toFixed(3));
        }
        if (el.classList && typeof el.classList.toggle === 'function') {
          el.classList.toggle('is-active', v > 0.04);
        }
      },
      dispose() {
        if (el.parentNode && typeof el.parentNode.removeChild === 'function') {
          el.parentNode.removeChild(el);
        }
      }
    };
  }

  window.PV_PBR = {
    detectQuality,
    configureRenderer,
    createPBRTextureSet,
    createAtmosphericSky,
    createGPUParticleSystem,
    createSpeedLinesEffect
  };
})();

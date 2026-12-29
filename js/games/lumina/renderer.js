/* LUMINA QUEST — Stylized Illustrated 2D Canvas Renderer
   Parallax atmospheres, textured tiles, two unique protagonists (Astra & Moss),
   3 enemy archetypes, Boss Robleón, particles, popups & iris transitions. */
(function () {
  'use strict';
  const LQ = (window.PV_LUMINA = window.PV_LUMINA || {});
  const TILE = 32;

  const ATMOSPHERES = {
    dawn: {
      sky: ['#1D4ED8', '#38BDF8', '#A5F3FC', '#FEF3C7'],
      sun: '#FFFBEB', sunGlow: 'rgba(253,224,71,0.45)',
      mtn: '#3B82F6', hillFar: '#16A34A', hillNear: '#15803D',
      grassTop: '#4ADE80', grassMid: '#16A34A', dirt: '#92400E', dirtDark: '#78350F',
      pollen: 'rgba(255,251,235,0.75)', fog: 'rgba(254,243,199,0.14)'
    },
    windmills: {
      sky: ['#0284C7', '#38BDF8', '#BAE6FD', '#DCFCE7'],
      sun: '#FEF9C3', sunGlow: 'rgba(254,240,138,0.4)',
      mtn: '#0EA5E9', hillFar: '#22C55E', hillNear: '#16A34A',
      grassTop: '#86EFAC', grassMid: '#22C55E', dirt: '#A16207', dirtDark: '#713F12',
      pollen: 'rgba(255,255,255,0.7)', fog: 'rgba(220,252,231,0.12)'
    },
    fireflies: {
      sky: ['#0F172A', '#1E3A5F', '#0F766E', '#34D399'],
      sun: '#D1FAE5', sunGlow: 'rgba(52,211,153,0.38)',
      mtn: '#134E4A', hillFar: '#065F46', hillNear: '#064E3B',
      grassTop: '#34D399', grassMid: '#059669', dirt: '#57534E', dirtDark: '#292524',
      pollen: 'rgba(254,240,138,0.9)', fog: 'rgba(16,185,129,0.12)'
    },
    sanctuary: {
      sky: ['#312E81', '#6D28D9', '#DB2777', '#FDE68A'],
      sun: '#FEF08A', sunGlow: 'rgba(250,204,21,0.52)',
      mtn: '#4C1D95', hillFar: '#047857', hillNear: '#065F46',
      grassTop: '#6EE7B7', grassMid: '#10B981', dirt: '#78350F', dirtDark: '#451A03',
      pollen: 'rgba(253,224,71,0.85)', fog: 'rgba(253,230,138,0.12)'
    },
    crystals: {
      sky: ['#09061D', '#1E1B4B', '#3B0764', '#4C1D95'],
      sun: '#E9D5FF', sunGlow: 'rgba(168,85,247,0.4)',
      mtn: '#312E81', hillFar: '#4C1D95', hillNear: '#2E1065',
      grassTop: '#C084FC', grassMid: '#9333EA', dirt: '#334155', dirtDark: '#1E293B',
      pollen: 'rgba(196,181,253,0.9)', fog: 'rgba(168,85,247,0.18)'
    },
    clouds: {
      sky: ['#0369A1', '#38BDF8', '#BAE6FD', '#FEF3C7'],
      sun: '#FFFBEB', sunGlow: 'rgba(254,240,138,0.6)',
      mtn: '#7DD3FC', hillFar: '#F0F9FF', hillNear: '#E0F2FE',
      grassTop: '#FFFFFF', grassMid: '#BAE6FD', dirt: '#93C5FD', dirtDark: '#60A5FA',
      pollen: 'rgba(255,255,255,0.85)', fog: 'rgba(254,243,199,0.18)'
    },
    volcano: {
      sky: ['#1F0909', '#450A0A', '#9A3412', '#EA580C'],
      sun: '#FED7AA', sunGlow: 'rgba(249,115,22,0.55)',
      mtn: '#292524', hillFar: '#44403C', hillNear: '#1C1917',
      grassTop: '#FB923C', grassMid: '#9A3412', dirt: '#292524', dirtDark: '#0C0A09',
      pollen: 'rgba(253,186,116,0.9)', fog: 'rgba(234,88,12,0.22)'
    },
    fortress: {
      sky: ['#060B18', '#0F172A', '#1E293B', '#0E7490'],
      sun: '#67E8F9', sunGlow: 'rgba(0,229,255,0.35)',
      mtn: '#0F172A', hillFar: '#1E293B', hillNear: '#0F172A',
      grassTop: '#22D3EE', grassMid: '#0891B2', dirt: '#334155', dirtDark: '#0F172A',
      pollen: 'rgba(103,232,249,0.82)', fog: 'rgba(0,229,255,0.14)'
    }
  };

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r || 0, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawSkyAndParallax(ctx, W, H, camX, time, atmKey) {
    const a = ATMOSPHERES[atmKey] || ATMOSPHERES.dawn;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, a.sky[0]);
    grad.addColorStop(0.38, a.sky[1]);
    grad.addColorStop(0.75, a.sky[2]);
    grad.addColorStop(1.0, a.sky[3]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    /* Sun / Celestial orb */
    const sx = W * 0.78 - (camX * 0.02) % 120;
    const sy = H * 0.2;
    const sGlow = ctx.createRadialGradient(sx, sy, 12, sx, sy, 115);
    sGlow.addColorStop(0, a.sunGlow);
    sGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sGlow;
    ctx.beginPath(); ctx.arc(sx, sy, 115, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = a.sun;
    ctx.beginPath(); ctx.arc(sx, sy, 28, 0, Math.PI * 2); ctx.fill();

    /* Clouds (layer 1) */
    ctx.fillStyle = atmKey === 'fireflies' ? 'rgba(209,250,229,0.16)' : 'rgba(255,255,255,0.72)';
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 230 - camX * 0.08 + time * (6 + i)) % (W + 220) + (W + 220)) % (W + 220) - 110;
      const cy = 48 + (i % 3) * 34;
      const sc = 0.8 + (i % 3) * 0.22;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 46 * sc, 15 * sc, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 18 * sc, cy - 10 * sc, 24 * sc, 15 * sc, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 18 * sc, cy - 12 * sc, 28 * sc, 17 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    /* Distant mountains (layer 2) */
    ctx.fillStyle = a.mtn;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.moveTo(0, H);
    const mOff = (camX * 0.14) % 240;
    for (let x = -240; x <= W + 240; x += 240) {
      const px = x - mOff;
      ctx.lineTo(px, H - 150);
      ctx.lineTo(px + 95, H - 275);
      ctx.lineTo(px + 185, H - 175);
      ctx.lineTo(px + 240, H - 230);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    /* Rolling meadow hills (layer 3) */
    ctx.fillStyle = a.hillFar;
    const hOff1 = (camX * 0.26) % 320;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = -320; x <= W + 320; x += 320) {
      const px = x - hOff1;
      ctx.quadraticCurveTo(px + 100, H - 210, px + 200, H - 130);
      ctx.quadraticCurveTo(px + 260, H - 90, px + 320, H - 135);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

    /* Mid windmills / ruins silhouette (layer 3.5) */
    const dOff = (camX * 0.34) % 420;
    for (let x = -420; x <= W + 420; x += 420) {
      const px = x - dOff + 140;
      if (atmKey === 'windmills') {
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(px - 12, H - 190, 24, 72);
        ctx.save();
        ctx.translate(px, H - 186);
        ctx.rotate(time * 0.8);
        ctx.fillStyle = 'rgba(254,243,199,0.85)';
        for (let b = 0; b < 4; b++) {
          ctx.rotate(Math.PI / 2);
          ctx.fillRect(-3, 0, 6, 38);
        }
        ctx.restore();
      } else if (atmKey === 'sanctuary') {
        ctx.fillStyle = 'rgba(30,41,59,0.32)';
        ctx.fillRect(px - 14, H - 210, 28, 92);
        ctx.fillRect(px - 22, H - 216, 44, 12);
      } else if (atmKey === 'crystals') {
        ctx.fillStyle = 'rgba(192,132,252,0.32)';
        ctx.beginPath(); ctx.moveTo(px - 16, H - 96); ctx.lineTo(px, H - 215); ctx.lineTo(px + 18, H - 96); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(103,232,249,0.28)';
        ctx.beginPath(); ctx.moveTo(px + 26, H - 96); ctx.lineTo(px + 38, H - 170); ctx.lineTo(px + 50, H - 96); ctx.closePath(); ctx.fill();
      } else if (atmKey === 'clouds') {
        ctx.strokeStyle = 'rgba(253,224,71,0.22)';
        ctx.lineWidth = 10;
        ctx.beginPath(); ctx.arc(px, H - 110, 120, Math.PI, 0); ctx.stroke();
        ctx.strokeStyle = 'rgba(244,114,182,0.18)';
        ctx.beginPath(); ctx.arc(px, H - 110, 108, Math.PI, 0); ctx.stroke();
      } else if (atmKey === 'volcano') {
        ctx.fillStyle = 'rgba(28,25,23,0.7)';
        ctx.beginPath(); ctx.moveTo(px - 90, H - 80); ctx.lineTo(px - 18, H - 240); ctx.lineTo(px + 22, H - 240); ctx.lineTo(px + 96, H - 80); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(249,115,22,0.6)';
        ctx.beginPath(); ctx.arc(px + 2, H - 240, 18, 0, Math.PI * 2); ctx.fill();
      } else if (atmKey === 'fortress') {
        ctx.save();
        ctx.translate(px, H - 190);
        ctx.rotate(time * 0.45);
        ctx.strokeStyle = 'rgba(34,211,238,0.22)';
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.stroke();
        for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.fillStyle = 'rgba(34,211,238,0.2)'; ctx.fillRect(-6, -54, 12, 14); }
        ctx.restore();
      } else {
        /* Stylized pine/meadow trees */
        ctx.fillStyle = 'rgba(6,78,59,0.36)';
        ctx.beginPath();
        ctx.arc(px, H - 156, 26, 0, Math.PI * 2);
        ctx.arc(px - 18, H - 142, 20, 0, Math.PI * 2);
        ctx.arc(px + 18, H - 144, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* Near hills (layer 4) */
    ctx.fillStyle = a.hillNear;
    const hOff2 = (camX * 0.44) % 280;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = -280; x <= W + 280; x += 280) {
      const px = x - hOff2;
      ctx.quadraticCurveTo(px + 140, H - 150, px + 280, H - 96);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

    /* Ambient floating pollen / fireflies */
    ctx.fillStyle = a.pollen;
    for (let i = 0; i < 18; i++) {
      const px = ((i * 83 + Math.sin(time * 0.7 + i) * 24 - camX * 0.25) % W + W) % W;
      const py = ((i * 59 + Math.cos(time * 0.9 + i * 1.4) * 18) % (H - 80)) + 20;
      const r = atmKey === 'fireflies' ? 2.4 + Math.sin(time * 5 + i) * 1.1 : 1.8;
      ctx.beginPath(); ctx.arc(px, py, Math.max(0.8, r), 0, Math.PI * 2); ctx.fill();
    }

    /* Soft bottom atmospheric glow */
    const fg = ctx.createLinearGradient(0, H - 140, 0, H);
    fg.addColorStop(0, 'rgba(0,0,0,0)');
    fg.addColorStop(1, a.fog);
    ctx.fillStyle = fg;
    ctx.fillRect(0, H - 140, W, 140);
  }

  const atlasCache = new Map();

  function makeTileCanvas(fn) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = 64;
      cv.height = 64;
      const g = cv.getContext ? cv.getContext('2d') : null;
      if (!g) return null;
      fn(g, 64);
      return cv;
    } catch (_) {
      return null;
    }
  }

  function safeGrad(ctx, x0, y0, x1, y1, stops, fallback) {
    if (ctx && typeof ctx.createLinearGradient === 'function') {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
      return g;
    }
    return fallback;
  }

  function getAtlas(atmKey, a) {
    const existing = atlasCache.get(atmKey);
    if (existing !== undefined) return existing;
    if (typeof document === 'undefined' || !document.createElement) {
      atlasCache.set(atmKey, null);
      return null;
    }

    const buildGroundSub = (g, S) => {
      g.fillStyle = safeGrad(g, 0, 0, 0, S, [[0, a.dirt], [1, a.dirtDark]], a.dirt);
      g.fillRect(0, 0, S, S);
      if (atmKey === 'volcano') {
        /* Basalt slabs with incandescent magma veins */
        g.fillStyle = '#1c1917';
        g.fillRect(3, 3, 28, 26); g.fillRect(34, 4, 27, 25);
        g.fillRect(4, 33, 32, 28); g.fillRect(39, 34, 22, 27);
        g.strokeStyle = '#ea580c'; g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(0, 31); g.lineTo(18, 29); g.lineTo(32, 32); g.lineTo(64, 30);
        g.moveTo(32, 0); g.lineTo(31, 31); g.lineTo(37, 64);
        g.stroke();
        g.strokeStyle = '#fde047'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(12, 30); g.lineTo(32, 32); g.lineTo(48, 30); g.stroke();
      } else if (atmKey === 'crystals') {
        /* Deep slate cave rock with glowing crystal seams */
        g.fillStyle = 'rgba(15,23,42,0.5)';
        g.fillRect(4, 6, 26, 22); g.fillRect(34, 30, 26, 26);
        g.strokeStyle = 'rgba(192,132,252,0.55)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(10, 4); g.lineTo(24, 26); g.lineTo(18, 56); g.stroke();
        g.fillStyle = '#67e8f9';
        g.beginPath(); g.moveTo(46, 12); g.lineTo(54, 22); g.lineTo(46, 30); g.lineTo(40, 22); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.65)';
        g.beginPath(); g.moveTo(46, 12); g.lineTo(50, 20); g.lineTo(44, 20); g.closePath(); g.fill();
      } else if (atmKey === 'fortress') {
        /* Brushed steel plate with bevels, corner rivets & cyan conduits */
        g.fillStyle = safeGrad(g, 0, 0, S, S, [[0, '#334155'], [0.5, '#1e293b'], [1, '#0f172a']], '#1e293b');
        g.fillRect(0, 0, S, S);
        g.strokeStyle = '#475569'; g.lineWidth = 3;
        g.strokeRect(3, 3, S - 6, S - 6);
        g.fillStyle = 'rgba(34,211,238,0.22)';
        g.fillRect(6, 30, S - 12, 4);
        g.fillStyle = '#94a3b8';
        [[9, 9], [S - 9, 9], [9, S - 9], [S - 9, S - 9]].forEach(([rx, ry]) => {
          g.beginPath(); g.arc(rx, ry, 3, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#e2e8f0';
          g.beginPath(); g.arc(rx - 0.8, ry - 0.8, 1.2, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#94a3b8';
        });
      } else if (atmKey === 'clouds') {
        /* Sculpted warm sky-marble blocks */
        g.fillStyle = safeGrad(g, 0, 0, 0, S, [[0, '#bfdbfe'], [1, '#60a5fa']], '#93c5fd');
        g.fillRect(0, 0, S, S);
        g.fillStyle = 'rgba(255,255,255,0.42)';
        g.beginPath(); g.arc(18, 22, 16, 0, Math.PI * 2); g.arc(46, 40, 18, 0, Math.PI * 2); g.fill();
      } else {
        /* Stratified meadow soil with rounded pebbles */
        g.fillStyle = a.dirtDark;
        g.globalAlpha = 0.55;
        rr(g, 8, 22, 18, 10, 5); g.fill();
        rr(g, 36, 40, 20, 12, 6); g.fill();
        rr(g, 14, 46, 12, 9, 4); g.fill();
        g.globalAlpha = 0.28;
        g.fillStyle = '#fde68a';
        rr(g, 38, 16, 14, 7, 3); g.fill();
        g.globalAlpha = 1;
      }
    };

    const buildGroundTop = (variant) => makeTileCanvas((g, S) => {
      buildGroundSub(g, S);
      /* Layered turf / cap overhang */
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(0, 18, S, 7);

      if (atmKey === 'fortress') {
        g.fillStyle = safeGrad(g, 0, 0, 0, 22, [[0, '#67e8f9'], [0.45, '#06b6d4'], [1, '#0e7490']], '#0891b2');
        g.fillRect(0, 0, S, 20);
        g.fillStyle = '#e0f2fe';
        g.fillRect(0, 0, S, 4);
        g.fillStyle = '#0f172a';
        for (let i = 0; i < 4; i++) g.fillRect(i * 16 + 4, 11, 8, 4);
      } else if (atmKey === 'volcano') {
        g.fillStyle = safeGrad(g, 0, 0, 0, 22, [[0, '#fdba74'], [0.45, '#ea580c'], [1, '#7c2d12']], '#9a3412');
        g.fillRect(0, 0, S, 18);
        g.fillStyle = '#fef08a';
        g.fillRect(0, 0, S, 3);
        g.fillStyle = '#1c1917';
        for (let i = 0; i < 5; i++) {
          const w = 8 + ((i + variant) % 3) * 3;
          g.beginPath(); g.arc(i * 14 + 4, 18, w * 0.5, 0, Math.PI); g.fill();
        }
      } else if (atmKey === 'crystals') {
        g.fillStyle = safeGrad(g, 0, 0, 0, 22, [[0, '#e9d5ff'], [0.5, '#a855f7'], [1, '#581c87']], '#9333ea');
        g.fillRect(0, 0, S, 18);
        g.fillStyle = '#ffffff';
        g.globalAlpha = 0.55;
        g.fillRect(0, 0, S, 4);
        g.globalAlpha = 1;
        /* Faceted crystal tufts */
        const cx = 14 + variant * 18;
        g.fillStyle = variant === 1 ? '#67e8f9' : '#d8b4fe';
        g.beginPath(); g.moveTo(cx - 7, 14); g.lineTo(cx, 0); g.lineTo(cx + 7, 14); g.closePath(); g.fill();
        g.fillStyle = '#ffffff';
        g.globalAlpha = 0.55;
        g.beginPath(); g.moveTo(cx - 4, 12); g.lineTo(cx, 2); g.lineTo(cx + 1, 12); g.closePath(); g.fill();
        g.globalAlpha = 1;
      } else {
        /* Grass / cloud rim with sculpted scallops & individual curved blades */
        g.fillStyle = safeGrad(g, 0, 0, 0, 24, [[0, a.grassTop], [0.55, a.grassMid], [1, a.hillNear]], a.grassMid);
        g.beginPath();
        g.moveTo(0, 0); g.lineTo(S, 0); g.lineTo(S, 16);
        for (let x = S; x >= 0; x -= 16) {
          g.quadraticCurveTo(x - 8, 25 + ((x + variant * 7) % 5), x - 16, 16);
        }
        g.closePath(); g.fill();
        /* Sunlit upper crest */
        g.fillStyle = atmKey === 'clouds' ? '#ffffff' : 'rgba(255,255,255,0.34)';
        g.fillRect(0, 0, S, 5);
        /* Curved grass blades */
        if (atmKey !== 'clouds') {
          g.strokeStyle = a.grassTop;
          g.lineWidth = 2.6;
          g.lineCap = 'round';
          for (let i = 0; i < 4; i++) {
            const bx = 8 + i * 15 + ((variant * 5) % 6);
            const lean = ((i + variant) % 2 === 0 ? 4 : -4);
            g.beginPath(); g.moveTo(bx, 7); g.quadraticCurveTo(bx + lean, 1, bx + lean * 1.3, 0); g.stroke();
          }
          if (variant === 0) {
            g.fillStyle = '#fef08a';
            g.beginPath(); g.arc(20, 4, 4, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#f59e0b';
            g.beginPath(); g.arc(20, 4, 1.8, 0, Math.PI * 2); g.fill();
          } else if (variant === 2) {
            g.fillStyle = '#fbcfe8';
            g.beginPath(); g.arc(46, 5, 3.8, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#ec4899';
            g.beginPath(); g.arc(46, 5, 1.6, 0, Math.PI * 2); g.fill();
          }
        }
      }
    });

    const stone = makeTileCanvas((g, S) => {
      g.fillStyle = atmKey === 'fortress'
        ? safeGrad(g, 0, 0, S, S, [[0, '#64748b'], [1, '#1e293b']], '#475569')
        : safeGrad(g, 0, 0, 0, S, [[0, '#94a3b8'], [0.5, '#64748b'], [1, '#334155']], '#64748b');
      rr(g, 2, 2, S - 4, S - 4, 9); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.22)';
      rr(g, 5, 5, S - 10, 14, 6); g.fill();
      /* Subtle cracks & moss / rivets */
      g.strokeStyle = 'rgba(15,23,42,0.55)'; g.lineWidth = 2.6;
      if (atmKey === 'fortress') {
        g.strokeRect(8, 8, S - 16, S - 16);
        g.fillStyle = '#38bdf8';
        g.fillRect(14, 29, S - 28, 6);
        g.fillStyle = '#e2e8f0';
        [[11, 11], [S - 11, 11], [11, S - 11], [S - 11, S - 11]].forEach(([rx, ry]) => {
          g.beginPath(); g.arc(rx, ry, 2.8, 0, Math.PI * 2); g.fill();
        });
      } else {
        g.beginPath(); g.moveTo(16, 4); g.lineTo(22, 22); g.lineTo(14, 34); g.moveTo(46, 36); g.lineTo(38, 52); g.stroke();
        if (atmKey !== 'volcano') {
          g.fillStyle = a.grassMid;
          g.beginPath(); g.arc(14, 8, 6, 0, Math.PI * 2); g.arc(24, 6, 5, 0, Math.PI * 2); g.fill();
        }
      }
      g.strokeStyle = '#0f172a'; g.lineWidth = 3.2;
      rr(g, 2, 2, S - 4, S - 4, 9); g.stroke();
    });

    const brick = makeTileCanvas((g, S) => {
      g.fillStyle = atmKey === 'fortress' ? '#334155' : (atmKey === 'crystals' ? '#6d28d9' : '#b45309');
      rr(g, 2, 2, S - 4, S - 4, 7); g.fill();
      g.fillStyle = atmKey === 'fortress' ? '#64748b' : (atmKey === 'crystals' ? '#a855f7' : '#f59e0b');
      g.fillRect(6, 6, S - 12, 11);
      g.fillRect(6, 34, 24, 10); g.fillRect(36, 34, 22, 10);
      g.strokeStyle = '#1e1b4b';
      if (atmKey !== 'crystals') g.strokeStyle = atmKey === 'fortress' ? '#0f172a' : '#451a03';
      g.lineWidth = 3.4;
      rr(g, 2, 2, S - 4, S - 4, 7); g.stroke();
      g.beginPath();
      g.moveTo(2, 32); g.lineTo(S - 2, 32);
      g.moveTo(32, 2); g.lineTo(32, 32);
      g.moveTo(16, 32); g.lineTo(16, S - 2);
      g.moveTo(48, 32); g.lineTo(48, S - 2);
      g.stroke();
    });

    const used = makeTileCanvas((g, S) => {
      g.fillStyle = safeGrad(g, 0, 0, 0, S, [[0, '#78716c'], [1, '#44403c']], '#78716c');
      rr(g, 2, 2, S - 4, S - 4, 8); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.14)';
      g.fillRect(6, 6, S - 12, 9);
      g.strokeStyle = '#292524'; g.lineWidth = 3.6;
      rr(g, 2, 2, S - 4, S - 4, 8); g.stroke();
      [[11, 11], [S - 11, 11], [11, S - 11], [S - 11, S - 11]].forEach(([rx, ry]) => {
        g.fillStyle = '#292524';
        g.beginPath(); g.arc(rx, ry, 2.8, 0, Math.PI * 2); g.fill();
      });
    });

    const atlas = {
      groundTop: [buildGroundTop(0), buildGroundTop(1), buildGroundTop(2)],
      groundSub: makeTileCanvas(buildGroundSub),
      stone,
      brick,
      used
    };
    atlasCache.set(atmKey, atlas);
    return atlas;
  }

  function drawTiles(ctx, sim, camX, W, time, a) {
    const atmKey = sim.levelDef.atmosphere || 'dawn';
    const atlas = getAtlas(atmKey, a);
    const cStart = Math.max(0, Math.floor(camX / TILE) - 1);
    const cEnd = Math.min(sim.cols - 1, Math.ceil((camX + W) / TILE) + 1);

    for (let r = 0; r < sim.rows; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const ch = sim.grid[r][c];
        if (ch === '.' || ch === 'Z') continue;
        const bump = sim.bumpMap.get(c + ',' + r) || 0;
        const x = c * TILE;
        const y = r * TILE - (bump > 0 ? Math.sin((bump / 0.16) * Math.PI) * 7 : 0);

        if (ch === '#') {
          const topOpen = r === 0 || sim.grid[r - 1][c] !== '#';
          const tex = atlas && (topOpen ? atlas.groundTop[(c * 3 + r) % 3] : atlas.groundSub);
          if (tex && typeof ctx.drawImage === 'function') {
            ctx.drawImage(tex, x, y, TILE, TILE);
          } else {
            ctx.fillStyle = a.dirt;
            ctx.fillRect(x, y, TILE, TILE);
            ctx.fillStyle = a.dirtDark;
            ctx.fillRect(x + 4, y + 12, 8, 6);
            ctx.fillRect(x + 19, y + 20, 7, 5);
            if (topOpen) {
              ctx.fillStyle = a.grassMid;
              rr(ctx, x, y, TILE, 11, 4); ctx.fill();
              ctx.fillStyle = a.grassTop;
              ctx.fillRect(x + 2, y, TILE - 4, 5);
            }
          }
        } else if (ch === 'S') {
          if (atlas && atlas.stone && typeof ctx.drawImage === 'function') {
            ctx.drawImage(atlas.stone, x, y, TILE, TILE);
          } else {
            ctx.fillStyle = '#64748B';
            rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 5); ctx.fill();
            ctx.fillStyle = '#94A3B8';
            rr(ctx, x + 2, y + 2, TILE - 4, 9, 4); ctx.fill();
            ctx.strokeStyle = '#1E293B';
            ctx.lineWidth = 1.6;
            rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 5); ctx.stroke();
          }
        } else if (ch === 'B') {
          if (atlas && atlas.brick && typeof ctx.drawImage === 'function') {
            ctx.drawImage(atlas.brick, x, y, TILE, TILE);
          } else {
            ctx.fillStyle = '#B45309';
            rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 4); ctx.fill();
            ctx.strokeStyle = '#451A03';
            ctx.lineWidth = 2;
            rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 4); ctx.stroke();
          }
        } else if (ch === '?' || ch === 'H') {
          const pulse = 0.86 + Math.sin(time * 5 + c) * 0.14;
          const isH = ch === 'H';
          ctx.fillStyle = safeGrad(ctx, x, y, x, y + TILE, isH
            ? [[0, '#FDA4AF'], [0.5, '#FB7185'], [1, '#BE123C']]
            : [[0, '#FEF08A'], [0.5, '#FACC15'], [1, '#CA8A04']], isH ? '#FB7185' : '#FACC15');
          rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 6); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          rr(ctx, x + 4, y + 4, TILE - 8, 7, 3); ctx.fill();
          ctx.strokeStyle = isH ? '#881337' : '#78350F';
          ctx.lineWidth = 2.2;
          rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 6); ctx.stroke();
          ctx.fillStyle = isH ? '#881337' : '#451A03';
          [[x + 5, y + 5], [x + TILE - 5, y + 5], [x + 5, y + TILE - 5], [x + TILE - 5, y + TILE - 5]].forEach(([rx, ry]) => {
            ctx.beginPath(); ctx.arc(rx, ry, 1.4, 0, Math.PI * 2); ctx.fill();
          });
          ctx.globalAlpha = pulse;
          ctx.font = 'bold 19px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.fillText(isH ? '♥' : '?', x + TILE * 0.5 + 1, y + TILE * 0.55 + 1);
          ctx.fillStyle = isH ? '#881337' : '#78350F';
          ctx.fillText(isH ? '♥' : '?', x + TILE * 0.5, y + TILE * 0.55);
          ctx.globalAlpha = 1;
        } else if (ch === 'U') {
          if (atlas && atlas.used && typeof ctx.drawImage === 'function') {
            ctx.drawImage(atlas.used, x, y, TILE, TILE);
          } else {
            ctx.fillStyle = '#78716C';
            rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 5); ctx.fill();
            ctx.strokeStyle = '#292524';
            ctx.lineWidth = 2;
            rr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 5); ctx.stroke();
          }
        } else if (ch === 'D') {
          const cr = sim.crumble.get(c + ',' + r);
          if (!cr || cr.state === 'broken') continue;
          const ox = cr.shake || 0;
          const oy = cr.sinkY || 0;
          const atm = sim.levelDef.atmosphere;
          ctx.fillStyle = cr.state === 'shaking' ? '#FDBA74' : (atm === 'crystals' ? '#C084FC' : (atm === 'clouds' ? '#F8FAFC' : (atm === 'volcano' ? '#57534E' : (atm === 'fortress' ? '#475569' : '#A8A29E'))));
          rr(ctx, x + 1 + ox, y + 2 + oy, TILE - 2, 16, atm === 'clouds' ? 9 : 4); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.32)';
          rr(ctx, x + 4 + ox, y + 4 + oy, TILE - 8, 5, 3); ctx.fill();
          ctx.strokeStyle = atm === 'clouds' ? '#93C5FD' : '#292524';
          ctx.lineWidth = 2;
          rr(ctx, x + 1 + ox, y + 2 + oy, TILE - 2, 16, atm === 'clouds' ? 9 : 4); ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + 9 + ox, y + 3 + oy); ctx.lineTo(x + 14 + ox, y + 12 + oy); ctx.lineTo(x + 21 + ox, y + 17 + oy);
          ctx.stroke();
        } else if (ch === 'L') {
          const wave = Math.sin(time * 4 + c * 0.8) * 3;
          ctx.fillStyle = safeGrad(ctx, x, y + wave, x, y + TILE, [[0, '#FB923C'], [0.45, '#EA580C'], [1, '#7C2D12']], '#EA580C');
          ctx.fillRect(x, y + wave, TILE, TILE - wave);
          ctx.fillStyle = '#FEF08A';
          ctx.fillRect(x, y + wave, TILE, 5);
          const bubY = y + 10 + wave + Math.sin(time * 6 + c * 1.7) * 4;
          ctx.fillStyle = 'rgba(254,240,138,0.8)';
          ctx.beginPath(); ctx.arc(x + 9 + (c % 3) * 6, bubY, 3, 0, Math.PI * 2); ctx.fill();
        } else if (ch === 'W') {
          ctx.fillStyle = 'rgba(186,230,253,0.18)';
          ctx.fillRect(x + 4, y, TILE - 8, TILE);
          ctx.strokeStyle = 'rgba(255,255,255,0.72)';
          ctx.lineWidth = 2;
          const wy = ((time * 90 + r * 17) % TILE);
          ctx.beginPath(); ctx.moveTo(x + 10, y + TILE - wy); ctx.lineTo(x + 10, y + TILE - wy - 10); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x + 22, y + TILE - ((wy + 16) % TILE)); ctx.lineTo(x + 22, y + TILE - ((wy + 16) % TILE) - 10); ctx.stroke();
        } else if (ch === '<' || ch === '>') {
          ctx.fillStyle = safeGrad(ctx, x, y, x, y + TILE, [[0, '#334155'], [1, '#0F172A']], '#1E293B');
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = '#64748B'; ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2);
          ctx.fillStyle = '#00E5FF';
          const dir = ch === '>' ? 1 : -1;
          const shift = ((time * 48 * dir) % 16 + 16) % 16;
          ctx.font = 'bold 14px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ch, x + 8 + shift * 0.8, y + 16);
        } else if (ch === 'T') {
          const isOn = !!sim.switchState;
          ctx.fillStyle = safeGrad(ctx, x, y, x, y + TILE, isOn ? [[0, '#7DD3FC'], [1, '#0284C7']] : [[0, '#F9A8D4'], [1, '#DB2777']], isOn ? '#38BDF8' : '#F472B6');
          rr(ctx, x + 2, y + 2, TILE - 4, TILE - 4, 6); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          rr(ctx, x + 5, y + 4, TILE - 10, 6, 3); ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          rr(ctx, x + 2, y + 2, TILE - 4, TILE - 4, 6); ctx.stroke();
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 12px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('SW', x + 16, y + 17);
        } else if (ch === 'X' || ch === 'Y') {
          const solid = ch === 'X' ? !sim.switchState : !!sim.switchState;
          ctx.save();
          ctx.globalAlpha = solid ? 1 : 0.22;
          ctx.fillStyle = ch === 'X' ? '#F472B6' : '#38BDF8';
          rr(ctx, x + 1, y + 2, TILE - 2, TILE - 4, 5); ctx.fill();
          if (solid) {
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            rr(ctx, x + 4, y + 4, TILE - 8, 6, 3); ctx.fill();
          }
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = solid ? 2 : 1;
          rr(ctx, x + 1, y + 2, TILE - 2, TILE - 4, 5); ctx.stroke();
          ctx.restore();
        } else if (ch === '^') {
          ctx.fillStyle = '#78350F';
          ctx.fillRect(x + 8, y + 22, 16, 10);
          ctx.fillStyle = safeGrad(ctx, x, y + 10, x, y + 24, [[0, '#FEF08A'], [1, '#D97706']], '#FACC15');
          rr(ctx, x + 2, y + 10, TILE - 4, 14, 7); ctx.fill();
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 2;
          rr(ctx, x + 2, y + 10, TILE - 4, 14, 7); ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath(); ctx.arc(x + 10, y + 15, 3, 0, Math.PI * 2); ctx.fill();
        } else if (ch === 'C') {
          const cy = y + 16 + Math.sin(time * 5 + c * 0.7) * 3;
          const cw = 7 + Math.abs(Math.cos(time * 4 + c * 0.4)) * 3;
          ctx.fillStyle = 'rgba(250,204,21,0.28)';
          ctx.beginPath(); ctx.arc(x + 16, cy, 13, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = safeGrad(ctx, x + 10, cy - 11, x + 22, cy + 11, [[0, '#FEF9C3'], [0.45, '#FACC15'], [1, '#B45309']], '#FACC15');
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(x + 16, cy, cw, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath(); ctx.ellipse(x + 14, cy - 3, cw * 0.32, 4.5, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  function drawCharacterBody(ctx, charId, state) {
    const st = state || {};
    const anim = st.animState || 'idle';
    const t = st.animTime || 0;
    const expr = st.expression || 'happy';
    const isMoving = anim === 'walk' || anim === 'run';
    const legSwing = isMoving ? Math.sin(t) * (anim === 'run' ? 9.5 : 6.2) : 0;
    const bob = isMoving ? Math.abs(Math.cos(t)) * 3.2 : (anim === 'idle' ? Math.sin(t) * 1.4 : 0);
    const crouchY = anim === 'crouch' ? 10 : 0;
    const tilt = anim === 'run' ? 0.16 : (anim === 'hurt' ? -0.22 : (anim === 'doubleJump' ? (st.spin || 0) * Math.PI * 2 : 0));

    ctx.save();
    ctx.rotate(tilt);

    /* Ground contact shadow under feet */
    ctx.fillStyle = 'rgba(7,11,24,0.28)';
    ctx.beginPath(); ctx.ellipse(0, 17, 13, 3.2, 0, 0, Math.PI * 2); ctx.fill();

    if (charId === 'moss') {
      /* MOSS: Shaded emerald leaf hood with vein & swaying tail, bioluminescent sprout, cream poncho & leather satchel */
      ctx.strokeStyle = '#5c2c0a';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5, 2 + crouchY); ctx.lineTo(-7 - legSwing * 0.5, 16);
      ctx.moveTo(5, 2 + crouchY); ctx.lineTo(7 + legSwing * 0.5, 16);
      ctx.stroke();
      ctx.fillStyle = safeGrad(ctx, 0, 11, 0, 19, [[0, '#166534'], [1, '#052e16']], '#14532D');
      rr(ctx, -12 - legSwing * 0.5, 12, 11, 7, 3); ctx.fill();
      rr(ctx, 2 + legSwing * 0.5, 12, 11, 7, 3); ctx.fill();
      ctx.fillStyle = 'rgba(190,242,100,0.45)';
      ctx.fillRect(-10 - legSwing * 0.5, 13, 6, 2);
      ctx.fillRect(4 + legSwing * 0.5, 13, 6, 2);

      /* Cream poncho with soft self-shading & embroidered emerald hem */
      ctx.fillStyle = safeGrad(ctx, -14, -10, 14, 12, [[0, '#fffbeb'], [0.65, '#fde68a'], [1, '#d97706']], '#FEF3C7');
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-13, -6 - bob + crouchY);
      ctx.quadraticCurveTo(0, -12 - bob + crouchY, 13, -6 - bob + crouchY);
      ctx.lineTo(16.5, 8 + crouchY * 0.6);
      ctx.quadraticCurveTo(0, 13 + crouchY * 0.6, -16.5, 8 + crouchY * 0.6);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      /* Emerald hem trim */
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-15, 5.5 + crouchY * 0.6);
      ctx.quadraticCurveTo(0, 10.5 + crouchY * 0.6, 15, 5.5 + crouchY * 0.6);
      ctx.stroke();
      /* Leather satchel strap & buckle */
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3.8;
      ctx.beginPath(); ctx.moveTo(-9, -6 - bob + crouchY); ctx.lineTo(10, 8 + crouchY * 0.6); ctx.stroke();
      ctx.fillStyle = '#facc15';
      rr(ctx, 2, -1 - bob * 0.4 + crouchY * 0.4, 6, 5, 1.5); ctx.fill();
      /* Lime leaf collar with rim highlight */
      ctx.fillStyle = safeGrad(ctx, 0, -10, 0, -2, [[0, '#bef264'], [1, '#4d7c0f']], '#84CC16');
      rr(ctx, -12.5, -9 - bob + crouchY, 25, 6.5, 3.2); ctx.fill();
      ctx.strokeStyle = '#365314'; ctx.lineWidth = 1.6; ctx.stroke();

      /* Head & organic swaying emerald leaf hood */
      const hy = -18 - bob + crouchY;
      const tailWave = Math.sin(t * (isMoving ? 1.4 : 0.7)) * (isMoving ? 4.5 : 2.0);
      ctx.fillStyle = safeGrad(ctx, -14, hy - 14, 14, hy + 12, [[0, '#4ade80'], [0.48, '#16a34a'], [1, '#064e3b']], '#16A34A');
      ctx.strokeStyle = '#052E16';
      ctx.lineWidth = 2.2;
      /* Swaying hood tip */
      ctx.beginPath();
      ctx.moveTo(-9, hy - 9);
      ctx.quadraticCurveTo(-24 - tailWave * 0.4, hy - 15 + tailWave * 0.6, -20 - tailWave * 0.6, hy + 3 + tailWave * 0.5);
      ctx.quadraticCurveTo(-12, hy + 4, -8, hy - 2);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      /* Main hood dome */
      ctx.beginPath(); ctx.arc(0, hy, 14.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      /* Rim light along top-right of hood */
      ctx.strokeStyle = 'rgba(217,249,157,0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, hy, 12.2, -Math.PI * 0.85, -Math.PI * 0.12); ctx.stroke();

      /* Bioluminescent lime sprout with soft glow halo */
      const sw = Math.sin(t * 0.9) * (isMoving ? 4.8 : 2.8);
      ctx.fillStyle = 'rgba(190,242,100,0.28)';
      ctx.beginPath(); ctx.arc(4 + sw, hy - 22, 9.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#65A30D';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(0, hy - 13); ctx.quadraticCurveTo(sw * 0.5, hy - 22, 4 + sw, hy - 23); ctx.stroke();
      ctx.fillStyle = '#d9f99d';
      ctx.beginPath(); ctx.ellipse(7.5 + sw, hy - 23, 6.6, 3.2, -0.35, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a3e635';
      ctx.beginPath(); ctx.ellipse(-2 + sw * 0.5, hy - 21, 5, 2.6, 0.45, 0, Math.PI * 2); ctx.fill();

      /* Face inside hood */
      ctx.fillStyle = safeGrad(ctx, -6, hy - 6, 10, hy + 10, [[0, '#fff7ed'], [1, '#fed7aa']], '#FFEDD5');
      ctx.beginPath(); ctx.ellipse(2, hy + 2, 10.2, 8.6, 0, 0, Math.PI * 2); ctx.fill();
      drawExpression(ctx, 2, hy + 2, expr, '#14532D');
    } else {
      /* ASTRA: Shaded aqua tunic, glowing belt buckle, coral scarf, layered hair & crystal brass goggles */
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5, 2 + crouchY); ctx.lineTo(-8 - legSwing * 0.6, 16);
      ctx.moveTo(5, 2 + crouchY); ctx.lineTo(8 + legSwing * 0.6, 16);
      ctx.stroke();
      ctx.fillStyle = safeGrad(ctx, 0, 11, 0, 19, [[0, '#d97706'], [1, '#78350f']], '#B45309');
      rr(ctx, -12 - legSwing * 0.6, 12, 11, 7, 3); ctx.fill();
      rr(ctx, 2 + legSwing * 0.6, 12, 11, 7, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(-10 - legSwing * 0.6, 13, 6, 2);
      ctx.fillRect(4 + legSwing * 0.6, 13, 6, 2);

      /* Aqua tunic with directional shading & rim light */
      ctx.fillStyle = safeGrad(ctx, -11, -8, 12, 10, [[0, '#67e8f9'], [0.45, '#06b6d4'], [1, '#0e7490']], '#2AD4E8');
      ctx.strokeStyle = '#083344';
      ctx.lineWidth = 2.2;
      rr(ctx, -11.5, -7 - bob + crouchY, 23, 16.5 - crouchY * 0.3, 6); ctx.fill(); ctx.stroke();
      /* Tunic highlight */
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      rr(ctx, -9, -5.5 - bob + crouchY, 9, 4, 2); ctx.fill();
      /* Golden belt & glowing emblem */
      ctx.fillStyle = safeGrad(ctx, -10, 0, 10, 5, [[0, '#fef08a'], [1, '#d97706']], '#FACC15');
      ctx.fillRect(-10.5, 1 - bob + crouchY * 0.8, 21, 4.2);
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath(); ctx.arc(2, 3.1 - bob + crouchY * 0.8, 3.2, 0, Math.PI * 2); ctx.fill();

      /* Raised arm with glove */
      const armLift = (anim === 'jump' || anim === 'doubleJump' || anim === 'victory') ? -11 : Math.sin(t) * 4.5;
      ctx.strokeStyle = '#0891b2';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(9, -2 - bob + crouchY); ctx.lineTo(14.5, 4 + armLift + crouchY); ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath(); ctx.arc(14.5, 4 + armLift + crouchY, 3.2, 0, Math.PI * 2); ctx.fill();

      /* Coral scarf wrap with shading & highlight */
      ctx.fillStyle = safeGrad(ctx, -12, -10, 12, -2, [[0, '#ff8aa0'], [0.55, '#ff5c72'], [1, '#be123c']], '#FF5C72');
      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 2;
      rr(ctx, -12.5, -9.2 - bob + crouchY, 25, 7, 3.4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      rr(ctx, -9, -8 - bob + crouchY, 13, 2, 1); ctx.fill();

      /* Head with warm skin gradient */
      const hy = -18 - bob + crouchY;
      ctx.fillStyle = safeGrad(ctx, -10, hy - 12, 10, hy + 12, [[0, '#ffedd5'], [1, '#fdba74']], '#FED7AA');
      ctx.strokeStyle = '#451A03';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, hy, 12.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      /* Layered dark hair sweep with cool rim shine */
      ctx.fillStyle = safeGrad(ctx, -12, hy - 14, 12, hy + 2, [[0, '#334155'], [1, '#0f172a']], '#1E293B');
      ctx.beginPath();
      ctx.arc(0, hy - 2, 13.2, Math.PI, Math.PI * 2);
      ctx.lineTo(13, hy - 4);
      ctx.quadraticCurveTo(1, hy - 10, -13.5, hy - 1);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(125,211,252,0.5)';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(0, hy - 2, 11.4, -Math.PI * 0.85, -Math.PI * 0.15); ctx.stroke();

      /* Brass explorer goggles with glossy crystal lenses */
      ctx.fillStyle = safeGrad(ctx, 0, hy - 14, 0, hy - 4, [[0, '#0c4a6e'], [1, '#020617']], '#0F172A');
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(-3, hy - 9, 4.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(6, hy - 9, 4.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#a5f3fc';
      ctx.beginPath(); ctx.arc(-4.3, hy - 10.6, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4.7, hy - 10.6, 1.8, 0, Math.PI * 2); ctx.fill();

      drawExpression(ctx, 2, hy + 2, expr, '#0F172A');
    }

    ctx.restore();
  }

  function drawExpression(ctx, cx, cy, expr, eyeColor) {
    /* Soft rosy cheeks */
    if (expr !== 'ouch') {
      ctx.fillStyle = 'rgba(251,113,133,0.34)';
      ctx.beginPath(); ctx.ellipse(cx - 6.8, cy + 2.2, 2.3, 1.3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 6.8, cy + 2.2, 2.3, 1.3, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = eyeColor;
    ctx.strokeStyle = '#7C2D12';
    ctx.lineWidth = 1.8;
    if (expr === 'ouch') {
      ctx.beginPath();
      ctx.moveTo(cx - 6.2, cy - 2.4); ctx.lineTo(cx - 2, cy + 2);
      ctx.moveTo(cx - 2, cy - 2.4); ctx.lineTo(cx - 6.2, cy + 2);
      ctx.moveTo(cx + 2, cy - 2.4); ctx.lineTo(cx + 6.2, cy + 2);
      ctx.moveTo(cx + 6.2, cy - 2.4); ctx.lineTo(cx + 2, cy + 2);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy + 5, 2.5, 0, Math.PI * 2); ctx.stroke();
      return;
    }
    /* Crisp layered eyes with dual specular highlights */
    ctx.beginPath(); ctx.ellipse(cx - 4, cy - 1, 2.2, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 4, cy - 1, 2.2, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(cx - 4.7, cy - 2, 1.0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 3.3, cy - 2, 1.0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx - 3.2, cy + 0.1, 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 4.8, cy + 0.1, 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    if (expr === 'excited' || expr === 'win') {
      ctx.arc(cx, cy + 3, 4, 0, Math.PI);
    } else if (expr === 'surprised') {
      ctx.arc(cx, cy + 4, 2.4, 0, Math.PI * 2);
    } else if (expr === 'focused') {
      ctx.moveTo(cx - 3, cy + 4); ctx.lineTo(cx + 4, cy + 4);
    } else {
      ctx.arc(cx, cy + 2.5, 3.2, 0.15, Math.PI - 0.15);
    }
    ctx.stroke();
  }

  function drawCharacterPortrait(ctx, charId, cx, cy, scale, time) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale || 1.6, scale || 1.6);
    drawCharacterBody(ctx, charId, { animState: 'idle', animTime: time || 0, expression: 'happy' });
    ctx.restore();
  }

  function drawPlayer(ctx, p) {
    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 14) % 2 === 0) return;
    /* Layered flowing coral scarf trail for Astra */
    if (p.characterId === 'astra' && Array.isArray(p.scarfHistory) && p.scarfHistory.length > 1) {
      const sh = p.scarfHistory;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      /* Shadow outline */
      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 9.5;
      ctx.beginPath();
      ctx.moveTo(sh[0].x, sh[0].y + 1);
      for (let i = 1; i < sh.length; i++) ctx.lineTo(sh[i].x, sh[i].y + 1);
      ctx.stroke();
      /* Main coral ribbon */
      ctx.strokeStyle = '#FF5C72';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(sh[0].x, sh[0].y);
      for (let i = 1; i < sh.length; i++) ctx.lineTo(sh[i].x, sh[i].y);
      ctx.stroke();
      /* Soft top rim highlight */
      ctx.strokeStyle = 'rgba(255,228,230,0.68)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(sh[0].x, sh[0].y - 1.5);
      for (let i = 1; i < sh.length; i++) ctx.lineTo(sh[i].x, sh[i].y - 1.5);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x + p.w * 0.5, p.y + p.h - 19);
    ctx.scale(p.facing, 1);
    drawCharacterBody(ctx, p.characterId, {
      animState: p.animState,
      animTime: p.animTime,
      expression: p.expression,
      spin: p.doubleJumpSpin
    });
    ctx.restore();

    /* Co-op nameplate pill (shown only when p.label is set) */
    if (p.label) {
      const lx = p.x + p.w * 0.5;
      const ly = p.y - 16;
      ctx.save();
      ctx.font = 'bold 10px sans-serif';
      const tw = Math.min(90, ctx.measureText(p.label).width + 12);
      ctx.fillStyle = 'rgba(7,11,24,0.82)';
      ctx.strokeStyle = p.characterId === 'moss' ? '#22C55E' : '#FF5C72';
      ctx.lineWidth = 1.6;
      rr(ctx, lx - tw * 0.5, ly - 10, tw, 16, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.fillText(String(p.label).slice(0, 12), lx, ly + 1.5);
      ctx.restore();
    }
  }

  function drawEnemies(ctx, enemies, time) {
    for (const e of enemies) {
      if (!e.alive) continue;
      const cx = e.x + e.w * 0.5;
      const cy = e.y + e.h * 0.5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(e.facing, 1);
      if (e.type === 'sprout') {
        const bounce = Math.abs(Math.sin(e.anim)) * 3;
        ctx.fillStyle = '#92400E';
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 2 - bounce, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#4ADE80';
        ctx.beginPath(); ctx.ellipse(-4, -12 - bounce, 6, 3.2, -0.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(5, -12 - bounce, 6, 3.2, 0.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-6, -2 - bounce, 4.5, 6);
        ctx.fillRect(2, -2 - bounce, 4.5, 6);
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(-4, 0 - bounce, 2.5, 3.5);
        ctx.fillRect(4, 0 - bounce, 2.5, 3.5);
      } else if (e.type === 'hopper') {
        const wing = Math.sin(time * 22) * 8;
        ctx.fillStyle = 'rgba(186,230,253,0.85)';
        ctx.beginPath(); ctx.ellipse(-10, -4 - wing * 0.4, 9, 5, -0.4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(10, -4 - wing * 0.4, 9, 5, 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#6366F1';
        ctx.strokeStyle = '#1E1B4B';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, 2, 12, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FDE047';
        ctx.beginPath(); ctx.arc(4, 0, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(-4, 0, 3, 0, Math.PI * 2); ctx.fill();
      } else if (e.type === 'bat') {
        const wing = Math.sin(time * 24) * 10;
        ctx.fillStyle = '#C084FC';
        ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-18, -10 + wing); ctx.lineTo(-14, 8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(18, -10 + wing); ctx.lineTo(14, 8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#581C87';
        ctx.strokeStyle = '#F3E8FF';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.ellipse(0, 0, 10, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(2, -3, 3.5, 3.5);
        ctx.fillRect(-5, -3, 3.5, 3.5);
      } else {
        /* Beetle (armored 2-hit enemy) */
        const shellCol = e.armored ? '#334155' : '#FB7185';
        ctx.fillStyle = shellCol;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 4, 15, Math.PI, Math.PI * 2);
        ctx.lineTo(15, 12); ctx.lineTo(-15, 12); ctx.closePath();
        ctx.fill(); ctx.stroke();
        if (e.armored) {
          ctx.fillStyle = '#E2E8F0';
          ctx.beginPath(); ctx.moveTo(-6, -10); ctx.lineTo(-2, -17); ctx.lineTo(2, -10); ctx.fill();
          ctx.beginPath(); ctx.moveTo(4, -9); ctx.lineTo(8, -16); ctx.lineTo(12, -8); ctx.fill();
        } else {
          ctx.fillStyle = '#FEF08A';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('★', 0, -14);
        }
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(4, 2, 5, 4);
      }
      ctx.restore();
    }
  }

  function drawBoss(ctx, boss, time) {
    if (!boss || boss.defeated) return;
    const cx = boss.x + boss.w * 0.5;
    const cy = boss.y + boss.h * 0.5;
    const telegraph = boss.state === 'leap_telegraph' || boss.state === 'charge_telegraph';
    const vulnerable = boss.state === 'vulnerable';

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(boss.facing, 1);

    /* Shadow */
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath(); ctx.ellipse(0, boss.h * 0.5, 34, 8, 0, 0, Math.PI * 2); ctx.fill();

    if (boss.id === 'cristalon') {
      ctx.fillStyle = boss.hurtFlash > 0 ? '#FFFFFF' : '#7E22CE';
      ctx.strokeStyle = '#E9D5FF';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(36, 0); ctx.lineTo(0, 40); ctx.lineTo(-36, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = vulnerable ? '#FACC15' : '#67E8F9';
      ctx.beginPath(); ctx.arc(0, -2, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = telegraph ? '#FF5C72' : '#FFFFFF';
      ctx.fillRect(-16, -12, 8, 6); ctx.fillRect(8, -12, 8, 6);
    } else if (boss.id === 'cefiro') {
      ctx.fillStyle = boss.hurtFlash > 0 ? '#FEF08A' : '#38BDF8';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -10, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-28, 6, 20, 0, Math.PI * 2); ctx.arc(28, 6, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = telegraph ? '#FACC15' : '#0F172A';
      ctx.fillRect(-16, -18, 9, 9); ctx.fillRect(7, -18, 9, 9);
      if (vulnerable) { ctx.fillStyle = '#FACC15'; ctx.beginPath(); ctx.arc(0, -46, 12, 0, Math.PI * 2); ctx.fill(); }
    } else if (boss.id === 'magnus') {
      ctx.fillStyle = boss.hurtFlash > 0 ? '#FEF08A' : '#292524';
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 3.5;
      rr(ctx, -38, -36, 76, 74, 16); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#EA580C';
      ctx.fillRect(-24, -18, 48, 12);
      ctx.fillStyle = vulnerable ? '#FACC15' : '#FEF08A';
      ctx.beginPath(); ctx.arc(-14, -12, 6, 0, Math.PI * 2); ctx.arc(14, -12, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#F97316';
      rr(ctx, -20, -48, 40, 14, 6); ctx.fill();
    } else if (boss.id === 'automata') {
      const p2 = boss.phase === 2;
      ctx.fillStyle = boss.hurtFlash > 0 ? '#FFFFFF' : (p2 ? '#312E81' : '#334155');
      ctx.strokeStyle = p2 ? '#FF5C72' : '#00E5FF';
      ctx.lineWidth = 3.5;
      rr(ctx, -36, -38, 72, 76, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = p2 ? '#FF5C72' : '#00E5FF';
      ctx.beginPath(); ctx.arc(0, -2, 16 + (p2 ? Math.sin(time * 16) * 3 : 0), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(-24, -24, 14, 8); ctx.fillRect(10, -24, 14, 8);
      if (vulnerable) { ctx.strokeStyle = '#FACC15'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -48, 12, 0, Math.PI * 2); ctx.stroke(); }
    } else {
      /* Antler branches */
      ctx.strokeStyle = '#451A03';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-18, -24); ctx.lineTo(-42, -52); ctx.moveTo(-30, -38); ctx.lineTo(-24, -56);
      ctx.moveTo(18, -24); ctx.lineTo(42, -52); ctx.moveTo(30, -38); ctx.lineTo(24, -56);
      ctx.stroke();

      /* Boss body (mossy ancient guardian) */
      ctx.fillStyle = boss.hurtFlash > 0 ? '#FEF08A' : '#57534E';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 3.5;
      rr(ctx, -34, -34, 68, 70, 22); ctx.fill(); ctx.stroke();

      /* Moss cap */
      ctx.fillStyle = '#16A34A';
      rr(ctx, -36, -38, 72, 24, 12); ctx.fill(); ctx.stroke();

      /* Glowing golden crown crystal (extra bright when vulnerable) */
      const pulse = vulnerable ? 0.8 + Math.sin(time * 18) * 0.2 : 0.45;
      ctx.fillStyle = vulnerable ? '#FACC15' : '#38BDF8';
      ctx.globalAlpha = pulse;
      ctx.beginPath(); ctx.arc(0, -48, vulnerable ? 18 : 11, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = vulnerable ? '#FEF08A' : '#67E8F9';
      ctx.beginPath();
      ctx.moveTo(0, -60); ctx.lineTo(10, -46); ctx.lineTo(0, -34); ctx.lineTo(-10, -46);
      ctx.closePath(); ctx.fill();

      /* Eyes / runes */
      ctx.fillStyle = telegraph ? '#FF5C72' : (vulnerable ? '#FEF08A' : '#FACC15');
      ctx.beginPath(); ctx.arc(-12, -8, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(12, -8, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-20, -18); ctx.lineTo(-4, -12);
      ctx.moveTo(20, -18); ctx.lineTo(4, -12);
      ctx.stroke();
    }

    ctx.restore();
  }

  function createLuminaRenderer(W, H) {
    function render(ctx, sim, camX, time, transitionProgress) {
      const atmKey = sim.levelDef.atmosphere || 'dawn';
      const a = ATMOSPHERES[atmKey] || ATMOSPHERES.dawn;

      ctx.save();
      drawSkyAndParallax(ctx, W, H, camX, time, atmKey);

      ctx.save();
      ctx.translate(-Math.round(camX), 0);

      /* Tiles */
      drawTiles(ctx, sim, camX, W, time, a);

      /* Moving platforms */
      for (const mp of sim.movingPlatforms) {
        ctx.fillStyle = '#78350F';
        rr(ctx, mp.x, mp.y, mp.w, mp.h, 8); ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(mp.x + 6, mp.y + 4, mp.w - 12, 4);
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2;
        rr(ctx, mp.x, mp.y, mp.w, mp.h, 8); ctx.stroke();
      }

      /* Checkpoints (glowing lanterns) */
      for (const cp of sim.checkpoints) {
        ctx.fillStyle = '#44403C';
        ctx.fillRect(cp.x + 8, cp.y + 8, 4, cp.h - 8);
        if (cp.activated) {
          ctx.fillStyle = 'rgba(250,204,21,0.38)';
          ctx.beginPath(); ctx.arc(cp.x + 10, cp.y + 10, 18, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = cp.activated ? '#FDE047' : '#94A3B8';
        ctx.beginPath(); ctx.arc(cp.x + 10, cp.y + 10, 7, 0, Math.PI * 2); ctx.fill();
      }

      /* Exit portal arch */
      if (sim.exitBox) {
        const ex = sim.exitBox;
        const unlocked = !sim.boss || sim.boss.defeated;
        ctx.save();
        ctx.translate(ex.x + ex.w * 0.5, ex.y + ex.h);
        if (unlocked) {
          const g = ctx.createRadialGradient(0, -32, 6, 0, -32, 42);
          g.addColorStop(0, 'rgba(255,255,255,0.92)');
          g.addColorStop(0.5, 'rgba(42,212,232,0.52)');
          g.addColorStop(1, 'rgba(42,212,232,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, -32, 42, 0, Math.PI * 2); ctx.fill();
        }
        ctx.strokeStyle = unlocked ? '#F8FAFC' : '#64748B';
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-22, -34); ctx.arc(0, -34, 22, Math.PI, 0); ctx.lineTo(22, 0); ctx.stroke();
        ctx.fillStyle = unlocked ? '#FACC15' : '#475569';
        ctx.beginPath(); ctx.arc(0, -56, 6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      /* Collectible Gems (3 per level) */
      for (const gm of sim.gems) {
        if (gm.collected) continue;
        const gx = gm.x + gm.w * 0.5;
        const gy = gm.y + gm.h * 0.5 + Math.sin(gm.bob) * 4;
        const colors = ['#22D3EE', '#FACC15', '#F472B6'];
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.arc(gx, gy, 15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = colors[gm.id % 3];
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx, gy - 12); ctx.lineTo(gx + 9, gy); ctx.lineTo(gx, gy + 12); ctx.lineTo(gx - 9, gy);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      /* Hazards (fireballs & spinning saws) */
      for (const h of (sim.hazards || [])) {
        if (!h.active) continue;
        if (h.kind === 'fireball') {
          ctx.fillStyle = '#F97316';
          ctx.beginPath(); ctx.arc(h.curX, h.curY, 12, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath(); ctx.arc(h.curX, h.curY, 6, 0, Math.PI * 2); ctx.fill();
        } else if (h.kind === 'saw') {
          ctx.save();
          ctx.translate(h.curX, h.curY);
          ctx.rotate(time * 9);
          ctx.fillStyle = '#E2E8F0';
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 2;
          const r = h.r || 16;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
            ctx.lineTo(Math.cos(ang + 0.39) * (r * 0.65), Math.sin(ang + 0.39) * (r * 0.65));
          }
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#FF5C72';
          ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }

      /* Boss beams (telegraphed lightning / lasers) & projectiles */
      for (const bm of (sim.bossBeams || [])) {
        if (bm.state === 'telegraph') {
          ctx.fillStyle = bm.kind === 'laser' ? 'rgba(255,92,114,0.22)' : 'rgba(253,224,71,0.22)';
          ctx.fillRect(bm.x - bm.w * 0.5, 0, bm.w, 13 * TILE);
        } else {
          ctx.fillStyle = bm.kind === 'laser' ? 'rgba(255,92,114,0.88)' : 'rgba(254,240,138,0.92)';
          ctx.fillRect(bm.x - bm.w * 0.5, 0, bm.w, 13 * TILE);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(bm.x - bm.w * 0.16, 0, bm.w * 0.32, 13 * TILE);
        }
      }
      for (const pr of (sim.bossProjectiles || [])) {
        ctx.fillStyle = pr.kind === 'stalactite' ? '#C084FC' : (pr.kind === 'shockwave' ? '#FB923C' : (pr.kind === 'lavaRock' ? '#EA580C' : '#00E5FF'));
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        if (pr.kind === 'stalactite') {
          ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo(pr.x + pr.w, pr.y); ctx.lineTo(pr.x + pr.w * 0.5, pr.y + pr.h); ctx.closePath(); ctx.fill(); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(pr.x + pr.w * 0.5, pr.y + pr.h * 0.5, pr.w * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }

      /* Enemies & Boss */
      drawEnemies(ctx, sim.enemies, time);
      drawBoss(ctx, sim.boss, time);

      /* Players */
      for (const p of sim.players) drawPlayer(ctx, p);

      /* Secret zone curtains (fade when discovered) */
      for (const z of sim.secretZones) {
        ctx.save();
        ctx.globalAlpha = z.fade;
        ctx.fillStyle = '#15803D';
        rr(ctx, z.x, z.y, z.w, z.h, 12); ctx.fill();
        ctx.fillStyle = '#22C55E';
        for (let i = 0; i < z.wCols; i++) {
          ctx.beginPath(); ctx.arc(z.x + i * TILE + 16, z.y + 18, 18, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      /* Particles */
      for (const pt of sim.particles) {
        const alpha = Math.max(0, pt.life / pt.max);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        if (pt.shape === 'ring') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.ellipse(0, 0, pt.size, pt.size * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (pt.shape === 'leaf') {
          ctx.fillStyle = pt.color;
          ctx.beginPath(); ctx.ellipse(0, 0, pt.size * 1.3, pt.size * 0.6, 0, 0, Math.PI * 2); ctx.fill();
        } else if (pt.shape === 'star') {
          ctx.fillStyle = pt.color;
          ctx.fillRect(-pt.size * 0.5, -pt.size * 0.5, pt.size, pt.size);
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath(); ctx.arc(0, 0, pt.size * 0.55, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      /* Score popups */
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      for (const pop of sim.popups) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pop.life / pop.max);
        ctx.fillStyle = '#0F172A';
        ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      ctx.restore(); // end camera transform

      /* Cave lighting halo around players in World 2 */
      if (atmKey === 'crystals') {
        const px = sim.player.x + sim.player.w * 0.5 - Math.round(camX);
        const py = sim.player.y + sim.player.h * 0.5;
        const dark = sim.levelDef.darkness || 0.42;
        const halo = ctx.createRadialGradient(px, py, 36, px, py, 240);
        halo.addColorStop(0, 'rgba(9,6,29,0)');
        halo.addColorStop(1, 'rgba(9,6,29,' + dark + ')');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, W, H);
        if (sim.players.length > 1) {
          for (let i = 1; i < sim.players.length; i++) {
            const op = sim.players[i];
            const ox = op.x + op.w * 0.5 - Math.round(camX);
            const oy = op.y + op.h * 0.5;
            const pGlow = ctx.createRadialGradient(ox, oy, 10, ox, oy, 140);
            pGlow.addColorStop(0, 'rgba(134,239,172,0.22)');
            pGlow.addColorStop(1, 'rgba(134,239,172,0)');
            ctx.fillStyle = pGlow;
            ctx.fillRect(ox - 140, oy - 140, 280, 280);
          }
        }
      }

      /* Boss Health Bar when active */
      if (sim.boss && sim.boss.active && !sim.boss.defeated) {
        const bw = 340, bx = (W - bw) * 0.5, by = 48;
        ctx.fillStyle = 'rgba(7,11,24,0.82)';
        rr(ctx, bx - 10, by - 22, bw + 20, 40, 12); ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sim.boss.name, W * 0.5, by - 6);
        ctx.fillStyle = '#1E293B';
        rr(ctx, bx, by, bw, 12, 6); ctx.fill();
        const ratio = Math.max(0, sim.boss.hp / sim.boss.maxHp);
        ctx.fillStyle = sim.boss.state === 'vulnerable' ? '#FACC15' : '#FF5C72';
        rr(ctx, bx, by, bw * ratio, 12, 6); ctx.fill();
      }

      /* Iris transition between levels */
      if (transitionProgress != null && transitionProgress > 0 && transitionProgress < 1) {
        const r = (1 - transitionProgress) * Math.hypot(W, H) * 0.65;
        ctx.save();
        ctx.fillStyle = '#070B14';
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.arc(W * 0.5, H * 0.5, Math.max(1, r), 0, Math.PI * 2, true);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    return { render, drawCharacterPortrait };
  }

  LQ.createLuminaRenderer = createLuminaRenderer;
  LQ.drawCharacterPortrait = drawCharacterPortrait;
})();

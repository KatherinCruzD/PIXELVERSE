/* PIXELVERSE — PIXEL SOCCER 3D stadiums & field geometry module (UMD)
   Shared field dimensions for physics, AI, 3D rendering, and Fase 18B Online 1v1 / 2v2.
   4 distinct original stadiums: PIXEL ARENA, NEON STADIUM, TROPICAL FIELD & SKY DOME. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_SOCCER = root.PV_SOCCER || {};
    root.PV_SOCCER.stadiums = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /* Authoritative pitch dimensions (X: length, Z: width, Y: height)
     Home (team 0) defends X = -32 and attacks X = +32.
     Away (team 1) defends X = +32 and attacks X = -32. */
  const FIELD = Object.freeze({
    halfLength: 32,
    halfWidth: 20,
    goalWidth: 9.2,
    goalHalfWidth: 4.6,
    goalHeight: 3.4,
    goalDepth: 3.2,
    postRadius: 0.16,
    ballRadius: 0.42,
    penaltyDepth: 9.5,
    penaltyHalfWidth: 9.5,
    goalBoxDepth: 4.0,
    goalBoxHalfWidth: 5.5,
    centerRadius: 5.5,
    penaltySpotDist: 7.4
  });

  const STADIUMS = [
    {
      id: 'pixel_arena',
      name: 'PIXEL ARENA',
      subtitle: 'Estadio moderno con gradas iluminadas, reflectores y marcador electrónico.',
      theme: 'arena',
      grassA: '#1d7a3e',
      grassB: '#25914a',
      lineColor: '#f8fafc',
      outerColor: 0x1e293b,
      accent: 0x00e5ff,
      accent2: 0xfacc15,
      crowdColors: [0x38bdf8, 0xfacc15, 0xf43f5e, 0xf8fafc, 0x34d399],
      sky: {
        zenithColor: 0x0f2557,
        midColor: 0x1d4ed8,
        horizonColor: 0x93c5fd,
        groundGlow: 0x1e3a5f,
        sunColor: 0xfff7ed,
        fogColor: 0x3b6cb7,
        fogDensity: 0.0042,
        sunDir: [0.45, 0.55, -0.7]
      },
      ambientColor: 0xdbeafe,
      ambientIntensity: 1.0,
      sunIntensity: 1.3
    },
    {
      id: 'neon_stadium',
      name: 'NEON STADIUM',
      subtitle: 'Estadio futurista nocturno con arcos de neón y césped tech luminoso.',
      theme: 'neon',
      grassA: '#0b2239',
      grassB: '#102e4a',
      lineColor: '#00f5ff',
      outerColor: 0x070d1f,
      accent: 0x00e5ff,
      accent2: 0xff2bd6,
      crowdColors: [0x00e5ff, 0xff2bd6, 0xa855f7, 0x22d3ee, 0xf472b6],
      sky: {
        zenithColor: 0x030512,
        midColor: 0x140e38,
        horizonColor: 0x581c87,
        groundGlow: 0x00e5ff,
        sunColor: 0xf472b6,
        fogColor: 0x141338,
        fogDensity: 0.0058,
        sunDir: [-0.35, 0.25, -0.9]
      },
      ambientColor: 0x8b5cf6,
      ambientIntensity: 0.85,
      sunIntensity: 0.95
    },
    {
      id: 'tropical_field',
      name: 'TROPICAL FIELD',
      subtitle: 'Campo soleado rodeado de palmeras, vegetación y brisa costera.',
      theme: 'tropical',
      grassA: '#2ea043',
      grassB: '#38b54f',
      lineColor: '#ffffff',
      outerColor: 0xf4d08c,
      accent: 0xfacc15,
      accent2: 0x06b6d4,
      crowdColors: [0xfacc15, 0xf97316, 0x06b6d4, 0xfef3c7, 0xf43f5e],
      sky: {
        zenithColor: 0x0284c7,
        midColor: 0x38bdf8,
        horizonColor: 0xfef3c7,
        groundGlow: 0x0ea5e9,
        sunColor: 0xfffbeb,
        fogColor: 0x7dd3fc,
        fogDensity: 0.0032,
        sunDir: [0.55, 0.65, -0.52]
      },
      ambientColor: 0xfef9c3,
      ambientIntensity: 1.15,
      sunIntensity: 1.45
    },
    {
      id: 'sky_dome',
      name: 'SKY DOME',
      subtitle: 'Estadio elevado en las nubes con arquitectura futurista y cielo abierto.',
      theme: 'sky',
      grassA: '#1f8a70',
      grassB: '#28a384',
      lineColor: '#f0f9ff',
      outerColor: 0xcbd5e1,
      accent: 0x38bdf8,
      accent2: 0xfde047,
      crowdColors: [0x38bdf8, 0xfde047, 0xf8fafc, 0x67e8f9, 0xa7f3d0],
      sky: {
        zenithColor: 0x0369a1,
        midColor: 0x60a5fa,
        horizonColor: 0xe0f2fe,
        groundGlow: 0xffffff,
        sunColor: 0xffffff,
        fogColor: 0xbae6fd,
        fogDensity: 0.0031,
        sunDir: [0.3, 0.72, -0.62]
      },
      ambientColor: 0xf0f9ff,
      ambientIntensity: 1.2,
      sunIntensity: 1.38
    }
  ];

  function getStadium(id) {
    return STADIUMS.find(s => s.id === id) || STADIUMS[0];
  }

  function makeCanvas(w, h) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    return cv;
  }

  function finalizeTex(THREE, cv, isSRGB) {
    if (!cv || !THREE || !THREE.CanvasTexture) return null;
    const tex = new THREE.CanvasTexture(cv);
    if (isSRGB) {
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  /* Procedural field pitch texture with crisp regulation lines */
  function createGrassTexture(THREE, stadium, quality) {
    const low = quality && quality.tier === 'low';
    const W = low ? 512 : 1024;
    const H = low ? 320 : 640;
    const cv = makeCanvas(W, H);
    const ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!ctx) return null;

    const padX = W * 0.06;
    const padY = H * 0.08;
    const pW = W - padX * 2;
    const pH = H - padY * 2;
    const toX = fx => padX + ((fx + FIELD.halfLength) / (FIELD.halfLength * 2)) * pW;
    const toY = fz => padY + ((fz + FIELD.halfWidth) / (FIELD.halfWidth * 2)) * pH;
    const scaleX = pW / (FIELD.halfLength * 2);
    const scaleY = pH / (FIELD.halfWidth * 2);

    // Outer apron
    ctx.fillStyle = stadium.theme === 'neon' ? '#071525' : (stadium.theme === 'tropical' ? '#25853b' : '#186432');
    ctx.fillRect(0, 0, W, H);

    // Alternating grass mowing stripes
    const stripes = 12;
    const sw = pW / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? stadium.grassA : stadium.grassB;
      ctx.fillRect(padX + i * sw, padY, sw + 1, pH);
    }

    // Subtle organic grain or tech neon grid
    if (stadium.theme === 'neon') {
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.22)';
      ctx.lineWidth = Math.max(1, W * 0.002);
      const gx = 16, gz = 10;
      for (let i = 0; i <= gx; i++) {
        const x = padX + (i / gx) * pW;
        ctx.beginPath(); ctx.moveTo(x, padY); ctx.lineTo(x, padY + pH); ctx.stroke();
      }
      for (let j = 0; j <= gz; j++) {
        const y = padY + (j / gz) * pH;
        ctx.beginPath(); ctx.moveTo(padX, y); ctx.lineTo(padX + pW, y); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 43, 214, 0.16)';
      ctx.lineWidth = Math.max(2, W * 0.004);
      ctx.beginPath();
      ctx.arc(toX(0), toY(0), (FIELD.centerRadius + 1.4) * scaleX, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      for (let i = 0; i < (low ? 220 : 600); i++) {
        const rx = ((i * 73) % 997) / 997 * W;
        const ry = ((i * 191) % 991) / 991 * H;
        ctx.fillRect(rx, ry, 2, 2);
      }
    }

    // Field markings
    ctx.strokeStyle = stadium.lineColor;
    ctx.fillStyle = stadium.lineColor;
    ctx.lineWidth = Math.max(2.5, W * 0.0048);

    // Touchlines & goal lines
    ctx.strokeRect(padX, padY, pW, pH);

    // Halfway line
    ctx.beginPath();
    ctx.moveTo(toX(0), padY);
    ctx.lineTo(toX(0), padY + pH);
    ctx.stroke();

    // Center circle & spot
    ctx.beginPath();
    ctx.ellipse(toX(0), toY(0), FIELD.centerRadius * scaleX, FIELD.centerRadius * scaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(toX(0), toY(0), Math.max(3, W * 0.006), 0, Math.PI * 2);
    ctx.fill();

    // Both penalty areas, goal areas, penalty spots, and arcs
    [-1, 1].forEach(side => {
      const gx = side * FIELD.halfLength;
      const penX = side < 0 ? gx : gx - FIELD.penaltyDepth;
      ctx.strokeRect(toX(penX), toY(-FIELD.penaltyHalfWidth), FIELD.penaltyDepth * scaleX, FIELD.penaltyHalfWidth * 2 * scaleY);

      const boxX = side < 0 ? gx : gx - FIELD.goalBoxDepth;
      ctx.strokeRect(toX(boxX), toY(-FIELD.goalBoxHalfWidth), FIELD.goalBoxDepth * scaleX, FIELD.goalBoxHalfWidth * 2 * scaleY);

      const spotX = side * (FIELD.halfLength - FIELD.penaltySpotDist);
      ctx.beginPath();
      ctx.arc(toX(spotX), toY(0), Math.max(2.5, W * 0.0048), 0, Math.PI * 2);
      ctx.fill();

      // Penalty arc
      ctx.beginPath();
      const angStart = side < 0 ? -0.68 : Math.PI - 0.68;
      const angEnd = side < 0 ? 0.68 : Math.PI + 0.68;
      ctx.arc(toX(spotX), toY(0), 3.4 * scaleX, angStart, angEnd);
      ctx.stroke();
    });

    // Corner arcs
    const cr = 1.6 * scaleX;
    [[padX, padY, 0, Math.PI * 0.5],
     [padX + pW, padY, Math.PI * 0.5, Math.PI],
     [padX + pW, padY + pH, Math.PI, Math.PI * 1.5],
     [padX, padY + pH, Math.PI * 1.5, Math.PI * 2]].forEach(([cx, cy, a0, a1]) => {
      ctx.beginPath(); ctx.arc(cx, cy, cr, a0, a1); ctx.stroke();
    });

    // Subtle midfield emblem watermark
    ctx.save();
    ctx.globalAlpha = stadium.theme === 'neon' ? 0.24 : 0.12;
    ctx.strokeStyle = stadium.theme === 'neon' ? '#ff2bd6' : '#ffffff';
    ctx.lineWidth = Math.max(2, W * 0.004);
    ctx.beginPath();
    ctx.arc(toX(0), toY(0), (FIELD.centerRadius * 0.55) * scaleX, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    return finalizeTex(THREE, cv, true);
  }

  /* Procedural semi-transparent net texture */
  function createNetTexture(THREE, isNeon) {
    const cv = makeCanvas(128, 128);
    const ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!ctx) return null;
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = isNeon ? 'rgba(0, 229, 255, 0.85)' : 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 2.4;
    const step = 16;
    for (let i = 0; i <= 128; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
    }
    const tex = finalizeTex(THREE, cv, true);
    if (tex && THREE.RepeatWrapping != null) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      if (tex.repeat && tex.repeat.set) tex.repeat.set(3, 1.5);
    }
    return tex;
  }

  /* Build a detailed 3D soccer goal with cylindrical posts, crossbar, back supports, and mesh net */
  function buildGoal(THREE, side, stadium, metalPbr, netTex, quality) {
    const group = new THREE.Group();
    const xLine = side * FIELD.halfLength;
    const depth = FIELD.goalDepth;
    const hw = FIELD.goalHalfWidth;
    const h = FIELD.goalHeight;
    const r = FIELD.postRadius;
    const cast = !(quality && quality.perfMode);
    const isNeon = stadium.theme === 'neon';

    const postMat = new THREE.MeshStandardMaterial(Object.assign({
      color: isNeon ? 0x00e5ff : 0xf8fafc,
      emissive: isNeon ? 0x00e5ff : 0x000000,
      emissiveIntensity: isNeon ? 0.85 : 0,
      roughness: 0.25,
      metalness: 0.72
    }, metalPbr && !isNeon ? { roughnessMap: metalPbr.roughnessMap } : {}));

    const frameBackMat = new THREE.MeshStandardMaterial({
      color: isNeon ? 0xff2bd6 : 0xcbd5e1,
      emissive: isNeon ? 0xff2bd6 : 0x000000,
      emissiveIntensity: isNeon ? 0.45 : 0,
      roughness: 0.4,
      metalness: 0.65
    });

    const netMat = new THREE.MeshBasicMaterial({
      color: isNeon ? 0x67e8f9 : 0xffffff,
      map: netTex || null,
      transparent: true,
      opacity: isNeon ? 0.56 : 0.48,
      side: THREE.DoubleSide || 2,
      depthWrite: false
    });

    // Two vertical front posts
    [-hw, hw].forEach(zPos => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h + r, 10), postMat);
      post.position.set(xLine, (h + r) * 0.5, zPos);
      post.castShadow = cast;
      group.add(post);

      // Base stanchion going backward
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, depth, 8), frameBackMat);
      base.rotation.z = Math.PI / 2;
      base.position.set(xLine + side * (depth * 0.5), 0.1, zPos);
      group.add(base);

      // Rear vertical support
      const rear = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, h, 8), frameBackMat);
      rear.position.set(xLine + side * depth, h * 0.5, zPos);
      group.add(rear);

      // Top side depth bar
      const topSide = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, depth, 8), frameBackMat);
      topSide.rotation.z = Math.PI / 2;
      topSide.position.set(xLine + side * (depth * 0.5), h, zPos);
      group.add(topSide);
    });

    // Crossbar
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, FIELD.goalWidth + r * 2, 10), postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(xLine, h, 0);
    crossbar.castShadow = cast;
    group.add(crossbar);

    // Rear top & bottom bars
    const rearTop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, FIELD.goalWidth, 8), frameBackMat);
    rearTop.rotation.x = Math.PI / 2;
    rearTop.position.set(xLine + side * depth, h, 0);
    group.add(rearTop);

    const rearBot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, FIELD.goalWidth, 8), frameBackMat);
    rearBot.rotation.x = Math.PI / 2;
    rearBot.position.set(xLine + side * depth, 0.1, 0);
    group.add(rearBot);

    // Net panels group (subtle shake on goal)
    const netGroup = new THREE.Group();
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.goalWidth, h), netMat);
    backNet.position.set(xLine + side * depth, h * 0.5, 0);
    backNet.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    netGroup.add(backNet);

    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(depth, FIELD.goalWidth), netMat);
    topNet.position.set(xLine + side * (depth * 0.5), h, 0);
    topNet.rotation.x = Math.PI / 2;
    netGroup.add(topNet);

    [-1, 1].forEach(zSide => {
      const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(depth, h), netMat);
      sideNet.position.set(xLine + side * (depth * 0.5), h * 0.5, zSide * hw);
      netGroup.add(sideNet);
    });

    group.add(netGroup);
    return { group, netGroup };
  }

  /* Build animated crowd spectators along tiered stands */
  function buildStandWithCrowd(THREE, opts) {
    const { length, tiers, x, z, rotY, standMat, trimMat, crowdColors, low } = opts;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const spectators = [];
    const tierH = 1.15;
    const tierD = 1.65;
    const specGeo = new THREE.BoxGeometry(0.55, 0.9, 0.45);
    const headGeo = new THREE.SphereGeometry(0.24, 6, 5);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfcd5b5, roughness: 0.75 });
    const shirtMats = crowdColors.map(hex => new THREE.MeshStandardMaterial({
      color: hex, roughness: 0.65, metalness: 0.1
    }));

    for (let t = 0; t < tiers; t++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(length, tierH * (t + 1), tierD), standMat);
      step.position.set(0, tierH * (t + 1) * 0.5, t * tierD + tierD * 0.5);
      g.add(step);

      // Trim light strip on front edge of top/alternating tiers
      if (t === tiers - 1 || t === 0) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(length + 0.1, 0.14, 0.16), trimMat);
        trim.position.set(0, tierH * (t + 1) + 0.04, t * tierD + 0.08);
        g.add(trim);
      }

      // Populate spectators (adaptive count for PC vs mobile / perf-mode)
      const spacing = low ? 3.2 : 1.95;
      const count = Math.floor((length - 2.4) / spacing);
      for (let i = 0; i < count; i++) {
        // Leave realistic small aisles
        const hash = ((t * 31 + i * 17) % 13);
        if (hash === 0 || (low && hash % 2 === 0)) continue;
        const sx = -length * 0.5 + 1.4 + i * spacing + (t % 2) * 0.4;
        const sy = tierH * (t + 1) + 0.45;
        const sz = t * tierD + tierD * 0.55;
        const fan = new THREE.Group();
        fan.position.set(sx, sy, sz);
        const body = new THREE.Mesh(specGeo, shirtMats[(t * 5 + i * 3) % shirtMats.length]);
        fan.add(body);
        if (!low) {
          const hd = new THREE.Mesh(headGeo, headMat);
          hd.position.set(0, 0.62, 0);
          fan.add(hd);
        }
        g.add(fan);
        spectators.push({ obj: fan, baseY: sy, phase: (t * 1.7 + i * 0.9) % (Math.PI * 2) });
      }
    }

    return { group: g, spectators };
  }

  /* Build corner flag with waving pennant */
  function buildFlag(THREE, x, z, poleColor, flagColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6),
      new THREE.MeshStandardMaterial({ color: poleColor, roughness: 0.4, metalness: 0.5 })
    );
    pole.position.set(0, 1.1, 0);
    g.add(pole);

    const pennant = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.55, 0.05),
      new THREE.MeshStandardMaterial({
        color: flagColor, emissive: flagColor, emissiveIntensity: 0.25, roughness: 0.5, side: THREE.DoubleSide || 2
      })
    );
    pennant.position.set(0.48, 1.92, 0);
    g.add(pennant);
    return { group: g, pennant, baseX: 0.48, phase: (x * 0.2 + z * 0.3) };
  }

  /* Build a stylized 3D palm tree for Tropical Field */
  function buildPalmTree(THREE, x, z, height, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7, side: THREE.DoubleSide || 2 });
    const segs = 4;
    let curY = 0;
    let curX = 0;
    for (let i = 0; i < segs; i++) {
      const sh = height / segs;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.28 - i * 0.04, 0.36 - i * 0.04, sh + 0.2, 7), trunkMat);
      seg.position.set(curX + i * 0.14, curY + sh * 0.5, 0);
      seg.rotation.z = -0.09 - i * 0.04;
      g.add(seg);
      curY += sh;
      curX += 0.28 + i * 0.1;
    }
    const frondGeo = new THREE.BoxGeometry(3.4, 0.12, 0.78);
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.position.set(curX, curY, 0);
      pivot.rotation.y = ang;
      const leaf = new THREE.Mesh(frondGeo, leafMat);
      leaf.position.set(1.65, -0.15, 0);
      leaf.rotation.z = -0.35;
      pivot.add(leaf);
      g.add(pivot);
    }
    return g;
  }

  /* Build full 3D stadium environment reusing pbr-kit textures */
  function buildStadiumScene(THREE, stadiumDef, pbrSets, quality) {
    const st = typeof stadiumDef === 'string' ? getStadium(stadiumDef) : (stadiumDef || STADIUMS[0]);
    const low = !!(quality && quality.tier === 'low');
    const cast = !(quality && quality.perfMode);
    const group = new THREE.Group();
    const spectators = [];
    const flags = [];
    const pulseMats = [];
    const goalNets = [];

    const stonePbr = pbrSets && pbrSets.stone;
    const metalPbr = pbrSets && pbrSets.metal;
    const neonPbr = pbrSets && pbrSets.neon;

    // 1. Main field pitch surface with regulation lines
    const pitchW = FIELD.halfLength * 2 + 8.6;
    const pitchD = FIELD.halfWidth * 2 + 7.2;
    const grassTex = createGrassTexture(THREE, st, quality);
    const pitchMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: grassTex || null,
      roughness: st.theme === 'neon' ? 0.5 : 0.86,
      metalness: st.theme === 'neon' ? 0.25 : 0.04
    });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(pitchW, pitchD), pitchMat);
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, 0);
    pitch.receiveShadow = !(quality && quality.perfMode);
    group.add(pitch);

    // 2. Surrounding ground / platform per stadium biome
    if (st.theme === 'sky') {
      const deckMat = new THREE.MeshStandardMaterial(Object.assign({
        color: 0xe2e8f0, roughness: 0.38, metalness: 0.45
      }, metalPbr ? { map: metalPbr.map } : {}));
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(58, 46, 5.2, 24), deckMat);
      deck.position.set(0, -2.75, 0);
      deck.scale.set(1.08, 1, 0.84);
      group.add(deck);
      const glowRing = new THREE.Mesh(
        new THREE.TorusGeometry(54, 0.65, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.set(0, -0.4, 0);
      glowRing.scale.set(1.08, 0.84, 1);
      group.add(glowRing);
    } else if (st.theme === 'tropical') {
      // Sandy beach island
      const sand = new THREE.Mesh(
        new THREE.PlaneGeometry(156, 130),
        new THREE.MeshStandardMaterial({ color: 0xf4d08c, roughness: 0.95 })
      );
      sand.rotation.x = -Math.PI / 2;
      sand.position.set(0, -0.18, 0);
      group.add(sand);
      // Turquoise ocean ring
      const ocean = new THREE.Mesh(
        new THREE.PlaneGeometry(420, 420),
        new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0284c7, emissiveIntensity: 0.2, roughness: 0.22, metalness: 0.12 })
      );
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(0, -0.75, 0);
      group.add(ocean);
    } else {
      const outer = new THREE.Mesh(
        new THREE.PlaneGeometry(320, 320),
        new THREE.MeshStandardMaterial(Object.assign({
          color: st.outerColor, roughness: st.theme === 'neon' ? 0.52 : 0.9
        }, stonePbr && st.theme !== 'neon' ? { map: stonePbr.map } : {}))
      );
      outer.rotation.x = -Math.PI / 2;
      outer.position.set(0, -0.15, 0);
      group.add(outer);
    }

    // 3. Detailed goals on both ends
    const netTex = createNetTexture(THREE, st.theme === 'neon');
    const goalHome = buildGoal(THREE, -1, st, metalPbr, netTex, quality);
    const goalAway = buildGoal(THREE, 1, st, metalPbr, netTex, quality);
    group.add(goalHome.group);
    group.add(goalAway.group);
    goalNets.push(goalHome.netGroup, goalAway.netGroup);

    // 4. Perimeter LED advertising boards
    const boardMat = new THREE.MeshStandardMaterial(Object.assign({
      color: st.theme === 'tropical' ? 0x0284c7 : 0x0f172a,
      emissive: st.accent,
      emissiveIntensity: st.theme === 'neon' ? 0.9 : 0.42,
      roughness: 0.35
    }, neonPbr && neonPbr.emissiveMap && st.theme === 'neon' ? { emissiveMap: neonPbr.emissiveMap } : {}));
    pulseMats.push(boardMat);

    [-1, 1].forEach(zSide => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(FIELD.halfLength * 2 + 8.6, 1.1, 0.35), boardMat);
      b.position.set(0, 0.55, zSide * (FIELD.halfWidth + 4.0));
      group.add(b);
    });
    [-1, 1].forEach(xSide => {
      const sideLen = FIELD.halfWidth - FIELD.goalHalfWidth + 1.8;
      [-1, 1].forEach(zSide => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, sideLen), boardMat);
        b.position.set(xSide * (FIELD.halfLength + 4.6), 0.55, zSide * (FIELD.goalHalfWidth + sideLen * 0.5 + 1.2));
        group.add(b);
      });
    });

    // 5. Corner flags
    const flagColA = st.accent;
    const flagColB = st.accent2;
    [[-FIELD.halfLength, -FIELD.halfWidth, flagColA],
     [-FIELD.halfLength, FIELD.halfWidth, flagColB],
     [FIELD.halfLength, -FIELD.halfWidth, flagColB],
     [FIELD.halfLength, FIELD.halfWidth, flagColA]].forEach(([fx, fz, col]) => {
      const fl = buildFlag(THREE, fx, fz, st.theme === 'neon' ? 0x38bdf8 : 0xf8fafc, col);
      group.add(fl.group);
      flags.push(fl);
    });

    // 6. Stands & animated crowd on all 4 sides
    const standMat = new THREE.MeshStandardMaterial(Object.assign({
      color: st.theme === 'tropical' ? 0x9a6b3e : (st.theme === 'sky' ? 0xf1f5f9 : (st.theme === 'neon' ? 0x111827 : 0x334155)),
      roughness: st.theme === 'sky' ? 0.35 : 0.78,
      metalness: st.theme === 'neon' ? 0.55 : 0.12
    }, stonePbr && st.theme === 'arena' ? { map: stonePbr.map } : {}));
    const trimMat = new THREE.MeshStandardMaterial({
      color: st.accent,
      emissive: st.accent,
      emissiveIntensity: st.theme === 'neon' ? 1.15 : 0.5,
      roughness: 0.25
    });
    pulseMats.push(trimMat);

    const tiersSide = st.theme === 'tropical' ? 2 : (low ? 3 : 4);
    const tiersEnd = st.theme === 'tropical' ? 2 : 3;
    const sNorth = buildStandWithCrowd(THREE, { length: 68, tiers: tiersSide, x: 0, z: -(FIELD.halfWidth + 5.6), rotY: Math.PI, standMat, trimMat, crowdColors: st.crowdColors, low });
    const sSouth = buildStandWithCrowd(THREE, { length: 68, tiers: tiersSide, x: 0, z: (FIELD.halfWidth + 5.6), rotY: 0, standMat, trimMat, crowdColors: st.crowdColors, low });
    const sWest = buildStandWithCrowd(THREE, { length: 42, tiers: tiersEnd, x: -(FIELD.halfLength + 6.2), z: 0, rotY: -Math.PI / 2, standMat, trimMat, crowdColors: st.crowdColors, low });
    const sEast = buildStandWithCrowd(THREE, { length: 42, tiers: tiersEnd, x: (FIELD.halfLength + 6.2), z: 0, rotY: Math.PI / 2, standMat, trimMat, crowdColors: st.crowdColors, low });
    [sNorth, sSouth, sWest, sEast].forEach(s => {
      group.add(s.group);
      spectators.push(...s.spectators);
    });

    // 7. Distinct architectural landmarks per stadium
    if (st.theme === 'arena') {
      // 4 Modern floodlight towers
      const towerMat = new THREE.MeshStandardMaterial(Object.assign({ color: 0x94a3b8, roughness: 0.35, metalness: 0.72 }, metalPbr ? { map: metalPbr.map } : {}));
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
      [[-39, -28], [39, -28], [-39, 28], [39, 28]].forEach(([tx, tz]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 21, 8), towerMat);
        pole.position.set(tx, 10.5, tz);
        pole.castShadow = cast;
        group.add(pole);
        const head = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 1.4), towerMat);
        head.position.set(tx, 21, tz);
        head.lookAt(0, 0, 0);
        group.add(head);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.6, 0.25), bulbMat);
        lamp.position.set(tx, 21, tz);
        lamp.lookAt(0, 0, 0);
        group.add(lamp);
      });
      // Elevated electronic scoreboard on the far side (north)
      const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(18, 5.2, 1.1), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.65 }));
      boardFrame.position.set(0, 12.2, -(FIELD.halfWidth + 11.8));
      group.add(boardFrame);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(16.6, 3.8, 0.3), trimMat);
      screen.position.set(0, 12.2, -(FIELD.halfWidth + 11.2));
      group.add(screen);
      [-6.5, 6.5].forEach(ox => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10, 1.1), towerMat);
        leg.position.set(ox, 5.0, -(FIELD.halfWidth + 11.8));
        group.add(leg);
      });
    } else if (st.theme === 'neon') {
      // Glowing futuristic overhead arches spanning the pitch
      const archCols = [0x00e5ff, 0xff2bd6, 0xa855f7];
      [-24, 0, 24].forEach((ax, idx) => {
        const mat = new THREE.MeshBasicMaterial({ color: archCols[idx % archCols.length] });
        pulseMats.push(mat);
        const arch = new THREE.Mesh(new THREE.TorusGeometry(27.5, 0.62, 8, 32, Math.PI), mat);
        arch.position.set(ax, 0.5, 0);
        arch.rotation.y = Math.PI / 2;
        group.add(arch);
      });
      // Corner cyber pylons
      [[-39, -27], [39, -27], [-39, 27], [39, 27]].forEach(([tx, tz], i) => {
        const pylon = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 24, 2.4),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.28, metalness: 0.8 })
        );
        pylon.position.set(tx, 12, tz);
        group.add(pylon);
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(2.65, 22, 0.45),
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x00e5ff : 0xff2bd6 })
        );
        strip.position.set(tx, 12, tz);
        group.add(strip);
      });
    } else if (st.theme === 'tropical') {
      // Coastal palm trees ringing the sunny field + tropical bushes
      const palms = [
        [-42, -29, 11.5, 0.4], [-22, -33, 12.8, 1.2], [22, -33, 11.2, 2.5], [42, -29, 13.0, 3.1],
        [-44, 0, 12.0, 0.8], [44, 0, 11.8, 2.1], [-42, 29, 10.6, 1.6], [42, 29, 12.2, 4.2]
      ];
      palms.forEach(([px, pz, ph, pr]) => group.add(buildPalmTree(THREE, px, pz, ph, pr)));
      const bushMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.88 });
      const count = low ? 10 : 18;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const b = new THREE.Mesh(new THREE.SphereGeometry(1.7 + (i % 2) * 0.6, 8, 6), bushMat);
        b.scale.set(1.3, 0.75, 1.1);
        b.position.set(Math.cos(ang) * 47, 0.6, Math.sin(ang) * 34);
        group.add(b);
      }
      // Sunny beach umbrellas near stands
      const umbColors = [0xf43f5e, 0xfacc15, 0x06b6d4, 0xf97316];
      [[-32, -32], [0, -34], [32, -32]].forEach(([ux, uz], idx) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.2, 6), new THREE.MeshStandardMaterial({ color: 0xfef3c7 }));
        pole.position.set(ux, 2.1, uz);
        group.add(pole);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.2, 8), new THREE.MeshStandardMaterial({ color: umbColors[idx % umbColors.length], roughness: 0.6 }));
        cap.position.set(ux, 4.4, uz);
        group.add(cap);
      });
    } else if (st.theme === 'sky') {
      // Futuristic sky dome ribs arching overhead + drifting clouds underneath
      const ribMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.55 });
      const glassMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.22, side: THREE.DoubleSide || 2 });
      [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4].forEach(ry => {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(45, 0.85, 8, 36, Math.PI), ribMat);
        rib.position.set(0, 0, 0);
        rib.rotation.y = ry;
        rib.scale.set(1.0, 0.62, 1.0);
        group.add(rib);
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(20, 0.55, 8, 36), glassMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, 27.5, 0);
      group.add(halo);
      const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
      const clouds = low ? 12 : 20;
      for (let i = 0; i < clouds; i++) {
        const ang = (i / clouds) * Math.PI * 2;
        const rad = 52 + (i % 3) * 14;
        const cl = new THREE.Mesh(new THREE.SphereGeometry(5.5 + (i % 3) * 2.2, 8, 6), cloudMat);
        cl.scale.set(1.9, 0.68, 1.4);
        cl.position.set(Math.cos(ang) * rad, -7 - (i % 4) * 3.5, Math.sin(ang) * rad * 0.82);
        group.add(cl);
      }
    }

    return {
      stadium: st,
      group,
      spectators,
      flags,
      pulseMats,
      goalNets
    };
  }

  /* Update animated crowd, waving flags, pulsing stadium lights, and goal net shake */
  function updateStadiumAnim(built, time, goalCelebrationTimer) {
    if (!built) return;
    const t = Number(time) || 0;
    const celebrating = (Number(goalCelebrationTimer) || 0) > 0;
    const jumpAmp = celebrating ? 0.52 : 0.08;
    const jumpFreq = celebrating ? 10.5 : 2.6;

    const specs = built.spectators;
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const wave = Math.sin(t * jumpFreq + s.phase);
      s.obj.position.y = s.baseY + Math.max(0, wave) * jumpAmp;
    }

    const fls = built.flags;
    for (let i = 0; i < fls.length; i++) {
      const f = fls[i];
      f.pennant.rotation.y = Math.sin(t * 4.2 + f.phase) * 0.34;
    }

    if (built.pulseMats && built.stadium && built.stadium.theme === 'neon') {
      const glow = 0.72 + Math.sin(t * 3.4) * 0.25 + (celebrating ? 0.65 : 0);
      for (let i = 0; i < built.pulseMats.length; i++) {
        if ('emissiveIntensity' in built.pulseMats[i]) built.pulseMats[i].emissiveIntensity = glow;
      }
    }

    if (built.goalNets) {
      const netShake = celebrating ? Math.sin(t * 28) * 0.14 : 0;
      for (let i = 0; i < built.goalNets.length; i++) {
        built.goalNets[i].position.x = netShake * (i === 0 ? -1 : 1);
      }
    }
  }

  return {
    FIELD,
    STADIUMS,
    getStadium,
    createGrassTexture,
    buildStadiumScene,
    updateStadiumAnim
  };
});

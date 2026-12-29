/* PIXELVERSE — PIXEL SOCCER 3D articulated characters, teams, customization & ball builder (UMD)
   Free player customization persisted in localStorage; ready for Fase 18B Online avatars. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_SOCCER = root.PV_SOCCER || {};
    root.PV_SOCCER.characters = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const CUSTOM_KEY = 'pixelverse_soccer_custom_v1';

  const TEAMS = [
    { id: 'pixel_fc', name: 'PIXEL FC', short: 'PXL', primary: 0x00e5ff, secondary: 0x0f172a, gk: 0xfacc15, emblem: 'bolt' },
    { id: 'neon_united', name: 'NEON UNITED', short: 'NEO', primary: 0xff2bd6, secondary: 0x1e1b4b, gk: 0x22c55e, emblem: 'star' },
    { id: 'solar_city', name: 'SOLAR CITY', short: 'SOL', primary: 0xfacc15, secondary: 0x1e293b, gk: 0x38bdf8, emblem: 'crown' },
    { id: 'emerald_sc', name: 'EMERALD SC', short: 'EMR', primary: 0x22c55e, secondary: 0xf8fafc, gk: 0xf97316, emblem: 'shield' },
    { id: 'crimson_rovers', name: 'CRIMSON ROVERS', short: 'CRM', primary: 0xef4444, secondary: 0xffffff, gk: 0xa855f7, emblem: 'flame' },
    { id: 'sky_athletic', name: 'SKY ATHLETIC', short: 'SKY', primary: 0x38bdf8, secondary: 0xffffff, gk: 0xf43f5e, emblem: 'bolt' },
    { id: 'violet_nova', name: 'VIOLET NOVA', short: 'VLT', primary: 0x8b5cf6, secondary: 0xfde047, gk: 0x06b6d4, emblem: 'star' },
    { id: 'coral_tigers', name: 'CORAL TIGERS', short: 'CRL', primary: 0xff6b5b, secondary: 0x0f172a, gk: 0x34d399, emblem: 'shield' }
  ];

  const CUSTOM_OPTIONS = {
    primaries: [
      { id: 'cyan', label: 'Cian', hex: 0x00e5ff },
      { id: 'red', label: 'Rojo', hex: 0xef4444 },
      { id: 'gold', label: 'Oro', hex: 0xfacc15 },
      { id: 'green', label: 'Verde', hex: 0x22c55e },
      { id: 'pink', label: 'Magenta', hex: 0xff2bd6 },
      { id: 'violet', label: 'Violeta', hex: 0x8b5cf6 },
      { id: 'orange', label: 'Naranja', hex: 0xf97316 },
      { id: 'white', label: 'Blanco', hex: 0xf8fafc }
    ],
    secondaries: [
      { id: 'navy', label: 'Noche', hex: 0x0f172a },
      { id: 'white', label: 'Blanco', hex: 0xf8fafc },
      { id: 'gold', label: 'Oro', hex: 0xfacc15 },
      { id: 'cyan', label: 'Cian', hex: 0x38bdf8 },
      { id: 'pink', label: 'Rosa', hex: 0xff5e9c },
      { id: 'emerald', label: 'Esmeralda', hex: 0x10b981 }
    ],
    emblems: [
      { id: 'bolt', label: '⚡ Rayo' },
      { id: 'star', label: '★ Estrella' },
      { id: 'crown', label: '♛ Corona' },
      { id: 'shield', label: '◆ Escudo' },
      { id: 'flame', label: '▲ Llama' }
    ],
    accessories: [
      { id: 'none', label: 'Ninguno' },
      { id: 'headband', label: 'Cinta' },
      { id: 'visor', label: 'Visor' },
      { id: 'cap', label: 'Gorra' },
      { id: 'crown', label: 'Corona' }
    ],
    hairs: [
      { id: 'dark', label: 'Oscuro', hex: 0x1e293b },
      { id: 'brown', label: 'Castaño', hex: 0x78350f },
      { id: 'blonde', label: 'Rubio', hex: 0xfacc15 },
      { id: 'cyan', label: 'Neón Cian', hex: 0x00e5ff },
      { id: 'pink', label: 'Neón Rosa', hex: 0xff2bd6 }
    ],
    boots: [
      { id: 'neon', label: 'Cian Pro', hex: 0x00e5ff },
      { id: 'gold', label: 'Bota Oro', hex: 0xfacc15 },
      { id: 'crimson', label: 'Fuego', hex: 0xef4444 },
      { id: 'classic', label: 'Clásica', hex: 0x0f172a },
      { id: 'lime', label: 'Voltio', hex: 0x84cc16 }
    ]
  };

  function getTeam(id) {
    return TEAMS.find(t => t.id === id) || TEAMS[0];
  }

  function defaultCustom() {
    return {
      primary: 'cyan',
      secondary: 'navy',
      number: 10,
      emblem: 'bolt',
      accessory: 'headband',
      hair: 'dark',
      boots: 'neon'
    };
  }

  function loadCustom() {
    try {
      const raw = typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem(CUSTOM_KEY);
      if (!raw) return defaultCustom();
      const parsed = JSON.parse(raw);
      const out = Object.assign(defaultCustom(), parsed && typeof parsed === 'object' ? parsed : {});
      out.number = Math.max(1, Math.min(99, Math.floor(Number(out.number) || 10)));
      return out;
    } catch (_) {
      return defaultCustom();
    }
  }

  function saveCustom(custom) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      const safe = Object.assign(defaultCustom(), custom || {});
      safe.number = Math.max(1, Math.min(99, Math.floor(Number(safe.number) || 10)));
      window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(safe));
      return true;
    } catch (_) {
      return false;
    }
  }

  function lookupHex(list, id, fallback) {
    const found = list.find(x => x.id === id);
    return found ? found.hex : fallback;
  }

  function hexStr(n) {
    return '#' + (Number(n) & 0xffffff).toString(16).padStart(6, '0');
  }

  function makeCanvas(w, h) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    return cv;
  }

  /* Create jersey canvas texture with vertical stripe, chest emblem & jersey number */
  function createJerseyTexture(THREE, primaryHex, secondaryHex, number, emblem) {
    const cv = makeCanvas(256, 128);
    const ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!ctx) return null;

    ctx.fillStyle = hexStr(primaryHex);
    ctx.fillRect(0, 0, 256, 128);

    // Secondary accent sash / side bands
    ctx.fillStyle = hexStr(secondaryHex);
    ctx.fillRect(0, 0, 256, 18);
    ctx.fillRect(0, 110, 256, 18);
    ctx.fillRect(54, 0, 20, 128);
    ctx.fillRect(182, 0, 20, 128);

    // Choose contrasting ink color for dorsal
    const r = (primaryHex >> 16) & 255;
    const g = (primaryHex >> 8) & 255;
    const b = primaryHex & 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const ink = lum > 155 ? '#0f172a' : '#ffffff';

    // Back number (on both faces for high readability in dynamic camera)
    const numTxt = String(Math.max(1, Math.min(99, Math.floor(Number(number) || 10))));
    ctx.fillStyle = ink;
    ctx.font = '900 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numTxt, 128, 68);

    // Subtle chest emblem badge
    const symMap = { bolt: '⚡', star: '★', crown: '♛', shield: '◆', flame: '▲' };
    ctx.fillStyle = hexStr(secondaryHex);
    ctx.beginPath();
    ctx.arc(30, 56, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(symMap[emblem] || '★', 30, 57);

    const tex = THREE.CanvasTexture ? new THREE.CanvasTexture(cv) : null;
    if (tex) {
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      tex.needsUpdate = true;
    }
    return tex;
  }

  /* Detailed articulated 3D soccer player mesh */
  function buildPlayerMesh(THREE, opts, quality) {
    const o = opts || {};
    const cust = o.custom || null;
    const isGK = o.role === 'gk';
    const team = o.team || TEAMS[0];
    const primaryHex = isGK
      ? (team.gk || 0xfacc15)
      : (cust ? lookupHex(CUSTOM_OPTIONS.primaries, cust.primary, team.primary) : team.primary);
    const secondaryHex = cust ? lookupHex(CUSTOM_OPTIONS.secondaries, cust.secondary, team.secondary) : team.secondary;
    const hairHex = cust ? lookupHex(CUSTOM_OPTIONS.hairs, cust.hair, 0x1e293b) : (o.hairHex || 0x1e293b);
    const bootHex = cust ? lookupHex(CUSTOM_OPTIONS.boots, cust.boots, 0x00e5ff) : (isGK ? 0xf8fafc : team.primary);
    const skinHex = o.skinHex || 0xf1c27d;
    const number = o.number != null ? o.number : (cust ? cust.number : 10);
    const emblem = cust ? cust.emblem : (team.emblem || 'star');
    const accessory = cust ? cust.accessory : (isGK ? 'cap' : 'none');
    const cast = !(quality && quality.perfMode);

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const jerseyTex = createJerseyTexture(THREE, primaryHex, secondaryHex, number, emblem);
    const jerseyMat = new THREE.MeshStandardMaterial({
      color: jerseyTex ? 0xffffff : primaryHex,
      map: jerseyTex || null,
      roughness: 0.62,
      metalness: 0.08
    });
    const shortsMat = new THREE.MeshStandardMaterial({ color: secondaryHex, roughness: 0.68, metalness: 0.05 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.72, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.8 });
    const bootMat = new THREE.MeshStandardMaterial({ color: bootHex, roughness: 0.35, metalness: 0.35 });
    const sockMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.72 });

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 0.44), jerseyMat);
    torso.position.set(0, 1.24, 0);
    torso.castShadow = cast;
    bodyGroup.add(torso);

    // Shorts
    const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.36, 0.42), shortsMat);
    shorts.position.set(0, 0.72, 0);
    shorts.castShadow = cast;
    bodyGroup.add(shorts);

    // Head group with face (eyes + smile) & hair + accessory
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.98, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), skinMat);
    head.castShadow = cast;
    headGroup.add(head);

    // Eyes facing +X (our forward direction in physics when yaw=0 is +X)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    [-0.1, 0.1].forEach(ez => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 6, 5), eyeMat);
      eye.position.set(0.28, 0.04, ez);
      headGroup.add(eye);
    });
    const smile = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.15), eyeMat);
    smile.position.set(0.29, -0.1, 0);
    headGroup.add(smile);

    // Hair cap
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hair.position.set(-0.02, 0.05, 0);
    headGroup.add(hair);

    // Optional free accessory
    const accMat = new THREE.MeshStandardMaterial({
      color: secondaryHex === 0x0f172a ? 0xfacc15 : secondaryHex,
      emissive: accessory === 'visor' ? 0x00e5ff : 0x000000,
      emissiveIntensity: accessory === 'visor' ? 0.6 : 0,
      roughness: 0.3,
      metalness: 0.45
    });
    if (accessory === 'headband') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.055, 6, 16), accMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.12, 0);
      headGroup.add(band);
    } else if (accessory === 'visor') {
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.48), accMat);
      visor.position.set(0.28, 0.05, 0);
      headGroup.add(visor);
    } else if (accessory === 'cap') {
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.16, 10), accMat);
      capTop.position.set(0, 0.24, 0);
      headGroup.add(capTop);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.42), accMat);
      brim.position.set(0.28, 0.19, 0);
      headGroup.add(brim);
    } else if (accessory === 'crown') {
      const crn = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.22, 6), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.35, metalness: 0.85, roughness: 0.2 }));
      crn.position.set(0, 0.38, 0);
      headGroup.add(crn);
    }
    bodyGroup.add(headGroup);

    // Articulated arms
    const armGeo = new THREE.BoxGeometry(0.22, 0.62, 0.22);
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0, 1.56, -0.5);
    const la = new THREE.Mesh(armGeo, skinMat);
    la.position.set(0, -0.26, 0);
    const lSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 0.25), jerseyMat);
    lSleeve.position.set(0, -0.06, 0);
    leftArmPivot.add(la); leftArmPivot.add(lSleeve);
    bodyGroup.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0, 1.56, 0.5);
    const ra = new THREE.Mesh(armGeo, skinMat);
    ra.position.set(0, -0.26, 0);
    const rSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 0.25), jerseyMat);
    rSleeve.position.set(0, -0.06, 0);
    rightArmPivot.add(ra); rightArmPivot.add(rSleeve);
    bodyGroup.add(rightArmPivot);

    // Goalkeeper gloves accent
    if (isGK) {
      const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
      [leftArmPivot, rightArmPivot].forEach(pv => {
        const gl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), gloveMat);
        gl.position.set(0, -0.58, 0);
        pv.add(gl);
      });
    }

    // Articulated legs + socks + boots
    const legGeo = new THREE.BoxGeometry(0.24, 0.5, 0.24);
    const bootGeo = new THREE.BoxGeometry(0.42, 0.16, 0.26);
    const makeLeg = zOff => {
      const pv = new THREE.Group();
      pv.position.set(0, 0.58, zOff);
      const leg = new THREE.Mesh(legGeo, sockMat);
      leg.position.set(0, -0.25, 0);
      leg.castShadow = cast;
      const boot = new THREE.Mesh(bootGeo, bootMat);
      boot.position.set(0.08, -0.5, 0);
      boot.castShadow = cast;
      pv.add(leg); pv.add(boot);
      return pv;
    };
    const leftLegPivot = makeLeg(-0.2);
    const rightLegPivot = makeLeg(0.2);
    bodyGroup.add(leftLegPivot);
    bodyGroup.add(rightLegPivot);

    // Ground contact shadow disc
    const shadowDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.68, 0.04, 14),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.34 })
    );
    shadowDisc.position.set(0, 0.03, 0);
    root.add(shadowDisc);

    // Active controlled player highlight ring
    const indicatorRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.09, 6, 20),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.92 })
    );
    indicatorRing.rotation.x = Math.PI / 2;
    indicatorRing.position.set(0, 0.07, 0);
    indicatorRing.visible = false;
    root.add(indicatorRing);

    return {
      root,
      bodyGroup,
      headGroup,
      leftArmPivot,
      rightArmPivot,
      leftLegPivot,
      rightLegPivot,
      shadowDisc,
      indicatorRing
    };
  }

  /* Animate character rig based on live physics state */
  function animatePlayerMesh(pm, pState, time) {
    if (!pm || !pState) return;
    const t = Number(time) || 0;
    const spd = Math.hypot(pState.vx || 0, pState.vz || 0);
    const speedRatio = Math.min(1.2, spd / 11.5);

    pm.root.position.set(pState.x, 0, pState.z);
    pm.root.rotation.y = -pState.facing; // Three.js +Y rot maps +X toward -Z
    pm.indicatorRing.visible = !!pState.isControlled;
    if (pState.isControlled) {
      const s = 1 + Math.sin(t * 7.5) * 0.08;
      pm.indicatorRing.scale.set(s, s, 1);
    }

    // Shadow scales softly with jump height
    const airScale = Math.max(0.45, 1 - (pState.y || 0) * 0.18);
    pm.shadowDisc.scale.set(airScale, 1, airScale);

    // Default neutral pose
    pm.bodyGroup.position.y = pState.y || 0;
    pm.bodyGroup.rotation.z = 0;
    pm.bodyGroup.rotation.x = 0;

    if (pState.celebrateTimer > 0) {
      // Goal celebration jump + raised arms
      pm.bodyGroup.position.y = Math.abs(Math.sin(t * 9.5)) * 0.72;
      pm.leftArmPivot.rotation.z = 2.5 + Math.sin(t * 14) * 0.25;
      pm.rightArmPivot.rotation.z = -2.5 - Math.sin(t * 14) * 0.25;
      pm.leftLegPivot.rotation.z = Math.sin(t * 12) * 0.3;
      pm.rightLegPivot.rotation.z = -Math.sin(t * 12) * 0.3;
      return;
    }

    if (pState.tackleTimer > 0) {
      // Sliding defensive tackle
      pm.bodyGroup.position.y = 0.24;
      pm.bodyGroup.rotation.z = 1.15;
      pm.rightLegPivot.rotation.z = -0.35;
      pm.leftLegPivot.rotation.z = 0.35;
      pm.leftArmPivot.rotation.z = -0.8;
      pm.rightArmPivot.rotation.z = 0.6;
      return;
    }

    if ((pState.y || 0) > 0.12) {
      // Mid-air jump / header pose
      pm.leftArmPivot.rotation.z = -0.9;
      pm.rightArmPivot.rotation.z = 0.9;
      pm.leftLegPivot.rotation.z = 0.45;
      pm.rightLegPivot.rotation.z = -0.45;
      return;
    }

    // Running cycle proportional to speed
    const stride = spd > 0.4 ? Math.sin(t * (7 + speedRatio * 7.5)) * 0.78 * speedRatio : 0;
    pm.leftLegPivot.rotation.z = stride;
    pm.rightLegPivot.rotation.z = -stride;
    pm.leftArmPivot.rotation.z = -stride * 0.65;
    pm.rightArmPivot.rotation.z = stride * 0.65;
    pm.bodyGroup.rotation.z = spd > 0.6 ? -0.14 * speedRatio : 0;

    // Kick swing animation overlay
    if (pState.kickAnimTimer > 0) {
      pm.rightLegPivot.rotation.z = 1.15;
      pm.leftArmPivot.rotation.z = 0.65;
    }
  }

  /* Detailed 3D soccer ball texture (classic pentagons or futuristic neon core) */
  function createBallTexture(THREE, stadiumTheme) {
    const cv = makeCanvas(256, 128);
    const ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!ctx) return null;

    const isNeon = stadiumTheme === 'neon';
    ctx.fillStyle = isNeon ? '#0f172a' : '#f8fafc';
    ctx.fillRect(0, 0, 256, 128);

    const patches = [
      [32, 32], [96, 32], [160, 32], [224, 32],
      [64, 64], [128, 64], [192, 64],
      [32, 96], [96, 96], [160, 96], [224, 96]
    ];
    ctx.strokeStyle = isNeon ? '#00e5ff' : '#334155';
    ctx.lineWidth = 4;
    ctx.fillStyle = isNeon ? '#ff2bd6' : '#0f172a';
    patches.forEach(([px, py]) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const x = px + Math.cos(a) * 14;
        const y = py + Math.sin(a) * 14;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });

    const tex = THREE.CanvasTexture ? new THREE.CanvasTexture(cv) : null;
    if (tex) {
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      tex.needsUpdate = true;
    }
    return tex;
  }

  /* Build 3D soccer ball + projected ground shadow */
  function buildBallMesh(THREE, stadiumTheme, radius, quality) {
    const r = radius || 0.42;
    const isNeon = stadiumTheme === 'neon';
    const tex = createBallTexture(THREE, stadiumTheme);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex || null,
      emissive: isNeon ? 0x00e5ff : 0x000000,
      emissiveIntensity: isNeon ? 0.35 : 0,
      roughness: isNeon ? 0.25 : 0.36,
      metalness: isNeon ? 0.45 : 0.08
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
    mesh.castShadow = !(quality && quality.perfMode);
    mesh.position.set(0, r, 0);

    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x020617, transparent: true, opacity: 0.45
    });
    const shadowMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.03, 14), shadowMat);
    shadowMesh.position.set(0, 0.04, 0);

    return { mesh, shadowMesh, shadowMat, mat };
  }

  return {
    CUSTOM_KEY,
    TEAMS,
    CUSTOM_OPTIONS,
    getTeam,
    defaultCustom,
    loadCustom,
    saveCustom,
    createJerseyTexture,
    buildPlayerMesh,
    animatePlayerMesh,
    buildBallMesh
  };
});

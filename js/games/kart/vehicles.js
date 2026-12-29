/* PIXELVERSE — PIXEL KART vehicles, customization & detailed 3D composite builders (UMD)
   4 classic arcade karts + 2 antigravity hover-crafts for Neon Drift. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_KART = root.PV_KART || {};
    root.PV_KART.vehicles = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const CUSTOM_KEY = 'pixelverse_kart_custom_v1';

  const VEHICLES = [
    {
      id: 'turbo_bolt', name: 'TURBO BOLT', kind: 'kart',
      desc: 'Equilibrado y ágil, ideal para dominar cualquier curva.',
      defaultColor: 0x00e5ff, accentColor: 0xfacc15,
      stats: { speed: 82, accel: 86, handling: 84, drift: 82, stability: 84 }
    },
    {
      id: 'apex_gt', name: 'APEX GT', kind: 'kart',
      desc: 'Chasis deportivo de velocidad punta demoledora en rectas.',
      defaultColor: 0xef4444, accentColor: 0xffffff,
      stats: { speed: 94, accel: 76, handling: 78, drift: 80, stability: 86 }
    },
    {
      id: 'drift_fox', name: 'DRIFT FOX', kind: 'kart',
      desc: 'Especialista en derrapes largos y mini-turbos explosivos.',
      defaultColor: 0xf97316, accentColor: 0xfde047,
      stats: { speed: 80, accel: 88, handling: 92, drift: 96, stability: 78 }
    },
    {
      id: 'titan_4x4', name: 'TITAN 4X4', kind: 'kart',
      desc: 'Máxima estabilidad fuera de pista y empuje en colisiones.',
      defaultColor: 0x22c55e, accentColor: 0x0f172a,
      stats: { speed: 78, accel: 84, handling: 76, drift: 74, stability: 96 }
    },
    {
      id: 'hyper_pulse', name: 'HYPER PULSE', kind: 'hover',
      desc: 'Nave antigravedad para Neon Drift con turbina de plasma.',
      defaultColor: 0xa855f7, accentColor: 0x00e5ff,
      stats: { speed: 96, accel: 90, handling: 88, drift: 94, stability: 80 }
    },
    {
      id: 'void_glider', name: 'VOID GLIDER', kind: 'hover',
      desc: 'Deslizador futurista ultra ligero con balanceo de alta respuesta.',
      defaultColor: 0xff2bd6, accentColor: 0x67e8f9,
      stats: { speed: 92, accel: 94, handling: 96, drift: 92, stability: 76 }
    }
  ];

  const CUSTOM_OPTIONS = {
    paints: [
      { id: 'cyan', label: 'Cian Neón', hex: 0x00e5ff },
      { id: 'crimson', label: 'Rojo Apex', hex: 0xef4444 },
      { id: 'solar', label: 'Oro Solar', hex: 0xfacc15 },
      { id: 'emerald', label: 'Esmeralda', hex: 0x22c55e },
      { id: 'violet', label: 'Plasma Violeta', hex: 0xa855f7 },
      { id: 'coral', label: 'Coral Turbo', hex: 0xff5e9c },
      { id: 'obsidian', label: 'Obsidiana', hex: 0x334155 }
    ],
    rims: [
      { id: 'chrome', label: 'Cromo', hex: 0xe2e8f0 },
      { id: 'gold', label: 'Oro', hex: 0xfacc15 },
      { id: 'cyan', label: 'Cian', hex: 0x22d3ee },
      { id: 'neon_pink', label: 'Magenta', hex: 0xff2bd6 }
    ],
    lights: [
      { id: 'white', label: 'Xenón', hex: 0xf8fafc },
      { id: 'cyan', label: 'Aqua', hex: 0x67e8f9 },
      { id: 'gold', label: 'Ámbar', hex: 0xfde047 },
      { id: 'pink', label: 'Neón', hex: 0xff5e9c }
    ],
    trails: [
      { id: 'cyan', label: 'Pulso Cian', hex: 0x00e5ff },
      { id: 'fire', label: 'Llama', hex: 0xff7b00 },
      { id: 'plasma', label: 'Plasma', hex: 0xc084fc },
      { id: 'emerald', label: 'Esmeralda', hex: 0x4ade80 }
    ]
  };

  function getVehicle(id) {
    return VEHICLES.find(v => v.id === id) || VEHICLES[0];
  }

  function derivePhysicsParams(vehicleDef) {
    const s = vehicleDef.stats;
    return {
      maxSpeed: 32 + (s.speed / 100) * 14,          // 32..46 u/s (~115..165 km/h)
      accel: 18 + (s.accel / 100) * 14,             // 18..32 u/s²
      turnRate: 1.9 + (s.handling / 100) * 0.85,    // rad/s
      driftBonus: 0.25 + (s.drift / 100) * 0.45,
      stability: 0.65 + (s.stability / 100) * 0.35,
      isHover: vehicleDef.kind === 'hover'
    };
  }

  function defaultCustom() {
    return { paint: 'cyan', rim: 'chrome', light: 'white', trail: 'cyan' };
  }

  function loadCustom() {
    try {
      const raw = typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem(CUSTOM_KEY);
      if (!raw) return defaultCustom();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultCustom(), parsed && typeof parsed === 'object' ? parsed : {});
    } catch (_) {
      return defaultCustom();
    }
  }

  function saveCustom(custom) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom));
      return true;
    } catch (_) {
      return false;
    }
  }

  function lookupHex(list, id, fallback) {
    const found = list.find(x => x.id === id);
    return found ? found.hex : fallback;
  }

  /* Detailed composite 3D vehicle builder (NO plain boxes with wheels) */
  function buildVehicleMesh(THREE, vehicleDef, custom, pbrSets, quality) {
    const vDef = vehicleDef || VEHICLES[0];
    const cust = custom || defaultCustom();
    const paintHex = custom ? lookupHex(CUSTOM_OPTIONS.paints, cust.paint, vDef.defaultColor) : vDef.defaultColor;
    const rimHex = lookupHex(CUSTOM_OPTIONS.rims, cust.rim, 0xe2e8f0);
    const lightHex = lookupHex(CUSTOM_OPTIONS.lights, cust.light, 0xf8fafc);
    const trailHex = lookupHex(CUSTOM_OPTIONS.trails, cust.trail, 0x00e5ff);
    const cast = !(quality && quality.perfMode);
    const metalPbr = pbrSets && pbrSets.metal;

    const root = new THREE.Group();
    const chassisGroup = new THREE.Group();
    root.add(chassisGroup);

    const bodyMat = new THREE.MeshStandardMaterial(Object.assign({
      color: paintHex, roughness: 0.24, metalness: 0.62
    }, metalPbr ? { roughnessMap: metalPbr.roughnessMap } : {}));
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.62, metalness: 0.35 });
    const accentMat = new THREE.MeshStandardMaterial({ color: vDef.accentColor, roughness: 0.3, metalness: 0.48 });
    const rimMat = new THREE.MeshStandardMaterial({ color: rimHex, roughness: 0.22, metalness: 0.85 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2028, roughness: 0.88, metalness: 0.08 });
    const headLightMat = new THREE.MeshStandardMaterial({ color: lightHex, emissive: lightHex, emissiveIntensity: 1.25, roughness: 0.12 });
    const brakeLightMat = new THREE.MeshStandardMaterial({ color: 0xff2e4c, emissive: 0xff1e3c, emissiveIntensity: 0.55, roughness: 0.2 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x091326, emissive: trailHex, emissiveIntensity: 0.45, roughness: 0.08, metalness: 0.85 });
    const glowMat = new THREE.MeshStandardMaterial({ color: trailHex, emissive: trailHex, emissiveIntensity: 1.25, roughness: 0.2 });

    const wheels = [];
    const frontSteers = [];
    const flames = [];

    if (vDef.kind === 'hover') {
      /* Futuristic Antigravity Hovercraft (Neon Drift) */
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 3.35), bodyMat);
      hull.position.set(0, 0.72, 0);
      hull.castShadow = cast;
      chassisGroup.add(hull);

      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.86, 1.35, 6), bodyMat);
      nose.rotation.x = -Math.PI / 2;
      nose.scale.set(1.0, 1.0, 0.48);
      nose.position.set(0, 0.68, -2.15);
      chassisGroup.add(nose);

      // Swept side wings
      [-1, 1].forEach(side => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.14, 1.65), accentMat);
        wing.position.set(side * 1.12, 0.68, 0.45);
        wing.rotation.z = side * -0.18;
        wing.rotation.y = side * 0.2;
        wing.castShadow = cast;
        chassisGroup.add(wing);

        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.92), bodyMat);
        fin.position.set(side * 1.56, 0.94, 0.85);
        chassisGroup.add(fin);

        // Repulsor glow pads underneath
        const rep = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), glowMat);
        rep.position.set(side * 0.72, 0.44, -0.5);
        chassisGroup.add(rep);
        const repB = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), glowMat);
        repB.position.set(side * 0.72, 0.44, 0.85);
        chassisGroup.add(repB);
      });

      // Canopy cockpit
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 10), visorMat);
      canopy.scale.set(0.95, 0.62, 1.65);
      canopy.position.set(0, 1.02, -0.1);
      chassisGroup.add(canopy);

      // Twin rear thrusters
      [-0.44, 0.44].forEach(ox => {
        const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 10), rimMat);
        nz.rotation.x = Math.PI / 2;
        nz.position.set(ox, 0.74, 1.78);
        chassisGroup.add(nz);
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.75, 8), glowMat);
        fl.rotation.x = Math.PI / 2;
        fl.position.set(ox, 0.74, 2.28);
        chassisGroup.add(fl);
        flames.push(fl);
      });
    } else {
      /* Detailed Composite Arcade Kart */
      const undertray = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.22, 2.95), darkMat);
      undertray.position.set(0, 0.34, 0);
      undertray.castShadow = cast;
      chassisGroup.add(undertray);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.42, 1.55), bodyMat);
      hood.position.set(0, 0.6, -0.78);
      hood.castShadow = cast;
      chassisGroup.add(hood);

      const nose = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.26, 0.52), accentMat);
      nose.position.set(0, 0.42, -1.66);
      chassisGroup.add(nose);

      // Sidepods
      [-1, 1].forEach(side => {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 1.55), bodyMat);
        pod.position.set(side * 0.76, 0.52, 0.08);
        pod.castShadow = cast;
        chassisGroup.add(pod);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 1.15), accentMat);
        stripe.position.set(side * 0.76, 0.66, 0.05);
        chassisGroup.add(stripe);
      });

      // Rear engine deck & raised spoiler wing
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.46, 0.92), darkMat);
      deck.position.set(0, 0.62, 1.02);
      chassisGroup.add(deck);

      [-0.44, 0.44].forEach(ox => {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.24), darkMat);
        strut.position.set(ox, 1.04, 1.24);
        chassisGroup.add(strut);
      });
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.1, 0.44), bodyMat);
      spoiler.position.set(0, 1.32, 1.32);
      spoiler.rotation.x = 0.18;
      spoiler.castShadow = cast;
      chassisGroup.add(spoiler);
      [-0.96, 0.96].forEach(ox => {
        const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.48), accentMat);
        endplate.position.set(ox, 1.3, 1.32);
        chassisGroup.add(endplate);
      });

      // Stylized Driver (torso + helmet + visor)
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.48), accentMat);
      torso.position.set(0, 0.92, 0.22);
      torso.castShadow = cast;
      chassisGroup.add(torso);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.2 }));
      helmet.position.set(0, 1.4, 0.22);
      helmet.castShadow = cast;
      chassisGroup.add(helmet);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.19, 0.24), visorMat);
      visor.position.set(0, 1.4, -0.02);
      chassisGroup.add(visor);

      // Twin exhaust pipes & boost flames
      [-0.3, 0.3].forEach(ox => {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.48, 8), rimMat);
        pipe.rotation.x = Math.PI / 2 - 0.15;
        pipe.position.set(ox, 0.72, 1.54);
        chassisGroup.add(pipe);
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 8), glowMat);
        fl.rotation.x = Math.PI / 2;
        fl.position.set(ox, 0.74, 1.92);
        chassisGroup.add(fl);
        flames.push(fl);
      });

      // Headlights & reactive brake lights
      [-0.4, 0.4].forEach(ox => {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), headLightMat);
        hl.position.set(ox, 0.62, -1.56);
        chassisGroup.add(hl);
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), brakeLightMat);
        bl.position.set(ox, 0.7, 1.48);
        chassisGroup.add(bl);
      });

      // 4 Articulated Wheels (front pair steers, all 4 spin)
      const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.34, 14);
      const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.36, 10);
      const wheelSpecs = [
        { x: -1.02, z: -1.05, front: true },
        { x: 1.02, z: -1.05, front: true },
        { x: -1.06, z: 0.96, front: false },
        { x: 1.06, z: 0.96, front: false }
      ];
      wheelSpecs.forEach(ws => {
        const pivot = new THREE.Group();
        pivot.position.set(ws.x, 0.38, ws.z);
        const spin = new THREE.Group();
        const tire = new THREE.Mesh(tireGeo, tireMat);
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = cast;
        const hub = new THREE.Mesh(hubGeo, rimMat);
        hub.rotation.z = Math.PI / 2;
        spin.add(tire);
        spin.add(hub);
        pivot.add(spin);
        root.add(pivot);
        wheels.push(spin);
        if (ws.front) frontSteers.push(pivot);
      });
    }

    return {
      root,
      chassisGroup,
      wheels,
      frontSteers,
      flames,
      brakeLightMat,
      glowMat,
      trailHex,
      isHover: vDef.kind === 'hover'
    };
  }

  return {
    VEHICLES,
    CUSTOM_OPTIONS,
    getVehicle,
    derivePhysicsParams,
    defaultCustom,
    loadCustom,
    saveCustom,
    buildVehicleMesh
  };
});

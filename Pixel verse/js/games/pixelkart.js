/* PIXELVERSE — PIXEL KART: ARCADE RACING (pixelkart — Fase 16 Parte 1)
   Modular 3D PBR racing engine using PV.loadThree() + PV.loadPbrKit() + js/games/kart/*.
   Designed cleanly so Fase 17 Online Multiplayer (2–8 players) plugs into the same sim & renderer. */
(function () {
  'use strict';
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtMs(ms) {
    const t = Math.max(0, Math.round(ms || 0));
    const m = Math.floor(t / 60000);
    const s = Math.floor((t % 60000) / 1000);
    const dec = Math.floor((t % 1000) / 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(dec).padStart(2, '0')}`;
  }

  function disposeScene(scene) {
    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    if (scene && scene.background && typeof scene.background.dispose === 'function') {
      texs.add(scene.background);
    }
    if (scene && typeof scene.traverse === 'function') {
      scene.traverse(obj => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') geos.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          list.forEach(m => {
            if (!m) return;
            mats.add(m);
            ['map', 'bumpMap', 'roughnessMap', 'emissiveMap'].forEach(k => {
              if (m[k] && typeof m[k].dispose === 'function') texs.add(m[k]);
            });
          });
        }
      });
    }
    geos.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
    texs.forEach(t => t.dispose());
  }

  /* Build closed extruded road ribbon geometry (compatible with real Three.js & lightweight mocks) */
  function buildRibbonGeometry(THREE, samples, widthLeft, widthRight, yOff) {
    if (!THREE.BufferGeometry || !THREE.BufferAttribute) return null;
    const n = samples.length;
    const positions = new Float32Array((n + 1) * 2 * 3);
    const uvs = new Float32Array((n + 1) * 2 * 2);
    const indices = [];

    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const lx = s.x + s.rx * widthLeft;
      const lz = s.z + s.rz * widthLeft;
      const rx = s.x + s.rx * widthRight;
      const rz = s.z + s.rz * widthRight;
      const y = s.y + (yOff || 0);
      const vIdx = i * 2;
      positions[vIdx * 3] = lx;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = lz;
      positions[(vIdx + 1) * 3] = rx;
      positions[(vIdx + 1) * 3 + 1] = y;
      positions[(vIdx + 1) * 3 + 2] = rz;
      uvs[vIdx * 2] = 0;
      uvs[vIdx * 2 + 1] = i * 0.25;
      uvs[(vIdx + 1) * 2] = 1;
      uvs[(vIdx + 1) * 2 + 1] = i * 0.25;
      if (i < n) {
        const a = vIdx, b = vIdx + 1, c = vIdx + 2, d = vIdx + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    if (typeof geo.setIndex === 'function') geo.setIndex(indices);
    if (typeof geo.computeVertexNormals === 'function') geo.computeVertexNormals();
    return geo;
  }

  /* Build unique 3D environment props per biome */
  function buildTrackScene(THREE, track, pbrSets, quality) {
    const group = new THREE.Group();
    const low = quality.tier === 'low';
    const hw = track.halfWidth;
    const roadPbr = pbrSets.stone;
    const metalPbr = pbrSets.metal;
    const platPbr = pbrSets.platform;
    const neonPbr = pbrSets.neon;

    // Ground plane (except Sky Circuit where clouds float below)
    if (track.theme !== 'sky') {
      const groundMat = new THREE.MeshStandardMaterial({
        color: track.colors.ground, roughness: 0.92, metalness: 0.04
      });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(45, track.theme === 'forest' ? -1.4 : -0.8, 0);
      ground.receiveShadow = quality.shadows;
      group.add(ground);
    }

    // Road ribbon
    const roadGeo = buildRibbonGeometry(THREE, track.samples, -hw, hw, 0.04);
    if (roadGeo) {
      const roadMat = new THREE.MeshStandardMaterial(Object.assign({
        color: track.colors.road,
        roughness: track.theme === 'cyber' ? 0.35 : 0.78,
        metalness: track.theme === 'cyber' ? 0.45 : 0.08,
        side: THREE.DoubleSide || 2
      }, roadPbr ? { map: roadPbr.map, bumpMap: roadPbr.bumpMap, bumpScale: quality.bumpScale * 0.5 } : {}));
      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.receiveShadow = quality.shadows;
      group.add(roadMesh);

      // Left & right raised curbs
      const curbMatL = new THREE.MeshStandardMaterial({
        color: track.colors.curbA,
        emissive: track.theme === 'cyber' ? track.colors.curbA : 0x000000,
        emissiveIntensity: track.theme === 'cyber' ? 0.65 : 0,
        roughness: 0.4,
        side: THREE.DoubleSide || 2
      });
      const curbMatR = new THREE.MeshStandardMaterial({
        color: track.colors.curbB,
        emissive: track.theme === 'cyber' ? track.colors.curbB : 0x000000,
        emissiveIntensity: track.theme === 'cyber' ? 0.65 : 0,
        roughness: 0.4,
        side: THREE.DoubleSide || 2
      });
      const cL = buildRibbonGeometry(THREE, track.samples, -hw - 1.35, -hw + 0.15, 0.12);
      const cR = buildRibbonGeometry(THREE, track.samples, hw - 0.15, hw + 1.35, 0.12);
      if (cL) group.add(new THREE.Mesh(cL, curbMatL));
      if (cR) group.add(new THREE.Mesh(cR, curbMatR));
    }

    // Centerline markers / barrier posts along spline
    const step = low ? 6 : 4;
    const postGeo = new THREE.BoxGeometry(0.45, 1.4, 2.2);
    const postMat = new THREE.MeshStandardMaterial(Object.assign({
      color: track.colors.wall, roughness: 0.5, metalness: 0.3
    }, metalPbr ? { roughnessMap: metalPbr.roughnessMap } : {}));
    for (let i = 0; i < track.samples.length; i += step) {
      const s = track.samples[i];
      if (track.hasWalls) {
        [-1, 1].forEach(side => {
          const wall = new THREE.Mesh(postGeo, postMat);
          wall.position.set(s.x + s.rx * side * (hw + 1.9), s.y + 0.72, s.z + s.rz * side * (hw + 1.9));
          wall.rotation.y = Math.atan2(-s.tx, -s.tz);
          group.add(wall);
        });
      }
      // Subtle center dash
      if (i % (step * 2) === 0) {
        const dash = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.06, 2.8),
          new THREE.MeshBasicMaterial({ color: track.theme === 'cyber' ? 0x00e5ff : 0xf8fafc })
        );
        dash.position.set(s.x, s.y + 0.08, s.z);
        dash.rotation.y = Math.atan2(-s.tx, -s.tz);
        group.add(dash);
      }
    }

    // Start / Finish Arch
    const s0 = track.samples[0];
    const startArch = new THREE.Group();
    startArch.position.set(s0.x, s0.y, s0.z);
    startArch.rotation.y = Math.atan2(-s0.tx, -s0.tz);
    const pillarMat = new THREE.MeshStandardMaterial(Object.assign({
      color: 0xf8fafc, roughness: 0.3, metalness: 0.5
    }, metalPbr ? { map: metalPbr.map } : {}));
    [-1, 1].forEach(side => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 1.4), pillarMat);
      pil.position.set(side * (hw + 1.0), 4.75, 0);
      startArch.add(pil);
    });
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(hw * 2 + 3.4, 1.6, 1.2),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15, emissive: track.colors.accent, emissiveIntensity: 0.45, roughness: 0.3
      })
    );
    banner.position.set(0, 9.0, 0);
    startArch.add(banner);
    // Checkered line on road
    const tileW = (hw * 2) / 10;
    for (let k = 0; k < 10; k++) {
      const sq = new THREE.Mesh(
        new THREE.BoxGeometry(tileW, 0.09, 2.2),
        new THREE.MeshBasicMaterial({ color: k % 2 === 0 ? 0xffffff : 0x0f172a })
      );
      sq.position.set(-hw + tileW * (k + 0.5), 0.06, 0);
      startArch.add(sq);
    }
    group.add(startArch);

    // Boost pads (glowing chevron plates)
    const padGeo = new THREE.BoxGeometry(4.2, 0.14, 6.2);
    const padMat = new THREE.MeshStandardMaterial(Object.assign({
      color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 1.15, roughness: 0.2
    }, neonPbr && neonPbr.emissiveMap ? { emissiveMap: neonPbr.emissiveMap } : {}));
    track.boostPads.forEach(bp => {
      const m = new THREE.Mesh(padGeo, padMat);
      m.position.set(bp.x, bp.y + 0.12, bp.z);
      m.rotation.y = Math.atan2(-bp.tx, -bp.tz);
      group.add(m);
    });

    // Shortcut visual strip
    if (track.shortcut) {
      const scPts = track.shortcut.points;
      const scMat = new THREE.MeshStandardMaterial(Object.assign({
        color: track.colors.accent, emissive: track.colors.accent, emissiveIntensity: 0.28, roughness: 0.65
      }, platPbr ? { map: platPbr.map } : {}));
      [[scPts[0], scPts[1]], [scPts[1], scPts[2]]].forEach(([a, b]) => {
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(track.shortcut.halfWidth * 1.8, 0.22, len + 2), scMat);
        seg.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
        seg.rotation.y = Math.atan2(-(b.x - a.x), -(b.z - a.z));
        group.add(seg);
      });
    }

    // Biome-specific rich 3D scenery
    if (track.theme === 'forest') {
      const trunkGeo = new THREE.CylinderGeometry(0.6, 0.85, 4.2, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3419, roughness: 0.9 });
      const foliageGeo = new THREE.ConeGeometry(3.2, 7.6, 7);
      const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
      const foliageMat2 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.78 });
      for (let i = 0; i < track.samples.length; i += (low ? 7 : 4)) {
        const s = track.samples[i];
        [-1, 1].forEach(side => {
          const dist = hw + 7 + (i % 3) * 4.5;
          const tx = s.x + s.rx * side * dist;
          const tz = s.z + s.rz * side * dist;
          const tr = new THREE.Mesh(trunkGeo, trunkMat);
          tr.position.set(tx, s.y + 0.8, tz);
          group.add(tr);
          const cn = new THREE.Mesh(foliageGeo, i % 2 ? foliageMat : foliageMat2);
          cn.position.set(tx, s.y + 6.2, tz);
          group.add(cn);
        });
      }
      // Decorative river & bridge arches
      const river = new THREE.Mesh(
        new THREE.PlaneGeometry(36, 220),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.28, roughness: 0.2 })
      );
      river.rotation.x = -Math.PI / 2;
      river.position.set(78, -1.1, -68);
      group.add(river);
      // Stone tunnel arches
      const [tA, tB] = track.decor.tunnelIdx || [108, 128];
      const archGeo = new THREE.TorusGeometry(hw + 2.5, 1.4, 8, 18, Math.PI);
      const archMat = new THREE.MeshStandardMaterial(Object.assign({ color: 0x475569, roughness: 0.88 }, roadPbr ? { map: roadPbr.map } : {}));
      for (let i = tA; i <= tB; i += 4) {
        const s = track.samples[i];
        const ar = new THREE.Mesh(archGeo, archMat);
        ar.position.set(s.x, s.y, s.z);
        ar.rotation.y = Math.atan2(-s.tx, -s.tz);
        group.add(ar);
      }
    } else if (track.theme === 'cyber') {
      const neonCols = [0x00e5ff, 0xff2bd6, 0x8b5cf6, 0x38bdf8];
      for (let i = 0; i < track.samples.length; i += (low ? 8 : 5)) {
        const s = track.samples[i];
        const side = i % 2 === 0 ? 1 : -1;
        const h = 24 + (i % 5) * 14;
        const dist = hw + 13 + (i % 3) * 5;
        const bMat = new THREE.MeshStandardMaterial(Object.assign({
          color: 0x0f172a, roughness: 0.35, metalness: 0.72,
          emissive: neonCols[i % neonCols.length], emissiveIntensity: 0.16
        }, metalPbr ? { map: metalPbr.map } : {}));
        const bldg = new THREE.Mesh(new THREE.BoxGeometry(11, h, 11), bMat);
        bldg.position.set(s.x + s.rx * side * dist, h * 0.5 - 2, s.z + s.rz * side * dist);
        group.add(bldg);
        // Neon top crown strip
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(11.4, 0.9, 11.4),
          new THREE.MeshBasicMaterial({ color: neonCols[i % neonCols.length] })
        );
        strip.position.set(bldg.position.x, h - 4, bldg.position.z);
        group.add(strip);
      }
      // Glowing overhead cyber arches
      for (let i = 20; i < track.samples.length; i += 32) {
        const s = track.samples[i];
        const ar = new THREE.Mesh(
          new THREE.TorusGeometry(hw + 2.2, 0.45, 6, 20, Math.PI),
          new THREE.MeshBasicMaterial({ color: i % 64 === 0 ? 0xff2bd6 : 0x00e5ff })
        );
        ar.position.set(s.x, s.y, s.z);
        ar.rotation.y = Math.atan2(-s.tx, -s.tz);
        group.add(ar);
      }
    } else if (track.theme === 'desert') {
      const rockMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.92, metalness: 0.04 });
      const rockMat2 = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 });
      for (let i = 0; i < track.samples.length; i += (low ? 9 : 6)) {
        const s = track.samples[i];
        const side = i % 2 ? 1 : -1;
        const h = 10 + (i % 4) * 7;
        const mesa = new THREE.Mesh(new THREE.CylinderGeometry(5 + (i % 3) * 2, 10 + (i % 3) * 3, h, 7), i % 2 ? rockMat : rockMat2);
        const dist = hw + 15 + (i % 3) * 7;
        mesa.position.set(s.x + s.rx * side * dist, h * 0.5 - 1, s.z + s.rz * side * dist);
        group.add(mesa);
      }
      // Ancient ruin pillars
      (track.decor.ruinsIdx || []).forEach(idx => {
        const s = track.samples[idx];
        [-1, 1].forEach(side => {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(2.4, 12, 2.4), new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85 }));
          pil.position.set(s.x + s.rx * side * (hw + 4.2), s.y + 5.5, s.z + s.rz * side * (hw + 4.2));
          group.add(pil);
        });
      });
    } else {
      /* Sky Circuit — floating cloud puffs, islands & glowing boost rings */
      const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
      for (let i = 0; i < 24; i++) {
        const s = track.samples[(i * 7) % track.samples.length];
        const side = i % 2 ? 1 : -1;
        const cl = new THREE.Mesh(new THREE.SphereGeometry(5 + (i % 3) * 2.5, 10, 8), cloudMat);
        cl.scale.set(1.8, 0.7, 1.4);
        cl.position.set(s.x + s.rx * side * (hw + 14 + (i % 4) * 6), s.y - 6 - (i % 3) * 4, s.z + s.rz * side * (hw + 14 + (i % 4) * 6));
        group.add(cl);
      }
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      (track.decor.ringIndices || []).forEach(idx => {
        const s = track.samples[idx];
        const ring = new THREE.Mesh(new THREE.TorusGeometry(hw * 0.75, 0.55, 8, 24), ringMat);
        ring.position.set(s.x, s.y + 3.6, s.z);
        ring.rotation.y = Math.atan2(-s.tx, -s.tz);
        group.add(ring);
      });
    }

    return group;
  }

  /* Expose shared 3D track builders for Fase 17 Online Multiplayer client */
  if (typeof window !== 'undefined') {
    window.PV_KART = window.PV_KART || {};
    window.PV_KART.scene = { buildRibbonGeometry, buildTrackScene, disposeScene };
  }

  /* Main Pixel Kart Game Entry Point */
  GAMES.pixelkart = function (container, api) {
    const THREE = window.THREE;
    const K = window.PV_KART;
    if (!THREE || !THREE.Scene || !THREE.WebGLRenderer || !K || !K.tracks || !K.vehicles || !K.physics) {
      container.innerHTML = '<div class="obby-fallback">No se pudo cargar el motor 3D de PIXEL KART. Revisa tu conexión e inténtalo de nuevo.</div>';
      return { destroy() { container.innerHTML = ''; } };
    }

    const T = K.tracks, V = K.vehicles, P = K.physics;
    const PBR = (window.PV_PBR && window.PV_PBR.createPBRTextureSet) ? window.PV_PBR : null;
    const audio = K.audio ? K.audio.createKartAudio() : null;
    const perfMode = typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('perf-mode');
    const quality = PBR
      ? PBR.detectQuality({ perfMode })
      : { tier: perfMode ? 'low' : 'high', perfMode, texSize: 128, dpr: 1, antialias: !perfMode, shadows: !perfMode, shadowMapSize: 512, maxParticles: 120, bumpScale: 0.08 };

    api.hud({ score: true, lives: false, time: true, combo: false, status: true });

    let destroyed = false;
    let rafId = 0;
    let renderer = null;
    let scene = null;
    let camera = null;
    let sky = null;
    let gpuParticles = null;
    let speedFx = null;
    let pbrSets = {};
    let simCtrl = null;
    let racerMeshes = new Map();
    let cup = null;
    let ro = null;
    let activeScreen = 'menu'; // menu | garage | racing | results

    let selectedMode = 'grandprix';
    let selectedTrackId = 'forest';
    let selectedVehicleId = 'turbo_bolt';
    let selectedDiff = 'normal';
    let selectedBotCount = 5;
    let custom = V.loadCustom();

    const ac = new AbortController();
    const sig = ac.signal;
    const keys = new Set();
    const touchState = { left: false, right: false, accel: false, brake: false, drift: false, boost: false };

    container.innerHTML = '<div class="pk-root" data-pk-root></div>';
    const root = container.querySelector('[data-pk-root]');

    function cleanupWebGL() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (ro) { ro.disconnect(); ro = null; }
      if (audio) { audio.stopMusic(); }
      if (speedFx) { speedFx.dispose(); speedFx = null; }
      if (gpuParticles) { gpuParticles.dispose(); gpuParticles = null; }
      if (sky) { sky.dispose(); sky = null; }
      Object.values(pbrSets).forEach(s => { if (s && s.dispose) s.dispose(); });
      pbrSets = {};
      if (scene) { disposeScene(scene); scene = null; }
      if (renderer && typeof renderer.dispose === 'function') {
        renderer.dispose();
        renderer = null;
      }
      racerMeshes.clear();
    }

    function renderMenu() {
      cleanupWebGL();
      activeScreen = 'menu';
      api.setStatus('MENÚ');
      const vDef = V.getVehicle(selectedVehicleId);
      const recs = P.loadTimeRecords();

      root.innerHTML = `<div class="pk-menu">
        <div class="pk-menu-head">
          <div>
            <span class="pk-kicker">ARCADE RACING 3D · PBR</span>
            <h2>PIXEL <em>KART</em></h2>
          </div>
          <div class="pk-menu-top-btns">
            <button type="button" class="btn btn-ghost btn-sm" data-pk="garage">🎨 Garaje y Personalización</button>
            <a class="btn btn-primary btn-sm" href="#/rooms" data-online-game="pixelkart">🌐 Multijugador Online</a>
          </div>
        </div>

        <div class="pk-modes-grid">
          ${[
            ['grandprix', '🏆 Grand Prix', 'Copa de 4 carreras con puntos acumulados y podio final.'],
            ['quick', '⚡ Carrera Rápida', 'Elige circuito, vehículo, bots y corre al instante.'],
            ['timetrial', '⏱️ Contrarreloj', 'Bate tu mejor vuelta y guarda récords por circuito.'],
            ['neondrift', '💫 Neon Drift', 'Naves antigravedad, combos de derrape y turbo continuo.']
          ].map(([id, title, desc]) => `<button type="button" class="pk-mode-card ${selectedMode === id ? 'active' : ''}" data-pk-mode="${id}">
            <b>${title}</b><span>${desc}</span>
          </button>`).join('')}
        </div>

        <div class="pk-config-row">
          <div class="pk-cfg-field">
            <label>Circuito ${selectedMode === 'grandprix' ? '(Copa 1→4)' : ''}</label>
            <div class="pk-track-pills">
              ${T.TRACKS.map(tr => {
                const rec = recs[`${tr.id}_timetrial`];
                return `<button type="button" class="pk-pill-btn ${selectedTrackId === tr.id ? 'active' : ''}" data-pk-track="${tr.id}">
                  <b>${esc(tr.name)}</b><small>${esc(tr.difficulty)}${rec ? ' · ' + fmtMs(rec.totalMs) : ''}</small>
                </button>`;
              }).join('')}
            </div>
          </div>

          <div class="pk-cfg-side">
            <label>Vehículo actual: <b>${esc(vDef.name)}</b></label>
            <div class="pk-cfg-inline">
              <select data-pk-diff aria-label="Dificultad bots">
                <option value="easy" ${selectedDiff === 'easy' ? 'selected' : ''}>Bots: Fácil</option>
                <option value="normal" ${selectedDiff === 'normal' ? 'selected' : ''}>Bots: Normal</option>
                <option value="hard" ${selectedDiff === 'hard' ? 'selected' : ''}>Bots: Difícil</option>
              </select>
              <select data-pk-bots aria-label="Número de bots">
                ${[2, 3, 4, 5, 7].map(n => `<option value="${n}" ${selectedBotCount === n ? 'selected' : ''}>${n} rivales</option>`).join('')}
              </select>
            </div>
            <button type="button" class="btn btn-primary pk-play-btn" data-pk="start">▶ ¡ARRANCAR!</button>
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-pk-mode]').forEach(b => b.addEventListener('click', () => {
        selectedMode = b.dataset.pkMode;
        if (selectedMode === 'neondrift' && V.getVehicle(selectedVehicleId).kind !== 'hover') {
          selectedVehicleId = 'hyper_pulse';
        }
        renderMenu();
      }));
      root.querySelectorAll('[data-pk-track]').forEach(b => b.addEventListener('click', () => {
        selectedTrackId = b.dataset.pkTrack;
        renderMenu();
      }));
      root.querySelector('[data-pk-diff]')?.addEventListener('change', e => { selectedDiff = e.target.value; });
      root.querySelector('[data-pk-bots]')?.addEventListener('change', e => { selectedBotCount = Number(e.target.value) || 5; });
      root.querySelector('[data-pk="garage"]')?.addEventListener('click', renderGarage);
      root.querySelector('[data-pk="start"]')?.addEventListener('click', () => {
        if (selectedMode === 'grandprix') {
          cup = P.createGrandPrixCup(selectedDiff, selectedVehicleId, selectedBotCount);
          startRace(cup.trackOrder[0]);
        } else {
          cup = null;
          startRace(selectedTrackId);
        }
      });
    }

    function renderGarage() {
      activeScreen = 'garage';
      const statBar = (lbl, val) => `<div class="pk-stat"><span>${lbl}</span><div class="pk-stat-track"><i style="width:${val}%"></i></div><b>${val}</b></div>`;
      const vDef = V.getVehicle(selectedVehicleId);
      const swatch = (group, arr) => `<div class="pk-swatch-row">${arr.map(opt =>
        `<button type="button" class="pk-sw ${custom[group] === opt.id ? 'active' : ''}" data-pk-cust="${group}" data-val="${opt.id}">
          <i style="background:#${opt.hex.toString(16).padStart(6, '0')}"></i>${esc(opt.label)}
        </button>`).join('')}</div>`;

      root.innerHTML = `<div class="pk-menu pk-garage">
        <div class="pk-menu-head">
          <div><span class="pk-kicker">GARAJE PERSONAL</span><h2>VEHÍCULOS Y <em>ESTILO</em></h2></div>
          <button type="button" class="btn btn-primary btn-sm" data-pk="back-menu">✓ Guardar y volver</button>
        </div>
        <div class="pk-veh-grid">
          ${V.VEHICLES.map(v => `<button type="button" class="pk-veh-card ${selectedVehicleId === v.id ? 'active' : ''}" data-pk-veh="${v.id}">
            <span class="pk-veh-tag">${v.kind === 'hover' ? 'ANTIGRAVEDAD' : 'KART'}</span>
            <b>${esc(v.name)}</b>
            <p>${esc(v.desc)}</p>
          </button>`).join('')}
        </div>
        <div class="pk-garage-split">
          <div class="pk-stats-box">
            <h3>${esc(vDef.name)}</h3>
            ${statBar('Velocidad', vDef.stats.speed)}
            ${statBar('Aceleración', vDef.stats.accel)}
            ${statBar('Manejo', vDef.stats.handling)}
            ${statBar('Derrape', vDef.stats.drift)}
            ${statBar('Estabilidad', vDef.stats.stability)}
          </div>
          <div class="pk-cust-box">
            <label>Pintura</label>${swatch('paint', V.CUSTOM_OPTIONS.paints)}
            <label>Llantas</label>${swatch('rim', V.CUSTOM_OPTIONS.rims)}
            <label>Luces</label>${swatch('light', V.CUSTOM_OPTIONS.lights)}
            <label>Estela de impulso</label>${swatch('trail', V.CUSTOM_OPTIONS.trails)}
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-pk-veh]').forEach(b => b.addEventListener('click', () => {
        selectedVehicleId = b.dataset.pkVeh;
        renderGarage();
      }));
      root.querySelectorAll('[data-pk-cust]').forEach(b => b.addEventListener('click', () => {
        custom[b.dataset.pkCust] = b.dataset.val;
        V.saveCustom(custom);
        renderGarage();
      }));
      root.querySelector('[data-pk="back-menu"]')?.addEventListener('click', renderMenu);
    }

    function startRace(trackId) {
      cleanupWebGL();
      activeScreen = 'racing';
      const track = T.getTrack(trackId);

      root.innerHTML = `<div class="pk-stage" data-pk-stage>
        <div class="pk-hud">
          <div class="pk-hud-l">
            <span class="pk-chip pk-pos" data-pk-pos>1º</span>
            <span class="pk-chip" data-pk-lap>VUELTA 1/${track.laps}</span>
            <span class="pk-chip pk-clock" data-pk-clock>00:00.00</span>
            ${selectedMode === 'neondrift' ? '<span class="pk-chip pk-drift" data-pk-drift>0 DRIFT</span>' : ''}
          </div>
          <div class="pk-hud-r">
            <span class="pk-chip pk-track-chip">${esc(track.name)}</span>
            <button type="button" class="pk-mini-btn" data-pk="exit-race" aria-label="Volver al menú">✕</button>
          </div>
        </div>
        <div class="pk-countdown" data-pk-cd>3</div>
        <div class="pk-speed-cluster">
          <b data-pk-kmh>0</b><span>KM/H</span>
          <div class="pk-nitro-bar"><i data-pk-nitro></i></div>
        </div>
        <canvas class="pk-minimap" width="132" height="132" data-pk-map></canvas>
        <div class="pk-touch">
          <div class="pk-touch-l">
            <button type="button" class="pk-tbtn" data-pkt="left">◀</button>
            <button type="button" class="pk-tbtn" data-pkt="right">▶</button>
          </div>
          <div class="pk-touch-r">
            <button type="button" class="pk-tbtn pk-tbtn-sm" data-pkt="brake">FRENO</button>
            <button type="button" class="pk-tbtn pk-tbtn-drift" data-pkt="drift">DRIFT</button>
            <button type="button" class="pk-tbtn pk-tbtn-boost" data-pkt="boost">TURBO</button>
            <button type="button" class="pk-tbtn pk-tbtn-gas" data-pkt="accel">ACEL</button>
          </div>
        </div>
      </div>`;

      const stage = root.querySelector('[data-pk-stage]');
      stage.querySelector('[data-pk="exit-race"]')?.addEventListener('click', renderMenu);

      // Multitouch bindings
      stage.querySelectorAll('[data-pkt]').forEach(btn => {
        const key = btn.dataset.pkt;
        const on = e => { e.preventDefault(); touchState[key] = true; btn.classList.add('pressed'); };
        const off = e => { e.preventDefault(); touchState[key] = false; btn.classList.remove('pressed'); };
        btn.addEventListener('pointerdown', on, { signal: sig });
        btn.addEventListener('pointerup', off, { signal: sig });
        btn.addEventListener('pointercancel', off, { signal: sig });
        btn.addEventListener('pointerleave', off, { signal: sig });
      });

      // Initialize WebGL renderer
      try {
        renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
      } catch (_) {
        stage.innerHTML = '<div class="obby-fallback">WebGL no disponible en este dispositivo.</div>';
        return;
      }
      if (PBR && PBR.configureRenderer) PBR.configureRenderer(THREE, renderer, quality);
      else if (renderer.setPixelRatio) renderer.setPixelRatio(quality.dpr);

      const canvas = renderer.domElement;
      if (canvas) {
        canvas.className = 'pk-canvas';
        stage.insertBefore(canvas, stage.firstChild);
      }

      scene = new THREE.Scene();
      if (PBR && PBR.createAtmosphericSky) {
        sky = PBR.createAtmosphericSky(THREE, Object.assign({ radius: 260 }, track.sky));
        if (sky.background) scene.background = sky.background;
        if (sky.fog) scene.fog = sky.fog;
        if (sky.mesh) scene.add(sky.mesh);
      } else {
        scene.background = new THREE.Color(track.sky.midColor);
      }

      pbrSets = PBR ? {
        stone: PBR.createPBRTextureSet(THREE, 'stone', { size: quality.texSize, repeatX: 2, repeatY: 1 }),
        metal: PBR.createPBRTextureSet(THREE, 'metal', { size: quality.texSize }),
        platform: PBR.createPBRTextureSet(THREE, 'platform', { size: quality.texSize }),
        neon: PBR.createPBRTextureSet(THREE, 'neon', { size: quality.texSize, accent: '#' + track.colors.accent.toString(16).padStart(6, '0') })
      } : {};

      camera = new THREE.PerspectiveCamera(62, (stage.clientWidth || 800) / Math.max(1, stage.clientHeight || 500), 0.2, 380);
      const resize = () => {
        const w = stage.clientWidth || 800;
        const h = Math.max(1, stage.clientHeight || 500);
        camera.aspect = w / h;
        if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
        if (renderer.setSize) renderer.setSize(w, h, false);
      };
      resize();
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(stage); }

      const hemi = new THREE.HemisphereLight(track.sky.sunColor, track.colors.ground, track.theme === 'cyber' ? 0.95 : 1.15);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight(track.sky.sunColor, track.theme === 'cyber' ? 0.95 : 1.35);
      sun.position.set(42, 74, 34);
      if (quality.shadows) {
        sun.castShadow = true;
        if (sun.shadow && sun.shadow.mapSize) {
          sun.shadow.mapSize.width = quality.shadowMapSize;
          sun.shadow.mapSize.height = quality.shadowMapSize;
        }
      }
      scene.add(sun);

      scene.add(buildTrackScene(THREE, track, pbrSets, quality));

      if (PBR && PBR.createGPUParticleSystem) {
        gpuParticles = PBR.createGPUParticleSystem(THREE, { maxParticles: quality.maxParticles, pointScale: 240 });
        if (gpuParticles.supported && gpuParticles.points) scene.add(gpuParticles.points);
      }
      if (PBR && PBR.createSpeedLinesEffect) speedFx = PBR.createSpeedLinesEffect(stage);

      // Simulation setup
      simCtrl = P.createRaceSim({
        trackId: track.id,
        mode: selectedMode,
        difficulty: selectedDiff,
        playerVehicleId: selectedVehicleId,
        botCount: selectedBotCount,
        laps: track.laps
      });
      const sim = simCtrl.sim;

      // Build 3D meshes for all racers
      sim.racers.forEach(r => {
        const vm = V.buildVehicleMesh(THREE, r.vehicle, r.isPlayer ? custom : null, pbrSets, quality);
        vm.root.position.set(r.x, r.y, r.z);
        vm.root.rotation.y = r.heading;
        scene.add(vm.root);
        racerMeshes.set(r.id, vm);
      });

      if (audio) {
        audio.startEngine(sim.player.params.isHover);
        audio.startMusic(selectedMode);
      }

      const elPos = stage.querySelector('[data-pk-pos]');
      const elLap = stage.querySelector('[data-pk-lap]');
      const elClock = stage.querySelector('[data-pk-clock]');
      const elDrift = stage.querySelector('[data-pk-drift]');
      const elCd = stage.querySelector('[data-pk-cd]');
      const elKmh = stage.querySelector('[data-pk-kmh]');
      const elNitro = stage.querySelector('[data-pk-nitro]');
      const mapCv = stage.querySelector('[data-pk-map]');
      const mapCtx = mapCv && mapCv.getContext ? mapCv.getContext('2d') : null;

      // Compute minimap bounds
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      track.samples.forEach(s => {
        if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
        if (s.z < minZ) minZ = s.z; if (s.z > maxZ) maxZ = s.z;
      });
      const mapSpan = Math.max(maxX - minX, maxZ - minZ, 1);

      function drawMinimap() {
        if (!mapCtx) return;
        const W = mapCv.width, H = mapCv.height, pad = 12;
        const sx = x => pad + ((x - minX) / mapSpan) * (W - pad * 2);
        const sz = z => pad + ((z - minZ) / mapSpan) * (H - pad * 2);
        mapCtx.clearRect(0, 0, W, H);
        mapCtx.strokeStyle = 'rgba(255,255,255,0.45)';
        mapCtx.lineWidth = 4;
        mapCtx.beginPath();
        track.samples.forEach((s, i) => {
          if (i === 0) mapCtx.moveTo(sx(s.x), sz(s.z));
          else mapCtx.lineTo(sx(s.x), sz(s.z));
        });
        mapCtx.closePath();
        mapCtx.stroke();
        sim.racers.forEach(r => {
          mapCtx.fillStyle = r.isPlayer ? '#00e5ff' : '#ff5e9c';
          mapCtx.beginPath();
          mapCtx.arc(sx(r.x), sz(r.z), r.isPlayer ? 4.5 : 3, 0, Math.PI * 2);
          mapCtx.fill();
        });
      }

      let lastCd = 4;
      let lastNow = performance.now();
      let camPos = { x: sim.player.x + Math.sin(sim.player.heading) * 11, y: sim.player.y + 5.2, z: sim.player.z + Math.cos(sim.player.heading) * 11 };

      function loop(now) {
        if (destroyed || activeScreen !== 'racing') return;
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        if (api.paused) { renderer.render(scene, camera); return; }

        const inp = {
          throttle: (keys.has('KeyW') || keys.has('ArrowUp') || touchState.accel) ? 1 : 0,
          brake: (keys.has('KeyS') || keys.has('ArrowDown') || touchState.brake) ? 1 : 0,
          steer: ((keys.has('KeyD') || keys.has('ArrowRight') || touchState.right) ? 1 : 0) - ((keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left) ? 1 : 0),
          drift: keys.has('Space') || touchState.drift,
          boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.boost
        };

        const evs = simCtrl.step(dt, inp);
        evs.forEach(ev => {
          if (ev.type === 'go') { if (audio) audio.play('go'); if (elCd) elCd.textContent = '¡YA!'; setTimeout(() => { if (elCd) elCd.hidden = true; }, 650); }
          else if (ev.type === 'boost') { if (audio) audio.play('boost'); }
          else if (ev.type === 'drift_charge') { if (audio) audio.play(ev.level === 2 ? 'charge2' : 'charge1'); }
          else if (ev.type === 'collision') { if (audio) audio.play('collision'); }
          else if (ev.type === 'lap') { if (audio) audio.play('lap'); }
          else if (ev.type === 'finish' && ev.isPlayer) {
            if (audio) audio.play('win');
            showResults(track);
          }
        });

        if (!sim.started && elCd) {
          const cVal = Math.ceil(sim.countdownSec);
          if (cVal !== lastCd && cVal > 0) {
            lastCd = cVal;
            elCd.textContent = String(cVal);
            if (audio) audio.play('countdown');
          }
        }

        // Sync 3D vehicle meshes
        sim.racers.forEach(r => {
          const vm = racerMeshes.get(r.id);
          if (!vm) return;
          vm.root.position.set(r.x, r.y + (vm.isHover ? Math.sin(now * 0.008 + r.rank) * 0.14 : 0), r.z);
          vm.root.rotation.y = r.heading;
          vm.chassisGroup.rotation.z = r.bodyRoll;
          vm.chassisGroup.rotation.x = r.bodyPitch;
          vm.frontSteers.forEach(pv => { pv.rotation.y = -r.steerVisual * 0.42; });
          vm.wheels.forEach(w => { w.rotation.x = -r.wheelSpin; });
          const flScale = r.boostTimer > 0 ? (1.6 + Math.sin(now * 0.05) * 0.35) : (r.speed > 5 ? 0.65 : 0.25);
          vm.flames.forEach(f => f.scale.set(r.boostTimer > 0 ? 1.25 : 0.8, flScale, r.boostTimer > 0 ? 1.25 : 0.8));
          if (vm.brakeLightMat) vm.brakeLightMat.emissiveIntensity = r.braking ? 1.8 : 0.45;
        });

        const pl = sim.player;
        if (audio) audio.updateEngine(pl.speed, pl.params.maxSpeed, pl.drifting, pl.params.isHover);

        // GPU Particles: drift sparks, desert sand, boost trail
        if (gpuParticles && gpuParticles.supported) {
          if (pl.drifting && pl.speed > 10) {
            const col = pl.driftLevel === 2 ? 0xfacc15 : (pl.driftLevel === 1 ? 0x00e5ff : 0xe2e8f0);
            gpuParticles.emitTrail(pl.x, pl.y + 0.3, pl.z, col, { count: 2, size: 0.72, life: 0.35, gravity: -3 });
          }
          if (pl.boostTimer > 0) {
            const pvm = racerMeshes.get(pl.id);
            gpuParticles.emitTrail(pl.x + Math.sin(pl.heading) * 1.8, pl.y + 0.65, pl.z + Math.cos(pl.heading) * 1.8, pvm ? pvm.trailHex : 0x00e5ff, { count: 2, size: 0.9, life: 0.38, gravity: 0.5 });
          }
          if (track.theme === 'desert' && Math.random() < 0.35) {
            gpuParticles.emitTrail(pl.x + (Math.random() - 0.5) * 32, pl.y + 2 + Math.random() * 6, pl.z + (Math.random() - 0.5) * 32, 0xfde68a, { count: 1, size: 1.0, life: 1.1, gravity: -0.4, vx: 6 });
          }
          gpuParticles.update(dt);
        }

        // Dynamic camera & FOV + radial speed FX
        const camBack = pl.boostTimer > 0 ? 11.4 : 10.2;
        const driftYawOffset = pl.drifting ? pl.driftDir * 0.14 : 0;
        const tx = pl.x + Math.sin(pl.heading + driftYawOffset) * camBack;
        const ty = pl.y + 4.9;
        const tz = pl.z + Math.cos(pl.heading + driftYawOffset) * camBack;
        const f = 1 - Math.exp(-8.5 * dt);
        camPos.x += (tx - camPos.x) * f;
        camPos.y += (ty - camPos.y) * f;
        camPos.z += (tz - camPos.z) * f;
        camera.position.set(camPos.x, camPos.y, camPos.z);
        camera.lookAt(pl.x - Math.sin(pl.heading) * 4.5, pl.y + 1.35, pl.z - Math.cos(pl.heading) * 4.5);

        const spdRatio = clamp((pl.speed - 28) / 20 + (pl.boostTimer > 0 ? 0.55 : 0), 0, 1);
        if ('fov' in camera && typeof camera.updateProjectionMatrix === 'function') {
          const tFov = 62 + spdRatio * 12;
          if (Math.abs(camera.fov - tFov) > 0.08) { camera.fov += (tFov - camera.fov) * Math.min(1, dt * 8); camera.updateProjectionMatrix(); }
        }
        if (speedFx) speedFx.update(spdRatio * (quality.tier === 'low' ? 0.5 : 0.9));
        if (sky) sky.update(camera.position, now * 0.001);

        // HUD DOM updates
        if (elPos) elPos.textContent = pl.rank + 'º';
        if (elLap) elLap.textContent = `VUELTA ${pl.lap}/${sim.totalLaps}`;
        if (elClock) elClock.textContent = fmtMs(sim.elapsedMs);
        if (elDrift) elDrift.textContent = `${pl.driftScore} DRIFT`;
        if (elKmh) elKmh.textContent = String(Math.round(Math.abs(pl.speed) * 3.6));
        if (elNitro) elNitro.style.width = Math.round(pl.boostEnergy) + '%';
        api.setTime(Math.floor(sim.elapsedMs / 1000));
        api.setStatus(`${pl.rank}º · V${pl.lap}/${sim.totalLaps}`);
        drawMinimap();

        renderer.render(scene, camera);
      }

      rafId = requestAnimationFrame(loop);
    }

    function showResults(track) {
      activeScreen = 'results';
      if (audio) audio.stopMusic();
      const results = simCtrl.getResults();
      const me = results.find(r => r.isPlayer) || results[0];
      const recInfo = (selectedMode === 'timetrial' || selectedMode === 'neondrift')
        ? P.saveTimeRecord(track.id, me.finishMs, me.bestLapMs, selectedMode)
        : null;

      let gpState = null;
      if (cup && cup.active) {
        gpState = P.recordGrandPrixRace(cup, results);
      }

      const finalScore = Math.max(500, Math.round(
        (results.length - me.rank + 1) * 1200 +
        (selectedMode === 'neondrift' ? me.driftScore * 2 : 0) +
        Math.max(0, 120000 - me.finishMs) * 0.04
      ));
      api.setScore(finalScore);

      const hasNextGp = gpState && !gpState.finishedCup;
      const ov = document.createElement('div');
      ov.className = 'pk-results-overlay';
      ov.innerHTML = `<div class="pk-results-card">
        <span class="pk-kicker">${hasNextGp ? `GRAND PRIX · CARRERA ${cup.raceIndex}/4` : 'FINAL DE CARRERA'}</span>
        <h2>${me.rank === 1 ? '🥇 ¡VICTORIA!' : `POSICIÓN ${me.rank}º`}</h2>
        <p>${esc(track.name)} · Tiempo: <b>${fmtMs(me.finishMs)}</b>${me.bestLapMs ? ' · Mejor vuelta: <b>' + fmtMs(me.bestLapMs) + '</b>' : ''}${recInfo && recInfo.isNew ? ' · 🏆 ¡Nuevo récord!' : ''}</p>
        <div class="pk-res-list">
          ${results.map(r => `<div class="pk-res-row ${r.isPlayer ? 'is-me' : ''}"><span>#${r.rank}</span><b>${esc(r.name)}</b><em>${fmtMs(r.finishMs)}</em></div>`).join('')}
        </div>
        ${gpState && gpState.finishedCup ? `<div class="pk-cup-standings"><h3>🏆 Clasificación final del Grand Prix</h3>${gpState.table.map((t, i) => `<div class="pk-res-row ${t.isPlayer ? 'is-me' : ''}"><span>${i + 1}º</span><b>${esc(t.name)}</b><em>${t.points} pts</em></div>`).join('')}</div>` : ''}
        <div class="pk-res-actions">
          ${hasNextGp ? `<button type="button" class="btn btn-primary btn-sm" data-pk-next>Siguiente carrera →</button>` : `<button type="button" class="btn btn-primary btn-sm" data-pk-menu>Menú principal</button>`}
          <button type="button" class="btn btn-coral btn-sm" data-pk-end>Terminar y cobrar</button>
        </div>
      </div>`;
      root.appendChild(ov);

      ov.querySelector('[data-pk-next]')?.addEventListener('click', () => startRace(cup.trackOrder[cup.raceIndex]));
      ov.querySelector('[data-pk-menu]')?.addEventListener('click', renderMenu);
      ov.querySelector('[data-pk-end]')?.addEventListener('click', () => {
        cleanupWebGL();
        api.end(finalScore, { win: me.rank === 1 });
      });
    }

    window.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (e.preventDefault) e.preventDefault();
      }
      keys.add(e.code);
    }, { signal: sig });
    window.addEventListener('keyup', e => { keys.delete(e.code); }, { signal: sig });
    window.addEventListener('blur', () => {
      keys.clear();
      Object.keys(touchState).forEach(k => { touchState[k] = false; });
    }, { signal: sig });

    renderMenu();

    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        ac.abort();
        cleanupWebGL();
        if (audio) audio.dispose();
        container.innerHTML = '';
      }
    };
  };
})();

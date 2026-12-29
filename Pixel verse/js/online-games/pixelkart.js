/* PIXELVERSE — online 3D game: pixelkart (PIXEL KART Online 2–8 players)
   Lazily loads Three.js, pbr-kit and js/games/kart/*, reuses PBR tracks & vehicles,
   runs local prediction with smooth remote interpolation, live minimap, floating
   name sprites and complete WebGL cleanup on destroy(). */
(function () {
  'use strict';
  const PV = window.PV;

  const SEND_MS = 55;
  const RIVAL_COLORS = ['#ff5e9c', '#facc15', '#4ade80', '#a78bfa', '#fb923c', '#38bdf8', '#f472b6', '#22d3ee'];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function shortAngleDelta(from, to) {
    let d = to - from;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function fmtMs(ms) {
    const t = Math.max(0, Math.round(ms || 0));
    const m = Math.floor(t / 60000);
    const s = Math.floor((t % 60000) / 1000);
    const dec = Math.floor((t % 1000) / 10);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(dec).padStart(2, '0');
  }

  function disposeSceneFallback(scene) {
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

  function createNameSprite(THREE, text, rank, accentColor, connected) {
    if (typeof document === 'undefined' || !THREE.Sprite || !THREE.SpriteMaterial || !THREE.CanvasTexture) return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 64;
      const c2d = cv.getContext('2d');
      if (!c2d) return null;
      const draw = (labelText, rk, isConn) => {
        c2d.clearRect(0, 0, 256, 64);
        c2d.fillStyle = isConn ? 'rgba(7, 11, 24, 0.84)' : 'rgba(30, 41, 59, 0.72)';
        c2d.strokeStyle = isConn ? (accentColor || '#00e5ff') : '#94a3b8';
        c2d.lineWidth = 4;
        c2d.fillRect(8, 12, 240, 40);
        c2d.strokeRect(8, 12, 240, 40);
        c2d.font = 'bold 22px sans-serif';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillStyle = isConn ? '#ffffff' : '#cbd5e1';
        const prefix = rk ? (rk + 'º ') : '';
        const suffix = isConn ? '' : ' [OFF]';
        c2d.fillText((prefix + String(labelText || 'PILOTO').slice(0, 10) + suffix), 128, 33);
      };
      draw(text, rank, connected);
      const tex = new THREE.CanvasTexture(cv);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(3.4, 0.85, 1);
      sp.position.set(0, 2.75, 0);
      sp.userData = {
        canvas: cv,
        tex,
        rank,
        connected,
        update(nextRank, isConn) {
          if (sp.userData.rank === nextRank && sp.userData.connected === isConn) return;
          sp.userData.rank = nextRank;
          sp.userData.connected = isConn;
          draw(text, nextRank, isConn);
          if (tex) tex.needsUpdate = true;
        }
      };
      return sp;
    } catch (_) {
      return null;
    }
  }

  function buildTrackFallback(THREE, track) {
    const g = new THREE.Group();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: track.colors.ground, roughness: 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    g.add(ground);
    return g;
  }

  function pixelKartOnlineFactory(ctx) {
    const root = ctx.mountEl;
    const perfMode = typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('perf-mode');
    const ac = new AbortController();
    const sig = ac.signal;

    let destroyed = false;
    let rafId = 0;
    let state = null;
    let threeReady = false;
    let renderer = null;
    let scene = null;
    let camera = null;
    let sky = null;
    let gpuParticles = null;
    let speedFx = null;
    let pbrSets = {};
    let ro = null;
    let audio = null;
    let simCtrl = null;
    let track = null;
    let localCustom = null;
    let customSent = false;
    let lastSendAt = 0;
    let lastCdVal = 4;
    let bannerTimer = 0;
    let builtTrackId = null;
    let localMeshKey = '';
    const racerEntries = new Map(); // userId -> { vm, sprite, curX..targetYaw, speed, steer, drift, boost, lap, rank, connected, finished, color, customKey, vehicleId }

    const keys = new Set();
    const touchState = { left: false, right: false, accel: false, brake: false, drift: false, boost: false };

    root.innerHTML =
      '<div class="pk-stage" data-pk-stage>' +
        '<div class="pk-online-banner" data-pk-banner hidden></div>' +
        '<div class="hs-loading" data-pk-loading>CARGANDO CIRCUITO 3D…</div>' +
        '<div class="pk-hud">' +
          '<div class="pk-hud-l">' +
            '<span class="pk-chip pk-pos" data-pk-pos>1º/2</span>' +
            '<span class="pk-chip" data-pk-lap>VUELTA 1/3</span>' +
            '<span class="pk-chip pk-clock" data-pk-clock>00:00.00</span>' +
            '<span class="pk-chip pk-mode-chip" data-pk-mode>KARTS</span>' +
            '<span class="pk-chip pk-drift" data-pk-drift hidden>0 DRIFT</span>' +
          '</div>' +
          '<div class="pk-hud-r">' +
            '<span class="pk-chip pk-track-chip" data-pk-track>—</span>' +
          '</div>' +
        '</div>' +
        '<div class="pk-countdown" data-pk-cd>3</div>' +
        '<div class="pk-speed-cluster">' +
          '<b data-pk-kmh>0</b><span>KM/H</span>' +
          '<div class="pk-nitro-bar"><i data-pk-nitro></i></div>' +
        '</div>' +
        '<canvas class="pk-minimap" width="132" height="132" data-pk-map></canvas>' +
        '<div class="pk-touch">' +
          '<div class="pk-touch-l">' +
            '<button type="button" class="pk-tbtn" data-pkt="left">◀</button>' +
            '<button type="button" class="pk-tbtn" data-pkt="right">▶</button>' +
          '</div>' +
          '<div class="pk-touch-r">' +
            '<button type="button" class="pk-tbtn pk-tbtn-sm" data-pkt="brake">FRENO</button>' +
            '<button type="button" class="pk-tbtn pk-tbtn-drift" data-pkt="drift">DRIFT</button>' +
            '<button type="button" class="pk-tbtn pk-tbtn-boost" data-pkt="boost">TURBO</button>' +
            '<button type="button" class="pk-tbtn pk-tbtn-gas" data-pkt="accel">ACEL</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    const stage = root.querySelector('[data-pk-stage]');
    const loadingEl = root.querySelector('[data-pk-loading]');
    const elBanner = root.querySelector('[data-pk-banner]');
    const elPos = root.querySelector('[data-pk-pos]');
    const elLap = root.querySelector('[data-pk-lap]');
    const elClock = root.querySelector('[data-pk-clock]');
    const elMode = root.querySelector('[data-pk-mode]');
    const elDrift = root.querySelector('[data-pk-drift]');
    const elTrack = root.querySelector('[data-pk-track]');
    const elCd = root.querySelector('[data-pk-cd]');
    const elKmh = root.querySelector('[data-pk-kmh]');
    const elNitro = root.querySelector('[data-pk-nitro]');
    const mapCv = root.querySelector('[data-pk-map]');
    const mapCtx = mapCv && mapCv.getContext ? mapCv.getContext('2d') : null;

    function showBanner(text, ms) {
      if (!elBanner) return;
      elBanner.textContent = text;
      elBanner.hidden = false;
      bannerTimer = (ms || 2200) / 1000;
    }

    function bindInputs() {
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

      const btns = stage.querySelectorAll ? stage.querySelectorAll('[data-pkt]') : [];
      btns.forEach(btn => {
        const key = btn.dataset.pkt;
        const on = e => { e.preventDefault(); touchState[key] = true; btn.classList.add('pressed'); };
        const off = e => { e.preventDefault(); touchState[key] = false; btn.classList.remove('pressed'); };
        btn.addEventListener('pointerdown', on, { signal: sig });
        btn.addEventListener('pointerup', off, { signal: sig });
        btn.addEventListener('pointercancel', off, { signal: sig });
        btn.addEventListener('pointerleave', off, { signal: sig });
      });
    }
    bindInputs();

    function ensureDeps() {
      const hasKart = window.PV_KART && window.PV_KART.tracks && window.PV_KART.vehicles && window.PV_KART.physics;
      const pThree = PV.loadThree ? PV.loadThree() : Promise.resolve(window.THREE);
      const pPbr = PV.loadPbrKit ? PV.loadPbrKit() : Promise.resolve(window.PV_PBR || null);
      const pKart = (!hasKart && PV.loadGame) ? PV.loadGame('pixelkart') : Promise.resolve(true);
      return Promise.all([pThree, pPbr, pKart]).then(([THREE]) => {
        if (!THREE || !THREE.Scene || !window.PV_KART) {
          throw new Error('Motor 3D o módulos de Pixel Kart no disponibles');
        }
        return THREE;
      });
    }

    function sendState(force) {
      if (!state || !simCtrl || !ctx.socket || state.phase !== 'racing') return;
      const now = performance.now();
      if (!force && now - lastSendAt < SEND_MS) return;
      lastSendAt = now;
      const pl = simCtrl.sim.player;
      ctx.socket.emit('game:action', {
        matchId: ctx.matchId,
        type: 'state',
        payload: {
          x: Math.round(pl.x * 100) / 100,
          y: Math.round(pl.y * 100) / 100,
          z: Math.round(pl.z * 100) / 100,
          yaw: Math.round(pl.heading * 1000) / 1000,
          speed: Math.round(pl.speed * 10) / 10,
          steer: Math.round(pl.steerVisual * 100) / 100,
          drift: !!pl.drifting,
          boost: pl.boostTimer > 0,
          driftScore: Math.round(pl.driftScore || 0)
        }
      });
    }

    function syncLocalFromServer(s) {
      if (!simCtrl || !s || !s.you) return;
      const pl = simCtrl.sim.player;
      const you = s.you;
      pl.x = you.x;
      pl.y = you.y;
      pl.z = you.z;
      pl.heading = you.yaw;
      pl.sampleIdx = you.sampleIdx != null ? you.sampleIdx : pl.sampleIdx;
      pl.lap = you.lap || 1;
      pl.finished = !!you.finished;
      pl.finishMs = you.finishMs || null;
      pl.bestLapMs = you.bestLapMs || null;
      pl.driftScore = you.driftScore || 0;
      if (Array.isArray(you.passedCheckpoints)) {
        pl.passedSectors = new Set(you.passedCheckpoints);
      }
      if (you.rank) pl.rank = you.rank;
    }

    function ensureWorld(s) {
      if (destroyed || !threeReady || !s || !window.THREE || !window.PV_KART) return;
      if (builtTrackId === s.trackId && scene) return;

      const THREE = window.THREE;
      const K = window.PV_KART;
      const T = K.tracks, V = K.vehicles, P = K.physics;
      const PBR = (window.PV_PBR && window.PV_PBR.createPBRTextureSet) ? window.PV_PBR : null;
      const quality = PBR
        ? PBR.detectQuality({ perfMode })
        : { tier: perfMode ? 'low' : 'high', perfMode, texSize: 128, dpr: 1, antialias: !perfMode, shadows: !perfMode, shadowMapSize: 512, maxParticles: 120, bumpScale: 0.08 };

      builtTrackId = s.trackId;
      track = T.getTrack(s.trackId);
      localCustom = V.loadCustom();

      if (loadingEl) loadingEl.hidden = true;
      if (elTrack) elTrack.textContent = track.name;
      if (elMode) elMode.textContent = s.mode === 'neon' ? 'NEON DRIFT' : 'KARTS';
      if (elDrift) elDrift.hidden = s.mode !== 'neon';

      try {
        renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
      } catch (_) {
        if (loadingEl) { loadingEl.hidden = false; loadingEl.textContent = 'WebGL no disponible en este dispositivo.'; }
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
        if (!camera || !renderer) return;
        const w = stage.clientWidth || 800;
        const h = Math.max(1, stage.clientHeight || 500);
        camera.aspect = w / h;
        if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
        if (renderer.setSize) renderer.setSize(w, h, false);
      };
      resize();
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(stage); }
      window.addEventListener('resize', resize, { signal: sig });

      scene.add(new THREE.HemisphereLight(track.sky.sunColor, track.colors.ground, track.theme === 'cyber' ? 0.95 : 1.15));
      const sun = new THREE.DirectionalLight(track.sky.sunColor, track.theme === 'cyber' ? 0.95 : 1.35);
      sun.position.set(42, 74, 34);
      if (quality.shadows && sun.shadow && sun.shadow.mapSize) {
        sun.castShadow = true;
        sun.shadow.mapSize.width = quality.shadowMapSize;
        sun.shadow.mapSize.height = quality.shadowMapSize;
      }
      scene.add(sun);

      const trackMesh = (K.scene && typeof K.scene.buildTrackScene === 'function')
        ? K.scene.buildTrackScene(THREE, track, pbrSets, quality)
        : buildTrackFallback(THREE, track);
      scene.add(trackMesh);

      if (PBR && PBR.createGPUParticleSystem) {
        gpuParticles = PBR.createGPUParticleSystem(THREE, { maxParticles: quality.maxParticles, pointScale: 240 });
        if (gpuParticles.supported && gpuParticles.points) scene.add(gpuParticles.points);
      }
      if (PBR && PBR.createSpeedLinesEffect) speedFx = PBR.createSpeedLinesEffect(stage);

      const myVehId = (s.you && s.you.vehicleId) || (s.mode === 'neon' ? 'hyper_pulse' : 'turbo_bolt');
      simCtrl = P.createRaceSim({
        trackId: s.trackId,
        mode: s.mode === 'neon' ? 'neondrift' : 'quick',
        playerVehicleId: myVehId,
        botCount: 0,
        laps: s.totalLaps
      });
      simCtrl.sim.started = s.phase === 'racing';
      syncLocalFromServer(s);

      if (!customSent) {
        customSent = true;
        ctx.action('custom', localCustom, { silent: true });
      }

      if (K.audio && typeof K.audio.createKartAudio === 'function') {
        audio = K.audio.createKartAudio();
        audio.startEngine(simCtrl.sim.player.params.isHover);
        audio.startMusic(s.mode === 'neon' ? 'neondrift' : 'quick');
      }

      syncRacerMeshes(s, quality);
      startLoop(quality);
    }

    function syncRacerMeshes(s, quality) {
      if (!scene || !window.THREE || !window.PV_KART || !s || !Array.isArray(s.players)) return;
      const THREE = window.THREE;
      const V = window.PV_KART.vehicles;
      const q = quality || { perfMode };

      s.players.forEach((p, idx) => {
        const isMe = p.userId === ctx.me;
        const vehId = p.vehicleId || (s.mode === 'neon' ? 'hyper_pulse' : 'turbo_bolt');
        const cust = isMe ? localCustom : (p.custom || null);
        const key = vehId + ':' + JSON.stringify(cust || {});
        let entry = racerEntries.get(p.userId);

        if (!entry) {
          const vm = V.buildVehicleMesh(THREE, V.getVehicle(vehId), cust, pbrSets, q);
          vm.root.position.set(p.x || 0, p.y || 0, p.z || 0);
          vm.root.rotation.y = p.yaw || 0;
          let sprite = null;
          if (!isMe) {
            sprite = createNameSprite(THREE, p.name, p.rank, RIVAL_COLORS[idx % RIVAL_COLORS.length], p.connected !== false);
            if (sprite) vm.root.add(sprite);
          }
          scene.add(vm.root);
          entry = {
            vm,
            sprite,
            vehicleId: vehId,
            customKey: key,
            color: isMe ? '#00e5ff' : RIVAL_COLORS[idx % RIVAL_COLORS.length],
            curX: p.x || 0, curY: p.y || 0, curZ: p.z || 0, curYaw: p.yaw || 0,
            targetX: p.x || 0, targetY: p.y || 0, targetZ: p.z || 0, targetYaw: p.yaw || 0,
            speed: p.speed || 0,
            steer: p.steer || 0,
            drift: !!p.drift,
            boost: !!p.boost,
            lap: p.lap || 1,
            rank: p.rank || (idx + 1),
            connected: p.connected !== false,
            finished: !!p.finished,
            left: !!p.left,
            wheelSpin: 0
          };
          racerEntries.set(p.userId, entry);
          if (isMe) localMeshKey = key;
        } else {
          if (entry.customKey !== key && !isMe) {
            scene.remove(entry.vm.root);
            const vm = V.buildVehicleMesh(THREE, V.getVehicle(vehId), cust, pbrSets, q);
            if (entry.sprite) vm.root.add(entry.sprite);
            vm.root.position.set(entry.curX, entry.curY, entry.curZ);
            vm.root.rotation.y = entry.curYaw;
            scene.add(vm.root);
            entry.vm = vm;
            entry.customKey = key;
            entry.vehicleId = vehId;
          }
          entry.targetX = p.x != null ? p.x : entry.targetX;
          entry.targetY = p.y != null ? p.y : entry.targetY;
          entry.targetZ = p.z != null ? p.z : entry.targetZ;
          entry.targetYaw = p.yaw != null ? p.yaw : entry.targetYaw;
          entry.speed = p.speed || 0;
          entry.steer = p.steer || 0;
          entry.drift = !!p.drift;
          entry.boost = !!p.boost;
          entry.lap = p.lap || entry.lap;
          entry.rank = p.rank || entry.rank;
          entry.connected = p.connected !== false;
          entry.finished = !!p.finished;
          entry.left = !!p.left;
          entry.vm.root.visible = !entry.left;
          if (entry.sprite && entry.sprite.userData && entry.sprite.userData.update) {
            entry.sprite.userData.update(entry.rank, entry.connected);
          }
        }
      });
    }

    function startLoop(quality) {
      if (rafId || destroyed) return;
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

        racerEntries.forEach((e, uid) => {
          if (e.left) return;
          const isMe = uid === ctx.me;
          const pl = simCtrl.sim.player;
          const px = isMe ? pl.x : e.curX;
          const pz = isMe ? pl.z : e.curZ;
          mapCtx.fillStyle = isMe ? '#00e5ff' : (e.connected ? e.color : 'rgba(148,163,184,0.55)');
          mapCtx.beginPath();
          mapCtx.arc(sx(px), sz(pz), isMe ? 5 : 3.5, 0, Math.PI * 2);
          mapCtx.fill();
        });
      }

      const pl0 = simCtrl.sim.player;
      const camPos = { x: pl0.x + Math.sin(pl0.heading) * 10.5, y: pl0.y + 5.2, z: pl0.z + Math.cos(pl0.heading) * 10.5 };
      let lastNow = performance.now();

      function loop(now) {
        if (destroyed) return;
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;

        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0 && elBanner) elBanner.hidden = true;
        }

        const pl = simCtrl.sim.player;
        const racing = !!(state && state.phase === 'racing');

        if (state && state.phase === 'countdown' && elCd) {
          const remMs = ctx.remaining(state.countdownEndsAt);
          const cVal = Math.max(1, Math.ceil(remMs / 1000));
          elCd.hidden = false;
          elCd.textContent = String(cVal);
          if (cVal !== lastCdVal) {
            lastCdVal = cVal;
            if (audio) audio.play('countdown');
          }
        }

        if (racing) {
          simCtrl.sim.started = true;
          const inp = pl.finished
            ? { throttle: 0.35, brake: 0, steer: 0, drift: false, boost: false }
            : {
                throttle: (keys.has('KeyW') || keys.has('ArrowUp') || touchState.accel) ? 1 : 0,
                brake: (keys.has('KeyS') || keys.has('ArrowDown') || touchState.brake) ? 1 : 0,
                steer: ((keys.has('KeyD') || keys.has('ArrowRight') || touchState.right) ? 1 : 0) - ((keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left) ? 1 : 0),
                drift: keys.has('Space') || touchState.drift,
                boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.boost
              };
          const evs = simCtrl.step(dt, inp);
          evs.forEach(ev => {
            if (ev.type === 'boost' && audio) audio.play('boost');
            else if (ev.type === 'drift_charge' && audio) audio.play(ev.level === 2 ? 'charge2' : 'charge1');
            else if (ev.type === 'collision' && audio) audio.play('collision');
          });
          sendState(false);
        }

        // Sync local vehicle mesh
        const myEntry = racerEntries.get(ctx.me);
        if (myEntry) {
          const vm = myEntry.vm;
          vm.root.position.set(pl.x, pl.y + (vm.isHover ? Math.sin(now * 0.008) * 0.14 : 0), pl.z);
          vm.root.rotation.y = pl.heading;
          vm.chassisGroup.rotation.z = pl.bodyRoll;
          vm.chassisGroup.rotation.x = pl.bodyPitch;
          vm.frontSteers.forEach(pv => { pv.rotation.y = -pl.steerVisual * 0.42; });
          vm.wheels.forEach(w => { w.rotation.x = -pl.wheelSpin; });
          const flScale = pl.boostTimer > 0 ? (1.6 + Math.sin(now * 0.05) * 0.35) : (pl.speed > 5 ? 0.65 : 0.25);
          vm.flames.forEach(f => f.scale.set(pl.boostTimer > 0 ? 1.25 : 0.8, flScale, pl.boostTimer > 0 ? 1.25 : 0.8));
          if (vm.brakeLightMat) vm.brakeLightMat.emissiveIntensity = pl.braking ? 1.8 : 0.45;
        }

        // Smoothly interpolate rival vehicles
        const lerpF = 1 - Math.exp(-12 * dt);
        racerEntries.forEach((e, uid) => {
          if (uid === ctx.me || e.left) return;
          e.curX += (e.targetX - e.curX) * lerpF;
          e.curY += (e.targetY - e.curY) * lerpF;
          e.curZ += (e.targetZ - e.curZ) * lerpF;
          e.curYaw += shortAngleDelta(e.curYaw, e.targetYaw) * lerpF;
          e.wheelSpin += (e.speed / 0.38) * dt;
          const vm = e.vm;
          vm.root.position.set(e.curX, e.curY + (vm.isHover ? Math.sin(now * 0.008 + e.rank) * 0.14 : 0), e.curZ);
          vm.root.rotation.y = e.curYaw;
          vm.frontSteers.forEach(pv => { pv.rotation.y = -e.steer * 0.42; });
          vm.wheels.forEach(w => { w.rotation.x = -e.wheelSpin; });
          const flScale = e.boost ? (1.55 + Math.sin(now * 0.05) * 0.3) : (e.speed > 5 ? 0.6 : 0.25);
          vm.flames.forEach(f => f.scale.set(e.boost ? 1.2 : 0.8, flScale, e.boost ? 1.2 : 0.8));
        });

        if (audio) audio.updateEngine(pl.speed, pl.params.maxSpeed, pl.drifting, pl.params.isHover);

        if (gpuParticles && gpuParticles.supported) {
          if (pl.drifting && pl.speed > 10) {
            const col = pl.driftLevel === 2 ? 0xfacc15 : (pl.driftLevel === 1 ? 0x00e5ff : 0xe2e8f0);
            gpuParticles.emitTrail(pl.x, pl.y + 0.3, pl.z, col, { count: 2, size: 0.72, life: 0.35, gravity: -3 });
          }
          if (pl.boostTimer > 0 && myEntry) {
            gpuParticles.emitTrail(pl.x + Math.sin(pl.heading) * 1.8, pl.y + 0.65, pl.z + Math.cos(pl.heading) * 1.8, myEntry.vm.trailHex, { count: 2, size: 0.9, life: 0.38, gravity: 0.5 });
          }
          gpuParticles.update(dt);
        }

        // Dynamic camera & FOV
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

        // HUD DOM
        const you = state && state.you;
        const activeCount = state && Array.isArray(state.players) ? state.players.filter(p => !p.left).length : 1;
        const rk = (you && you.rank) || pl.rank || 1;
        const lap = (you && you.lap) || pl.lap || 1;
        const totalLaps = (state && state.totalLaps) || simCtrl.sim.totalLaps;
        if (elPos) elPos.textContent = rk + 'º/' + activeCount;
        if (elLap) elLap.textContent = 'VUELTA ' + lap + '/' + totalLaps;
        if (elClock) {
          const elapsed = state && state.raceStartedAt ? Math.max(0, ctx.serverNow() - state.raceStartedAt) : 0;
          elClock.textContent = fmtMs(elapsed);
        }
        if (elDrift && state && state.mode === 'neon') elDrift.textContent = Math.round(pl.driftScore || 0) + ' DRIFT';
        if (elKmh) elKmh.textContent = String(Math.round(Math.abs(pl.speed) * 3.6));
        if (elNitro) elNitro.style.width = Math.round(pl.boostEnergy) + '%';

        drawMinimap();
        renderer.render(scene, camera);
      }
      rafId = requestAnimationFrame(loop);
    }

    ensureDeps().then(() => {
      if (destroyed) return;
      threeReady = true;
      if (state) ensureWorld(state);
    }).catch(() => {
      if (!destroyed && loadingEl) {
        loadingEl.hidden = false;
        loadingEl.textContent = 'No se pudo cargar el motor 3D de Pixel Kart.';
      }
    });

    return {
      update(s) {
        if (destroyed || !s) return;
        const prevPhase = state ? state.phase : '';
        state = s;
        ensureWorld(s);
        if (simCtrl && s.you) {
          // Authoritative lap/finish correction & large position desync reconciliation
          const pl = simCtrl.sim.player;
          pl.lap = s.you.lap || pl.lap;
          pl.rank = s.you.rank || pl.rank;
          pl.finished = !!s.you.finished;
          const dist = Math.hypot(pl.x - s.you.x, pl.z - s.you.z);
          if (prevPhase === '' || dist > 12) {
            syncLocalFromServer(s);
          }
          if (s.phase === 'racing') simCtrl.sim.started = true;
        }
        if (prevPhase === 'countdown' && s.phase === 'racing' && elCd) {
          elCd.textContent = '¡YA!';
          elCd.hidden = false;
          if (audio) audio.play('go');
          setTimeout(() => { if (!destroyed && elCd) elCd.hidden = true; }, 650);
        } else if (s.phase === 'racing' && elCd && elCd.textContent !== '¡YA!') {
          elCd.hidden = true;
        }
        syncRacerMeshes(s);
      },
      event(ev) {
        if (destroyed || !ev) return;
        if (ev.type === 'racers' && Array.isArray(ev.racers)) {
          ev.racers.forEach(p => {
            const e = racerEntries.get(p.id);
            if (!e) return;
            e.rank = p.rank || e.rank;
            e.lap = p.lap || e.lap;
            e.connected = p.conn !== false;
            e.finished = !!p.fin;
            if (p.id === ctx.me) {
              if (simCtrl) {
                simCtrl.sim.player.rank = p.rank || simCtrl.sim.player.rank;
              }
              return;
            }
            e.targetX = p.x;
            e.targetY = p.y;
            e.targetZ = p.z;
            e.targetYaw = p.yaw;
            e.speed = p.speed || 0;
            e.steer = p.steer || 0;
            e.drift = !!p.drift;
            e.boost = !!p.boost;
            if (e.sprite && e.sprite.userData && e.sprite.userData.update) {
              e.sprite.userData.update(e.rank, e.connected);
            }
          });
        } else if (ev.type === 'race_go') {
          if (simCtrl) simCtrl.sim.started = true;
          if (elCd) {
            elCd.textContent = '¡YA!';
            elCd.hidden = false;
            setTimeout(() => { if (!destroyed && elCd) elCd.hidden = true; }, 650);
          }
          if (audio) audio.play('go');
        } else if (ev.type === 'lap' && ev.userId === ctx.me) {
          if (audio) audio.play('lap');
          showBanner('VUELTA ' + ev.lap + '/' + ev.totalLaps, 1800);
        } else if (ev.type === 'racer_finished') {
          if (ev.userId === ctx.me) {
            if (audio) audio.play('win');
            showBanner('¡META! ' + ev.rank + 'º · ' + fmtMs(ev.finishMs), 4000);
          } else {
            showBanner((ev.name || 'PILOTO') + ' cruzó la meta (' + ev.rank + 'º)', 2400);
          }
        } else if (ev.type === 'finish_countdown') {
          const sec = Math.max(1, Math.ceil((ev.deadlineAt - ctx.serverNow()) / 1000));
          showBanner('¡1º en meta! ' + sec + ' s para terminar', 3500);
        }
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        ac.abort();
        if (ro) { ro.disconnect(); ro = null; }
        if (audio) { audio.dispose(); audio = null; }
        if (speedFx) { speedFx.dispose(); speedFx = null; }
        if (gpuParticles) { gpuParticles.dispose(); gpuParticles = null; }
        if (sky) { sky.dispose(); sky = null; }
        Object.values(pbrSets).forEach(set => { if (set && set.dispose) set.dispose(); });
        pbrSets = {};
        if (scene) {
          const disp = (window.PV_KART && window.PV_KART.scene && window.PV_KART.scene.disposeScene) || disposeSceneFallback;
          disp(scene);
          scene = null;
        }
        if (renderer && typeof renderer.dispose === 'function') {
          renderer.dispose();
          renderer = null;
        }
        racerEntries.clear();
        camera = null;
        simCtrl = null;
        root.innerHTML = '';
        void localMeshKey;
      }
    };
  }

  PV.registerOnlineGame('pixelkart', pixelKartOnlineFactory);
})();

/* PIXELVERSE — PIXEL SOCCER: ARCADE FOOTBALL 3D (pixelsoccer — Fase 18A Parte 1)
   Modular 3D PBR arcade football engine using PV.loadThree() + PV.loadPbrKit() + js/games/soccer/*.
   Deterministic simulation cleanly decoupled so Fase 18B Online 1v1 / 2v2 plugs right in. */
(function () {
  'use strict';
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtClock(sec) {
    const t = Math.max(0, Math.ceil(Number(sec) || 0));
    const m = Math.floor(t / 60);
    const s = t % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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

  if (typeof window !== 'undefined') {
    window.PV_SOCCER = window.PV_SOCCER || {};
    window.PV_SOCCER.scene = { disposeScene };
  }

  /* Main Pixel Soccer 3D Game Entry Point */
  GAMES.pixelsoccer = function (container, api) {
    const THREE = window.THREE;
    const S = window.PV_SOCCER;
    if (!THREE || !THREE.Scene || !THREE.WebGLRenderer || !S || !S.stadiums || !S.characters || !S.physics || !S.ai) {
      container.innerHTML = '<div class="obby-fallback">No se pudo cargar el motor 3D de PIXEL SOCCER. Revisa tu conexión e inténtalo de nuevo.</div>';
      return { destroy() { container.innerHTML = ''; } };
    }

    const ST = S.stadiums, CH = S.characters, P = S.physics;
    const PBR = (window.PV_PBR && window.PV_PBR.createPBRTextureSet) ? window.PV_PBR : null;
    const audio = S.audio ? S.audio.createSoccerAudio() : null;
    const perfMode = typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('perf-mode');
    const quality = PBR
      ? PBR.detectQuality({ perfMode })
      : { tier: perfMode ? 'low' : 'high', perfMode, texSize: 128, dpr: 1, antialias: !perfMode, shadows: !perfMode, shadowMapSize: 512, maxParticles: 140, bumpScale: 0.08 };

    api.hud({ score: true, lives: false, time: true, combo: false, status: true });

    let destroyed = false;
    let rafId = 0;
    let renderer = null;
    let scene = null;
    let camera = null;
    let sky = null;
    let stadiumBuilt = null;
    let gpuParticles = null;
    let speedFx = null;
    let pbrSets = {};
    let ro = null;
    let simCtrl = null;
    let cup = null;
    let activeScreen = 'menu'; // menu | locker | bracket | playing | results

    let selectedMode = 'quick'; // quick | tournament | training
    let selectedStadiumId = 'pixel_arena';
    let selectedHomeId = 'pixel_fc';
    let selectedAwayId = 'neon_united';
    let selectedDuration = 120; // 120 | 180 | 300
    let selectedDiff = 'normal';
    let selectedDrillId = 'shooting';
    let custom = CH.loadCustom();

    const ac = new AbortController();
    const sig = ac.signal;
    const keys = new Set();
    const touchState = {
      joyX: 0, joyZ: 0,
      pass: false, longPass: false, shoot: false, sprint: false, tackle: false, jump: false
    };

    container.innerHTML = '<div class="ps-root" data-ps-root></div>';
    const root = container.querySelector('[data-ps-root]');

    function cleanupWebGL() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (ro) { ro.disconnect(); ro = null; }
      if (audio) audio.stopMusic();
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
      stadiumBuilt = null;
    }

    function showPhaseBanner(msg) {
      const existing = root.querySelector('.ps-inline-toast');
      if (existing) existing.remove();
      const note = document.createElement('div');
      note.className = 'ps-inline-toast';
      note.textContent = msg;
      root.appendChild(note);
      setTimeout(() => { if (note.parentNode) note.remove(); }, 2800);
    }

    function renderMenu() {
      cleanupWebGL();
      activeScreen = 'menu';
      api.setStatus('MENÚ');
      const homeTeam = CH.getTeam(selectedHomeId);

      root.innerHTML = `<div class="ps-menu">
        <div class="ps-menu-head">
          <div>
            <span class="ps-kicker">ARCADE FOOTBALL 3D · PBR</span>
            <h2>PIXEL <em>SOCCER</em></h2>
          </div>
          <div class="ps-menu-top-btns">
            <button type="button" class="btn btn-ghost btn-sm" data-ps="locker">👕 Vestuario (#${custom.number})</button>
            <a class="btn btn-primary btn-sm" href="#/rooms" data-online-game="pixelsoccer">🌐 Online 1v1 / 2v2</a>
          </div>
        </div>

        <div class="ps-modes-grid">
          ${[
            ['quick', '⚽ Partido Rápido', '4v4 arcade: elige equipos, estadio, duración (2/3/5 min) y bots.'],
            ['tournament', '🏆 Torneo Copa', 'Eliminatoria de 8 equipos: Cuartos → Semifinal → Final y trofeo.'],
            ['training', '🎯 Entrenamiento', 'Desafíos interactivos de tiros, pases de precisión y penaltis.']
          ].map(([id, title, desc]) => `<button type="button" class="ps-mode-card ${selectedMode === id ? 'active' : ''}" data-ps-mode="${id}">
            <b>${title}</b><span>${desc}</span>
          </button>`).join('')}
        </div>

        <div class="ps-config-grid">
          <div class="ps-cfg-box">
            <label>Estadio (4 arenas 3D PBR)</label>
            <div class="ps-pill-grid">
              ${ST.STADIUMS.map(st => `<button type="button" class="ps-pill-btn ${selectedStadiumId === st.id ? 'active' : ''}" data-ps-stadium="${st.id}">
                <b>${esc(st.name)}</b><small>${esc(st.theme.toUpperCase())}</small>
              </button>`).join('')}
            </div>
          </div>

          <div class="ps-cfg-box">
            ${selectedMode === 'training' ? `
              <label>Desafío de entrenamiento</label>
              <div class="ps-pill-grid">
                ${P.DRILLS.map(dr => `<button type="button" class="ps-pill-btn ${selectedDrillId === dr.id ? 'active' : ''}" data-ps-drill="${dr.id}">
                  <b>${esc(dr.name)}</b><small>${esc(dr.desc.slice(0, 42))}…</small>
                </button>`).join('')}
              </div>
            ` : `
              <label>Equipos y reglas</label>
              <div class="ps-select-row">
                <div>
                  <span>Tu equipo (${esc(homeTeam.short)})</span>
                  <select data-ps-home aria-label="Tu equipo">
                    ${CH.TEAMS.map(t => `<option value="${t.id}" ${selectedHomeId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                  </select>
                </div>
                ${selectedMode === 'quick' ? `
                <div>
                  <span>Rival</span>
                  <select data-ps-away aria-label="Equipo rival">
                    ${CH.TEAMS.filter(t => t.id !== selectedHomeId).map(t => `<option value="${t.id}" ${selectedAwayId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                  </select>
                </div>` : ''}
              </div>
              <div class="ps-select-row">
                <div>
                  <span>Duración</span>
                  <select data-ps-dur aria-label="Duración">
                    <option value="120" ${selectedDuration === 120 ? 'selected' : ''}>2 min</option>
                    <option value="180" ${selectedDuration === 180 ? 'selected' : ''}>3 min</option>
                    <option value="300" ${selectedDuration === 300 ? 'selected' : ''}>5 min</option>
                  </select>
                </div>
                <div>
                  <span>Dificultad IA</span>
                  <select data-ps-diff aria-label="Dificultad">
                    <option value="easy" ${selectedDiff === 'easy' ? 'selected' : ''}>Fácil</option>
                    <option value="normal" ${selectedDiff === 'normal' ? 'selected' : ''}>Normal</option>
                    <option value="hard" ${selectedDiff === 'hard' ? 'selected' : ''}>Difícil</option>
                  </select>
                </div>
              </div>
            `}
            <button type="button" class="btn btn-primary ps-play-btn" data-ps="start">▶ ${selectedMode === 'tournament' ? '¡INICIAR COPA!' : (selectedMode === 'training' ? '¡ENTRENAR!' : '¡SALTAR AL CAMPO!')}</button>
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-ps-mode]').forEach(b => b.addEventListener('click', () => {
        selectedMode = b.dataset.psMode;
        renderMenu();
      }));
      root.querySelectorAll('[data-ps-stadium]').forEach(b => b.addEventListener('click', () => {
        selectedStadiumId = b.dataset.psStadium;
        renderMenu();
      }));
      root.querySelectorAll('[data-ps-drill]').forEach(b => b.addEventListener('click', () => {
        selectedDrillId = b.dataset.psDrill;
        renderMenu();
      }));
      root.querySelector('[data-ps-home]')?.addEventListener('change', e => {
        selectedHomeId = e.target.value;
        if (selectedAwayId === selectedHomeId) {
          const alt = CH.TEAMS.find(t => t.id !== selectedHomeId);
          if (alt) selectedAwayId = alt.id;
        }
        renderMenu();
      });
      root.querySelector('[data-ps-away]')?.addEventListener('change', e => { selectedAwayId = e.target.value; });
      root.querySelector('[data-ps-dur]')?.addEventListener('change', e => { selectedDuration = Number(e.target.value) || 120; });
      root.querySelector('[data-ps-diff]')?.addEventListener('change', e => { selectedDiff = e.target.value; });
      root.querySelector('[data-ps="locker"]')?.addEventListener('click', renderLocker);
      root.querySelector('[data-ps="start"]')?.addEventListener('click', () => {
        if (selectedMode === 'tournament') {
          cup = P.createTournament({ playerTeamId: selectedHomeId, difficulty: selectedDiff, stadiumId: selectedStadiumId });
          renderBracket();
        } else if (selectedMode === 'training') {
          cup = null;
          startTraining(selectedDrillId);
        } else {
          cup = null;
          startMatch({ homeTeamId: selectedHomeId, awayTeamId: selectedAwayId, stadiumId: selectedStadiumId, durationSec: selectedDuration, difficulty: selectedDiff, knockout: false });
        }
      });
    }

    function renderLocker() {
      activeScreen = 'locker';
      const swatch = (group, arr) => `<div class="ps-swatch-row">${arr.map(opt =>
        `<button type="button" class="ps-sw ${custom[group] === opt.id ? 'active' : ''}" data-ps-cust="${group}" data-val="${opt.id}">
          ${opt.hex != null ? `<i style="background:#${opt.hex.toString(16).padStart(6, '0')}"></i>` : ''}${esc(opt.label)}
        </button>`).join('')}</div>`;

      root.innerHTML = `<div class="ps-menu ps-locker">
        <div class="ps-menu-head">
          <div><span class="ps-kicker">VESTUARIO GRATUITO</span><h2>UNIFORME Y <em>ESTILO</em></h2></div>
          <button type="button" class="btn btn-primary btn-sm" data-ps="save-locker">✓ Guardar y volver</button>
        </div>
        <div class="ps-locker-grid">
          <div class="ps-cfg-box">
            <label>Color principal</label>${swatch('primary', CH.CUSTOM_OPTIONS.primaries)}
            <label>Color secundario</label>${swatch('secondary', CH.CUSTOM_OPTIONS.secondaries)}
            <label>Dorsal (1–99)</label>
            <input type="number" min="1" max="99" value="${custom.number}" class="ps-num-input" data-ps-num aria-label="Dorsal">
          </div>
          <div class="ps-cfg-box">
            <label>Emblema</label>${swatch('emblem', CH.CUSTOM_OPTIONS.emblems)}
            <label>Cabello</label>${swatch('hair', CH.CUSTOM_OPTIONS.hairs)}
            <label>Botas</label>${swatch('boots', CH.CUSTOM_OPTIONS.boots)}
            <label>Accesorio</label>${swatch('accessory', CH.CUSTOM_OPTIONS.accessories)}
          </div>
        </div>
      </div>`;

      root.querySelectorAll('[data-ps-cust]').forEach(b => b.addEventListener('click', () => {
        custom[b.dataset.psCust] = b.dataset.val;
        CH.saveCustom(custom);
        renderLocker();
      }));
      root.querySelector('[data-ps-num]')?.addEventListener('change', e => {
        custom.number = clamp(Math.floor(Number(e.target.value) || 10), 1, 99);
        CH.saveCustom(custom);
      });
      root.querySelector('[data-ps="save-locker"]')?.addEventListener('click', () => {
        CH.saveCustom(custom);
        renderMenu();
      });
    }

    function renderBracket() {
      cleanupWebGL();
      activeScreen = 'bracket';
      const next = P.getNextTournamentMatch(cup);
      const roundLabel = cup.champion ? '🏆 ¡CAMPEÓN DE LA COPA!' : (cup.eliminated ? 'ELIMINADO DEL TORNEO' : (cup.round === 0 ? 'CUARTOS DE FINAL' : (cup.round === 1 ? 'SEMIFINAL' : 'GRAN FINAL')));
      const matchCard = m => `<div class="ps-br-match ${m.isPlayer ? 'is-me' : ''}">
        <span>${esc(m.home.short)}</span>
        <b>${m.score ? `${m.score[0]} - ${m.score[1]}` : 'VS'}</b>
        <span>${esc(m.away.short)}</span>
      </div>`;

      root.innerHTML = `<div class="ps-menu ps-bracket">
        <div class="ps-menu-head">
          <div><span class="ps-kicker">COPA ELIMINATORIA · 8 EQUIPOS</span><h2>${roundLabel}</h2></div>
          <button type="button" class="btn btn-ghost btn-sm" data-ps="back-menu">← Menú</button>
        </div>
        <div class="ps-bracket-cols">
          <div><h4>CUARTOS</h4>${cup.quarters.map(matchCard).join('')}</div>
          <div><h4>SEMIFINALES</h4>${cup.semis.length ? cup.semis.map(matchCard).join('') : '<div class="ps-br-wait">Por definir</div>'}</div>
          <div><h4>FINAL</h4>${cup.final ? matchCard(cup.final) : '<div class="ps-br-wait">Por definir</div>'}${cup.champion ? '<div class="ps-trophy-box">🏆 TROFEO PIXEL</div>' : ''}</div>
        </div>
        <div class="ps-br-actions">
          ${next ? `<button type="button" class="btn btn-primary" data-ps="play-next">▶ Jugar: ${esc(next.home.name)} vs ${esc(next.away.name)}</button>` : `<button type="button" class="btn btn-primary" data-ps="finish-cup">Finalizar y cobrar puntos</button>`}
        </div>
      </div>`;

      root.querySelector('[data-ps="back-menu"]')?.addEventListener('click', renderMenu);
      root.querySelector('[data-ps="play-next"]')?.addEventListener('click', () => {
        const opp = next.home.id === cup.playerTeamId ? next.away : next.home;
        startMatch({
          homeTeamId: cup.playerTeamId,
          awayTeamId: opp.id,
          stadiumId: cup.stadiumId,
          durationSec: selectedDuration,
          difficulty: cup.difficulty,
          knockout: true
        });
      });
      root.querySelector('[data-ps="finish-cup"]')?.addEventListener('click', () => {
        const finalScore = cup.champion ? 6500 : (cup.round >= 2 ? 3200 : 1500);
        api.end(finalScore, { win: cup.champion });
      });
    }

    function bindVirtualTouch(stage) {
      const joyZone = stage.querySelector('[data-ps-joy]');
      const joyKnob = stage.querySelector('[data-ps-knob]');
      let joyPid = null;
      let joyCx = 0, joyCy = 0;
      const maxR = 44;

      if (joyZone && joyKnob) {
        const updateJoy = (clientX, clientY) => {
          const dx = clientX - joyCx;
          const dy = clientY - joyCy;
          const d = Math.hypot(dx, dy);
          const clamped = Math.min(maxR, d);
          const ang = Math.atan2(dy, dx);
          const kx = Math.cos(ang) * clamped;
          const ky = Math.sin(ang) * clamped;
          joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
          touchState.joyX = d > 6 ? (kx / maxR) : 0;
          touchState.joyZ = d > 6 ? (ky / maxR) : 0;
        };
        const resetJoy = () => {
          joyPid = null;
          joyKnob.style.transform = 'translate(0px, 0px)';
          touchState.joyX = 0;
          touchState.joyZ = 0;
        };
        joyZone.addEventListener('pointerdown', e => {
          e.preventDefault();
          const rect = joyZone.getBoundingClientRect ? joyZone.getBoundingClientRect() : { left: 0, top: 0, width: 100, height: 100 };
          joyCx = rect.left + rect.width * 0.5;
          joyCy = rect.top + rect.height * 0.5;
          joyPid = e.pointerId;
          if (joyZone.setPointerCapture) try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
          updateJoy(e.clientX, e.clientY);
        }, { signal: sig });
        joyZone.addEventListener('pointermove', e => {
          if (joyPid !== null && e.pointerId === joyPid) { e.preventDefault(); updateJoy(e.clientX, e.clientY); }
        }, { signal: sig });
        joyZone.addEventListener('pointerup', e => { if (e.pointerId === joyPid) resetJoy(); }, { signal: sig });
        joyZone.addEventListener('pointercancel', e => { if (e.pointerId === joyPid) resetJoy(); }, { signal: sig });
      }

      stage.querySelectorAll('[data-pst]').forEach(btn => {
        const key = btn.dataset.pst;
        const on = e => { e.preventDefault(); touchState[key] = true; btn.classList.add('pressed'); };
        const off = e => { e.preventDefault(); touchState[key] = false; btn.classList.remove('pressed'); };
        btn.addEventListener('pointerdown', on, { signal: sig });
        btn.addEventListener('pointerup', off, { signal: sig });
        btn.addEventListener('pointercancel', off, { signal: sig });
        btn.addEventListener('pointerleave', off, { signal: sig });
      });
    }

    function launch3DSession(opts) {
      cleanupWebGL();
      activeScreen = 'playing';
      const isTraining = opts.mode === 'training';
      const stadium = ST.getStadium(opts.stadiumId || selectedStadiumId);

      simCtrl = isTraining
        ? P.createTrainingSim(opts.drillId, { homeTeamId: selectedHomeId, stadiumId: stadium.id })
        : P.createMatchSim(opts);
      const sim = simCtrl.sim;

      const homeLabel = isTraining ? sim.drill.name : sim.homeTeam.short;
      const awayLabel = isTraining ? `${sim.maxAttempts} INT.` : sim.awayTeam.short;

      root.innerHTML = `<div class="ps-stage" data-ps-stage>
        <div class="ps-hud">
          <div class="ps-scoreboard">
            <span class="ps-team">${esc(homeLabel)}</span>
            <b class="ps-score" data-ps-score>${isTraining ? `0/${sim.maxAttempts}` : '0 - 0'}</b>
            <span class="ps-team">${esc(awayLabel)}</span>
            <span class="ps-clock" data-ps-clock>${isTraining ? '0 PTS' : fmtClock(sim.timeLeft)}</span>
          </div>
          <div class="ps-hud-r">
            <span class="ps-stadium-chip">${esc(stadium.name)}</span>
            <button type="button" class="ps-mini-btn" data-ps="exit" aria-label="Salir al menú">✕</button>
          </div>
        </div>
        <div class="ps-goal-banner" data-ps-banner hidden>¡GOOOOL!</div>
        <div class="ps-bars">
          <div class="ps-bar-row"><span>POTENCIA</span><div class="ps-bar"><i class="ps-bar-power" data-ps-power style="width:0%"></i></div></div>
          <div class="ps-bar-row"><span>SPRINT</span><div class="ps-bar"><i class="ps-bar-stam" data-ps-stam style="width:100%"></i></div></div>
        </div>
        <div class="ps-touch">
          <div class="ps-joy" data-ps-joy><div class="ps-joy-knob" data-ps-knob></div></div>
          <div class="ps-touch-r">
            <button type="button" class="ps-tbtn ps-tbtn-sm" data-pst="sprint">SPRINT</button>
            <button type="button" class="ps-tbtn ps-tbtn-sm" data-pst="tackle">ENTRADA</button>
            <button type="button" class="ps-tbtn" data-pst="pass">PASE</button>
            <button type="button" class="ps-tbtn ps-tbtn-sm" data-pst="longPass">LARGO</button>
            <button type="button" class="ps-tbtn ps-tbtn-shoot" data-pst="shoot">TIRO</button>
          </div>
        </div>
      </div>`;

      const stage = root.querySelector('[data-ps-stage]');
      stage.querySelector('[data-ps="exit"]')?.addEventListener('click', () => {
        if (cup && cup.active) renderBracket();
        else renderMenu();
      });
      bindVirtualTouch(stage);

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
        canvas.className = 'ps-canvas';
        stage.insertBefore(canvas, stage.firstChild);
      }

      scene = new THREE.Scene();
      if (PBR && PBR.createAtmosphericSky) {
        sky = PBR.createAtmosphericSky(THREE, Object.assign({ radius: 240 }, stadium.sky));
        if (sky.background) scene.background = sky.background;
        if (sky.fog) scene.fog = sky.fog;
        if (sky.mesh) scene.add(sky.mesh);
      } else {
        scene.background = new THREE.Color(stadium.sky.midColor);
      }

      pbrSets = PBR ? {
        stone: PBR.createPBRTextureSet(THREE, 'stone', { size: quality.texSize }),
        metal: PBR.createPBRTextureSet(THREE, 'metal', { size: quality.texSize }),
        neon: PBR.createPBRTextureSet(THREE, 'neon', { size: quality.texSize, accent: '#' + stadium.accent.toString(16).padStart(6, '0') })
      } : {};

      camera = new THREE.PerspectiveCamera(48, (stage.clientWidth || 800) / Math.max(1, stage.clientHeight || 500), 0.2, 360);
      const resize = () => {
        const w = stage.clientWidth || 800;
        const h = Math.max(1, stage.clientHeight || 500);
        camera.aspect = w / h;
        if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
        if (renderer.setSize) renderer.setSize(w, h, false);
      };
      resize();
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(stage); }

      const hemi = new THREE.HemisphereLight(stadium.ambientColor, stadium.outerColor, stadium.ambientIntensity);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight(stadium.sky.sunColor, stadium.sunIntensity);
      sun.position.set(28, 48, 34);
      if (quality.shadows) {
        sun.castShadow = true;
        if (sun.shadow && sun.shadow.mapSize) {
          sun.shadow.mapSize.width = quality.shadowMapSize;
          sun.shadow.mapSize.height = quality.shadowMapSize;
        }
      }
      scene.add(sun);

      stadiumBuilt = ST.buildStadiumScene(THREE, stadium, pbrSets, quality);
      scene.add(stadiumBuilt.group);

      // Build players
      const playerMeshes = new Map();
      sim.players.forEach(p => {
        const useCustom = p.team === 0 && p.role !== 'gk' ? custom : null;
        const pm = CH.buildPlayerMesh(THREE, {
          team: p.teamDef,
          role: p.role,
          number: p.number,
          custom: useCustom && p.id === 'h_fwd' ? useCustom : null
        }, quality);
        scene.add(pm.root);
        playerMeshes.set(p.id, pm);
      });

      // Build ball + ground shadow
      const ballRig = CH.buildBallMesh(THREE, stadium.theme, P.FIELD.ballRadius, quality);
      scene.add(ballRig.mesh);
      scene.add(ballRig.shadowMesh);

      // Training target markers (shooting/passing rings)
      const targetGroup = new THREE.Group();
      const targetMeshes = [];
      if (isTraining) {
        const tGeo = new THREE.TorusGeometry(1.35, 0.16, 8, 22);
        const tMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
        const tm = new THREE.Mesh(tGeo, tMat);
        targetGroup.add(tm);
        targetMeshes.push(tm);
        scene.add(targetGroup);
      }

      if (PBR && PBR.createGPUParticleSystem) {
        gpuParticles = PBR.createGPUParticleSystem(THREE, { maxParticles: quality.maxParticles, pointScale: 240 });
        if (gpuParticles.supported && gpuParticles.points) scene.add(gpuParticles.points);
      }
      if (PBR && PBR.createSpeedLinesEffect) speedFx = PBR.createSpeedLinesEffect(stage);

      if (audio) {
        audio.play('whistle');
        audio.startMusic(stadium.theme);
      }

      const elScore = stage.querySelector('[data-ps-score]');
      const elClock = stage.querySelector('[data-ps-clock]');
      const elBanner = stage.querySelector('[data-ps-banner]');
      const elPower = stage.querySelector('[data-ps-power]');
      const elStam = stage.querySelector('[data-ps-stam]');

      let camPos = { x: -4, y: 24, z: 31 };
      let camLook = { x: 0, y: 0.8, z: 0 };
      let bannerTimer = 0;
      let lastNow = performance.now();

      function showBanner(text, dur) {
        if (!elBanner) return;
        elBanner.textContent = text;
        elBanner.hidden = false;
        bannerTimer = dur || 1.8;
      }

      function loop(now) {
        if (destroyed || activeScreen !== 'playing') return;
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        if (api.paused) { renderer.render(scene, camera); return; }

        const moveX = clamp(
          ((keys.has('KeyD') || keys.has('ArrowRight')) ? 1 : 0) -
          ((keys.has('KeyA') || keys.has('ArrowLeft')) ? 1 : 0) + touchState.joyX,
          -1, 1
        );
        const moveZ = clamp(
          ((keys.has('KeyS') || keys.has('ArrowDown')) ? 1 : 0) -
          ((keys.has('KeyW') || keys.has('ArrowUp')) ? 1 : 0) + touchState.joyZ,
          -1, 1
        );

        const humanInput = {
          moveX,
          moveZ,
          sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.sprint,
          pass: keys.has('KeyJ') || keys.has('KeyZ') || touchState.pass,
          longPass: keys.has('KeyK') || keys.has('KeyX') || touchState.longPass,
          shoot: keys.has('Space') || keys.has('KeyL') || touchState.shoot,
          tackle: keys.has('KeyE') || touchState.tackle,
          jump: keys.has('KeyC') || touchState.jump,
          switchPlayer: keys.has('KeyQ') || keys.has('Tab')
        };

        const evs = simCtrl.step(dt, humanInput);
        evs.forEach(ev => {
          if (ev.type === 'goal') {
            if (audio) audio.play('goal');
            showBanner(ev.team === 0 ? '¡GOOOOL!' : 'GOL RIVAL', 2.4);
            if (gpuParticles && gpuParticles.supported) {
              gpuParticles.emitBurst(sim.ball.x, 2.2, sim.ball.z, ev.team === 0 ? 0xfacc15 : 0xff2bd6, 48, { spread: 10, upSpeed: 6, life: 1.1, size: 0.9 });
            }
          } else if (ev.type === 'post_hit') {
            if (audio) audio.play('post_hit');
            showBanner('¡AL POSTE!', 0.95);
            if (gpuParticles && gpuParticles.supported) {
              gpuParticles.emitBurst(ev.x, ev.y, ev.z, 0xffffff, 18, { spread: 7, upSpeed: 3.5, life: 0.45, size: 0.6 });
            }
          } else if (ev.type === 'power_shot') {
            if (audio) audio.play('power_shot');
            if (gpuParticles && gpuParticles.supported) {
              gpuParticles.emitBurst(ev.x, ev.y, ev.z, 0x00e5ff, 14, { spread: 5, upSpeed: 2, life: 0.35, size: 0.65 });
            }
          } else if (ev.type === 'kick') { if (audio) audio.play('kick'); }
          else if (ev.type === 'pass') { if (audio) audio.play('pass'); }
          else if (ev.type === 'tackle' || ev.type === 'tackle_steal') { if (audio) audio.play('tackle'); }
          else if (ev.type === 'bounce') { if (audio) audio.play('bounce'); }
          else if (ev.type === 'save') { if (audio) audio.play('save'); }
          else if (ev.type === 'target_hit') {
            if (audio) audio.play('target_hit');
            showBanner(`¡DIANA! +${ev.pts}`, 0.9);
            if (gpuParticles && gpuParticles.supported) {
              gpuParticles.emitBurst(sim.ball.x, sim.ball.y + 0.5, sim.ball.z, 0xfacc15, 24, { spread: 6, upSpeed: 4, life: 0.6, size: 0.7 });
            }
          } else if (ev.type === 'golden_goal') {
            if (audio) audio.play('whistle');
            showBanner('⚡ ¡GOL DE ORO!', 2.0);
          } else if (ev.type === 'whistle' && ev.kind === 'fulltime') {
            if (audio) audio.play('whistle');
          }
        });

        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0 && elBanner) elBanner.hidden = true;
        }

        // Sync 3D characters
        const tSec = now * 0.001;
        sim.players.forEach(p => {
          const pm = playerMeshes.get(p.id);
          if (pm) CH.animatePlayerMesh(pm, p, tSec);
        });

        // Sync 3D ball + ground shadow
        const b = sim.ball;
        ballRig.mesh.position.set(b.x, b.y, b.z);
        ballRig.mesh.rotation.x = b.rotX || 0;
        ballRig.mesh.rotation.z = b.rotZ || 0;
        ballRig.shadowMesh.position.set(b.x, 0.04, b.z);
        const sScale = Math.max(0.45, 1.0 - (b.y - b.radius) * 0.08);
        ballRig.shadowMesh.scale.set(sScale, 1, sScale);
        if (ballRig.shadowMat) ballRig.shadowMat.opacity = Math.max(0.14, 0.48 - (b.y - b.radius) * 0.05);

        // Update training target visual
        if (isTraining && targetMeshes.length) {
          const tg = sim.targets[0];
          const tm = targetMeshes[0];
          if (tg && tg.active) {
            tm.visible = true;
            tm.position.set(tg.x, tg.y, tg.z);
            tm.rotation.y = sim.drill.id === 'passing' ? 0 : Math.PI / 2;
            tm.rotation.x = sim.drill.id === 'passing' ? Math.PI / 2 : 0;
            const pulse = 1 + Math.sin(tSec * 6) * 0.08;
            tm.scale.set(pulse * (tg.r / 1.35), pulse * (tg.r / 1.35), 1);
          } else {
            tm.visible = false;
          }
        }

        // Stadium animations (crowd jump, flags, neon pulse, net shake)
        ST.updateStadiumAnim(stadiumBuilt, tSec, sim.phase === 'goal' ? sim.goalTimer : 0);

        // Power shot GPU particle trail
        if (gpuParticles && gpuParticles.supported) {
          if (b.isPowerShot) {
            gpuParticles.emitTrail(b.x, b.y, b.z, stadium.theme === 'neon' ? 0xff2bd6 : 0xfacc15, { count: 3, size: 0.95, life: 0.36, gravity: 0 });
          }
          gpuParticles.update(dt);
        }

        // Dynamic camera framing ball + active player + celebration zoom
        const ctrl = sim.players.find(p => p.id === sim.controlledId) || sim.players[0];
        let targetLookX = b.x * 0.68 + ctrl.x * 0.32;
        let targetLookZ = b.z * 0.65 + ctrl.z * 0.35;
        let targetCamX = clamp(targetLookX - 2.5, -24, 24);
        let targetCamY = 22;
        let targetCamZ = clamp(targetLookZ + 29, 18, 38);

        if (sim.phase === 'goal') {
          targetLookX = b.x;
          targetLookZ = b.z;
          targetCamX = clamp(b.x * 0.72, -26, 26);
          targetCamY = 12.5;
          targetCamZ = clamp(b.z + 18, 12, 26);
        }

        const f = 1 - Math.exp(-5.5 * dt);
        camPos.x += (targetCamX - camPos.x) * f;
        camPos.y += (targetCamY - camPos.y) * f;
        camPos.z += (targetCamZ - camPos.z) * f;
        camLook.x += (targetLookX - camLook.x) * f;
        camLook.z += (targetLookZ - camLook.z) * f;
        camera.position.set(camPos.x, camPos.y, camPos.z);
        camera.lookAt(camLook.x, 0.85, camLook.z);

        if (speedFx) speedFx.update(b.isPowerShot ? 0.55 : 0);
        if (sky) sky.update(camera.position, tSec);

        // HUD updates
        if (elScore) elScore.textContent = isTraining ? `${sim.hits}/${sim.maxAttempts}` : `${sim.score[0]} - ${sim.score[1]}`;
        if (elClock) elClock.textContent = isTraining ? `${sim.trainingScore} PTS` : (sim.goldenGoal ? 'GOL ORO' : fmtClock(sim.timeLeft));
        if (elPower) elPower.style.width = `${Math.round((ctrl.shootCharge || 0) * 100)}%`;
        if (elStam) elStam.style.width = `${Math.round(ctrl.stamina || 0)}%`;
        api.setTime(isTraining ? sim.attempts : Math.ceil(sim.timeLeft));
        api.setStatus(isTraining ? sim.drill.name : `${sim.score[0]} - ${sim.score[1]}`);

        renderer.render(scene, camera);

        if (sim.phase === 'finished') {
          showResults(sim, isTraining);
        }
      }

      rafId = requestAnimationFrame(loop);
    }

    function startMatch(opts) {
      launch3DSession(Object.assign({ mode: 'match' }, opts));
    }

    function startTraining(drillId) {
      launch3DSession({ mode: 'training', drillId, stadiumId: selectedStadiumId });
    }

    function showResults(sim, isTraining) {
      activeScreen = 'results';
      if (audio) audio.stopMusic();

      if (isTraining) {
        const won = sim.hits >= Math.ceil(sim.maxAttempts * 0.6);
        if (audio) audio.play(won ? 'win' : 'lose');
        const finalScore = Math.max(200, sim.trainingScore);
        api.setScore(finalScore);
        const ov = document.createElement('div');
        ov.className = 'ps-results-overlay';
        ov.innerHTML = `<div class="ps-results-card">
          <span class="ps-kicker">ENTRENAMIENTO · ${esc(sim.drill.name)}</span>
          <h2>${won ? '🎯 ¡GRAN SESIÓN!' : '¡BUEN INTENTO!'}</h2>
          <p>Aciertos: <b>${sim.hits}/${sim.maxAttempts}</b> · Puntuación: <b>${finalScore} PTS</b></p>
          <div class="ps-res-actions">
            <button type="button" class="btn btn-primary btn-sm" data-ps-retry>Reintentar</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ps-menu>Menú</button>
            <button type="button" class="btn btn-coral btn-sm" data-ps-end>Terminar y cobrar</button>
          </div>
        </div>`;
        root.appendChild(ov);
        ov.querySelector('[data-ps-retry]')?.addEventListener('click', () => startTraining(sim.drill.id));
        ov.querySelector('[data-ps-menu]')?.addEventListener('click', renderMenu);
        ov.querySelector('[data-ps-end]')?.addEventListener('click', () => { cleanupWebGL(); api.end(finalScore, { win: won }); });
        return;
      }

      const h = sim.score[0], a = sim.score[1];
      const won = h > a;
      const draw = h === a;
      if (audio) audio.play(won ? 'win' : 'lose');

      const finalScore = Math.max(400, (won ? 2400 : (draw ? 1200 : 600)) + h * 450 + sim.stats.shots[0] * 60 + sim.stats.passes[0] * 40);
      api.setScore(finalScore);

      let cupOut = null;
      if (cup && cup.active) {
        cupOut = P.recordTournamentMatch(cup, h, a);
      }

      const ov = document.createElement('div');
      ov.className = 'ps-results-overlay';
      ov.innerHTML = `<div class="ps-results-card">
        <span class="ps-kicker">${cup ? 'RESULTADO DE COPA' : 'FINAL DEL PARTIDO'}</span>
        <h2>${won ? '🏆 ¡VICTORIA!' : (draw ? 'EMPATE' : 'DERROTA')}</h2>
        <div class="ps-final-score">${esc(sim.homeTeam.short)} <b>${h} - ${a}</b> ${esc(sim.awayTeam.short)}</div>
        <div class="ps-stats-row">
          <span>Tiros: <b>${sim.stats.shots[0]}</b></span>
          <span>Pases: <b>${sim.stats.passes[0]}</b></span>
          <span>Entradas: <b>${sim.stats.tackles[0]}</b></span>
        </div>
        <div class="ps-res-actions">
          ${cup ? `<button type="button" class="btn btn-primary btn-sm" data-ps-bracket>${cupOut && cupOut.champion ? 'Ver Trofeo' : 'Ver Llave'}</button>` : `<button type="button" class="btn btn-primary btn-sm" data-ps-rematch>Revancha</button>`}
          <button type="button" class="btn btn-ghost btn-sm" data-ps-menu>Menú</button>
          <button type="button" class="btn btn-coral btn-sm" data-ps-end>Terminar y cobrar</button>
        </div>
      </div>`;
      root.appendChild(ov);

      ov.querySelector('[data-ps-bracket]')?.addEventListener('click', renderBracket);
      ov.querySelector('[data-ps-rematch]')?.addEventListener('click', () => startMatch({
        homeTeamId: selectedHomeId, awayTeamId: selectedAwayId, stadiumId: selectedStadiumId,
        durationSec: selectedDuration, difficulty: selectedDiff, knockout: false
      }));
      ov.querySelector('[data-ps-menu]')?.addEventListener('click', renderMenu);
      ov.querySelector('[data-ps-end]')?.addEventListener('click', () => {
        cleanupWebGL();
        api.end(finalScore, { win: won, outcome: won ? 'win' : (draw ? 'draw' : 'loss') });
      });
    }

    window.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
        if (e.preventDefault) e.preventDefault();
      }
      keys.add(e.code);
    }, { signal: sig });
    window.addEventListener('keyup', e => { keys.delete(e.code); }, { signal: sig });
    window.addEventListener('blur', () => {
      keys.clear();
      touchState.joyX = 0; touchState.joyZ = 0;
      touchState.pass = false; touchState.longPass = false; touchState.shoot = false;
      touchState.sprint = false; touchState.tackle = false; touchState.jump = false;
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

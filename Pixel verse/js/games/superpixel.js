/* PIXELVERSE — minigame: superpixel (LUMINA QUEST — Fase 12A: Mundo 1 "Praderas Luminosas")
   Orchestrates modular engine under js/games/lumina/{worlds,audio,physics,renderer}.js.
   Keeps technical ID `superpixel` for records & Supabase compatibility. */
(function () {
  'use strict';
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const W = 960, H = 540;
  const MODULES = ['worlds', 'worlds-campaign', 'audio', 'physics', 'renderer'];

  function modulesReady() {
    const L = window.PV_LUMINA;
    return !!(L && L.WORLDS && L.WORLDS[4] && L.WORLDS[4].levels && L.WORLDS[4].levels.length === 4 && L.createLuminaAudio && L.createLuminaSim && L.createLuminaRenderer);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.dataset.luminaMod = src;
      s.onload = () => resolve(true);
      s.onerror = () => { if (s.parentNode) s.parentNode.removeChild(s); reject(new Error('No se pudo cargar ' + src)); };
      document.head.appendChild(s);
    });
  }

  let modPromise = null;
  function ensureModules() {
    if (modulesReady()) return Promise.resolve(window.PV_LUMINA);
    if (modPromise) return modPromise;
    modPromise = MODULES.reduce(
      (chain, name) => chain.then(() => loadScript('js/games/lumina/' + name + '.js')),
      Promise.resolve()
    ).then(() => {
      if (!modulesReady()) throw new Error('Módulos de Lumina Quest incompletos.');
      return window.PV_LUMINA;
    }).catch(err => { modPromise = null; throw err; });
    return modPromise;
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  GAMES.superpixel = function (container, api) {
    api.hud({ score: true, lives: true, time: true, combo: true, status: true });

    let destroyed = false;
    let rafId = 0;
    let audio = null;
    let simCtrl = null;
    let renderer = null;
    let mode = 'title'; // title | chars | worlds | playing | paused | levelClear | finale | finished
    let currentWorldIdx = 0;
    let currentLevelIdx = 0;
    let mapWorldIdx = 0;
    let totalScore = 0;
    let totalCoins = 0;
    let camX = 0;
    let time = 0;
    let lastNow = performance.now();
    let transition = 0;
    let transitionTarget = null; // null | { kind: 'level', idx }
    let menuKeyLocked = false;
    const ac = new AbortController();
    const sig = ac.signal;
    const keys = { left: false, right: false, down: false, run: false, jumpHeld: false, jumpPressed: false };

    let progress = {
      character: 'astra',
      unlockedLevel: 0,
      unlockedGlobalIndex: 0,
      completedLevels: {},
      campaignCleared: false,
      gems: {},
      bestScores: {},
      audio: { musicVolume: 0.42, sfxVolume: 0.72, musicMuted: false, sfxMuted: false }
    };

    container.innerHTML = '';
    const stage = document.createElement('div');
    stage.className = 'lq-stage';
    stage.innerHTML =
      '<canvas class="lq-canvas" width="' + W + '" height="' + H + '" aria-label="Lumina Quest"></canvas>' +
      '<div class="lq-hud" data-lq-hud hidden>' +
        '<div class="lq-hud-group">' +
          '<span class="lq-chip" data-lq-level>1-1</span>' +
          '<span class="lq-chip lq-hp" data-lq-hp>♥♥♥</span>' +
          '<span class="lq-chip lq-gems" data-lq-gems>◇ ◇ ◇</span>' +
          '<span class="lq-chip lq-coins" data-lq-coins>● 0</span>' +
        '</div>' +
        '<div class="lq-hud-group">' +
          '<button type="button" class="lq-mini-btn" data-lq="toggle-music" aria-label="Silenciar música">♪</button>' +
          '<button type="button" class="lq-mini-btn" data-lq="toggle-sfx" aria-label="Silenciar efectos">🔊</button>' +
          '<button type="button" class="lq-mini-btn" data-lq="open-pause" aria-label="Menú y pausa">☰</button>' +
        '</div>' +
      '</div>' +
      '<div class="lq-overlay" data-lq-overlay>' +
        '<div class="lq-card"><div class="lq-kicker">CARGANDO AVENTURA…</div><p>Preparando Praderas Luminosas…</p></div>' +
      '</div>';
    container.appendChild(stage);

    const canvas = stage.querySelector('canvas');
    const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    const hudEl = stage.querySelector('[data-lq-hud]');
    const overlayEl = stage.querySelector('[data-lq-overlay]');
    const elLevel = stage.querySelector('[data-lq-level]');
    const elHp = stage.querySelector('[data-lq-hp]');
    const elGems = stage.querySelector('[data-lq-gems]');
    const elCoins = stage.querySelector('[data-lq-coins]');

    function persistProgress() {
      const L = window.PV_LUMINA;
      if (L && L.saveProgress) L.saveProgress(progress);
    }

    function syncAudioButtons() {
      if (!audio) return;
      const st = audio.getSettings();
      const bm = stage.querySelector('[data-lq="toggle-music"]');
      const bs = stage.querySelector('[data-lq="toggle-sfx"]');
      if (bm) bm.classList.toggle('is-muted', !!st.musicMuted);
      if (bs) bs.classList.toggle('is-muted', !!st.sfxMuted);
    }

    function drawPortraits() {
      const L = window.PV_LUMINA;
      if (!L || !L.drawCharacterPortrait) return;
      stage.querySelectorAll('canvas[data-lq-portrait]').forEach(cv => {
        const pctx = cv.getContext && cv.getContext('2d');
        if (!pctx) return;
        pctx.clearRect(0, 0, cv.width, cv.height);
        L.drawCharacterPortrait(pctx, cv.dataset.lqPortrait, cv.width * 0.5, cv.height * 0.66, 2.0, time);
      });
    }

    function renderOverlay() {
      const L = window.PV_LUMINA;
      if (!overlayEl || !L) return;
      if (mode === 'playing') {
        overlayEl.hidden = true;
        if (hudEl) hudEl.hidden = false;
        return;
      }
      overlayEl.hidden = false;
      if (hudEl) hudEl.hidden = mode !== 'paused';

      const curChar = L.CHARACTERS[progress.character] || L.CHARACTERS.astra;
      const ast = audio ? audio.getSettings() : progress.audio;

      if (mode === 'title') {
        overlayEl.innerHTML =
          '<div class="lq-card lq-title-card">' +
            '<div class="lq-kicker">MUNDO 1 · PRADERAS LUMINOSAS</div>' +
            '<h3 class="lq-title">LUMINA <span>QUEST</span></h3>' +
            '<p class="lq-sub">Protagonista activo: <b>' + curChar.name + '</b> — ' + curChar.role + '</p>' +
            '<div class="lq-btn-stack">' +
              '<button type="button" class="btn btn-primary" data-lq="play">▶ JUGAR</button>' +
              '<div class="lq-btn-row">' +
                '<button type="button" class="btn btn-ghost btn-sm" data-lq="chars">PERSONAJES</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-lq="worlds">MUNDOS</button>' +
              '</div>' +
            '</div>' +
            '<div class="lq-audio-row">' +
              '<label>♪ Música <input type="range" min="0" max="100" value="' + Math.round(ast.musicVolume * 100) + '" data-lq-vol="music"></label>' +
              '<label>🔊 Efectos <input type="range" min="0" max="100" value="' + Math.round(ast.sfxVolume * 100) + '" data-lq-vol="sfx"></label>' +
            '</div>' +
          '</div>';
      } else if (mode === 'chars') {
        overlayEl.innerHTML =
          '<div class="lq-card lq-wide">' +
            '<div class="lq-kicker">ELIGE TU PROTAGONISTA</div>' +
            '<div class="lq-char-grid">' +
              ['astra', 'moss'].map(cid => {
                const ch = L.CHARACTERS[cid];
                const active = progress.character === cid;
                return '<button type="button" class="lq-char-card' + (active ? ' is-active' : '') + '" data-lq-pick-char="' + cid + '">' +
                  '<canvas width="96" height="96" data-lq-portrait="' + cid + '"></canvas>' +
                  '<b>' + ch.name + '</b>' +
                  '<span>' + ch.role + '</span>' +
                  '<small>' + ch.desc + '</small>' +
                '</button>';
              }).join('') +
            '</div>' +
            '<div class="lq-btn-row">' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lq="back-title">← VOLVER</button>' +
              '<button type="button" class="btn btn-primary btn-sm" data-lq="play">▶ COMENZAR</button>' +
            '</div>' +
          '</div>';
        drawPortraits();
      } else if (mode === 'worlds') {
        const w = L.WORLDS[mapWorldIdx] || L.WORLDS[0];
        const allGems = L.WORLDS.reduce((sum, wd) => sum + wd.levels.reduce((s, lv) => s + ((progress.gems[lv.id] || []).filter(Boolean).length), 0), 0);
        const worldGems = w.levels.reduce((s, lv) => s + ((progress.gems[lv.id] || []).filter(Boolean).length), 0);
        const maxUnlock = Number(progress.unlockedGlobalIndex ?? progress.unlockedLevel) || 0;
        overlayEl.innerHTML =
          '<div class="lq-card lq-wide">' +
            '<div class="lq-kicker">MAPA DE CAMPAÑA · 5 MUNDOS · ' + allGems + '/60 ★</div>' +
            '<div class="lq-world-tabs">' +
              L.WORLDS.map((wd, wi) =>
                '<button type="button" class="lq-world-tab' + (wi === mapWorldIdx ? ' is-active' : '') + '" style="--wc:' + wd.accent + '" data-lq-map-world="' + wi + '">M' + wd.id + '</button>'
              ).join('') +
            '</div>' +
            '<div class="lq-world-section">' +
              '<div class="lq-world-head" style="color:' + w.accent + '"><b>MUNDO ' + w.id + ' · ' + w.name.toUpperCase() + '</b><span>' + worldGems + '/12 ★</span></div>' +
              '<div class="lq-level-grid">' +
                w.levels.map((lv, li) => {
                  const globalIdx = mapWorldIdx * 4 + li;
                  const unlocked = globalIdx <= maxUnlock;
                  const done = !!(progress.completedLevels && progress.completedLevels[lv.id]);
                  const savedGems = progress.gems[lv.id] || [false, false, false];
                  const gemStr = savedGems.map(g => (g ? '★' : '☆')).join(' ');
                  return '<button type="button" class="lq-level-btn' + (unlocked ? '' : ' is-locked') + (done ? ' is-done' : '') + '" data-lq-pick-level="' + mapWorldIdx + ':' + li + '"' + (unlocked ? '' : ' disabled') + '>' +
                    '<b>' + lv.id + (lv.boss ? ' · JEFE' : '') + (done ? ' ✓' : '') + '</b>' +
                    '<span>' + lv.name + '</span>' +
                    '<em>' + (unlocked ? gemStr : 'BLOQUEADO') + '</em>' +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="lq-btn-row">' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lq="back-title">← VOLVER</button>' +
            '</div>' +
          '</div>';
      } else if (mode === 'finale') {
        const allGems = L.WORLDS.reduce((sum, wd) => sum + wd.levels.reduce((s, lv) => s + ((progress.gems[lv.id] || []).filter(Boolean).length), 0), 0);
        overlayEl.innerHTML =
          '<div class="lq-card lq-wide">' +
            '<div class="lq-kicker">✦ VICTORIA FINAL DE CAMPAÑA ✦</div>' +
            '<h3 class="lq-title">¡CAMPAÑA <span>COMPLETADA</span>!</h3>' +
            '<div class="lq-finale-duo">' +
              '<canvas width="96" height="96" data-lq-portrait="astra"></canvas>' +
              '<canvas width="96" height="96" data-lq-portrait="moss"></canvas>' +
            '</div>' +
            '<div class="lq-finale-stats">' +
              '<div><span>MUNDOS</span><b>5 / 5</b></div>' +
              '<div><span>GEMAS</span><b>' + allGems + ' / 60 ★</b></div>' +
              '<div><span>PUNTOS</span><b>' + totalScore + '</b></div>' +
            '</div>' +
            '<div class="lq-btn-row">' +
              '<button type="button" class="btn btn-primary" data-lq="submit-finale">REGISTRAR VICTORIA</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lq="worlds">MAPA DE MUNDOS</button>' +
            '</div>' +
          '</div>';
        drawPortraits();
      } else if (mode === 'paused') {
        overlayEl.innerHTML =
          '<div class="lq-card">' +
            '<div class="lq-kicker">PAUSA · ' + (simCtrl ? simCtrl.sim.levelDef.id : '1-1') + '</div>' +
            '<div class="lq-audio-row">' +
              '<label>♪ Música <input type="range" min="0" max="100" value="' + Math.round(ast.musicVolume * 100) + '" data-lq-vol="music"></label>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lq="toggle-music">' + (ast.musicMuted ? 'ACTIVAR MÚSICA' : 'SILENCIAR MÚSICA') + '</button>' +
              '<label>🔊 Efectos <input type="range" min="0" max="100" value="' + Math.round(ast.sfxVolume * 100) + '" data-lq-vol="sfx"></label>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lq="toggle-sfx">' + (ast.sfxMuted ? 'ACTIVAR EFECTOS' : 'SILENCIAR EFECTOS') + '</button>' +
            '</div>' +
            '<div class="lq-btn-stack">' +
              '<button type="button" class="btn btn-primary btn-sm" data-lq="resume">▶ REANUDAR</button>' +
              '<div class="lq-btn-row">' +
                '<button type="button" class="btn btn-ghost btn-sm" data-lq="restart-level">REINICIAR</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-lq="worlds">MUNDOS</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-lq="chars">PERSONAJE</button>' +
              '</div>' +
            '</div>' +
          '</div>';
      } else if (mode === 'levelClear') {
        const lv = simCtrl.sim.levelDef;
        const gemIcons = simCtrl.sim.gemsCollected.map(g => (g ? '★' : '☆')).join(' ');
        const globalIdx = currentWorldIdx * 4 + currentLevelIdx;
        const hasNext = globalIdx + 1 < 20;
        overlayEl.innerHTML =
          '<div class="lq-card">' +
            '<div class="lq-kicker">¡' + lv.name.toUpperCase() + ' COMPLETADO!</div>' +
            '<div class="lq-clear-gems">' + gemIcons + '</div>' +
            '<p class="lq-sub">Puntuación acumulada: <b>' + totalScore + '</b></p>' +
            '<div class="lq-btn-row">' +
              '<button type="button" class="btn btn-primary" data-lq="' + (hasNext ? 'next-level' : 'open-finale') + '">' +
                (hasNext ? 'SIGUIENTE NIVEL →' : 'VER VICTORIA FINAL ★') +
              '</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lq="worlds">MAPA</button>' +
            '</div>' +
          '</div>';
      }
      syncAudioButtons();
    }

    function updateHud() {
      if (!simCtrl) return;
      const sim = simCtrl.sim;
      if (elLevel) elLevel.textContent = sim.levelDef.id;
      if (elHp) elHp.textContent = '♥'.repeat(Math.max(0, sim.player.hp));
      if (elGems) elGems.textContent = sim.gemsCollected.map(g => (g ? '◆' : '◇')).join(' ');
      if (elCoins) elCoins.textContent = '● ' + sim.coins;
      api.setScore(sim.score);
      api.setLives(sim.player.lives);
      api.setTime(Math.ceil(sim.timeLeft));
      api.setCombo(Math.max(1, sim.combo));
      api.setStatus('MUNDO ' + sim.levelDef.id);
    }

    function loadLevel(idx, keepScore) {
      const L = window.PV_LUMINA;
      if (!L) return;
      const world = L.WORLDS[currentWorldIdx] || L.WORLDS[0];
      currentLevelIdx = clamp(idx, 0, world.levels.length - 1);
      const levelDef = world.levels[currentLevelIdx];
      simCtrl = L.createLuminaSim(levelDef, {
        characterId: progress.character,
        score: keepScore ? totalScore : 0,
        coins: keepScore ? totalCoins : 0,
        lives: keepScore && simCtrl ? Math.max(1, simCtrl.sim.player.lives) : 3
      });
      camX = clamp(simCtrl.sim.player.x - W * 0.35, 0, Math.max(0, simCtrl.sim.worldW - W));
      keys.jumpPressed = false;
      updateHud();
      if (audio) audio.startMusic(world.musicKey || 'meadow');
    }

    function startWorldLevel(worldIdx, levelIdx, keepScore) {
      const L = window.PV_LUMINA;
      if (!L) return;
      currentWorldIdx = clamp(worldIdx, 0, L.WORLDS.length - 1);
      mapWorldIdx = currentWorldIdx;
      startLevel(levelIdx, keepScore);
    }

    function startLevel(idx, keepScore) {
      transition = 0.01;
      transitionTarget = { kind: 'level', idx, keepScore: !!keepScore };
      mode = 'playing';
      renderOverlay();
      if (!simCtrl || !keepScore) loadLevel(idx, !!keepScore);
    }

    function handleEvents(events) {
      if (!audio) return;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'bossAwaken') {
          const isFinal = simCtrl && simCtrl.sim.boss && simCtrl.sim.boss.id === 'automata';
          audio.startMusic(isFinal ? 'finalBoss' : 'boss');
          continue;
        }
        if (ev.type === 'levelComplete') {
          totalScore = simCtrl.sim.score;
          totalCoins = simCtrl.sim.coins;
          const lid = ev.levelId;
          const prev = progress.gems[lid] || [false, false, false];
          progress.gems[lid] = [0, 1, 2].map(k => !!(prev[k] || ev.gems[k]));
          progress.bestScores[lid] = Math.max(progress.bestScores[lid] || 0, totalScore);
          progress.completedLevels = progress.completedLevels || {};
          progress.completedLevels[lid] = true;
          const globalIdx = currentWorldIdx * 4 + currentLevelIdx;
          const nextGlobal = Math.min(19, globalIdx + 1);
          if (nextGlobal > (progress.unlockedGlobalIndex || 0)) progress.unlockedGlobalIndex = nextGlobal;
          if (currentWorldIdx === 0 && currentLevelIdx + 1 > progress.unlockedLevel) {
            progress.unlockedLevel = Math.min(3, currentLevelIdx + 1);
          }
          if (globalIdx >= 19) {
            progress.campaignCleared = true;
            persistProgress();
            audio.play('campaignVictory');
            audio.startMusic('menu');
            mode = 'finale';
            renderOverlay();
            continue;
          }
          persistProgress();
          audio.play('victory');
          audio.startMusic('menu');
          mode = 'levelClear';
          renderOverlay();
          continue;
        }
        if (ev.type === 'defeat') {
          totalScore = simCtrl.sim.score;
          audio.play('defeat');
          audio.stopMusic();
          mode = 'finished';
          api.end(totalScore, { win: false });
          return;
        }
        audio.play(ev.type);
      }
    }

    /* Event delegation for internal menus */
    stage.addEventListener('click', e => {
      if (audio) audio.unlock();
      const charBtn = e.target.closest('[data-lq-pick-char]');
      if (charBtn) {
        progress.character = charBtn.dataset.lqPickChar === 'moss' ? 'moss' : 'astra';
        persistProgress();
        if (audio) audio.play('uiClick');
        renderOverlay();
        return;
      }
      const mapTab = e.target.closest('[data-lq-map-world]');
      if (mapTab) {
        mapWorldIdx = clamp(Number(mapTab.dataset.lqMapWorld) || 0, 0, 4);
        if (audio) audio.play('uiClick');
        renderOverlay();
        return;
      }
      const pickLv = e.target.closest('[data-lq-pick-level]');
      if (pickLv && !pickLv.disabled) {
        const [wi, li] = pickLv.dataset.lqPickLevel.split(':').map(Number);
        if (audio) audio.play('uiClick');
        startWorldLevel(wi || 0, li || 0, false);
        return;
      }
      const act = e.target.closest('[data-lq]');
      if (!act) return;
      const k = act.dataset.lq;
      if (audio) audio.play('uiClick');
      if (k === 'play') startLevel(currentLevelIdx, false);
      else if (k === 'chars') { mode = 'chars'; renderOverlay(); }
      else if (k === 'worlds') { mode = 'worlds'; renderOverlay(); }
      else if (k === 'back-title') { mode = 'title'; renderOverlay(); }
      else if (k === 'open-pause') { mode = 'paused'; renderOverlay(); }
      else if (k === 'resume') { mode = 'playing'; renderOverlay(); }
      else if (k === 'restart-level') { startLevel(currentLevelIdx, false); }
      else if (k === 'next-level') {
        const nextG = currentWorldIdx * 4 + currentLevelIdx + 1;
        if (nextG < 20) startWorldLevel(Math.floor(nextG / 4), nextG % 4, true);
        else { mode = 'finale'; renderOverlay(); }
      } else if (k === 'open-finale') { mode = 'finale'; renderOverlay(); }
      else if (k === 'submit-finale' || k === 'finish-world') {
        mode = 'finished';
        api.end(totalScore, { win: true });
      } else if (k === 'toggle-music' && audio) {
        const next = !audio.getSettings().musicMuted;
        audio.setMusicMuted(next);
        progress.audio.musicMuted = next;
        persistProgress();
        syncAudioButtons();
        if (mode === 'paused') renderOverlay();
      } else if (k === 'toggle-sfx' && audio) {
        const next = !audio.getSettings().sfxMuted;
        audio.setSfxMuted(next);
        progress.audio.sfxMuted = next;
        persistProgress();
        syncAudioButtons();
        if (mode === 'paused') renderOverlay();
      }
    }, { signal: sig });

    stage.addEventListener('input', e => {
      const vol = e.target.closest('[data-lq-vol]');
      if (!vol || !audio) return;
      const val = clamp(Number(vol.value) / 100, 0, 1);
      if (vol.dataset.lqVol === 'music') {
        audio.setMusicVolume(val);
        progress.audio.musicVolume = val;
      } else {
        audio.setSfxVolume(val);
        progress.audio.sfxVolume = val;
      }
      persistProgress();
    }, { signal: sig });

    /* Keyboard controls */
    const onKeyDown = e => {
      if (audio) audio.unlock();
      const code = e.code;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
        if (e.preventDefault) e.preventDefault();
      }
      if (mode === 'title' && (code === 'Enter' || code === 'Space') && !menuKeyLocked) {
        menuKeyLocked = true;
        startLevel(currentLevelIdx, false);
        return;
      }
      if (code === 'Escape' && (mode === 'playing' || mode === 'paused')) {
        mode = mode === 'playing' ? 'paused' : 'playing';
        renderOverlay();
        return;
      }
      if (code === 'ArrowLeft' || code === 'KeyA') keys.left = true;
      if (code === 'ArrowRight' || code === 'KeyD') keys.right = true;
      if (code === 'ArrowDown' || code === 'KeyS') keys.down = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') keys.run = true;
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        if (!keys.jumpHeld) keys.jumpPressed = true;
        keys.jumpHeld = true;
      }
    };
    const onKeyUp = e => {
      const code = e.code;
      menuKeyLocked = false;
      if (code === 'ArrowLeft' || code === 'KeyA') keys.left = false;
      if (code === 'ArrowRight' || code === 'KeyD') keys.right = false;
      if (code === 'ArrowDown' || code === 'KeyS') keys.down = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') keys.run = false;
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') keys.jumpHeld = false;
    };
    window.addEventListener('keydown', onKeyDown, { signal: sig });
    window.addEventListener('keyup', onKeyUp, { signal: sig });
    window.addEventListener('blur', () => {
      keys.left = keys.right = keys.down = keys.run = keys.jumpHeld = keys.jumpPressed = false;
    }, { signal: sig });

    function loop(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      time += dt;

      if (transition > 0) {
        transition += dt * 3.2;
        if (transitionTarget && transition >= 0.5 && transition - dt * 3.2 < 0.5) {
          loadLevel(transitionTarget.idx, transitionTarget.keepScore);
          transitionTarget = null;
        }
        if (transition >= 1) transition = 0;
      }

      if (simCtrl && renderer && ctx) {
        if (mode === 'playing' && !api.paused && transition === 0) {
          const evs = simCtrl.step(dt, {
            left: keys.left,
            right: keys.right,
            down: keys.down,
            run: keys.run,
            jumpHeld: keys.jumpHeld,
            jumpPressed: keys.jumpPressed
          });
          keys.jumpPressed = false;
          if (evs.length) handleEvents(evs);
          const targetCam = clamp(simCtrl.sim.player.x - W * 0.36, 0, Math.max(0, simCtrl.sim.worldW - W));
          camX += (targetCam - camX) * Math.min(1, dt * 8.5);
          updateHud();
        }
        renderer.render(ctx, simCtrl.sim, camX, time, transition > 0 ? Math.sin(transition * Math.PI) : 0);
      }
      if (mode === 'chars' || mode === 'finale') drawPortraits();
    }

    function boot(L) {
      if (destroyed) return;
      GAMES.superpixel._levels = L.WORLDS[0].levels;
      GAMES.superpixel._lumina = L;
      progress = L.loadProgress();
      audio = L.createLuminaAudio(Object.assign({}, progress.audio, {
        onChange: next => { progress.audio = next; }
      }));
      renderer = L.createLuminaRenderer(W, H);
      loadLevel(0, false);
      mode = 'title';
      renderOverlay();
      audio.startMusic('menu');
      lastNow = performance.now();
      rafId = requestAnimationFrame(loop);
    }

    if (modulesReady()) {
      boot(window.PV_LUMINA);
    } else {
      ensureModules().then(boot).catch(err => {
        if (destroyed || !overlayEl) return;
        overlayEl.innerHTML = '<div class="lq-card"><div class="lq-kicker">ERROR DE CARGA</div><p>' + String(err && err.message || 'No se pudo cargar Lumina Quest') + '</p></div>';
      });
    }

    return {
      startLevel(idx) { startLevel(idx || 0, false); },
      startWorldLevel(wi, li) { startWorldLevel(wi || 0, li || 0, false); },
      getState() { return { mode, currentWorldIdx, currentLevelIdx, progress, sim: simCtrl ? simCtrl.sim : null }; },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        ac.abort();
        if (audio) { audio.destroy(); audio = null; }
        container.innerHTML = '';
      }
    };
  };

  if (window.PV_LUMINA && window.PV_LUMINA.WORLDS) {
    GAMES.superpixel._levels = window.PV_LUMINA.WORLDS[0].levels;
    GAMES.superpixel._lumina = window.PV_LUMINA;
  }
})();

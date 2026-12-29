/* PIXELVERSE — immersive play view & game lifecycle */
(function () {
  'use strict';
  const D = window.PV_DATA, PV = window.PV;
  const state = PV.state;

  /* Opt-9: on-demand per-game modules (js/games/<id>.js).
     Each module registers itself in window.PV_GAMES[id]. Promises are cached so
     double clicks / prefetch never inject the same script twice. */
  window.PV_GAMES = window.PV_GAMES || {};
  PV.GAME_MODULES = ['nova', 'memory', 'hyperclick', 'runner', 'blocks', 'survivor', 'circuit', 'commander', 'stop', 'trivia', 'connect4', 'pacman', 'superpixel', 'obby', 'snake', 'mariobros', 'puzzles', 'pixelkart', 'pixelsoccer'];
  const gameLoads = new Map();
  let threeLoad = null;
  let pbrLoad = null;
  PV.gameLoaded = id => !!(window.PV_GAMES && window.PV_GAMES[id]);

  PV.loadPbrKit = function () {
    if (window.PV_PBR && window.PV_PBR.createPBRTextureSet) return Promise.resolve(window.PV_PBR);
    if (pbrLoad) return pbrLoad;
    pbrLoad = new Promise(resolve => {
      const s = document.createElement('script');
      s.src = 'js/games/pbr-kit.js';
      s.async = true;
      s.dataset.lib = 'pbr-kit';
      s.onload = () => resolve(window.PV_PBR || null);
      s.onerror = () => {
        pbrLoad = null;
        if (s.parentNode) s.parentNode.removeChild(s);
        resolve(null);
      };
      document.head.appendChild(s);
    });
    return pbrLoad;
  };

  PV.loadThree = function () {
    if (window.THREE && window.THREE.Scene) return Promise.resolve(window.THREE);
    if (threeLoad) return threeLoad;
    threeLoad = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'js/vendor/three.min.js';
      s.async = true;
      s.dataset.lib = 'three';
      s.onload = () => {
        if (window.THREE && window.THREE.Scene) {
          resolve(window.THREE);
        } else {
          threeLoad = null;
          if (s.parentNode) s.parentNode.removeChild(s);
          reject(new Error('No se pudo inicializar el motor 3D (Three.js).'));
        }
      };
      s.onerror = () => {
        threeLoad = null;
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('No se pudo cargar el motor 3D (Three.js). Revisa tu conexión e inténtalo de nuevo.'));
      };
      document.head.appendChild(s);
    });
    return threeLoad;
  };

  PV.loadGame = function (id) {
    const kartReady = id !== 'pixelkart' || (window.PV_KART && window.PV_KART.tracks && window.PV_KART.vehicles && window.PV_KART.physics);
    const soccerReady = id !== 'pixelsoccer' || (window.PV_SOCCER && window.PV_SOCCER.stadiums && window.PV_SOCCER.characters && window.PV_SOCCER.physics && window.PV_SOCCER.ai);
    if (PV.gameLoaded(id) && (id !== 'puzzles' || window.PV_PUZZLES_CATALOG) && kartReady && soccerReady) return Promise.resolve(true);
    if (typeof id !== 'string' || !/^[a-z0-9_-]+$/.test(id) || PV.GAME_MODULES.indexOf(id) < 0) return Promise.resolve(false);
    if (gameLoads.has(id)) return gameLoads.get(id);
    const loadOne = src => new Promise(resolve => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.dataset.game = id;
      s.onload = () => resolve(true);
      s.onerror = () => { if (s.parentNode) s.parentNode.removeChild(s); resolve(false); };
      document.head.appendChild(s);
    });
    const loadKart = () => loadOne('js/games/kart/tracks.js')
      .then(() => loadOne('js/games/kart/vehicles.js'))
      .then(() => loadOne('js/games/kart/physics.js'))
      .then(() => loadOne('js/games/kart/audio.js'))
      .then(() => loadOne('js/games/pixelkart.js'));
    const loadSoccer = () => loadOne('js/games/soccer/stadiums.js')
      .then(() => loadOne('js/games/soccer/characters.js'))
      .then(() => loadOne('js/games/soccer/ai.js'))
      .then(() => loadOne('js/games/soccer/physics.js'))
      .then(() => loadOne('js/games/soccer/audio.js'))
      .then(() => loadOne('js/games/pixelsoccer.js'));
    const p = (id === 'puzzles'
      ? Promise.all([loadOne('js/games/puzzles-catalog.js'), loadOne('js/games/puzzles.js')])
      : (id === 'pixelkart' ? loadKart() : (id === 'pixelsoccer' ? loadSoccer() : loadOne('js/games/' + id + '.js')))
    ).then(() => {
      gameLoads.delete(id);
      const kOk = id !== 'pixelkart' || !!(window.PV_KART && window.PV_KART.tracks && window.PV_KART.vehicles && window.PV_KART.physics);
      const sOk = id !== 'pixelsoccer' || !!(window.PV_SOCCER && window.PV_SOCCER.stadiums && window.PV_SOCCER.characters && window.PV_SOCCER.physics && window.PV_SOCCER.ai);
      return PV.gameLoaded(id) && (id !== 'puzzles' || !!window.PV_PUZZLES_CATALOG) && kOk && sOk;
    });
    gameLoads.set(id, p);
    return p;
  };

  function canUseFullscreen() {
    const el = document.documentElement;
    return !!(
      (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
      el && (el.requestFullscreen || el.webkitRequestFullscreen)
    );
  }

  function playHTML(g) {
    const snd = state.settings.sfx;
    const hasTouch = !!touchHTML(g.id);
    const canFs = canUseFullscreen();
    return `<section class="play-view ${hasTouch ? 'has-touch-controls' : 'no-touch-controls'}" style="--g1:${g.color};--g2:${g.color2}">
      <div class="play-head">
        <a class="icon-btn" href="#/game/${g.id}" aria-label="Volver al juego" title="Volver">${PV.icon('left', 18)}</a>
        <div class="play-title-wrap"><span class="play-kicker">MINIJUEGO · ${g.difficulty.toUpperCase()}</span><h2 class="play-title">${g.title}</h2></div>
        <div class="play-head-score" id="play-head-score-wrap" aria-label="Puntos"><span class="phs-lbl">PTS</span><b id="play-head-score">0</b></div>
        <div class="play-head-actions">
          <button class="icon-btn" data-action="pause" aria-label="Pausa" title="Pausa (P)">${PV.icon('pause', 16)}</button>
          <button class="icon-btn" data-action="restart" aria-label="Reiniciar" title="Reiniciar (R)">${PV.icon('restart', 16)}</button>
          <button class="icon-btn" data-action="sound" aria-label="Sonido" aria-pressed="${snd}" title="${snd ? 'Silenciar sonido' : 'Activar sonido'}">${PV.icon(snd ? 'sound' : 'mute', 16)}</button>
          ${canFs ? `<button class="icon-btn" data-action="fullscreen" aria-label="Pantalla completa" aria-pressed="false" title="Pantalla completa">${PV.icon('expand', 16)}</button>` : ''}
        </div>
      </div>
      <div class="hud">
        <div class="hud-block" id="hud-score-wrap"><span>PUNTOS</span><b id="hud-score">0</b></div>
        <div class="hud-block lives" id="hud-lives-wrap"><span>VIDAS</span><b id="hud-lives">♥♥♥</b></div>
        <div class="hud-block time" id="hud-time-wrap"><span>TIEMPO</span><b id="hud-time">—</b></div>
        <div class="hud-block combo" id="hud-combo-wrap"><span>COMBO</span><b id="hud-combo">x1</b></div>
        <div class="hud-block status" id="hud-status-wrap"><span>ESTADO</span><b id="hud-status">LISTO</b></div>
      </div>
      <div class="arena-shell" id="arena-shell">
        <div class="arena" id="arena"></div>
        <div class="arena-overlay" id="arena-overlay"></div>
      </div>
      <div class="play-foot">
        <div class="play-controls" id="play-controls"></div>
        <div class="controls-hint">${g.controls.map(c => `<span class="ctrl-key">${PV.esc(c)}</span>`).join('')}</div>
      </div>
    </section>`;
  }

  function touchHTML(id) {
    if (id === 'pacman' || id === 'survivor' || id === 'snake') {
      return `<div class="touch-controls touch-dpad mobile-only" role="group" aria-label="Controles de dirección">
        <button class="touch-btn dpad-up" data-key="ArrowUp" data-hold="1" aria-label="Arriba">↑</button>
        <button class="touch-btn dpad-left" data-key="ArrowLeft" data-hold="1" aria-label="Izquierda">←</button>
        <button class="touch-btn dpad-down" data-key="ArrowDown" data-hold="1" aria-label="Abajo">↓</button>
        <button class="touch-btn dpad-right" data-key="ArrowRight" data-hold="1" aria-label="Derecha">→</button>
      </div>`;
    }
    if (id === 'mariobros') {
      return `<div class="touch-controls touch-mariobros touch-platformer mobile-only" role="group" aria-label="Controles de plataformas">
        <div class="touch-pad-left">
          <button class="touch-btn pad-move" data-key="ArrowLeft" data-hold="1" aria-label="Izquierda">◀</button>
          <button class="touch-btn pad-move" data-key="ArrowRight" data-hold="1" aria-label="Derecha">▶</button>
        </div>
        <div class="touch-pad-right">
          <button class="touch-btn pad-run" data-key="ShiftLeft" data-hold="1" aria-label="Correr o Fuego">CORRER / FUEGO</button>
          <button class="touch-btn pad-jump" data-key="Space" data-hold="1" aria-label="Saltar">SALTAR</button>
        </div>
      </div>`;
    }
    if (id === 'superpixel') {
      return `<div class="touch-controls touch-platformer mobile-only" role="group" aria-label="Controles de plataforma">
        <div class="touch-pad-left">
          <button class="touch-btn pad-move" data-key="ArrowLeft" data-hold="1" aria-label="Izquierda">◀</button>
          <button class="touch-btn pad-crouch" data-key="ArrowDown" data-hold="1" aria-label="Agacharse">▼</button>
          <button class="touch-btn pad-move" data-key="ArrowRight" data-hold="1" aria-label="Derecha">▶</button>
        </div>
        <div class="touch-pad-right">
          <button class="touch-btn pad-run" data-key="ShiftLeft" data-hold="1" aria-label="Correr">CORRER</button>
          <button class="touch-btn pad-jump" data-key="Space" data-hold="1" aria-label="Saltar">SALTAR</button>
        </div>
      </div>`;
    }
    const map = {
      nova: [['←', 'ArrowLeft', true], ['→', 'ArrowRight', true], ['DISPARAR', 'Space', true]],
      runner: [['AGACHARSE', 'ArrowDown', true], ['SALTAR', 'Space', true]],
      blocks: [['←', 'ArrowLeft', true], ['→', 'ArrowRight', true], ['↓', 'ArrowDown', true], ['ROTAR', 'ArrowUp', false], ['DROP', 'Space', false], ['RESERVA', 'KeyC', false]]
    };
    const btns = map[id];
    if (!btns) return '';
    return `<div class="touch-controls touch-${id} mobile-only">${btns.map(([label, key, hold]) =>
      `<button class="touch-btn" data-key="${key}" data-hold="${hold ? 1 : 0}" aria-label="${label}">${label}</button>`).join('')}</div>`;
  }

  function noSoloHTML(g) {
    const snd = state.settings.sfx;
    const rules = Array.isArray(g.rules) && g.rules.length
      ? `<div class="solo-off-rules"><b>CÓMO SE JUEGA</b><ol class="rules-list">${g.rules.map(r => `<li>${PV.esc(r)}</li>`).join('')}</ol></div>`
      : '';
    return `<section class="play-view no-solo-view" style="--g1:${g.color};--g2:${g.color2}">
      <div class="play-head">
        <a class="icon-btn" href="#/game/${g.id}" aria-label="Volver al juego" title="Volver">${PV.icon('left', 18)}</a>
        <div class="play-title-wrap"><span class="play-kicker">MINIJUEGO · ${PV.esc(String(g.difficulty || 'Media').toUpperCase())}</span><h2 class="play-title">${PV.esc(g.title)}</h2></div>
        <div class="play-head-actions">
          <button class="icon-btn" data-action="sound" aria-label="${snd ? 'Silenciar sonido' : 'Activar sonido'}" aria-pressed="${snd}" title="${snd ? 'Silenciar sonido' : 'Activar sonido'}">${PV.icon(snd ? 'sound' : 'mute', 16)}</button>
        </div>
      </div>
      <div class="solo-off-panel panel">
        <div class="solo-off-ico">${PV.icon('users', 34)}</div>
        <h3 class="solo-off-title">ESTE MINIJUEGO SE JUEGA EN SALA ONLINE</h3>
        <p class="solo-off-text">${PV.esc(g.tagline || '')} No tiene modo solitario ni récord local: crea una sala o únete con un código y juega con amigos en tiempo real.</p>
        ${rules}
        <div class="row solo-off-actions">
          <a class="btn btn-primary" href="#/rooms" data-online-game="${g.id}">${PV.icon('users', 15)} JUGAR ONLINE</a>
          <a class="btn btn-ghost" href="#/game/${g.id}">${PV.icon('left', 12)} VOLVER A LA FICHA</a>
        </div>
      </div>
    </section>`;
  }

  function initNoSolo() {
    const btn = document.querySelector('.play-head-actions [data-action="sound"]');
    const ac = new AbortController();
    const sync = () => {
      if (!btn) return;
      const on = !!state.settings.sfx;
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Silenciar sonido' : 'Activar sonido');
      btn.title = on ? 'Silenciar sonido' : 'Activar sonido';
      btn.innerHTML = PV.icon(on ? 'sound' : 'mute', 16);
    };
    if (btn) btn.addEventListener('click', () => {
      state.settings.sfx = !state.settings.sfx;
      PV.save(); PV.applySettings(); sync();
      PV.sfx('click');
      PV.toast({ title: 'SONIDO', msg: state.settings.sfx ? 'Activado' : 'Silenciado', icon: state.settings.sfx ? 'sound' : 'mute', color: state.settings.sfx ? 'var(--a1)' : '#8b93c8', duration: 1500 });
    }, { signal: ac.signal });
    PV.onCleanup(() => ac.abort());
    sync();
  }

  PV.renderPlay = function (id) {
    const g = PV.gameById(id);
    if (!g) return { html: PV.emptyState('search', 'JUEGO NO ENCONTRADO', 'Ese minijuego no está disponible.', '<a class="btn btn-ghost btn-sm" href="#/browse">VOLVER</a>') };
    if (g.solo === false) return { html: noSoloHTML(g), init: () => initNoSolo(g) };
    PV.markVisit(g.id);
    return { html: playHTML(g), init: () => initPlay(g) };
  };

  function initPlay(g) {
    const playView = document.querySelector('.play-view');
    const arena = document.getElementById('arena');
    const overlay = document.getElementById('arena-overlay');
    const shell = document.getElementById('arena-shell');
    const hudEl = document.querySelector('.play-view .hud');
    const headScore = document.getElementById('play-head-score');
    const headScoreWrap = document.getElementById('play-head-score-wrap');
    const controlsEl = document.getElementById('play-controls');
    const soundBtn = document.querySelector('.play-head-actions [data-action="sound"]');
    const fsBtn = document.querySelector('.play-head-actions [data-action="fullscreen"]');
    const uiAC = new AbortController();
    let game = null, ended = false, paused = false, loading = false, countdownTimer = null;
    let score = 0, roundToken = 0, serverMatch = null;
    const confettiTimers = new Set();

    document.body.classList.add('is-playing');
    PV.syncParticles();

    const el = {
      score: document.getElementById('hud-score'),
      lives: document.getElementById('hud-lives'),
      time: document.getElementById('hud-time'),
      combo: document.getElementById('hud-combo'),
      status: document.getElementById('hud-status'),
      scoreW: document.getElementById('hud-score-wrap'),
      livesW: document.getElementById('hud-lives-wrap'),
      timeW: document.getElementById('hud-time-wrap'),
      comboW: document.getElementById('hud-combo-wrap'),
      statusW: document.getElementById('hud-status-wrap')
    };
    /* Avoid touching the DOM when the HUD value has not changed. */
    const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };

    const api = {
      paused: false,
      colors: [g.color, g.color2],
      setScore(n) { score = n; const txt = PV.fmt(n); setText(el.score, txt); setText(headScore, txt); },
      addScore(n) { api.setScore(score + n); },
      setLives(n) { setText(el.lives, n > 0 ? '♥'.repeat(n) : '—'); },
      setTime(n) {
        const s = Math.max(0, Math.ceil(n));
        setText(el.time, s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : String(s));
      },
      setCombo(n) {
        setText(el.combo, 'x' + n);
        if (n > (state.comboBest || 0)) { state.comboBest = n; PV.save(); }
      },
      setStatus(s) { setText(el.status, s); },
      hud(flags) {
        const map = { score: el.scoreW, lives: el.livesW, time: el.timeW, combo: el.comboW, status: el.statusW };
        Object.keys(map).forEach(k => map[k].classList.toggle('hide', !flags[k]));
        if (headScoreWrap) headScoreWrap.classList.toggle('hide', !flags.score);
        if (hudEl) {
          const hasMeta = !!(flags.lives || flags.time || flags.combo || flags.status);
          hudEl.classList.toggle('hud-has-meta', hasMeta);
        }
      },
      beep(n) { PV.sfx(n); },
      achievement(id) { PV.unlock(id); },
      end(s, opts) { endGame(s, opts || {}); },
      controls: controlsEl
    };

    function getFsElement() {
      return document.fullscreenElement || document.webkitFullscreenElement || null;
    }

    function syncFullscreenState() {
      const fsEl = getFsElement();
      const active = !!fsEl && (fsEl === playView || fsEl === shell);
      if (playView) playView.classList.toggle('is-fullscreen', active);
      if (fsBtn) {
        fsBtn.setAttribute('aria-pressed', String(active));
        fsBtn.setAttribute('aria-label', active ? 'Salir de pantalla completa' : 'Pantalla completa');
        fsBtn.title = active ? 'Salir de pantalla completa' : 'Pantalla completa';
      }
    }

    function updateSoundBtn() {
      if (!soundBtn) return;
      const on = !!state.settings.sfx;
      soundBtn.setAttribute('aria-pressed', String(on));
      soundBtn.setAttribute('aria-label', on ? 'Silenciar sonido' : 'Activar sonido');
      soundBtn.title = on ? 'Silenciar sonido' : 'Activar sonido';
      soundBtn.innerHTML = PV.icon(on ? 'sound' : 'mute', 16);
    }

    function resetHud() {
      el.score.textContent = '0';
      if (headScore) headScore.textContent = '0';
      if (headScoreWrap) headScoreWrap.classList.remove('hide');
      if (hudEl) hudEl.classList.add('hud-has-meta');
      el.lives.textContent = '♥♥♥';
      el.time.textContent = '—';
      el.combo.textContent = 'x1';
      el.status.textContent = 'LISTO';
      Object.keys(el).forEach(k => { if (!/W$/.test(k)) el[k].classList.remove('hide'); });
      Object.keys(el).forEach(k => { if (/W$/.test(k)) el[k].classList.remove('hide'); });
      api.paused = false;
    }

    function clearOverlay() { overlay.classList.remove('active'); overlay.innerHTML = ''; }

    function destroyGame() {
      if (game) {
        try { game.destroy(); } catch (e) { console.error('[game destroy]', e); }
        game = null;
      }
    }

    function clearConfetti() {
      confettiTimers.forEach(id => clearTimeout(id));
      confettiTimers.clear();
      overlay.querySelectorAll('.confetti').forEach(n => n.remove());
    }

    function bindTouch() {
      const activeBtns = [];
      const keyNameFor = code => (code === 'Space' ? ' ' : (code === 'ShiftLeft' || code === 'ShiftRight' ? 'Shift' : code));
      controlsEl.querySelectorAll('.touch-btn').forEach(btn => {
        const key = btn.dataset.key;
        const activePointers = new Set();
        const emit = type => {
          window.dispatchEvent(new KeyboardEvent(type, { code: key, key: keyNameFor(key), repeat: false }));
        };
        const releaseAll = () => {
          if (!activePointers.size && !btn.classList.contains('pressed')) return;
          activePointers.clear();
          btn.classList.remove('pressed');
          emit('keyup');
        };
        activeBtns.push(releaseAll);

        const press = e => {
          e.preventDefault();
          const pid = e.pointerId != null ? e.pointerId : 'mouse';
          const wasEmpty = activePointers.size === 0;
          activePointers.add(pid);
          if (e.pointerId != null && btn.setPointerCapture) {
            try { btn.setPointerCapture(e.pointerId); } catch (_) {}
          }
          if (wasEmpty) {
            btn.classList.add('pressed');
            emit('keydown');
          }
        };
        const release = e => {
          if (e && e.preventDefault) e.preventDefault();
          const pid = e && e.pointerId != null ? e.pointerId : 'mouse';
          if (!activePointers.delete(pid)) return;
          if (activePointers.size === 0) {
            btn.classList.remove('pressed');
            emit('keyup');
          }
        };
        const onLeave = e => {
          const pid = e && e.pointerId;
          if (pid != null && btn.hasPointerCapture && btn.hasPointerCapture(pid)) return;
          release(e);
        };
        btn.addEventListener('pointerdown', press, { signal: uiAC.signal });
        btn.addEventListener('pointerup', release, { signal: uiAC.signal });
        btn.addEventListener('pointercancel', release, { signal: uiAC.signal });
        btn.addEventListener('lostpointercapture', release, { signal: uiAC.signal });
        btn.addEventListener('pointerleave', onLeave, { signal: uiAC.signal });
        btn.addEventListener('contextmenu', e => e.preventDefault(), { signal: uiAC.signal });
      });
      window.addEventListener('blur', () => {
        activeBtns.forEach(fn => fn());
      }, { signal: uiAC.signal });
    }

    function launch(token) {
      if (ended || token !== roundToken) return;
      loading = true;
      const fail = msg => {
        loading = false;
        if (token !== roundToken || ended) return;
        const text = msg || 'No se pudo iniciar el minijuego.';
        PV.toast({ title: 'ERROR AL CARGAR', msg: text, icon: 'close', color: '#ff5c7a' });
        overlay.classList.add('active');
        overlay.innerHTML = `<div class="pause-card"><h3>ERROR</h3>
          <p class="obby-load-msg">${PV.esc(text)}</p>
          <div class="row"><button class="btn btn-primary btn-sm" data-pause="restart">${PV.icon('restart', 12)} REINTENTAR</button>
          <a class="btn btn-ghost btn-sm" href="#/game/${g.id}">${PV.icon('left', 12)} SALIR</a></div></div>`;
      };
      const mount = ok => {
        if (ended || token !== roundToken) return;
        const factory = ok && window.PV_GAMES[g.id];
        if (!factory) { fail(); return; }
        clearOverlay();
        try {
          game = factory(arena, api);
          loading = false;
        } catch (err) {
          console.error(err);
          fail();
        }
      };
      if (g.is3d) {
        if (!(window.THREE && window.THREE.Scene)) {
          overlay.classList.add('active');
          overlay.innerHTML = `<div class="pause-card"><h3>CARGANDO 3D</h3><p class="obby-load-msg">Preparando motor Three.js…</p></div>`;
        }
        Promise.all([PV.loadThree(), PV.loadPbrKit(), PV.loadGame(g.id)])
          .then(([, , ok]) => mount(ok))
          .catch(err => {
            console.error(err);
            fail('No se pudo cargar el motor 3D (Three.js). Comprueba tu conexión y reintenta.');
          });
      } else {
        PV.loadGame(g.id).then(mount).catch(err => { console.error(err); fail(); });
      }
    }

    function startRound() {
      roundToken++;
      if (g.is3d) {
        if (PV.loadThree) PV.loadThree().catch(() => {});
        if (PV.loadPbrKit) PV.loadPbrKit().catch(() => {});
      }
      serverMatch = PV.progression.startMatch(g.id).catch(() => null);
      ended = false; paused = false; loading = false; score = 0;
      clearConfetti();
      destroyGame();
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      arena.innerHTML = '';
      resetHud();
      controlsEl.innerHTML = touchHTML(g.id);
      bindTouch();
      clearOverlay();
      overlay.classList.add('active');
      const seq = ['3', '2', '1', 'GO!'];
      let step = 0;
      const token = roundToken;
      const show = () => {
        overlay.innerHTML = `<div class="countdown">${seq[step]}</div>`;
        PV.sfx(step === 3 ? 'win' : 'click');
        step++;
      };
      show();
      countdownTimer = setInterval(() => {
        if (ended || token !== roundToken) { clearInterval(countdownTimer); countdownTimer = null; return; }
        if (step < seq.length) show();
        else {
          clearInterval(countdownTimer); countdownTimer = null;
          if (api.paused) return;
          clearOverlay();
          launch(token);
        }
      }, 520);
    }

    function togglePause(force) {
      if (ended || countdownTimer || loading) return;
      paused = force == null ? !paused : force;
      api.paused = paused;
      if (paused) {
        overlay.classList.add('active');
        overlay.innerHTML = `<div class="pause-card"><h3>PAUSA</h3>
          <div class="row"><button class="btn btn-primary btn-sm" data-pause="resume">${PV.icon('play', 12)} REANUDAR</button>
          <button class="btn btn-ghost btn-sm" data-pause="restart">${PV.icon('restart', 12)} REINICIAR</button>
          <a class="btn btn-ghost btn-sm" href="#/game/${g.id}">${PV.icon('left', 12)} SALIR</a></div></div>`;
        PV.sfx('click');
      } else clearOverlay();
    }

    function confetti() {
      if (!state.settings.animations || state.settings.performance) return;
      const cs = getComputedStyle(document.documentElement);
      const a1 = cs.getPropertyValue('--a1').trim() || '#22e6ff';
      const a2 = cs.getPropertyValue('--a2').trim() || '#ff2bd6';
      const cols = [a1, a2, '#9dff3c', '#ffe93c', '#ff7a2f', '#9d4dff'];
      for (let i = 0; i < 46; i++) {
        const s = document.createElement('span');
        s.className = 'confetti';
        s.style.left = Math.random() * 100 + '%';
        s.style.background = cols[i % cols.length];
        s.style.animationDelay = (Math.random() * 0.5) + 's';
        s.style.animationDuration = (1.4 + Math.random() * 1.1) + 's';
        s.style.transform = `rotate(${Math.random() * 360}deg)`;
        overlay.appendChild(s);
        const t = setTimeout(() => { confettiTimers.delete(t); s.remove(); }, 2800);
        confettiTimers.add(t);
      }
    }

    function endGame(finalScore, opts) {
      if (ended) return;
      ended = true; paused = false; loading = false; api.paused = true;
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      destroyGame();
      controlsEl.innerHTML = '';
      const res = PV.recordPlay(g.id, finalScore, opts);
      const match = serverMatch;
      if (match) match.then(m => m && PV.progression.finishMatch(m, finalScore, opts.win))
        .then(out => {
          const label = overlay.querySelector('[data-result-xp]');
          if (label && out) label.textContent = '+' + (out.xpAwarded || 0);
          else if (label) label.textContent = PV.progression.authenticated ? 'Sin sincronizar' : 'Inicia sesión';
        }).catch(err => {
          const label = overlay.querySelector('[data-result-xp]');
          if (label) label.textContent = 'Sin sincronizar';
          PV.progression.report(err);
        });
      const unlocked = res.unlocked.map(id => D.ACHIEVEMENTS.find(a => a.id === id)).filter(Boolean);
      const outcome = opts.outcome || (opts.win ? 'win' : 'loss');
      const win = outcome === 'win', draw = outcome === 'draw';
      const kicker = win ? '✦ OBJETIVO COMPLETADO ✦' : (draw ? 'EMPATE TÉCNICO' : 'FIN DE PARTIDA');
      overlay.classList.add('active');
      overlay.innerHTML = `<div class="result-card ${win || (res.isRecord && finalScore > 0) ? 'holo-border holo-sheen' : ''}">
        <div class="result-kicker ${win ? '' : (draw ? 'draw' : 'lose')}">${kicker}</div>
        <div class="result-score">${PV.fmt(finalScore)}</div>
        <div class="result-sub">PUNTOS</div>
        ${res.isRecord && finalScore > 0 ? `<div class="record-badge">${PV.icon('star', 12)} NUEVO RÉCORD PERSONAL</div>` : ''}
        <div class="result-stats">
          <div><span>RÉCORD</span><b>${PV.fmt(res.best)}</b></div>
            <div><span>XP DEL SERVIDOR</span><b data-result-xp>…</b></div>
          <div><span>PARTIDAS</span><b>${res.plays}</b></div>
        </div>
        ${unlocked.length ? `<div class="result-unlocks">${unlocked.map(a => `<div class="unlock" style="--c:${a.color}">${PV.icon(a.icon, 18)}<b>${PV.esc(a.title)}</b><span>+${a.xp} XP</span></div>`).join('')}</div>` : ''}
        <div class="result-actions">
          <button class="btn btn-primary btn-sm" data-result="retry">${PV.icon('restart', 13)} REINTENTAR</button>
          <a class="btn btn-ghost btn-sm" href="#/game/${g.id}">VER JUEGO</a>
          <a class="btn btn-ghost btn-sm" href="#/home">INICIO</a>
        </div>
      </div>`;
      if (win || res.isRecord) { confetti(); PV.sfx('win'); }
      else if (draw) PV.sfx('click');
      else PV.sfx('lose');
    }

    /* interactions */
    document.querySelectorAll('.play-head-actions [data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const a = btn.dataset.action;
        PV.sfx('click');
        if (a === 'pause') togglePause();
        else if (a === 'restart') startRound();
        else if (a === 'sound') {
          state.settings.sfx = !state.settings.sfx;
          PV.save(); PV.applySettings();
          updateSoundBtn();
          PV.toast({ title: 'SONIDO', msg: state.settings.sfx ? 'Activado' : 'Silenciado', icon: state.settings.sfx ? 'sound' : 'mute', color: state.settings.sfx ? 'var(--a1)' : '#8b93c8', duration: 1500 });
        } else if (a === 'fullscreen') {
          const fsEl = getFsElement();
          if (fsEl) {
            const exit = document.exitFullscreen || document.webkitExitFullscreen;
            if (exit) { try { const p = exit.call(document); if (p && p.catch) p.catch(() => {}); } catch (_) {} }
          } else {
            const target = (window.innerWidth < 768 && playView) ? playView : shell;
            const req = target && (target.requestFullscreen || target.webkitRequestFullscreen);
            if (req) { try { const p = req.call(target); if (p && p.catch) p.catch(() => {}); } catch (_) {} }
          }
        }
      });
    }, { signal: uiAC.signal });

    document.addEventListener('fullscreenchange', syncFullscreenState, { signal: uiAC.signal });
    document.addEventListener('webkitfullscreenchange', syncFullscreenState, { signal: uiAC.signal });

    overlay.addEventListener('click', e => {
      const p = e.target.closest('[data-pause]');
      if (p) {
        if (p.dataset.pause === 'resume') togglePause(false);
        else if (p.dataset.pause === 'restart') startRound();
        return;
      }
      const r = e.target.closest('[data-result="retry"]');
      if (r) startRound();
    }, { signal: uiAC.signal });

    document.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target;
      if (t && t.matches && t.matches('input,textarea,select')) return;
      const k = e.key.toLowerCase();
      if (k === 'p') { e.preventDefault(); togglePause(); }
      else if (k === 'r') { e.preventDefault(); startRound(); }
    }, { signal: uiAC.signal });

    PV.onCleanup(() => {
      ended = true;
      roundToken++;
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      clearConfetti();
      destroyGame();
      uiAC.abort();
      overlay.classList.remove('active');
      overlay.innerHTML = '';
      arena.innerHTML = '';
      controlsEl.innerHTML = '';
      const fsEl = getFsElement();
      if (fsEl && (fsEl === playView || fsEl === shell)) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) { try { const p = exit.call(document); if (p && p.catch) p.catch(() => {}); } catch (_) {} }
      }
      if (playView) playView.classList.remove('is-fullscreen');
      document.body.classList.remove('is-playing');
      PV.syncParticles();
    });

    updateSoundBtn();
    syncFullscreenState();
    startRound();
  }
})();

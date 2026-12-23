/* PIXELVERSE — immersive play view & game lifecycle */
(function () {
  'use strict';
  const D = window.PV_DATA, PV = window.PV;
  const state = PV.state;
  const GAMES = window.PV_GAMES;

  function playHTML(g) {
    return `<section class="play-view" style="--g1:${g.color};--g2:${g.color2}">
      <div class="play-head">
        <a class="icon-btn" href="#/game/${g.id}" aria-label="Volver al juego" title="Volver">${PV.icon('left', 18)}</a>
        <div class="play-title-wrap"><span class="play-kicker">MINIJUEGO · ${g.difficulty.toUpperCase()}</span><h2 class="play-title">${g.title}</h2></div>
        <div class="play-head-actions">
          <button class="icon-btn" data-action="pause" aria-label="Pausa" title="Pausa (P)">${PV.icon('pause', 16)}</button>
          <button class="icon-btn" data-action="restart" aria-label="Reiniciar" title="Reiniciar (R)">${PV.icon('restart', 16)}</button>
          <button class="icon-btn" data-action="sound" aria-label="Sonido" title="Sonido">${PV.icon('sound', 16)}</button>
          <button class="icon-btn" data-action="fullscreen" aria-label="Pantalla completa" title="Pantalla completa">${PV.icon('expand', 16)}</button>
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
    const map = {
      nova: [['←', 'ArrowLeft', true], ['→', 'ArrowRight', true], ['DISPARAR', 'Space', true]],
      runner: [['SALTAR', 'Space', false]],
      blocks: [['←', 'ArrowLeft', true], ['→', 'ArrowRight', true], ['ROTAR', 'ArrowUp', false], ['DROP', 'Space', false]],
      survivor: [['↑', 'ArrowUp', true], ['←', 'ArrowLeft', true], ['↓', 'ArrowDown', true], ['→', 'ArrowRight', true]]
    };
    const btns = map[id];
    if (!btns) return '';
    return `<div class="touch-controls mobile-only">${btns.map(([label, key, hold]) =>
      `<button class="touch-btn" data-key="${key}" data-hold="${hold ? 1 : 0}">${label}</button>`).join('')}</div>`;
  }

  PV.renderPlay = function (id) {
    const g = PV.gameById(id);
    if (!g) return { html: PV.emptyState('search', 'JUEGO NO ENCONTRADO', 'Ese minijuego no está disponible.', '<a class="btn btn-ghost btn-sm" href="#/browse">VOLVER</a>') };
    PV.markVisit(g.id);
    return { html: playHTML(g), init: () => initPlay(g) };
  };

  function initPlay(g) {
    const arena = document.getElementById('arena');
    const overlay = document.getElementById('arena-overlay');
    const shell = document.getElementById('arena-shell');
    const controlsEl = document.getElementById('play-controls');
    const uiAC = new AbortController();
    let game = null, ended = false, paused = false, countdownTimer = null;
    let score = 0;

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

    const api = {
      paused: false,
      colors: [g.color, g.color2],
      setScore(n) { score = n; el.score.textContent = PV.fmt(n); },
      addScore(n) { api.setScore(score + n); },
      setLives(n) { el.lives.textContent = n > 0 ? '♥'.repeat(n) : '—'; },
      setTime(n) {
        const s = Math.max(0, Math.ceil(n));
        el.time.textContent = s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : String(s);
      },
      setCombo(n) { el.combo.textContent = 'x' + n; if (n > (state.comboBest || 0)) { state.comboBest = n; PV.save(); } },
      setStatus(s) { el.status.textContent = s; },
      hud(flags) {
        const map = { score: el.scoreW, lives: el.livesW, time: el.timeW, combo: el.comboW, status: el.statusW };
        Object.keys(map).forEach(k => map[k].classList.toggle('hide', !flags[k]));
      },
      beep(n) { PV.sfx(n); },
      achievement(id) { PV.unlock(id); },
      end(s, opts) { endGame(s, opts || {}); },
      controls: controlsEl
    };

    function resetHud() {
      el.score.textContent = '0';
      el.lives.textContent = '♥♥♥';
      el.time.textContent = '—';
      el.combo.textContent = 'x1';
      el.status.textContent = 'LISTO';
      Object.values(el).forEach(x => x.classList && x.classList.remove && x.classList.remove('hide'));
      api.paused = false;
    }

    function clearOverlay() { overlay.classList.remove('active'); overlay.innerHTML = ''; }

    function destroyGame() {
      if (game) { try { game.destroy(); } catch (e) {} game = null; }
    }

    function bindTouch() {
      controlsEl.querySelectorAll('.touch-btn').forEach(btn => {
        const key = btn.dataset.key;
        const press = e => {
          e.preventDefault();
          btn.classList.add('pressed');
          window.dispatchEvent(new KeyboardEvent('keydown', { code: key, key: key === 'Space' ? ' ' : key }));
        };
        const release = e => {
          if (e) e.preventDefault();
          btn.classList.remove('pressed');
          window.dispatchEvent(new KeyboardEvent('keyup', { code: key, key: key === 'Space' ? ' ' : key }));
        };
        btn.addEventListener('pointerdown', press);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointerleave', release);
        btn.addEventListener('pointercancel', release);
      });
    }

    function launch() {
      if (ended) return;
      const factory = GAMES[g.id];
      if (!factory) { PV.toast({ title: 'ERROR', msg: 'Minijuego no disponible.', icon: 'close', color: '#ff5c7a' }); return; }
      try { game = factory(arena, api); }
      catch (err) {
        console.error(err);
        PV.toast({ title: 'ERROR AL CARGAR', msg: 'No se pudo iniciar el minijuego.', icon: 'close', color: '#ff5c7a' });
      }
    }

    function startRound() {
      ended = false; paused = false;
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
      const show = () => {
        overlay.innerHTML = `<div class="countdown">${seq[step]}</div>`;
        PV.sfx(step === 3 ? 'win' : 'click');
        step++;
      };
      show();
      countdownTimer = setInterval(() => {
        if (step < seq.length) show();
        else {
          clearInterval(countdownTimer); countdownTimer = null;
          clearOverlay();
          launch();
        }
      }, 520);
    }

    function togglePause(force) {
      if (ended || countdownTimer) return;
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
      const cols = ['#22e6ff', '#ff2bd6', '#9dff3c', '#ffe93c', '#ff7a2f', '#9d4dff'];
      for (let i = 0; i < 46; i++) {
        const s = document.createElement('span');
        s.className = 'confetti';
        s.style.left = Math.random() * 100 + '%';
        s.style.background = cols[i % cols.length];
        s.style.animationDelay = (Math.random() * 0.5) + 's';
        s.style.animationDuration = (1.4 + Math.random() * 1.1) + 's';
        s.style.transform = `rotate(${Math.random() * 360}deg)`;
        overlay.appendChild(s);
        setTimeout(() => s.remove(), 2800);
      }
    }

    function endGame(finalScore, opts) {
      if (ended) return;
      ended = true; paused = false; api.paused = true;
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      destroyGame();
      controlsEl.innerHTML = '';
      const res = PV.recordPlay(g.id, finalScore, opts);
      const unlocked = res.unlocked.map(id => D.ACHIEVEMENTS.find(a => a.id === id)).filter(Boolean);
      const win = !!opts.win;
      overlay.classList.add('active');
      overlay.innerHTML = `<div class="result-card">
        <div class="result-kicker ${win ? '' : 'lose'}">${win ? '✦ OBJETIVO COMPLETADO ✦' : 'FIN DE PARTIDA'}</div>
        <div class="result-score">${PV.fmt(finalScore)}</div>
        <div class="result-sub">PUNTOS</div>
        ${res.isRecord && finalScore > 0 ? `<div class="record-badge">${PV.icon('star', 12)} NUEVO RÉCORD PERSONAL</div>` : ''}
        <div class="result-stats">
          <div><span>RÉCORD</span><b>${PV.fmt(res.best)}</b></div>
          <div><span>XP GANADA</span><b>+${res.xpGain}</b></div>
          <div><span>PARTIDAS</span><b>${res.plays}</b></div>
        </div>
        ${unlocked.length ? `<div class="result-unlocks">${unlocked.map(a => `<div class="unlock" style="--c:${a.color}">${PV.icon(a.icon, 18)}<b>${a.title}</b><span>+${a.xp} XP</span></div>`).join('')}</div>` : ''}
        <div class="result-actions">
          <button class="btn btn-primary btn-sm" data-result="retry">${PV.icon('restart', 12)} REINTENTAR</button>
          <a class="btn btn-ghost btn-sm" href="#/game/${g.id}">VER JUEGO</a>
          <a class="btn btn-ghost btn-sm" href="#/home">HUB</a>
        </div>
      </div>`;
      if (win || res.isRecord) { confetti(); PV.sfx('win'); }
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
          PV.toast({ title: 'SONIDO', msg: state.settings.sfx ? 'Activado' : 'Silenciado', icon: 'sound', color: state.settings.sfx ? 'var(--a1)' : '#8b93c8', duration: 1500 });
        } else if (a === 'fullscreen') {
          if (document.fullscreenElement) document.exitFullscreen();
          else if (shell.requestFullscreen) shell.requestFullscreen().catch(() => {});
        }
      });
    }, { signal: uiAC.signal });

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
      if (e.target.matches('input,textarea')) return;
      if (e.key === 'p' || e.key === 'P') { e.preventDefault(); togglePause(); }
      if (e.key === 'r' || e.key === 'R') { e.preventDefault(); startRound(); }
    }, { signal: uiAC.signal });

    PV._cleanup = function () {
      ended = true;
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      destroyGame();
      uiAC.abort();
      overlay.classList.remove('active');
      overlay.innerHTML = '';
      arena.innerHTML = '';
      controlsEl.innerHTML = '';
      PV._cleanup = null;
    };

    startRound();
  }
})();

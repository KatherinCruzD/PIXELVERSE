/* PIXELVERSE — minigame: hyperclick (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

  GAMES.hyperclick = function (container, api) {
    api.hud({ score: true, lives: false, time: true, combo: true, status: true });
    api.setStatus('GOLPEA LOS ORBES');
    container.innerHTML = '<div class="click-arena"></div>';
    const arena = container.querySelector('.click-arena');
    let score = 0, combo = 0, elapsed = 0, spawnAcc = 0.35, ended = false, lastTick = performance.now();
    const targets = [];
    const timers = new Set();
    api.setScore(0); api.setTime(30); api.setCombo(0);

    function pop(x, y, text, color) {
      const el = document.createElement('div');
      el.className = 'click-score-pop';
      el.textContent = text;
      el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.color = color;
      arena.appendChild(el);
      const id = setTimeout(() => { timers.delete(id); el.remove(); }, 800);
      timers.add(id);
    }
    function removeTarget(t) {
      const i = targets.indexOf(t);
      if (i >= 0) targets.splice(i, 1);
      t.el.remove();
    }
    function spawn() {
      const bomb = elapsed > 6 && Math.random() < 0.18;
      const el = document.createElement('button');
      el.className = 'click-target' + (bomb ? ' bomb' : '');
      el.style.left = rand(9, 91) + '%';
      el.style.top = rand(14, 86) + '%';
      el.setAttribute('aria-label', bomb ? 'Bomba' : 'Orbe');
      el.dataset.bomb = bomb ? '1' : '0';
      const t = { el, bomb, expires: elapsed + rand(0.9, 1.25) };
      el.addEventListener('click', ev => {
        ev.stopPropagation();
        if (ended || api.paused) return;
        const r = arena.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        if (t.bomb) {
          score = Math.max(0, score - 120); combo = 0;
          api.beep('bad'); pop(x, y, '-120', '#ff5c7a');
        } else {
          combo++;
          const pts = 40 + combo * 10;
          score += pts; api.beep('coin'); pop(x, y, '+' + pts, '#22e6ff');
          if (combo >= 10) api.achievement('combo10');
        }
        api.setScore(score); api.setCombo(combo);
        removeTarget(t);
      });
      arena.appendChild(el);
      targets.push(t);
    }
    arena.addEventListener('click', e => {
      if (e.target === arena && !ended && !api.paused) {
        combo = 0; api.setCombo(combo);
      }
    });

    const tick = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1, (now - lastTick) / 1000);
      lastTick = now;
      if (ended || api.paused) return;
      elapsed += dt;
      api.setTime(Math.max(0, Math.ceil(30 - elapsed)));
      spawnAcc -= dt;
      if (spawnAcc <= 0) { spawnAcc = Math.max(0.3, 0.62 - elapsed * 0.009); spawn(); }
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        if (elapsed >= t.expires) {
          if (!t.bomb) { combo = 0; api.setCombo(0); }
          removeTarget(t);
        }
      }
      if (elapsed >= 30) {
        ended = true; clearInterval(tick);
        targets.slice().forEach(removeTarget);
        api.end(score, { win: score >= 1200 });
      }
    }, 50);

    return {
      destroy() {
        ended = true; clearInterval(tick);
        timers.forEach(id => clearTimeout(id)); timers.clear();
        targets.slice().forEach(removeTarget);
        arena.innerHTML = '';
      }
    };
  };
})();

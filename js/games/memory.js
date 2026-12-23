/* PIXELVERSE — minigame: memory (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

  GAMES.memory = function (container, api) {
    api.hud({ score: true, lives: false, time: true, combo: false, status: true });
    api.setStatus('EMPAREJA 8');
    const SYMBOLS = [
      { k: 'star', c: '#ffe93c' }, { k: 'heart', c: '#ff2bd6' }, { k: 'bolt', c: '#22e6ff' },
      { k: 'skull', c: '#9dff3c' }, { k: 'flag', c: '#9d4dff' }, { k: 'circuit', c: '#ff7a2f' },
      { k: 'blocks', c: '#22e6ff' }, { k: 'spark', c: '#ff2bd6' }
    ];
    const deck = [];
    SYMBOLS.forEach((s, i) => { deck.push({ ...s, pair: i }); deck.push({ ...s, pair: i }); });
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }

    container.innerHTML = `<div class="mem-board"><div class="mem-grid">${deck.map((s, i) =>
      `<button class="mem-card" data-i="${i}" aria-label="Nodo ${i + 1}, boca abajo" aria-pressed="false">
        <span class="mem-inner">
          <span class="mem-face mem-back"></span>
          <span class="mem-face mem-front" style="color:${s.c}">${ART.icon(s.k, 40)}</span>
        </span>
      </button>`).join('')}</div><div class="mem-hint">ENCUENTRA LAS 8 PAREJAS</div></div>`;

    const board = container.querySelector('.mem-grid');
    let first = null, lock = false, matched = 0, elapsed = 0, score = 0, ended = false;
    let flipBack = null; // { a, b, remaining } — pausable mismatch delay
    let lastTick = performance.now();
    api.setScore(0); api.setTime(90);

    function flip(card, up) {
      card.classList.toggle('flipped', up);
      card.setAttribute('aria-pressed', String(up));
    }

    function end(win) {
      if (ended) return; ended = true; clearInterval(tick);
      const left = Math.max(0, Math.ceil(90 - elapsed));
      api.end(score + (win ? left * 10 : 0), { win });
    }

    function onCard(e) {
      const card = e.target.closest('.mem-card');
      if (!card || ended || lock || api.paused) return;
      const idx = +card.dataset.i;
      if (card.classList.contains('flipped') || card.classList.contains('matched')) return;
      flip(card, true);
      api.beep('click');
      if (!first) { first = { card, pair: deck[idx].pair }; return; }
      if (first.card === card) return;
      if (first.pair === deck[idx].pair) {
        first.card.classList.add('matched'); card.classList.add('matched');
        first.card.disabled = true; card.disabled = true;
        first.card.setAttribute('aria-label', 'Nodo emparejado');
        card.setAttribute('aria-label', 'Nodo emparejado');
        matched++; score = matched * 120; api.setScore(score);
        api.beep('coin');
        if (matched === 8) { api.setStatus('¡COMPLETADO!'); end(true); }
        else { api.setStatus('PAREJA ' + matched + '/8'); first = null; }
      } else {
        lock = true; api.beep('bad');
        flipBack = { a: first.card, b: card, remaining: 0.7 };
      }
    }
    board.addEventListener('click', onCard);

    /* Real delta clock: throttling in background tabs does not freeze or fast-forward time. */
    const tick = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1, (now - lastTick) / 1000);
      lastTick = now;
      if (ended || api.paused) return;
      elapsed += dt;
      if (flipBack) {
        flipBack.remaining -= dt;
        if (flipBack.remaining <= 0) {
          flip(flipBack.a, false);
          flip(flipBack.b, false);
          flipBack = null; first = null; lock = false;
        }
      }
      api.setTime(Math.max(0, Math.ceil(90 - elapsed)));
      if (elapsed >= 90) end(false);
    }, 100);

    return {
      destroy() {
        ended = true; clearInterval(tick); board.removeEventListener('click', onCard);
        flipBack = null; first = null;
      }
    };
  };
})();

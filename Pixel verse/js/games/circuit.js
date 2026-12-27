/* PIXELVERSE — minigame: circuit (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

  GAMES.circuit = function (container, api) {
    api.hud({ score: true, lives: false, time: true, combo: false, status: true });
    const N = 5;
    const lit = Array(N * N).fill(true);
    const toggle = i => {
      const r = Math.floor(i / N), col = i % N;
      [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dr, dc]) => {
        const nr = r + dr, nc = col + dc;
        if (nr >= 0 && nr < N && nc >= 0 && nc < N) lit[nr * N + nc] = !lit[nr * N + nc];
      });
    };
    let scramble = 9;
    while (scramble-- > 0) toggle(Math.floor(Math.random() * N * N));
    if (lit.every(Boolean)) toggle(Math.floor(Math.random() * N * N));

    container.innerHTML = `<div class="circuit-board"><div class="circuit-grid" style="grid-template-columns:repeat(${N},1fr)">
      ${lit.map((on, i) => `<button class="node${on ? ' on' : ''}" data-i="${i}" aria-label="Nodo ${i + 1}" aria-pressed="${on}"></button>`).join('')}
    </div><div class="circuit-hint">OBJETIVO: ENCIENDE TODOS LOS NODOS</div></div>`;
    const board = container.querySelector('.circuit-grid');
    const nodes = Array.from(container.querySelectorAll('.node'));
    let moves = 0, elapsed = 0, score = 0, ended = false, lastTick = performance.now();
    api.setScore(0); api.setTime(150); api.setStatus('MOV 0');

    function end(win) {
      if (ended) return; ended = true; clearInterval(tick);
      const left = Math.max(0, Math.ceil(150 - elapsed));
      api.end(score + (win ? left * 5 : 0), { win });
    }
    function onClick(e) {
      const node = e.target.closest('.node');
      if (!node || ended || api.paused) return;
      const i = +node.dataset.i;
      toggle(i); moves++;
      nodes.forEach((n, k) => { n.classList.toggle('on', lit[k]); n.setAttribute('aria-pressed', String(lit[k])); });
      score = Math.max(0, 1500 - moves * 45);
      api.setScore(score); api.setStatus('MOV ' + moves); api.beep('click');
      if (lit.every(Boolean)) { api.setStatus('¡RED RESTAURADA!'); end(true); }
    }
    board.addEventListener('click', onClick);
    const tick = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1, (now - lastTick) / 1000);
      lastTick = now;
      if (ended || api.paused) return;
      elapsed += dt;
      api.setTime(Math.max(0, Math.ceil(150 - elapsed)));
      if (elapsed >= 150) end(false);
    }, 100);

    return { destroy() { ended = true; clearInterval(tick); board.removeEventListener('click', onClick); } };
  };
})();

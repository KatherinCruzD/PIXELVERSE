/* PIXELVERSE — minigame: commander (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

  GAMES.commander = function (container, api) {
    api.hud({ score: true, lives: false, time: false, combo: false, status: true });
    const N = 5;
    const cells = Array.from({ length: N * N }, () => ({ owner: null, energy: false }));
    const energyIdx = [];
    while (energyIdx.length < 3) { const i = Math.floor(Math.random() * N * N); if (!energyIdx.includes(i)) energyIdx.push(i); }
    energyIdx.forEach(i => { cells[i].energy = true; });

    container.innerHTML = `<div class="cmd-board"><div class="cmd-grid" style="grid-template-columns:repeat(${N},1fr)">
      ${cells.map((c, i) => `<button class="cmd-cell${c.energy ? ' energy' : ''}" data-i="${i}" aria-label="Celda ${i + 1}${c.energy ? ', nodo de energía' : ''}"></button>`).join('')}
    </div></div>`;
    const board = container.querySelector('.cmd-grid');
    const els = Array.from(container.querySelectorAll('.cmd-cell'));
    let playerPts = 0, aiPts = 0, turn = 'p1', aiRemaining = 0, aiTimer = null, aiLast = 0, ended = false;
    api.setScore(0); api.setStatus('TU TURNO · 0-0');

    function neighbors(i) {
      const r = Math.floor(i / N), c = i % N, out = [];
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dr, dc]) => {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < N && nc >= 0 && nc < N) out.push(nr * N + nc);
      });
      return out;
    }
    function statusLine(base) {
      const mine = playerPts, rival = aiPts;
      return `${base} · ${mine}-${rival}`;
    }
    function claim(i, owner) {
      const cell = cells[i]; if (cell.owner) return false;
      cell.owner = owner;
      const pts = cell.energy ? 2 : 1;
      if (owner === 'p1') playerPts += pts; else aiPts += pts;
      els[i].classList.add(owner === 'p1' ? 'p1' : 'p2', 'taken');
      els[i].disabled = true;
      return true;
    }
    function checkEnd() {
      if (cells.some(c => !c.owner)) return false;
      ended = true;
      if (aiTimer) { clearInterval(aiTimer); aiTimer = null; }
      const outcome = playerPts > aiPts ? 'win' : (playerPts < aiPts ? 'loss' : 'draw');
      const win = outcome === 'win';
      api.setStatus(statusLine(outcome === 'draw' ? 'EMPATE' : (win ? 'VICTORIA' : 'DERROTA')));
      api.end(playerPts * 100 + (win ? 500 : 0), { win, outcome });
      return true;
    }
    function stopAiTimer() { if (aiTimer) { clearInterval(aiTimer); aiTimer = null; } }
    function scheduleAiMove() {
      aiRemaining = 0.55;
      if (aiTimer) return;
      aiLast = performance.now();
      aiTimer = setInterval(() => {
        const now = performance.now();
        const dt = Math.min(0.5, (now - aiLast) / 1000); aiLast = now;
        if (ended) { stopAiTimer(); return; }
        if (api.paused) return;
        aiRemaining -= dt;
        if (aiRemaining <= 0) { stopAiTimer(); aiMove(); }
      }, 50);
    }
    function playerMove(e) {
      const el = e.target.closest('.cmd-cell');
      if (!el || ended || api.paused || turn !== 'p1') return;
      const i = +el.dataset.i;
      if (!claim(i, 'p1')) return;
      api.setScore(playerPts * 100);
      api.beep('coin');
      if (checkEnd()) return;
      api.setStatus(statusLine('IA PENSANDO'));
      turn = 'ai';
      scheduleAiMove();
    }
    function aiMove() {
      if (ended) return;
      let best = -1, bestVal = -1e9;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].owner) continue;
        let v = cells[i].energy ? 2.4 : 1;
        for (const n of neighbors(i)) {
          if (cells[n].owner === 'p2') v += 0.75;
          else if (cells[n].owner === 'p1') v += 0.5;
        }
        const r = Math.floor(i / N), c = i % N;
        v += (2 - Math.hypot(r - 2, c - 2)) * 0.18;
        v += Math.random() * 0.45;
        if (v > bestVal) { bestVal = v; best = i; }
      }
      if (best >= 0) claim(best, 'p2');
      api.beep('click');
      if (checkEnd()) return;
      turn = 'p1';
      api.setStatus(statusLine('TU TURNO'));
    }
    board.addEventListener('click', playerMove);

    return {
      destroy() {
        ended = true; stopAiTimer(); board.removeEventListener('click', playerMove);
      }
    };
  };
})();

/* PIXELVERSE — minigame: connect4 (solo vs AI, loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const ROWS = 6, COLS = 7, WIN_SCORE = 1000, DRAW_SCORE = 500, LOSS_SCORE = 100;
  const HUMAN = 1, AI = 2;
  const AI_DELAY_MS = 450;
  const END_DELAY_MS = 800;

  /* All 69 windows of four consecutive cells. */
  const WINDOWS = (function () {
    const out = [];
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        for (const [dr, dc] of dirs) {
          const eR = r + dr * 3, eC = c + dc * 3;
          if (eR < 0 || eR >= ROWS || eC < 0 || eC >= COLS) continue;
          out.push([0, 1, 2, 3].map(k => (r + dr * k) * COLS + (c + dc * k)));
        }
      }
    }
    return out;
  })();

  function emptyBoard() {
    return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
  }
  function findWin(board, row, col, disc) {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (const [dr, dc] of dirs) {
      const cells = [[row, col]];
      for (const sign of [1, -1]) {
        let r = row + dr * sign, c = col + dc * sign;
        while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === disc) {
          cells.push([r, c]);
          r += dr * sign; c += dc * sign;
        }
      }
      if (cells.length >= 4) {
        cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        return cells;
      }
    }
    return null;
  }
  function dropRow(board, col) {
    for (let r = ROWS - 1; r >= 0; r--) if (board[r][col] === 0) return r;
    return -1;
  }
  function validCols(board) {
    const out = [];
    for (let c = 0; c < COLS; c++) if (board[0][c] === 0) out.push(c);
    return out;
  }
  function boardFull(board) {
    for (let c = 0; c < COLS; c++) if (board[0][c] === 0) return false;
    return true;
  }
  function winFor(board, disc) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c] !== disc) continue;
        const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
        for (const [dr, dc] of dirs) {
          const eR = r + dr * 3, eC = c + dc * 3;
          if (eR < 0 || eR >= ROWS || eC < 0 || eC >= COLS) continue;
          if ([1, 2, 3].every(k => board[r + dr * k][c + dc * k] === disc)) {
            return [[0, 1, 2, 3].map(k => [r + dr * k, c + dc * k])][0];
          }
        }
      }
    }
    return null;
  }

  function windowScore(win, disc) {
    let mine = 0, opp = 0;
    for (const cell of win) {
      const v = cell === disc ? 1 : 0;
      const o = cell === 0 ? 0 : (v ? 0 : 1);
      if (v) mine++; else if (o) opp++;
    }
    if (mine && opp) return 0;
    if (mine === 4) return 100000;
    if (mine === 3) return 50;
    if (mine === 2) return 10;
    if (mine === 1) return 1;
    return 0;
  }
  function evaluate(board) {
    const flat = new Array(ROWS * COLS);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) flat[r * COLS + c] = board[r][c];
    let score = 0;
    for (const idxs of WINDOWS) {
      const cells = [flat[idxs[0]], flat[idxs[1]], flat[idxs[2]], flat[idxs[3]]];
      score += windowScore(cells, AI) * 1.0 - windowScore(cells, HUMAN) * 1.1;
    }
    const centerCol = Math.floor(COLS / 2);
    for (let r = 0; r < ROWS; r++) {
      if (board[r][centerCol] === AI) score += 3;
      else if (board[r][centerCol] === HUMAN) score -= 3;
    }
    return score;
  }

  /* Deterministic-ish heuristic AI: win now → block → best window score, avoiding
     moves that hand the human an immediate win. */
  function chooseAiColumn(board) {
    const cols = validCols(board);
    if (!cols.length) return -1;
    /* 1) Immediate win. */
    for (const c of cols) {
      const r = dropRow(board, c);
      board[r][c] = AI;
      const win = !!findWin(board, r, c, AI);
      board[r][c] = 0;
      if (win) return c;
    }
    /* 2) Block the human's immediate win. */
    for (const c of cols) {
      const r = dropRow(board, c);
      board[r][c] = HUMAN;
      const threat = !!findWin(board, r, c, HUMAN);
      board[r][c] = 0;
      if (threat) return c;
    }
    /* 3) Heuristic over every legal move. */
    let best = cols[0], bestScore = -Infinity;
    const center = Math.floor(COLS / 2);
    for (const c of cols) {
      const r = dropRow(board, c);
      board[r][c] = AI;
      let score = evaluate(board);
      /* Penalize if the human can win on their next move. */
      for (const hc of validCols(board)) {
        const hr = dropRow(board, hc);
        board[hr][hc] = HUMAN;
        if (findWin(board, hr, hc, HUMAN)) score -= 200000;
        board[hr][hc] = 0;
      }
      board[r][c] = 0;
      score += (3 - Math.abs(c - center)) * 4; // slight center preference
      score += Math.random() * 0.5;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  GAMES.connect4 = function (container, api) {
    api.hud({ score: false, lives: false, time: false, combo: false, status: true });
    const esc = window.PV.esc, icon = window.PV.icon;
    let board = emptyBoard();
    let turn = HUMAN;            // 1 human (d1) | 2 AI (d2)
    let phase = 'playing';       // playing | over
    let aiDelay = 0;
    let endTimer = 0, endPayload = null;
    let winningCells = null;
    let lastMove = null;
    let destroyed = false;
    let hotCol = -1;

    container.innerHTML = `<div class="solo-pad c4-wrap solo-c4">
      <div class="c4-head">
        <div class="c4-turn" data-c4-turn>${icon('play', 14)} <span data-c4-turn-text>TU TURNO</span></div>
        <div class="c4-tag">SOLITARIO · VS IA</div>
      </div>
      <div class="c4-board-area">
        <div class="c4-col-btns">${Array.from({ length: COLS }, (_, c) => `<button class="c4-col-btn" type="button" data-c4-col="${c}" aria-label="Soltar ficha en columna ${c + 1}">▼<i>${c + 1}</i></button>`).join('')}</div>
        <div class="c4-grid">${Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => `<button class="c4-cell" type="button" data-c4-col="${c}" data-c4-row="${r}" aria-label="Columna ${c + 1}"></button>`).join('')).join('')}</div>
      </div>
      <div class="c4-foot">
        <span class="c4-legend"><span class="onl-disc d1"></span> Tú</span>
        <span class="c4-legend"><span class="onl-disc d2"></span> IA</span>
        <span class="c4-hint">Columnas <b>1–7</b> o clic para soltar tu ficha</span>
      </div>
      <div class="c4-banner" data-c4-banner hidden></div>
    </div>`;
    const q = sel => container.querySelector(sel);
    const turnEl = q('[data-c4-turn]'), turnTextEl = q('[data-c4-turn-text]');
    const gridEl = q('.c4-grid'), bannerEl = q('[data-c4-banner]');
    const colBtns = Array.from(container.querySelectorAll('.c4-col-btn'));
    const cells = Array.from(container.querySelectorAll('.c4-cell'));

    function paint() {
      const board2d = board;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = cells[r * COLS + c];
          const v = board2d[r][c];
          cell.classList.toggle('d1', v === HUMAN);
          cell.classList.toggle('d2', v === AI);
          cell.classList.toggle('last', !!(lastMove && lastMove.r === r && lastMove.c === c));
          cell.classList.toggle('win', !!(winningCells && winningCells.some(w => w[0] === r && w[1] === c)));
          const canPlay = phase === 'playing' && turn === HUMAN && board2d[0][c] === 0;
          cell.disabled = !canPlay;
          cell.classList.toggle('col-hot', hotCol === c && canPlay);
        }
      }
      colBtns.forEach((b, c) => {
        const full = board2d[0][c] !== 0;
        const canPlay = phase === 'playing' && turn === HUMAN && !full;
        b.disabled = !canPlay;
        b.classList.toggle('full', full);
        b.classList.toggle('c4-hot', hotCol === c && canPlay);
        b.classList.toggle('col-last', !!(lastMove && lastMove.c === c));
      });
      turnEl.classList.toggle('mine', phase === 'playing' && turn === HUMAN);
      turnEl.classList.toggle('wait', phase === 'playing' && turn === AI);
      if (phase === 'over') turnTextEl.textContent = endPayload && endPayload.outcome === 'win' ? '¡HAS GANADO!' : (endPayload && endPayload.outcome === 'draw' ? 'EMPATE' : 'FIN DE LA PARTIDA');
      else turnTextEl.textContent = turn === HUMAN ? 'TU TURNO' : 'IA PENSANDO…';
    }

    function setHot(col) {
      if (col === hotCol) return;
      hotCol = col;
      paint();
    }

    function finish(outcome) {
      phase = 'over';
      if (outcome === 'win') {
        winningCells = winFor(board, HUMAN);
        bannerEl.className = 'c4-banner win';
        bannerEl.textContent = '¡CUATRO EN LÍNEA! Has ganado la partida.';
        api.setStatus('¡VICTORIA!');
        api.beep('win');
        endPayload = { score: WIN_SCORE, opts: { win: true, outcome: 'win' } };
      } else if (outcome === 'draw') {
        bannerEl.className = 'c4-banner draw';
        bannerEl.textContent = 'EMPATE · el tablero se llenó sin una línea de cuatro.';
        api.setStatus('EMPATE');
        api.beep('click');
        endPayload = { score: DRAW_SCORE, opts: { win: false, outcome: 'draw' } };
      } else {
        winningCells = winFor(board, AI);
        bannerEl.className = 'c4-banner lose';
        bannerEl.textContent = 'La IA ha conseguido cuatro en línea.';
        api.setStatus('DERROTA');
        api.beep('lose');
        endPayload = { score: LOSS_SCORE, opts: { win: false, outcome: 'loss' } };
      }
      bannerEl.hidden = false;
      paint();
      endTimer = setTimeout(() => {
        endTimer = 0;
        if (destroyed || !endPayload) return;
        api.end(endPayload.score, endPayload.opts);
      }, END_DELAY_MS);
    }

    function afterMove(disc, col, row) {
      lastMove = { r: row, c: col };
      if (findWin(board, row, col, disc)) { finish(disc === HUMAN ? 'win' : 'loss'); return true; }
      if (boardFull(board)) { finish('draw'); return true; }
      return false;
    }

    function humanDrop(col) {
      if (destroyed || phase !== 'playing' || turn !== HUMAN) return;
      if (!Number.isInteger(col) || col < 0 || col >= COLS) return;
      if (board[0][col] !== 0) { api.beep('bad'); return; }
      const row = dropRow(board, col);
      board[row][col] = HUMAN;
      hotCol = -1;
      if (afterMove(HUMAN, col, row)) return;
      turn = AI;
      aiDelay = AI_DELAY_MS;
      api.setStatus('IA PENSANDO…');
      paint();
    }

    function aiPlay() {
      if (destroyed || phase !== 'playing' || turn !== AI) return;
      const col = chooseAiColumn(board);
      if (col < 0) { finish('draw'); return; }
      const row = dropRow(board, col);
      board[row][col] = AI;
      if (afterMove(AI, col, row)) return;
      turn = HUMAN;
      hotCol = -1;
      api.setStatus('TU TURNO');
      api.beep('land');
      paint();
    }

    container.addEventListener('click', e => {
      const cell = e.target.closest('.c4-cell');
      if (cell) { humanDrop(Number(cell.dataset.c4Col)); return; }
      const btn = e.target.closest('.c4-col-btn');
      if (btn && !btn.disabled) humanDrop(Number(btn.dataset.c4Col));
    });
    const areaEl = container.querySelector('.c4-board-area');
    areaEl.addEventListener('mouseover', e => {
      if (phase !== 'playing' || turn !== HUMAN) return;
      const t = e.target.closest('[data-c4-col]');
      if (t) setHot(Number(t.dataset.c4Col));
    });
    areaEl.addEventListener('mouseleave', () => setHot(-1));

    function onKey(e) {
      if (destroyed || phase !== 'playing' || turn !== HUMAN) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (!/^[1-7]$/.test(e.key)) return;
      e.preventDefault();
      humanDrop(Number(e.key) - 1);
    }
    document.addEventListener('keydown', onKey);

    const timer = setInterval(() => {
      if (destroyed || phase !== 'playing' || turn !== AI || api.paused) return;
      aiDelay -= 100;
      if (aiDelay <= 0) { aiDelay = 0; aiPlay(); }
    }, 100);

    api.setStatus('TU TURNO');
    paint();

    return {
      destroy() {
        destroyed = true;
        clearInterval(timer);
        if (endTimer) { clearTimeout(endTimer); endTimer = 0; }
        document.removeEventListener('keydown', onKey);
      }
    };
  };
})();

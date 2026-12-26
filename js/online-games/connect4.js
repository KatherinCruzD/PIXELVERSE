/* PIXELVERSE — online view: CONECTA 4 (server-authoritative engine) */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon;
  const ROWS = 6, COLS = 7;

  PV.registerOnlineGame('connect4', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = `<div class="c4-wrap">
      <div class="c4-head">
        <div class="c4-turn" data-c4-turn>${icon('clock', 14)} <span data-c4-turn-text>CONECTANDO…</span></div>
        <div class="c4-timer" data-c4-timer-wrap><span>TIEMPO DE TURNO</span><b data-c4-timer>—</b></div>
      </div>
      <div class="c4-board-area" data-c4-area>
        <div class="c4-col-btns">${Array.from({ length: COLS }, (_, c) => `<button class="c4-col-btn" type="button" data-c4-col="${c}" aria-label="Soltar ficha en columna ${c + 1}">▼<i>${c + 1}</i></button>`).join('')}</div>
        <div class="c4-grid">${Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => `<button class="c4-cell" type="button" data-c4-col="${c}" data-c4-row="${r}" aria-label="Columna ${c + 1}"></button>`).join('')).join('')}</div>
      </div>
      <div class="c4-foot">
        <span class="c4-legend"><span class="onl-disc d1"></span> Tú</span>
        <span class="c4-legend"><span class="onl-disc d2"></span> Rival</span>
        <span class="c4-hint">Columnas <b>1–7</b> o clic para soltar la ficha</span>
      </div>
      <div class="c4-banner" data-c4-banner hidden></div>
    </div>`;
    const turnEl = el.querySelector('[data-c4-turn]'), turnTextEl = el.querySelector('[data-c4-turn-text]');
    const timerEl = el.querySelector('[data-c4-timer]'), timerWrap = el.querySelector('[data-c4-timer-wrap]');
    const areaEl = el.querySelector('[data-c4-area]'), gridEl = el.querySelector('.c4-grid'), bannerEl = el.querySelector('[data-c4-banner]');
    const colBtns = Array.from(el.querySelectorAll('.c4-col-btn'));
    const cells = Array.from(el.querySelectorAll('.c4-cell'));

    let state = null, lastMoveCount = -1, pending = false, destroyed = false, hotCol = -1;

    function cellAt(r, c) { return cells[r * COLS + c]; }

    function myTurn(s) {
      return !!(s && s.phase === 'playing' && s.you && s.you.isTurn && !(s.you && s.you.left));
    }
    function columnFull(s, c) {
      return !s || !s.board || s.board[0][c] !== 0;
    }

    function setHot(col) {
      if (destroyed) return;
      const s = state;
      if (col === hotCol) return;
      hotCol = col;
      const ok = col >= 0 && myTurn(s) && !columnFull(s, col);
      colBtns.forEach((b, c) => b.classList.toggle('c4-hot', ok && c === col));
      cells.forEach(cell => cell.classList.toggle('col-hot', ok && Number(cell.dataset.c4Col) === col));
    }

    function paintCells(s) {
      const board = s.board || [];
      const win = new Set((s.winningCells || []).map(w => w[0] + ':' + w[1]));
      const lm = s.lastMove;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = cellAt(r, c);
          const v = (board[r] && board[r][c]) || 0;
          cell.classList.toggle('d1', v === 1);
          cell.classList.toggle('d2', v === 2);
          cell.classList.toggle('last', !!(lm && lm.row === r && lm.col === c));
          cell.classList.toggle('win', win.has(r + ':' + c));
        }
      }
    }

    function paint(s) {
      const playing = s.phase === 'playing';
      const mine = myTurn(s);
      const finished = s.phase === 'finished';
      const board = s.board || [];

      turnEl.classList.toggle('mine', mine);
      turnEl.classList.toggle('wait', playing && !mine);
      if (mine) turnTextEl.textContent = 'TU TURNO';
      else if (playing) turnTextEl.textContent = 'Turno de ' + (s.turnName || 'tu rival');
      else if (finished) turnTextEl.textContent = 'PARTIDA TERMINADA';
      else turnTextEl.textContent = 'ESPERANDO…';
      timerWrap.classList.toggle('hide', !playing || s.endsAt == null);

      colBtns.forEach((b, c) => {
        const full = columnFull(s, c);
        b.disabled = !mine || pending || full;
        b.classList.toggle('full', full);
        b.classList.toggle('col-last', !!(s.lastMove && s.lastMove.col === c));
      });
      cells.forEach((cell, i) => {
        const r = Math.floor(i / COLS), c = i % COLS;
        cell.disabled = !mine || pending || columnFull(s, c);
        cell.classList.toggle('win', !!(s.winningCells && s.winningCells.some(w => w[0] === r && w[1] === c)));
      });
      paintCells(s);
      setHot(-1);

      if (finished) {
        let text = '';
        if (s.isDraw) text = 'EMPATE · el tablero se llenó sin una línea de cuatro.';
        else if (s.winnerId === ctx.me) text = '¡CUATRO EN LÍNEA! Has ganado la partida.';
        else if (s.winnerId) text = 'Tu rival ha conseguido cuatro en línea.';
        else text = 'Partida terminada.';
        bannerEl.hidden = false;
        bannerEl.textContent = text;
        bannerEl.className = 'c4-banner ' + (s.isDraw ? 'draw' : (s.winnerId === ctx.me ? 'win' : 'lose'));
      } else {
        bannerEl.hidden = true;
        bannerEl.textContent = '';
      }
    }

    function updateTimer() {
      if (destroyed || !state) return;
      const playing = state.phase === 'playing' && state.endsAt != null;
      const ms = playing ? ctx.remaining(state.endsAt) : 0;
      timerEl.textContent = playing ? String(Math.max(0, Math.ceil(ms / 1000))) : '—';
      timerWrap.classList.toggle('warn', playing && ms <= 5000 && ms > 0);
      timerWrap.classList.toggle('mine', myTurn(state));
    }

    function update(s) {
      if (destroyed || !s) return;
      const prevMoves = state ? state.moveCount : null;
      state = s;
      if (prevMoves != null && typeof s.moveCount === 'number' && s.moveCount !== prevMoves) {
        if (s.phase === 'finished') ctx.sfx('win');
        else ctx.sfx('drop');
      }
      if (s.moveCount !== lastMoveCount) lastMoveCount = s.moveCount;
      paint(s);
      updateTimer();
    }

    async function drop(col) {
      if (destroyed || pending || !state) return;
      if (!myTurn(state)) {
        if (state.phase === 'playing') ctx.sfx('bad');
        return;
      }
      if (!Number.isInteger(col) || col < 0 || col >= COLS) return;
      if (columnFull(state, col)) {
        ctx.sfx('bad');
        ctx.toast('COLUMNA LLENA', 'Esa columna ya no tiene hueco: elige otra.', 'close', '#ff5c7a');
        return;
      }
      pending = true;
      const s = state;
      paint(s);
      const r = await ctx.action('drop', { col }, { silent: true });
      pending = false;
      if (destroyed) return;
      if (!r.ok) {
        if (r.error && r.error !== 'offline' && r.error !== 'not_your_turn') {
          ctx.toast('JUGADA RECHAZADA', r.message || 'El servidor rechazó la jugada.', 'close', '#ff5c7a');
        } else if (r.error === 'not_your_turn') ctx.sfx('bad');
        if (state && state.phase === 'playing') paint(state);
      }
    }

    areaEl.addEventListener('click', e => {
      const cell = e.target.closest('.c4-cell');
      if (cell) { drop(Number(cell.dataset.c4Col)); return; }
      const btn = e.target.closest('.c4-col-btn');
      if (btn && !btn.disabled) drop(Number(btn.dataset.c4Col));
    });
    areaEl.addEventListener('mouseover', e => {
      const t = e.target.closest('[data-c4-col]');
      if (t) setHot(Number(t.dataset.c4Col));
    });
    areaEl.addEventListener('mouseleave', () => setHot(-1));

    function onKey(e) {
      if (destroyed || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (!/^[1-7]$/.test(e.key)) return;
      e.preventDefault();
      drop(Number(e.key) - 1);
    }
    document.addEventListener('keydown', onKey);
    const tick = setInterval(updateTimer, 200);

    return {
      update,
      destroy() {
        destroyed = true;
        clearInterval(tick);
        document.removeEventListener('keydown', onKey);
      }
    };
  });
})();

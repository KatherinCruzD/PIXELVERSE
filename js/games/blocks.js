/* PIXELVERSE — minigame: blocks (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const setupCanvas = K.setupCanvas;

  GAMES.blocks = function (container, api) {
    api.hud({ score: true, lives: false, time: false, combo: false, status: true });
    const COLS = 10, ROWS = 16;

    const isMobileView = () => typeof window !== 'undefined' && Number(window.innerWidth) > 0 && window.innerWidth < 768;
    const calcLayout = mobile => mobile
      ? { mobile: true, W: 384, H: 668, CELL: 36, OX: 12, OY: 80 }
      : { mobile: false, W: 800, H: 500, CELL: 30, OX: 250, OY: 10 };

    let layout = calcLayout(isMobileView());
    const { c, ctx } = setupCanvas(container, layout.W, layout.H);
    const ac = new AbortController();
    const SHAPES = {
      I: { m: [[1, 1, 1, 1]], c: '#22e6ff' },
      O: { m: [[1, 1], [1, 1]], c: '#ffe93c' },
      T: { m: [[0, 1, 0], [1, 1, 1]], c: '#9d4dff' },
      S: { m: [[0, 1, 1], [1, 1, 0]], c: '#9dff3c' },
      Z: { m: [[1, 1, 0], [0, 1, 1]], c: '#ff5c7a' },
      J: { m: [[1, 0, 0], [1, 1, 1]], c: '#22a6ff' },
      L: { m: [[0, 0, 1], [1, 1, 1]], c: '#ff7a2f' }
    };
    const TYPES = Object.keys(SHAPES);
    const FONT = '"Press Start 2P", "Courier New", monospace';
    let bg = ctx.createLinearGradient(0, 0, layout.W, layout.H);
    bg.addColorStop(0, '#070a1c'); bg.addColorStop(1, '#04050f');

    /* 7-bag randomizer: every group of 7 pieces contains each tetromino once. */
    let bag = [];
    function nextFromBag() {
      if (!bag.length) {
        bag = TYPES.slice();
        for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      }
      return bag.pop();
    }

    const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    let piece = null, nextType = nextFromBag();
    let heldType = null, holdUsed = false;
    let score = 0, lines = 0, level = 1, dropAcc = 0, elapsed = 0, ended = false, raf = 0, last = performance.now();
    let clearing = [], clearTimer = 0, dirty = true;

    function applyLayout() {
      const next = calcLayout(isMobileView());
      if (next.mobile === layout.mobile) return;
      layout = next;
      if (c) { c.width = layout.W; c.height = layout.H; }
      ctx.imageSmoothingEnabled = false;
      bg = ctx.createLinearGradient(0, 0, layout.W, layout.H);
      bg.addColorStop(0, '#070a1c'); bg.addColorStop(1, '#04050f');
      dirty = true;
    }

    function newPiece(type) {
      const s = SHAPES[type];
      const mat = s.m.map(r => r.slice());
      return { type, mat, color: s.c, x: Math.floor((COLS - mat[0].length) / 2), y: 0 };
    }
    function collides(p, dx, dy, mat) {
      const m = mat || p.mat;
      for (let y = 0; y < m.length; y++) for (let x = 0; x < m[y].length; x++) {
        if (!m[y][x]) continue;
        const nx = p.x + x + dx, ny = p.y + y + dy;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && grid[ny][nx]) return true;
      }
      return false;
    }
    function rotate(m) { return m[0].map((_, i) => m.map(r => r[i]).reverse()); }
    function spawn() {
      holdUsed = false;
      piece = newPiece(nextType);
      nextType = nextFromBag();
      dropAcc = 0; dirty = true;
      if (collides(piece, 0, 0)) {
        ended = true; piece = null; cancelAnimationFrame(raf);
        api.end(score, { win: false });
      }
    }
    function lock() {
      if (!piece || ended) return;
      piece.mat.forEach((row, y) => row.forEach((v, x) => {
        if (v && piece.y + y >= 0) grid[piece.y + y][piece.x + x] = piece.color;
      }));
      piece = null;
      const full = [];
      for (let y = 0; y < ROWS; y++) if (grid[y].every(Boolean)) full.push(y);
      dirty = true;
      if (full.length) {
        /* No active piece while lines are flashing: blocks moves, drops and rotations. */
        clearing = full; clearTimer = 0.22;
        const pts = [0, 100, 300, 500, 800][Math.min(full.length, 4)] * level;
        score += pts; lines += full.length;
        level = 1 + Math.floor(lines / 10);
        api.setScore(score); api.setStatus('NIVEL ' + level);
        api.beep('clear');
      } else {
        spawn();
      }
    }
    function finishClear() {
      clearing.slice().sort((a, b) => a - b).forEach(y => { grid.splice(y, 1); grid.unshift(Array(COLS).fill(null)); });
      clearing = [];
      spawn();
      dirty = true;
    }
    function move(dx, dy) {
      if (!piece || ended || api.paused || clearing.length) return;
      if (!collides(piece, dx, dy)) { piece.x += dx; piece.y += dy; dirty = true; }
      else if (dy > 0) lock();
    }
    function hardDrop() {
      if (!piece || ended || api.paused || clearing.length) return;
      let d = 0;
      while (!collides(piece, 0, d + 1)) d++;
      piece.y += d; score += d * 2; api.setScore(score); lock();
    }
    function doRotate() {
      if (!piece || ended || api.paused || clearing.length) return;
      const nm = rotate(piece.mat);
      for (const k of [0, -1, 1, -2, 2]) {
        if (!collides(piece, k, 0, nm)) { piece.mat = nm; piece.x += k; api.beep('click'); dirty = true; return; }
      }
    }

    function holdPiece() {
      if (!piece || holdUsed || ended || api.paused || clearing.length) return;
      const currentType = piece.type, previous = heldType;
      heldType = currentType;
      if (previous === null) spawn();
      else {
        piece = newPiece(previous);
        dropAcc = 0;
        if (collides(piece, 0, 0)) {
          ended = true; piece = null; cancelAnimationFrame(raf); api.end(score, { win: false });
        }
      }
      holdUsed = true; dirty = true; api.beep('click');
    }

    window.addEventListener('resize', applyLayout, { signal: ac.signal });
    window.addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyC', 'ShiftLeft'].includes(e.code)) {
        const t = e.target;
        if (t && t.matches && t.matches('input,textarea,select')) return;
        e.preventDefault();
      }
      if (e.code === 'ArrowLeft') move(-1, 0);
      else if (e.code === 'ArrowRight') move(1, 0);
      else if (e.code === 'ArrowDown') move(0, 1);
      else if (e.code === 'ArrowUp') { if (!e.repeat) doRotate(); }
      else if (e.code === 'Space') { if (!e.repeat) hardDrop(); }
      else if (e.code === 'KeyC' || e.code === 'ShiftLeft') { if (!e.repeat) holdPiece(); }
    }, { signal: ac.signal });

    /* Optional touch gestures on the canvas (swipe left/right/down, tap to rotate). */
    let touchPtr = null, touchSX = 0, touchSY = 0, touchMoved = false, touchStepX = 0;
    if (c && typeof c.addEventListener === 'function') {
      c.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
        touchPtr = e.pointerId;
        touchSX = e.clientX; touchSY = e.clientY;
        touchMoved = false; touchStepX = 0;
      }, { signal: ac.signal });
      c.addEventListener('pointermove', e => {
        if (e.pointerId !== touchPtr) return;
        const dx = e.clientX - touchSX;
        const dy = e.clientY - touchSY;
        const step = Math.trunc(dx / 28);
        if (step !== touchStepX) {
          const delta = step - touchStepX;
          for (let i = 0; i < Math.abs(delta); i++) move(delta > 0 ? 1 : -1, 0);
          touchStepX = step;
          touchMoved = true;
        }
        if (dy > 58) {
          hardDrop();
          touchPtr = null;
          touchMoved = true;
        }
      }, { signal: ac.signal });
      const endTouch = e => {
        if (e.pointerId !== touchPtr) return;
        if (!touchMoved && Math.hypot(e.clientX - touchSX, e.clientY - touchSY) < 12) doRotate();
        touchPtr = null;
      };
      c.addEventListener('pointerup', endTouch, { signal: ac.signal });
      c.addEventListener('pointercancel', endTouch, { signal: ac.signal });
    }

    function cellDraw(x, y, color, alpha) {
      const { CELL, OX, OY } = layout;
      const X = OX + x * CELL, Y = OY + y * CELL;
      ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.fillStyle = color;
      ctx.fillRect(X + 1, Y + 1, CELL - 2, CELL - 2);
      ctx.fillStyle = 'rgba(255,255,255,.32)';
      ctx.fillRect(X + 1, Y + 1, CELL - 2, 3); ctx.fillRect(X + 1, Y + 1, 3, CELL - 2);
      ctx.fillStyle = 'rgba(0,0,0,.32)';
      ctx.fillRect(X + 1, Y + CELL - 4, CELL - 2, 3); ctx.fillRect(X + CELL - 4, Y + 1, 3, CELL - 2);
      ctx.globalAlpha = 1;
    }
    function drawGhost() {
      if (!piece) return;
      const { CELL, OX, OY } = layout;
      let d = 0;
      while (!collides(piece, 0, d + 1)) d++;
      ctx.save();
      ctx.strokeStyle = piece.color; ctx.globalAlpha = 0.34; ctx.lineWidth = 2;
      piece.mat.forEach((row, y) => row.forEach((v, x) => {
        if (!v) return;
        ctx.strokeRect(OX + (piece.x + x) * CELL + 2, OY + (piece.y + y + d) * CELL + 2, CELL - 4, CELL - 4);
      }));
      ctx.restore();
    }
    function drawMiniPiece(type, x, y, size) {
      if (!type || !SHAPES[type]) return;
      const s = SHAPES[type];
      s.m.forEach((row, ry) => row.forEach((v, rx) => {
        if (!v) return;
        const X = x + rx * size, Y = y + ry * size;
        ctx.fillStyle = s.c;
        ctx.fillRect(X, Y, size - 2, size - 2);
        ctx.fillStyle = 'rgba(255,255,255,.3)';
        ctx.fillRect(X, Y, size - 2, 2);
      }));
    }
    function draw() {
      const { W, H, CELL, OX, OY, mobile } = layout;
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      // subtle bg grid
      ctx.strokeStyle = 'rgba(34,230,255,.05)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      ctx.stroke();

      // board
      ctx.fillStyle = '#060814'; ctx.fillRect(OX, OY, COLS * CELL, ROWS * CELL);
      ctx.strokeStyle = 'rgba(120,140,255,.16)';
      ctx.beginPath();
      for (let x = 0; x <= COLS; x++) { ctx.moveTo(OX + x * CELL, OY); ctx.lineTo(OX + x * CELL, OY + ROWS * CELL); }
      for (let y = 0; y <= ROWS; y++) { ctx.moveTo(OX, OY + y * CELL); ctx.lineTo(OX + COLS * CELL, OY + y * CELL); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34,230,255,.22)'; ctx.lineWidth = 7;
      ctx.strokeRect(OX, OY, COLS * CELL, ROWS * CELL);
      ctx.strokeStyle = '#22e6ff'; ctx.lineWidth = 2;
      ctx.strokeRect(OX, OY, COLS * CELL, ROWS * CELL);

      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (grid[y][x]) cellDraw(x, y, grid[y][x]);
      }
      if (clearing.length) {
        const a = Math.abs(Math.sin(elapsed * 30));
        clearing.forEach(y => { ctx.fillStyle = `rgba(255,255,255,${0.15 + a * 0.5})`; ctx.fillRect(OX, OY + y * CELL, COLS * CELL, CELL); });
      }
      drawGhost();
      if (piece) piece.mat.forEach((row, y) => row.forEach((v, x) => {
        if (v) cellDraw(piece.x + x, piece.y + y, piece.color);
      }));

      if (mobile) {
        /* Compact top bar so the 10×16 board fills almost the full portrait screen */
        ctx.fillStyle = 'rgba(6,8,20,.9)';
        ctx.fillRect(12, 8, W - 24, 62);
        ctx.strokeStyle = 'rgba(34,230,255,.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(12, 8, W - 24, 62);

        ctx.font = '8px ' + FONT; ctx.fillStyle = '#8b93c8';
        ctx.fillText('RESERVA', 22, 24);
        if (heldType) drawMiniPiece(heldType, 26, 32, 14);
        else ctx.fillText('—', 32, 50);

        ctx.fillStyle = '#8b93c8';
        ctx.fillText('NIVEL', 142, 24);
        ctx.fillStyle = '#22e6ff'; ctx.font = '16px ' + FONT;
        ctx.fillText(String(level), 148, 52);

        ctx.fillStyle = '#8b93c8'; ctx.font = '8px ' + FONT;
        ctx.fillText('LÍNEAS', 206, 24);
        ctx.fillStyle = '#9dff3c'; ctx.font = '16px ' + FONT;
        ctx.fillText(String(lines), 212, 52);

        ctx.fillStyle = '#8b93c8'; ctx.font = '8px ' + FONT;
        ctx.fillText('SIGUIENTE', 284, 24);
        drawMiniPiece(nextType, 290, 32, 14);
      } else {
        ctx.font = '10px ' + FONT; ctx.fillStyle = '#8b93c8';
        ctx.fillText('RESERVA', 40, OY + 30);
        if (heldType) drawMiniPiece(heldType, 40, OY + 50, 22);
        ctx.fillStyle = '#8b93c8'; ctx.font = '8px ' + FONT;
        ctx.fillText(holdUsed ? 'EN USO' : 'C  RESERVAR', 40, OY + 170);

        const SX = OX + COLS * CELL + 34;
        ctx.fillStyle = 'rgba(120,140,255,.2)'; ctx.fillRect(SX - 18, OY, 1, ROWS * CELL);
        ctx.font = '10px ' + FONT; ctx.fillStyle = '#8b93c8';
        ctx.fillText('SIGUIENTE', SX, OY + 30);
        drawMiniPiece(nextType, SX, OY + 50, 22);
        ctx.fillStyle = '#8b93c8'; ctx.fillText('NIVEL', SX, OY + 190);
        ctx.fillStyle = '#22e6ff'; ctx.font = '20px ' + FONT;
        ctx.fillText(String(level), SX, OY + 220);
        ctx.fillStyle = '#8b93c8'; ctx.font = '10px ' + FONT;
        ctx.fillText('LÍNEAS', SX, OY + 280);
        ctx.fillStyle = '#9dff3c'; ctx.font = '16px ' + FONT;
        ctx.fillText(String(lines), SX, OY + 306);
        ctx.fillStyle = 'rgba(120,140,255,.35)'; ctx.font = '8px ' + FONT;
        ctx.fillText('← →  MOVER', SX, OY + 380);
        ctx.fillText('↑  ROTAR', SX, OY + 400);
        ctx.fillText('ESPACIO  DROP', SX, OY + 420);
      }
    }

    function frame(now) {
      if (ended) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!api.paused) {
        elapsed += dt;
        if (clearing.length) {
          clearTimer -= dt;
          if (clearTimer <= 0) finishClear();
        } else if (piece) {
          dropAcc += dt;
          const interval = Math.max(0.1, 0.72 - (level - 1) * 0.06);
          if (dropAcc >= interval) { dropAcc = 0; dirty = true; if (!collides(piece, 0, 1)) piece.y++; else lock(); }
        }
        /* Dirty-flag rendering: static board costs ~0 draw calls per frame. */
        if (!ended && (dirty || clearing.length)) { draw(); dirty = false; }
      }
      if (!ended) raf = requestAnimationFrame(frame);
    }
    spawn();
    api.setScore(0); api.setStatus('NIVEL 1');
    if (!ended) raf = requestAnimationFrame(frame);

    return { destroy() { ended = true; cancelAnimationFrame(raf); ac.abort(); } };
  };
})();

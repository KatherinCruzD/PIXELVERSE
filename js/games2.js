/* PIXELVERSE — minigames part 2: Block Cascade, Void Survivor, Circuit Logic, Grid Commander */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT;
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

  /* ============================================================
     BLOCK CASCADE
     ============================================================ */
  GAMES.blocks = function (container, api) {
    api.hud({ score: true, lives: false, time: false, combo: false, status: true });
    const W = 800, H = 500, COLS = 10, ROWS = 16, CELL = 30, OX = 250, OY = 10;
    const { c, ctx } = setupCanvas(container, W, H);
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
    const bg = ctx.createLinearGradient(0, 0, W, H);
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
    let score = 0, lines = 0, level = 1, dropAcc = 0, elapsed = 0, ended = false, raf = 0, last = performance.now();
    let clearing = [], clearTimer = 0, dirty = true;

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

    window.addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        const t = e.target;
        if (t && t.matches && t.matches('input,textarea,select')) return;
        e.preventDefault();
      }
      if (e.code === 'ArrowLeft') move(-1, 0);
      else if (e.code === 'ArrowRight') move(1, 0);
      else if (e.code === 'ArrowDown') move(0, 1);
      else if (e.code === 'ArrowUp') { if (!e.repeat) doRotate(); }
      else if (e.code === 'Space') { if (!e.repeat) hardDrop(); }
    }, { signal: ac.signal });

    function cellDraw(x, y, color, alpha) {
      const X = OX + x * CELL, Y = OY + y * CELL;
      ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.fillStyle = color;
      ctx.fillRect(X + 1, Y + 1, CELL - 2, CELL - 2);
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      ctx.fillRect(X + 1, Y + 1, CELL - 2, 3); ctx.fillRect(X + 1, Y + 1, 3, CELL - 2);
      ctx.fillStyle = 'rgba(0,0,0,.32)';
      ctx.fillRect(X + 1, Y + CELL - 4, CELL - 2, 3); ctx.fillRect(X + CELL - 4, Y + 1, 3, CELL - 2);
      ctx.globalAlpha = 1;
    }
    function drawGhost() {
      if (!piece) return;
      let d = 0;
      while (!collides(piece, 0, d + 1)) d++;
      ctx.save();
      ctx.strokeStyle = piece.color; ctx.globalAlpha = 0.3; ctx.lineWidth = 2;
      piece.mat.forEach((row, y) => row.forEach((v, x) => {
        if (!v) return;
        ctx.strokeRect(OX + (piece.x + x) * CELL + 2, OY + (piece.y + y + d) * CELL + 2, CELL - 4, CELL - 4);
      }));
      ctx.restore();
    }
    function draw() {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      // side grid decor
      ctx.strokeStyle = 'rgba(34,230,255,.05)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      ctx.stroke();
      // board
      ctx.fillStyle = '#060814'; ctx.fillRect(OX, OY, COLS * CELL, ROWS * CELL);
      ctx.strokeStyle = 'rgba(120,140,255,.14)';
      ctx.beginPath();
      for (let x = 0; x <= COLS; x++) { ctx.moveTo(OX + x * CELL, OY); ctx.lineTo(OX + x * CELL, OY + ROWS * CELL); }
      for (let y = 0; y <= ROWS; y++) { ctx.moveTo(OX, OY + y * CELL); ctx.lineTo(OX + COLS * CELL, OY + y * CELL); }
      ctx.stroke();
      // lightweight layered border glow (no shadowBlur)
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

      // side panel
      const SX = OX + COLS * CELL + 34;
      ctx.fillStyle = 'rgba(120,140,255,.2)'; ctx.fillRect(SX - 18, OY, 1, ROWS * CELL);
      ctx.font = '10px ' + FONT; ctx.fillStyle = '#8b93c8';
      ctx.fillText('SIGUIENTE', SX, OY + 30);
      const ns = SHAPES[nextType];
      ns.m.forEach((row, y) => row.forEach((v, x) => {
        if (!v) return;
        const X = SX + x * 22, Y = OY + 50 + y * 22;
        ctx.fillStyle = ns.c; ctx.fillRect(X, Y, 20, 20);
        ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(X, Y, 20, 2);
      }));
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

  /* ============================================================
     VOID SURVIVOR
     ============================================================ */
  GAMES.survivor = function (container, api) {
    api.hud({ score: true, lives: true, time: true, combo: false, status: true });
    const W = 800, H = 500;
    const { c, ctx } = setupCanvas(container, W, H);
    const ac = new AbortController();
    const keys = {};
    const bg = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 520);
    bg.addColorStop(0, '#0a0f24'); bg.addColorStop(1, '#04050f');
    const player = { x: W / 2, y: H / 2, inv: 0 };
    let enemies = [], bullets = [], parts = [];
    let score = 0, lives = 3, elapsed = 0, spawn = 0.5, fire = 0.2, shake = 0, ended = false, raf = 0, last = performance.now();
    let pTarget = null;
    api.setScore(0); api.setLives(3); api.setTime(60); api.setStatus('SOBREVIVE');

    function burst(x, y, color, n) {
      for (let i = 0; i < (n || 10); i++) {
        const a = Math.random() * Math.PI * 2, s = rand(30, 220);
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.2, 0.6), max: 0.6, color, sz: rand(2, 4) });
      }
      if (parts.length > 240) parts.splice(0, parts.length - 240);
    }
    function spawnEnemy() {
      const edge = Math.floor(Math.random() * 4);
      let x, y;
      if (edge === 0) { x = rand(0, W); y = -30; }
      else if (edge === 1) { x = W + 30; y = rand(0, H); }
      else if (edge === 2) { x = rand(0, W); y = H + 30; }
      else { x = -30; y = rand(0, H); }
      const tough = elapsed > 25 && Math.random() < 0.22;
      enemies.push({ x, y, hp: tough ? 2 : 1, r: tough ? 20 : 14, speed: rand(62, 108) + elapsed * 0.7, tough });
    }
    function finish(win) {
      if (ended) return; ended = true; cancelAnimationFrame(raf); api.end(score, { win });
    }
    function loseLife() {
      if (player.inv > 0 || ended) return;
      lives--; api.setLives(lives); player.inv = 1.2; shake = 1; api.beep('lose');
      if (lives <= 0) finish(false);
    }

    window.addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        const t = e.target;
        if (t && t.matches && t.matches('input,textarea,select')) return;
        e.preventDefault();
      }
      keys[e.code] = true;
    }, { signal: ac.signal });
    window.addEventListener('keyup', e => { keys[e.code] = false; }, { signal: ac.signal });
    c.addEventListener('pointerdown', e => { pTarget = pointer(c, W, H, e); e.preventDefault(); }, { signal: ac.signal });
    c.addEventListener('pointermove', e => { if (e.buttons) pTarget = pointer(c, W, H, e); }, { signal: ac.signal });
    window.addEventListener('pointerup', () => { pTarget = null; }, { signal: ac.signal });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; pTarget = null; }, { signal: ac.signal });

    function update(dt) {
      elapsed += dt;
      api.setTime(Math.max(0, Math.ceil(60 - elapsed)));
      player.inv = Math.max(0, player.inv - dt);

      let vx = 0, vy = 0;
      if (keys.ArrowLeft || keys.KeyA) vx -= 1;
      if (keys.ArrowRight || keys.KeyD) vx += 1;
      if (keys.ArrowUp || keys.KeyW) vy -= 1;
      if (keys.ArrowDown || keys.KeyS) vy += 1;
      if (vx || vy) { const m = Math.hypot(vx, vy); vx /= m; vy /= m; pTarget = null; }
      if (pTarget) {
        const dx = pTarget.x - player.x, dy = pTarget.y - player.y, d = Math.hypot(dx, dy);
        if (d > 6) { vx = dx / d; vy = dy / d; }
      }
      const speed = 238;
      player.x = clamp(player.x + vx * speed * dt, 22, W - 22);
      player.y = clamp(player.y + vy * speed * dt, 22, H - 22);

      fire -= dt;
      if (fire <= 0 && enemies.length) {
        fire = 0.36;
        let best = null, bd = 1e9;
        for (const e of enemies) { const d = Math.hypot(e.x - player.x, e.y - player.y); if (d < bd) { bd = d; best = e; } }
        if (best) {
          const a = Math.atan2(best.y - player.y, best.x - player.x);
          bullets.push({ x: player.x, y: player.y, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, life: 1.1 });
          api.beep('shoot');
        }
      }
      spawn -= dt;
      if (spawn <= 0 && enemies.length < 46) { spawn = Math.max(0.22, 0.85 - elapsed * 0.011); spawnEnemy(); }

      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.life <= 0 || b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) { bullets.splice(i, 1); continue; }
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 6) {
            e.hp--; bullets.splice(i, 1); burst(b.x, b.y, '#9dff3c', 4);
            if (e.hp <= 0) {
              enemies.splice(j, 1); score += e.tough ? 180 : 90; api.setScore(score);
              burst(e.x, e.y, e.tough ? '#ff7a2f' : '#9dff3c', 14); api.beep('hit');
            }
            break;
          }
        }
      }
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
        e.x += dx / d * e.speed * dt; e.y += dy / d * e.speed * dt;
        /* During invulnerability enemies pass through harmlessly (no silent kills / free points). */
        if (player.inv <= 0 && d < e.r + 14) { burst(e.x, e.y, '#ff2bd6', 12); enemies.splice(i, 1); loseLife(); }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.95; p.vy *= 0.95;
        if (p.life <= 0) parts.splice(i, 1);
      }
      shake = Math.max(0, shake - dt * 2);
      if (elapsed >= 60) finish(true);
    }

    function draw() {
      ctx.save();
      if (shake > 0) ctx.translate(rand(-1, 1) * shake * 10, rand(-1, 1) * shake * 10);
      ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.strokeStyle = 'rgba(34,230,255,.07)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < W; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = 0; y < H; y += 50) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34,230,255,.12)'; ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, W - 16, H - 16);
      ctx.strokeStyle = 'rgba(34,230,255,.35)'; ctx.lineWidth = 2;
      ctx.strokeRect(8, 8, W - 16, H - 16);

      for (const e of enemies) {
        const s = e.tough ? 2.8 : 2;
        ART.drawSprite(ctx, 'alienArt', e.x - 8 * s, e.y - 8 * s, s, e.tough ? 1 : 0.95);
      }
      /* Layered circles instead of ctx.shadowBlur in the render loop. */
      for (const b of bullets) {
        ctx.fillStyle = 'rgba(157,255,60,.18)';
        ctx.fillRect(b.x - 8, b.y - 8, 16, 16);
        ctx.fillStyle = 'rgba(157,255,60,.45)';
        ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#d8ffb0';
        ctx.beginPath(); ctx.arc(b.x, b.y, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      for (const p of parts) {
        ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.sz, p.sz);
      }
      ctx.globalAlpha = 1;
      const flick = player.inv > 0 && Math.floor(elapsed * 14) % 2 === 0;
      if (!flick) ART.drawSprite(ctx, 'runnerArt', player.x - 8 * 2.3, player.y - 8 * 2.3, 2.3);
      if (player.inv > 0) {
        ctx.strokeStyle = 'rgba(34,230,255,.6)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(player.x, player.y, 26 + Math.sin(elapsed * 20) * 2, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    function frame(now) {
      if (ended) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!api.paused) {
        update(dt);
        if (ended) return;
        draw();
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return { destroy() { ended = true; cancelAnimationFrame(raf); ac.abort(); } };
  };

  /* ============================================================
     CIRCUIT LOGIC (lights out)
     ============================================================ */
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

  /* ============================================================
     GRID COMMANDER
     ============================================================ */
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

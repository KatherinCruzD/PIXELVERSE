/* PIXELVERSE — minigame: snake (SNAKE NEON — classic arcade loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const setupCanvas = K.setupCanvas;

  const COLS = 20;
  const ROWS = 20;
  const CELL = 26;
  const OX = 10;
  const OY = 10;
  const W = OX * 2 + COLS * CELL; // 540
  const H = OY * 2 + ROWS * CELL; // 540
  const BASE_TPS = 7.5;
  const MAX_TPS = 16.0;
  const GOLD_DURATION = 7.0;

  const DIRS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };

  function isOpposite(a, b) {
    return (a === 'up' && b === 'down') ||
      (a === 'down' && b === 'up') ||
      (a === 'left' && b === 'right') ||
      (a === 'right' && b === 'left');
  }

  function createSim(opts) {
    const o = opts || {};
    const cols = o.cols || COLS;
    const rows = o.rows || ROWS;
    const rng = o.rng || Math.random;
    const startX = Math.floor(cols / 2);
    const startY = Math.floor(rows / 2);

    const sim = {
      cols,
      rows,
      snake: [
        { x: startX, y: startY },
        { x: startX - 1, y: startY },
        { x: startX - 2, y: startY }
      ],
      dir: 'right',
      queue: [],
      food: null,
      gold: null,
      goldTimer: 0,
      eaten: 0,
      score: 0,
      tps: BASE_TPS,
      acc: 0,
      alive: true,
      win: false
    };

    function isOccupied(x, y) {
      if (sim.snake.some(s => s.x === x && s.y === y)) return true;
      if (sim.food && sim.food.x === x && sim.food.y === y) return true;
      if (sim.gold && sim.gold.x === x && sim.gold.y === y) return true;
      return false;
    }

    function randomFreeCell() {
      const free = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (!isOccupied(x, y)) free.push({ x, y });
        }
      }
      if (!free.length) return null;
      return free[Math.floor(rng() * free.length) % free.length];
    }

    function spawnFood() {
      sim.food = randomFreeCell();
    }

    function spawnGold() {
      const cell = randomFreeCell();
      if (cell) {
        sim.gold = cell;
        sim.goldTimer = GOLD_DURATION;
      }
    }

    function queueDir(nextDir) {
      if (!DIRS[nextDir]) return false;
      const lastDir = sim.queue.length ? sim.queue[sim.queue.length - 1] : sim.dir;
      if (nextDir === lastDir || isOpposite(lastDir, nextDir)) return false;
      if (sim.queue.length >= 2) sim.queue.shift();
      sim.queue.push(nextDir);
      return true;
    }

    function stepOnce() {
      const events = [];
      if (!sim.alive) return events;

      if (sim.queue.length) {
        const next = sim.queue.shift();
        if (!isOpposite(sim.dir, next)) sim.dir = next;
      }

      const d = DIRS[sim.dir];
      const head = sim.snake[0];
      const nx = head.x + d.x;
      const ny = head.y + d.y;

      /* Wall collision */
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) {
        sim.alive = false;
        events.push({ type: 'die', reason: 'wall', score: sim.score });
        return events;
      }

      const eatingFood = !!(sim.food && nx === sim.food.x && ny === sim.food.y);
      const eatingGold = !!(sim.gold && nx === sim.gold.x && ny === sim.gold.y);
      const grows = eatingFood || eatingGold;

      /* Self collision (moving into the tail cell is allowed if the tail vacates this tick) */
      const checkLen = grows ? sim.snake.length : sim.snake.length - 1;
      for (let i = 0; i < checkLen; i++) {
        if (sim.snake[i].x === nx && sim.snake[i].y === ny) {
          sim.alive = false;
          events.push({ type: 'die', reason: 'self', score: sim.score });
          return events;
        }
      }

      sim.snake.unshift({ x: nx, y: ny });
      if (!grows) {
        sim.snake.pop();
      }

      if (eatingFood) {
        sim.eaten += 1;
        sim.score += 100;
        sim.tps = Math.min(MAX_TPS, BASE_TPS + sim.eaten * 0.28);
        events.push({ type: 'eat', kind: 'food', x: nx, y: ny, points: 100 });
        spawnFood();
        if (sim.eaten % 5 === 0 && !sim.gold) {
          spawnGold();
          events.push({ type: 'gold_spawn', x: sim.gold && sim.gold.x, y: sim.gold && sim.gold.y });
        }
        if (!sim.food && !sim.gold) {
          sim.alive = false;
          sim.win = true;
          events.push({ type: 'win', score: sim.score });
        }
      } else if (eatingGold) {
        sim.score += 300;
        const gx = sim.gold.x, gy = sim.gold.y;
        sim.gold = null;
        sim.goldTimer = 0;
        events.push({ type: 'eat', kind: 'gold', x: gx, y: gy, points: 300 });
      }

      return events;
    }

    function update(dt) {
      const events = [];
      if (!sim.alive) return events;
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      if (sim.gold) {
        sim.goldTimer -= safeDt;
        if (sim.goldTimer <= 0) {
          sim.gold = null;
          sim.goldTimer = 0;
          events.push({ type: 'gold_expire' });
        }
      }
      sim.acc += safeDt;
      const interval = 1 / sim.tps;
      while (sim.acc >= interval && sim.alive) {
        sim.acc -= interval;
        events.push(...stepOnce());
      }
      return events;
    }

    spawnFood();
    return { sim, queueDir, stepOnce, update, spawnFood, spawnGold };
  }

  GAMES.snake = function (container, api) {
    api.hud({ score: true, lives: false, time: false, combo: false, status: true });
    const { c, ctx } = setupCanvas(container, W, H);
    const ac = new AbortController();
    const sig = ac.signal;

    const ctrl = createSim();
    const sim = ctrl.sim;
    const particles = [];
    const popups = [];
    let ended = false, raf = 0, last = performance.now(), animT = 0;

    function spawnBurst(gx, gy, color, count) {
      const cx = OX + gx * CELL + CELL * 0.5;
      const cy = OY + gy * CELL + CELL * 0.5;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 50 + Math.random() * 110;
        particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.45, max: 0.45, color });
      }
    }

    function addPopup(gx, gy, text, color) {
      popups.push({ x: OX + gx * CELL + CELL * 0.5, y: OY + gy * CELL + 4, text, color, life: 0.75 });
    }

    function finish() {
      if (ended) return;
      ended = true;
      cancelAnimationFrame(raf);
      const won = sim.win || sim.score >= 1500;
      api.beep(won ? 'win' : 'lose');
      api.end(sim.score, { win: won });
    }

    function handleEvents(events) {
      for (const ev of events) {
        if (ev.type === 'eat') {
          api.setScore(sim.score);
          api.setStatus('LEN ' + sim.snake.length + ' · x' + (sim.tps / BASE_TPS).toFixed(1));
          if (ev.kind === 'gold') {
            api.beep('clear');
            spawnBurst(ev.x, ev.y, '#facc15', 14);
            addPopup(ev.x, ev.y, '+300', '#fde047');
          } else {
            api.beep('coin');
            spawnBurst(ev.x, ev.y, '#ff4d6d', 8);
            addPopup(ev.x, ev.y, '+100', '#86efac');
          }
        } else if (ev.type === 'die' || ev.type === 'win') {
          finish();
          return;
        }
      }
    }

    /* Keyboard controls: Arrow keys + WASD */
    const keyMap = {
      ArrowUp: 'up', KeyW: 'up',
      ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right'
    };
    window.addEventListener('keydown', e => {
      const dir = keyMap[e.code];
      if (!dir) return;
      const t = e.target;
      if (t && t.matches && t.matches('input,textarea,select')) return;
      e.preventDefault();
      if (!ended && !api.paused) ctrl.queueDir(dir);
    }, { signal: sig });

    /* Swipe controls directly on canvas */
    let swipePtr = null, swipeX = 0, swipeY = 0;
    if (c && typeof c.addEventListener === 'function') {
      c.addEventListener('pointerdown', e => {
        if (swipePtr !== null) return;
        swipePtr = e.pointerId;
        swipeX = e.clientX;
        swipeY = e.clientY;
      }, { signal: sig });
      c.addEventListener('pointermove', e => {
        if (e.pointerId !== swipePtr) return;
        const dx = e.clientX - swipeX;
        const dy = e.clientY - swipeY;
        if (Math.hypot(dx, dy) < 22) return;
        if (Math.abs(dx) > Math.abs(dy)) ctrl.queueDir(dx > 0 ? 'right' : 'left');
        else ctrl.queueDir(dy > 0 ? 'down' : 'up');
        swipeX = e.clientX;
        swipeY = e.clientY;
      }, { signal: sig });
      const endSwipe = e => { if (e.pointerId === swipePtr) swipePtr = null; };
      c.addEventListener('pointerup', endSwipe, { signal: sig });
      c.addEventListener('pointercancel', endSwipe, { signal: sig });
    }

    function drawApple(gx, gy, isGold, pulse) {
      const cx = OX + gx * CELL + CELL * 0.5;
      const cy = OY + gy * CELL + CELL * 0.5;
      const r = (isGold ? 10.2 : 9.4) + Math.sin(pulse * (isGold ? 8 : 5)) * 1.1;

      /* Glow halo */
      ctx.fillStyle = isGold ? 'rgba(250, 204, 21, 0.28)' : 'rgba(255, 77, 109, 0.25)';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.fill();

      /* Body */
      ctx.fillStyle = isGold ? '#facc15' : '#ff4d6d';
      ctx.beginPath();
      ctx.arc(cx, cy + 1, r, 0, Math.PI * 2);
      ctx.fill();

      /* Highlight */
      ctx.fillStyle = isGold ? '#fef9c3' : '#ffb3c1';
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - r * 0.22, r * 0.28, 0, Math.PI * 2);
      ctx.fill();

      /* Leaf & stem */
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(cx + 1, cy - r - 2, 5, 3);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(cx - 1, cy - r - 3, 2, 4);

      if (isGold) {
        /* Remaining time bar under golden apple */
        const frac = Math.max(0, Math.min(1, sim.goldTimer / GOLD_DURATION));
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(OX + gx * CELL + 2, OY + gy * CELL + CELL - 3, CELL - 4, 3);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(OX + gx * CELL + 2, OY + gy * CELL + CELL - 3, (CELL - 4) * frac, 3);
      }
    }

    function draw() {
      ctx.fillStyle = '#060916';
      ctx.fillRect(0, 0, W, H);

      /* Checkerboard playfield */
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#0b1228' : '#0e1733';
          ctx.fillRect(OX + x * CELL, OY + y * CELL, CELL, CELL);
        }
      }

      /* Outer neon border */
      ctx.strokeStyle = 'rgba(34, 230, 255, 0.26)';
      ctx.lineWidth = 6;
      ctx.strokeRect(OX, OY, COLS * CELL, ROWS * CELL);
      ctx.strokeStyle = '#22e6ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(OX, OY, COLS * CELL, ROWS * CELL);

      /* Food */
      if (sim.food) drawApple(sim.food.x, sim.food.y, false, animT);
      if (sim.gold) drawApple(sim.gold.x, sim.gold.y, true, animT);

      /* Snake body & head */
      const n = sim.snake.length;
      for (let i = n - 1; i >= 0; i--) {
        const seg = sim.snake[i];
        const x = OX + seg.x * CELL;
        const y = OY + seg.y * CELL;
        const t = n > 1 ? i / (n - 1) : 0;
        const pad = i === 0 ? 1 : 2;
        if (i === 0) {
          ctx.fillStyle = '#22e6ff';
          ctx.fillRect(x + pad, y + pad, CELL - pad * 2, CELL - pad * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(x + pad, y + pad, CELL - pad * 2, 4);
          /* Eyes pointing along direction */
          const d = DIRS[sim.dir];
          const ex1 = x + CELL * 0.5 + d.x * 5 - d.y * 5;
          const ey1 = y + CELL * 0.5 + d.y * 5 + d.x * 5;
          const ex2 = x + CELL * 0.5 + d.x * 5 + d.y * 5;
          const ey2 = y + CELL * 0.5 + d.y * 5 - d.x * 5;
          ctx.fillStyle = '#071021';
          ctx.fillRect(Math.round(ex1) - 2, Math.round(ey1) - 2, 4, 4);
          ctx.fillRect(Math.round(ex2) - 2, Math.round(ey2) - 2, 4, 4);
        } else {
          const r = Math.round(34 + t * 20);
          const g = Math.round(230 - t * 40);
          const b = Math.round(180 - t * 80);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(x + pad, y + pad, CELL - pad * 2, CELL - pad * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(x + pad, y + pad, CELL - pad * 2, 3);
        }
      }

      /* Particles */
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
      ctx.globalAlpha = 1;

      /* Floating score popups */
      ctx.font = 'bold 12px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      for (const pop of popups) {
        ctx.globalAlpha = Math.max(0, pop.life / 0.75);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }

    function frame(now) {
      if (ended) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (!api.paused) {
        animT += dt;
        const events = ctrl.update(dt);
        handleEvents(events);
        if (ended) return;
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life -= dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.life <= 0) particles.splice(i, 1);
        }
        for (let i = popups.length - 1; i >= 0; i--) {
          const pop = popups[i];
          pop.life -= dt;
          pop.y -= 28 * dt;
          if (pop.life <= 0) popups.splice(i, 1);
        }
        draw();
      }
      raf = requestAnimationFrame(frame);
    }

    api.setScore(0);
    api.setStatus('LEN 3 · x1.0');
    draw();
    raf = requestAnimationFrame(frame);

    return {
      destroy() {
        ended = true;
        cancelAnimationFrame(raf);
        ac.abort();
      }
    };
  };

  GAMES.snake._createSim = createSim;
  GAMES.snake._constants = { COLS, ROWS, CELL, BASE_TPS, MAX_TPS, GOLD_DURATION };
})();

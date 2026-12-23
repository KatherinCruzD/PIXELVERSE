/* PIXELVERSE — minigames part 1: Nova Strike, Memory Grid, Hyper Click, Pixel Runner */
(function () {
  'use strict';
  const ART = window.PV_ART;
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const K = (window.PV_GAMEKIT = {});

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  K.rand = rand; K.clamp = clamp;

  function setupCanvas(container, W, H) {
    container.innerHTML = '';
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    container.appendChild(c);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { c, ctx };
  }
  K.setupCanvas = setupCanvas;

  function pointer(c, W, H, e) {
    const r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  }
  K.pointer = pointer;

  /* ============================================================
     NOVA STRIKE
     ============================================================ */
  GAMES.nova = function (container, api) {
    api.hud({ score: true, lives: true, time: true, combo: false, status: false });
    const W = 800, H = 500;
    const { c, ctx } = setupCanvas(container, W, H);
    const ac = new AbortController();
    const keys = {};
    const stars = [];
    for (let i = 0; i < 90; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: rand(0.4, 2.2) });
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#05060f'); bg.addColorStop(0.6, '#070a1c'); bg.addColorStop(1, '#0b0f2a');

    let px = W / 2, py = H - 74, targetX = null, shooting = false;
    let bullets = [], enemies = [], parts = [];
    let score = 0, lives = 3, elapsed = 0, spawn = 0.6, cooldown = 0, shake = 0, flash = 0;
    let ended = false, raf = 0, last = performance.now();

    api.setScore(0); api.setLives(3); api.setTime(60);

    function shoot() {
      if (cooldown > 0 || ended) return;
      cooldown = 0.14;
      bullets.push({ x: px, y: py - 30, vy: -680 });
      api.beep('shoot');
    }
    function burst(x, y, color, n) {
      for (let i = 0; i < (n || 12); i++) {
        const a = Math.random() * Math.PI * 2, s = rand(40, 260);
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.7), max: 0.7, color, sz: rand(2, 5) });
      }
      if (parts.length > 160) parts.splice(0, parts.length - 160);
    }
    function spawnEnemy() {
      const heavy = elapsed > 16 && Math.random() < 0.3;
      const scale = heavy ? 3.1 : 2.2;
      enemies.push({
        x: rand(50, W - 50), y: -50, w: 16 * scale * 0.7, h: 16 * scale * 0.7,
        vy: heavy ? 62 : rand(88, 118) + elapsed * 1.1, hp: heavy ? 3 : 1, heavy, scale
      });
    }
    function loseLife() {
      if (ended) return;
      lives--; api.setLives(lives); shake = 1; flash = 0.55; api.beep('lose');
      if (lives <= 0) finish(false);
    }
    function finish(win) {
      if (ended) return;
      ended = true; cancelAnimationFrame(raf); api.end(score, { win });
    }

    const MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'];
    window.addEventListener('keydown', e => {
      keys[e.code] = true;
      /* Keyboard takes over from pointer steering so both inputs never fight. */
      if (MOVE_KEYS.includes(e.code)) targetX = null;
      if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    }, { signal: ac.signal });
    window.addEventListener('keyup', e => { keys[e.code] = false; }, { signal: ac.signal });
    c.addEventListener('pointermove', e => { targetX = pointer(c, W, H, e).x; }, { signal: ac.signal });
    c.addEventListener('pointerdown', e => {
      const p = pointer(c, W, H, e); targetX = p.x; shooting = true; shoot(); e.preventDefault();
    }, { signal: ac.signal });
    window.addEventListener('pointerup', () => { shooting = false; }, { signal: ac.signal });
    c.addEventListener('pointerleave', () => { shooting = false; targetX = null; }, { signal: ac.signal });

    function update(dt) {
      elapsed += dt;
      const timeLeft = Math.max(0, 60 - elapsed);
      api.setTime(Math.ceil(timeLeft));
      cooldown -= dt;

      let vx = 0;
      if (keys.ArrowLeft || keys.KeyA) vx -= 430;
      if (keys.ArrowRight || keys.KeyD) vx += 430;
      px += vx * dt;
      if (targetX != null) px += (targetX - px) * Math.min(1, dt * 11);
      px = clamp(px, 26, W - 26);
      py = H - 74;
      if (shooting || keys.Space) shoot();

      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i]; b.y += b.vy * dt;
        if (b.y < -30) bullets.splice(i, 1);
      }
      spawn -= dt;
      if (spawn <= 0) { spawn = Math.max(0.32, 0.95 - elapsed * 0.009); spawnEnemy(); }

      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i]; e.y += e.vy * dt;
        if (e.y - e.h > H) { enemies.splice(i, 1); loseLife(); continue; }
        if (Math.hypot(e.x - px, e.y - py) < e.w / 2 + 16) {
          burst(e.x, e.y, '#ff2bd6', 16); enemies.splice(i, 1); loseLife(); continue;
        }
      }
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i]; let hit = false;
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (Math.abs(b.x - e.x) < e.w / 2 && Math.abs(b.y - e.y) < e.h / 2 + 8) {
            e.hp--; hit = true;
            burst(b.x, b.y, '#22e6ff', 6);
            if (e.hp <= 0) {
              score += e.heavy ? 250 : 100; api.setScore(score);
              burst(e.x, e.y, e.heavy ? '#ff7a2f' : '#9dff3c', 20);
              api.beep('hit'); enemies.splice(j, 1);
            }
            break;
          }
        }
        if (hit) bullets.splice(i, 1);
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
        if (p.life <= 0) parts.splice(i, 1);
      }
      for (const s of stars) {
        s.y += (26 + s.z * 60) * dt;
        if (s.y > H) { s.y = -4; s.x = Math.random() * W; }
      }
      shake = Math.max(0, shake - dt * 2.4);
      flash = Math.max(0, flash - dt * 1.6);
      if (timeLeft <= 0) finish(true);
    }

    function draw() {
      ctx.save();
      if (shake > 0) ctx.translate(rand(-1, 1) * shake * 9, rand(-1, 1) * shake * 9);
      ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);

      for (const s of stars) {
        ctx.fillStyle = `rgba(180,220,255,${0.25 + s.z * 0.3})`;
        ctx.fillRect(s.x, s.y, s.z < 1.4 ? 1 : 2, s.z < 1.4 ? 1 : 2);
      }
      ctx.strokeStyle = 'rgba(34,230,255,.06)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = 0; y <= H; y += 80) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();

      for (const e of enemies) ART.drawSprite(ctx, 'alienArt', e.x - 8 * e.scale, e.y - 8 * e.scale, e.scale);
      ART.drawSprite(ctx, 'shipArt', px - 8 * 2.5, py - 8 * 2.5, 2.5);

      /* Lightweight layered-rect glow instead of ctx.shadowBlur per bullet. */
      for (const b of bullets) {
        ctx.fillStyle = 'rgba(34,230,255,.18)';
        ctx.fillRect(b.x - 7, b.y - 3, 14, 24);
        ctx.fillStyle = 'rgba(34,230,255,.5)';
        ctx.fillRect(b.x - 5, b.y + 4, 10, 10);
        ctx.fillStyle = '#bff8ff';
        ctx.fillRect(b.x - 3, b.y, 6, 16);
      }
      for (const p of parts) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.sz, p.sz);
      }
      ctx.globalAlpha = 1;

      if (flash > 0) { ctx.fillStyle = `rgba(255,60,100,${flash * 0.35})`; ctx.fillRect(0, 0, W, H); }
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
     MEMORY GRID
     ============================================================ */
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

  /* ============================================================
     HYPER CLICK
     ============================================================ */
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

  /* ============================================================
     PIXEL RUNNER
     ============================================================ */
  GAMES.runner = function (container, api) {
    api.hud({ score: true, lives: false, time: false, combo: false, status: true });
    const W = 800, H = 500, groundY = 418;
    const { c, ctx } = setupCanvas(container, W, H);
    const ac = new AbortController();
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#070a1c'); bg.addColorStop(0.55, '#0a0e28'); bg.addColorStop(1, '#04050f');
    const stars = [];
    for (let i = 0; i < 60; i++) stars.push({ x: Math.random() * W, y: Math.random() * (groundY - 60), z: rand(0.3, 1.4) });
    const buildings = [];
    for (let i = 0; i < 22; i++) buildings.push({ x: i * 90 + rand(-20, 20), w: rand(38, 74), h: rand(50, 170) });

    let px = 150, py = groundY, vy = 0, onGround = true;
    let obstacles = [], parts = [], distance = 0, speed = 330, elapsed = 0, spawn = 1.1, shake = 0;
    let score = 0, ended = false, raf = 0, last = performance.now(), bob = 0;
    api.setScore(0); api.setStatus('x1.0');

    function jump() {
      if (!onGround || ended || api.paused) return;
      vy = -780; onGround = false; api.beep('jump');
      for (let i = 0; i < 8; i++) parts.push({ x: px + rand(-10, 10), y: groundY, vx: rand(-80, 80), vy: rand(-120, -20), life: 0.4, color: '#22e6ff', sz: rand(2, 4) });
    }
    function finish() {
      if (ended) return; ended = true; cancelAnimationFrame(raf);
      api.beep('lose'); api.end(score, { win: score >= 900 });
    }

    window.addEventListener('keydown', e => {
      if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
        if (e.target && e.target.matches && e.target.matches('input,textarea,select')) return;
        e.preventDefault();
        if (!e.repeat) jump();
      }
    }, { signal: ac.signal });
    c.addEventListener('pointerdown', e => { e.preventDefault(); jump(); }, { signal: ac.signal });

    function update(dt) {
      elapsed += dt;
      speed = Math.min(730, 330 + elapsed * 9);
      distance += speed * dt;
      score = Math.floor(distance / 12);
      api.setScore(score);
      api.setStatus('x' + (speed / 330).toFixed(1));
      bob += dt * 10;

      vy += 2050 * dt; py += vy * dt;
      if (py >= groundY) {
        if (!onGround) api.beep('land');
        py = groundY; vy = 0; onGround = true;
      }
      spawn -= dt;
      if (spawn <= 0) {
        spawn = Math.max(0.72, 1.18 - elapsed * 0.012);
        const h = rand(30, 66);
        obstacles.push({ x: W + 40, w: rand(26, 42), h });
      }
      for (let i = obstacles.length - 1; i >= 0; i--) {
        const o = obstacles[i]; o.x -= speed * dt;
        if (o.x + o.w < -20) { obstacles.splice(i, 1); continue; }
        const pxBox = { x: px - 14, y: py - 40, w: 28, h: 40 };
        const oBox = { x: o.x + 4, y: groundY - o.h, w: o.w - 8, h: o.h };
        if (pxBox.x < oBox.x + oBox.w && pxBox.x + pxBox.w > oBox.x && pxBox.y < oBox.y + oBox.h && pxBox.y + pxBox.h > oBox.y) {
          shake = 1; finish(); return;
        }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.life -= dt; p.x += p.vx * dt - speed * dt * 0.35; p.y += p.vy * dt; p.vy += 700 * dt;
        if (p.life <= 0) parts.splice(i, 1);
      }
      shake = Math.max(0, shake - dt * 2);
    }

    function draw() {
      ctx.save();
      if (shake > 0) ctx.translate(rand(-1, 1) * shake * 10, rand(-1, 1) * shake * 10);
      ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      for (const s of stars) {
        ctx.fillStyle = `rgba(170,210,255,${0.2 + s.z * 0.25})`;
        ctx.fillRect((s.x - distance * 0.04 * s.z) % W, s.y, s.z < 0.9 ? 1 : 2, s.z < 0.9 ? 1 : 2);
      }
      // skyline
      ctx.fillStyle = 'rgba(34,230,255,.07)';
      for (const b of buildings) {
        const x = ((b.x - distance * 0.18) % (W + 160) + W + 160) % (W + 160) - 80;
        ctx.fillRect(x, groundY - b.h, b.w, b.h);
        ctx.fillStyle = 'rgba(34,230,255,.12)';
        ctx.fillRect(x + 6, groundY - b.h + 8, 5, 5);
        ctx.fillRect(x + b.w - 14, groundY - b.h + 20, 5, 5);
        ctx.fillStyle = 'rgba(34,230,255,.07)';
      }
      // ground (layered stroke glow instead of shadowBlur)
      ctx.fillStyle = '#060813'; ctx.fillRect(0, groundY, W, H - groundY);
      ctx.strokeStyle = 'rgba(157,255,60,.2)'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(0, groundY); ctx.lineTo(W, groundY); ctx.stroke();
      ctx.strokeStyle = '#9dff3c'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, groundY); ctx.lineTo(W, groundY); ctx.stroke();
      ctx.strokeStyle = 'rgba(157,255,60,.16)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -(distance % 60); x < W; x += 60) { ctx.moveTo(x, groundY); ctx.lineTo(x - 30, H); }
      ctx.stroke();

      for (const o of obstacles) {
        const top = groundY - o.h;
        ctx.fillStyle = 'rgba(255,43,214,.22)';
        ctx.fillRect(o.x - 4, top - 4, o.w + 8, o.h + 4);
        ctx.fillStyle = '#ff2bd6'; ctx.fillRect(o.x, top, o.w, o.h);
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(o.x + 3, top + 3, o.w - 6, 4);
        ctx.fillStyle = 'rgba(5,6,15,.45)';
        for (let y = top + 10; y < groundY; y += 12) ctx.fillRect(o.x + 4, y, o.w - 8, 3);
      }
      for (const p of parts) { ctx.globalAlpha = Math.max(0, p.life / 0.4); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.sz, p.sz); }
      ctx.globalAlpha = 1;

      const jumpOff = onGround ? Math.sin(bob) * 1.5 : 0;
      ART.drawSprite(ctx, 'runnerArt', px - 17, py - 40 + jumpOff, 2.3);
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
})();

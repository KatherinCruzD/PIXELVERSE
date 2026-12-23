/* PIXELVERSE — minigame: nova (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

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
})();

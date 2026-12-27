/* PIXELVERSE — minigame: survivor (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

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
})();

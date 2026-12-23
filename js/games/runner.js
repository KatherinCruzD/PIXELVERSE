/* PIXELVERSE — minigame: runner (loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const ART = window.PV_ART, K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand, clamp = K.clamp, setupCanvas = K.setupCanvas, pointer = K.pointer;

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

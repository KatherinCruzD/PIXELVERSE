/* PIXELVERSE — minigame: runner (Chrome Dino style: T-Rex, duck, cacti, pterodactyls, day/night cycle) */
(function () {
  'use strict';
  const K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const rand = K.rand || ((a, b) => a + Math.random() * (b - a));
  const setupCanvas = K.setupCanvas;
  const HI_KEY = 'pixelverse_runner_hi_v1';

  /* Pixel art sprites (each char is one pixel scaled by `ps`) */
  const DINO_RUN_A = [
    '........########',
    '.......##.######',
    '.......#########',
    '.......#####....',
    '.......#######..',
    '#.....######....',
    '##...######.....',
    '###.#########...',
    '.###########.#..',
    '..#########.....',
    '...#######......',
    '....##..##......',
    '....##...#......',
    '....###.........'
  ];
  const DINO_RUN_B = [
    '........########',
    '.......##.######',
    '.......#########',
    '.......#####....',
    '.......#######..',
    '#.....######....',
    '##...######.....',
    '###.#########...',
    '.###########.#..',
    '..#########.....',
    '...#######......',
    '....#...##......',
    '........###.....',
    '................'
  ];
  const DINO_DUCK_A = [
    '##............######..',
    '###..###############..',
    '.###################.#',
    '..##################..',
    '...##############.....',
    '.....###...###........',
    '.....##.....##........',
    '.....###..............'
  ];
  const DINO_DUCK_B = [
    '##............######..',
    '###..###############..',
    '.###################.#',
    '..##################..',
    '...##############.....',
    '.....##.....###.......',
    '............##........',
    '............###.......'
  ];
  const PTERO_A = [
    '....###.........',
    '.....####.......',
    '######.######...',
    '.#############..',
    '...############.',
    '......#######...',
    '................'
  ];
  const PTERO_B = [
    '................',
    '...##...........',
    '######.######...',
    '.#############..',
    '...############.',
    '....#####.......',
    '.....###........'
  ];

  function loadHi() {
    try {
      const v = Number(window.localStorage && window.localStorage.getItem(HI_KEY));
      return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
    } catch (_) { return 0; }
  }
  function saveHi(n) {
    try {
      if (window.localStorage && n > loadHi()) window.localStorage.setItem(HI_KEY, String(Math.floor(n)));
    } catch (_) {}
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpRgb(c1, c2, t) {
    return `rgb(${Math.round(lerp(c1[0], c2[0], t))},${Math.round(lerp(c1[1], c2[1], t))},${Math.round(lerp(c1[2], c2[2], t))})`;
  }

  function drawBitmap(ctx, rows, x, y, ps, color) {
    ctx.fillStyle = color;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let col = 0; col < row.length; col++) {
        if (row[col] === '#') ctx.fillRect(Math.round(x + col * ps), Math.round(y + r * ps), ps, ps);
      }
    }
  }

  GAMES.runner = function (container, api) {
    api.hud({ score: true, lives: false, time: false, combo: false, status: true });
    const W = 800, H = 500, groundY = 418;
    const { c, ctx } = setupCanvas(container, W, H);
    const ac = new AbortController();

    const GRAVITY = 2350;
    const JUMP_VEL = -760;
    const BASE_SPEED = 370;
    const MAX_SPEED = 860;
    const FONT = '"Silkscreen", "Press Start 2P", "Courier New", monospace';

    const clouds = Array.from({ length: 5 }, (_, i) => ({
      x: i * 190 + rand(20, 90), y: rand(90, 210), w: rand(46, 76), sp: rand(0.14, 0.24)
    }));
    const stars = Array.from({ length: 34 }, () => ({
      x: rand(10, W - 10), y: rand(24, groundY - 90), s: Math.random() < 0.7 ? 2 : 3
    }));
    const pebbles = Array.from({ length: 24 }, () => ({
      x: rand(0, W), y: groundY + rand(8, 34), w: rand(3, 12)
    }));

    const px = 132;
    let py = groundY, vy = 0, onGround = true;
    let ducking = false, jumpHeld = false, jumpBuf = 0;
    let obstacles = [];
    let distance = 0, speed = BASE_SPEED, elapsed = 0, spawnTimer = 1.05;
    let score = 0, lastMilestone = 0, flashTimer = 0, hiScore = loadHi();
    let nightMix = 0, animT = 0, shake = 0;
    let ended = false, raf = 0, last = performance.now();

    function getHitbox() {
      if (ducking && onGround) {
        return { x: px - 22, y: py - 24, w: 48, h: 24 };
      }
      return { x: px - 16, y: py - 48, w: 32, h: 48 };
    }

    function tryJump() {
      if (ended || api.paused) return;
      if (onGround) {
        vy = JUMP_VEL;
        onGround = false;
        jumpBuf = 0;
        api.beep('jump');
      } else {
        jumpBuf = 0.1;
      }
    }

    function finish() {
      if (ended) return;
      ended = true;
      cancelAnimationFrame(raf);
      if (score > hiScore) { hiScore = score; saveHi(hiScore); }
      api.beep('lose');
      api.end(score, { win: score >= 1000 });
    }

    function spawnObstacle() {
      const canPtero = score >= 180 && Math.random() < 0.3;
      if (canPtero) {
        /* 3 heights: low (jump), mid (jump or duck), high (must duck!) */
        const levels = [groundY - 40, groundY - 72, groundY - 92];
        const y = levels[Math.floor(Math.random() * levels.length)];
        obstacles.push({
          kind: 'ptero',
          x: W + 40,
          y,
          w: 48,
          h: 22,
          phase: rand(0, 6)
        });
      } else {
        const pool = score >= 140 ? ['small', 'tall', 'double', 'triple'] : ['small', 'tall', 'double'];
        const variant = pool[Math.floor(Math.random() * pool.length)];
        const dims = {
          small: { w: 24, h: 40 },
          tall: { w: 28, h: 58 },
          double: { w: 46, h: 44 },
          triple: { w: 62, h: 46 }
        }[variant];
        obstacles.push({
          kind: 'cactus',
          variant,
          x: W + 40,
          y: groundY - dims.h,
          w: dims.w,
          h: dims.h
        });
      }
      const minGap = Math.max(0.68, 1.38 - (speed - BASE_SPEED) / 620);
      spawnTimer = minGap + rand(0.05, 0.55);
    }

    function onKeyDown(e) {
      if (['Space', 'ArrowUp', 'KeyW', 'ArrowDown', 'KeyS'].includes(e.code)) {
        if (e.target && e.target.matches && e.target.matches('input,textarea,select')) return;
        e.preventDefault();
      }
      if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
        jumpHeld = true;
        if (!e.repeat) tryJump();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        ducking = true;
        if (!onGround && vy < 620) vy = Math.max(vy, 680);
      }
    }
    function onKeyUp(e) {
      if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) jumpHeld = false;
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') ducking = false;
    }

    window.addEventListener('keydown', onKeyDown, { signal: ac.signal });
    window.addEventListener('keyup', onKeyUp, { signal: ac.signal });
    if (c && typeof c.addEventListener === 'function') {
      c.addEventListener('pointerdown', e => {
        e.preventDefault();
        jumpHeld = true;
        tryJump();
      }, { signal: ac.signal });
      c.addEventListener('pointerup', () => { jumpHeld = false; }, { signal: ac.signal });
    }

    function update(dt) {
      elapsed += dt;
      animT += dt * (6 + (speed / BASE_SPEED) * 4);
      speed = Math.min(MAX_SPEED, BASE_SPEED + elapsed * 12);
      distance += speed * dt;
      score = Math.floor(distance / 11);
      api.setScore(score);
      api.setStatus((nightMix > 0.5 ? 'NOCHE · ' : '') + 'x' + (speed / BASE_SPEED).toFixed(1));

      /* Milestone sound & flash every 100 pts */
      const milestone = Math.floor(score / 100);
      if (milestone > lastMilestone && milestone > 0) {
        lastMilestone = milestone;
        flashTimer = 0.7;
        api.beep('coin');
      }
      if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - dt);

      /* Subtle day/night transition every 700 pts */
      const nightTarget = Math.floor(score / 700) % 2 === 1 ? 1 : 0;
      nightMix += (nightTarget - nightMix) * Math.min(1, dt * 1.4);

      /* Jump & gravity (fast drop while ducking in mid-air) */
      if (jumpBuf > 0) jumpBuf = Math.max(0, jumpBuf - dt);
      const grav = ducking && !onGround ? GRAVITY * 2.15 : (!jumpHeld && vy < -220 ? GRAVITY * 1.4 : GRAVITY);
      vy += grav * dt;
      py += vy * dt;
      if (py >= groundY) {
        if (!onGround) api.beep('land');
        py = groundY;
        vy = 0;
        onGround = true;
        if (jumpBuf > 0) tryJump();
      }

      /* Obstacles */
      spawnTimer -= dt;
      if (spawnTimer <= 0) spawnObstacle();

      const pBox = getHitbox();
      for (let i = obstacles.length - 1; i >= 0; i--) {
        const o = obstacles[i];
        o.x -= speed * dt;
        if (o.x + o.w < -30) { obstacles.splice(i, 1); continue; }
        const oBox = o.kind === 'ptero'
          ? { x: o.x + 6, y: o.y + 4, w: o.w - 12, h: o.h - 6 }
          : { x: o.x + 5, y: o.y + 4, w: o.w - 10, h: o.h - 4 };
        if (pBox.x < oBox.x + oBox.w && pBox.x + pBox.w > oBox.x &&
            pBox.y < oBox.y + oBox.h && pBox.y + pBox.h > oBox.y) {
          shake = 1;
          finish();
          return;
        }
      }

      for (const cl of clouds) {
        cl.x -= speed * cl.sp * dt;
        if (cl.x + cl.w < -20) { cl.x = W + rand(20, 120); cl.y = rand(85, 220); }
      }
      for (const pb of pebbles) {
        pb.x -= speed * dt;
        if (pb.x + pb.w < -10) { pb.x = W + rand(0, 80); pb.w = rand(3, 12); }
      }
      shake = Math.max(0, shake - dt * 2.5);
    }

    function drawSingleCactus(x, bottomY, h, w, color) {
      const top = bottomY - h;
      ctx.fillStyle = color;
      const trunkW = Math.max(8, Math.round(w * 0.42));
      const tx = Math.round(x + (w - trunkW) * 0.5);
      ctx.fillRect(tx, top, trunkW, h);
      ctx.fillRect(tx + 2, top - 3, trunkW - 4, 4);
      /* Left arm */
      const laY = top + Math.round(h * 0.36);
      ctx.fillRect(x, laY, tx - x + 2, 5);
      ctx.fillRect(x, laY - 12, 5, 16);
      /* Right arm */
      const raY = top + Math.round(h * 0.24);
      const rx = tx + trunkW;
      ctx.fillRect(rx - 2, raY, x + w - rx + 2, 5);
      ctx.fillRect(x + w - 5, raY - 14, 5, 18);
    }

    function draw() {
      ctx.save();
      if (shake > 0) ctx.translate(rand(-1, 1) * shake * 8, rand(-1, 1) * shake * 6);

      /* Sky gradient blending smoothly between subtle Day and Night */
      const topSky = lerpRgb([224, 236, 248], [10, 15, 38], nightMix);
      const botSky = lerpRgb([245, 248, 252], [23, 30, 62], nightMix);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, topSky);
      g.addColorStop(1, botSky);
      ctx.fillStyle = g;
      ctx.fillRect(-16, -16, W + 32, H + 32);

      const fgColor = lerpRgb([42, 54, 68], [220, 246, 255], nightMix);
      const dinoColor = lerpRgb([34, 48, 60], [110, 255, 198], nightMix);
      const cactusColor = lerpRgb([38, 112, 74], [34, 229, 178], nightMix);
      const pteroColor = lerpRgb([72, 62, 110], [255, 120, 180], nightMix);
      const groundColor = lerpRgb([118, 130, 148], [92, 128, 168], nightMix);
      const cloudColor = lerpRgb([184, 198, 218], [58, 72, 112], nightMix);

      /* Stars & crescent moon at night */
      if (nightMix > 0.08) {
        ctx.globalAlpha = nightMix * 0.85;
        ctx.fillStyle = '#e0f2fe';
        for (const s of stars) ctx.fillRect(s.x, s.y, s.s, s.s);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath(); ctx.arc(W - 110, 94, 22, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = topSky;
        ctx.beginPath(); ctx.arc(W - 102, 88, 19, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }

      /* Pixel clouds */
      ctx.fillStyle = cloudColor;
      for (const cl of clouds) {
        const cx = Math.round(cl.x), cy = Math.round(cl.y);
        ctx.fillRect(cx, cy + 8, cl.w, 10);
        ctx.fillRect(cx + 10, cy + 2, cl.w - 20, 10);
        ctx.fillRect(cx + 22, cy - 3, Math.max(12, cl.w - 44), 8);
      }

      /* Ground line + pebbles */
      ctx.fillStyle = groundColor;
      ctx.fillRect(0, groundY, W, 3);
      for (const pb of pebbles) ctx.fillRect(Math.round(pb.x), Math.round(pb.y), Math.round(pb.w), 3);

      /* Obstacles */
      for (const o of obstacles) {
        if (o.kind === 'ptero') {
          const flap = Math.floor(animT * 0.9 + o.phase) % 2 === 0 ? PTERO_A : PTERO_B;
          drawBitmap(ctx, flap, o.x, o.y, 3, pteroColor);
        } else if (o.variant === 'double') {
          drawSingleCactus(o.x, groundY, o.h, 21, cactusColor);
          drawSingleCactus(o.x + 24, groundY, o.h - 10, 20, cactusColor);
        } else if (o.variant === 'triple') {
          drawSingleCactus(o.x, groundY, o.h - 12, 18, cactusColor);
          drawSingleCactus(o.x + 20, groundY, o.h, 21, cactusColor);
          drawSingleCactus(o.x + 43, groundY, o.h - 8, 18, cactusColor);
        } else {
          drawSingleCactus(o.x, groundY, o.h, o.w, cactusColor);
        }
      }

      /* T-Rex Dino sprite */
      const stepFrame = Math.floor(animT) % 2 === 0;
      if (ducking && onGround) {
        drawBitmap(ctx, stepFrame ? DINO_DUCK_A : DINO_DUCK_B, px - 26, py - 24, 3, dinoColor);
      } else {
        drawBitmap(ctx, onGround ? (stepFrame ? DINO_RUN_A : DINO_RUN_B) : DINO_RUN_A, px - 24, py - 48, 3.5, dinoColor);
      }
      if (ended) {
        ctx.fillStyle = '#ff5c72';
        ctx.fillRect(px + (ducking ? 18 : 10), py - (ducking ? 18 : 42), 5, 5);
      }

      /* Score & HI display */
      const blinkHide = flashTimer > 0 && Math.floor(flashTimer * 10) % 2 === 0;
      ctx.font = 'bold 18px ' + FONT;
      ctx.fillStyle = fgColor;
      ctx.textAlign = 'right';
      const pad = n => String(Math.max(0, Math.floor(n))).padStart(5, '0');
      if (hiScore > 0) {
        ctx.globalAlpha = 0.62;
        ctx.fillText('HI ' + pad(hiScore), W - 126, 38);
        ctx.globalAlpha = 1;
      }
      if (!blinkHide) ctx.fillText(pad(score), W - 24, 38);
      ctx.textAlign = 'left';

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
    api.setScore(0); api.setStatus('x1.0');
    draw();
    raf = requestAnimationFrame(frame);
    return {
      destroy() { ended = true; cancelAnimationFrame(raf); ac.abort(); },
      _getHitbox: getHitbox
    };
  };
})();

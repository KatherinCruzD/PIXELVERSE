/* LUMINA QUEST — Deterministic Physics, Entities, Boss & Progress Storage
   Designed with a `players[]` array so Fase 12C can plug in online co-op cleanly. */
(function () {
  'use strict';
  const LQ = (window.PV_LUMINA = window.PV_LUMINA || {});

  const PROGRESS_KEY = 'pv_lumina_quest_v1';
  const TILE = 32;
  const WALK_MAX = 210;
  const RUN_MAX = 305;
  const ACCEL_GROUND = 1300;
  const ACCEL_AIR = 920;
  const FRICTION_GROUND = 1200;
  const FRICTION_AIR = 160;
  const JUMP_VEL = -540;
  const DOUBLE_JUMP_VEL = -495;
  const SPRING_VEL = -740;
  const GRAVITY = 1580;
  const GRAVITY_HOLD = 1040;
  const MAX_FALL = 700;
  const COYOTE_MAX = 0.12;
  const JUMP_BUFFER_MAX = 0.13;

  const STAND_H = 38;
  const CROUCH_H = 24;
  const PLAYER_W = 24;
  const MAX_HP = 3;
  const INITIAL_LIVES = 3;

  const SOLID_TILES = new Set(['#', 'S', 'B', '?', 'H', 'U', '<', '>', 'T']);

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function defaultProgress() {
    return {
      character: 'astra',
      unlockedLevel: 0,
      unlockedGlobalIndex: 0,
      completedLevels: {},
      campaignCleared: false,
      gems: {},
      bestScores: {},
      audio: { musicVolume: 0.42, sfxVolume: 0.72, musicMuted: false, sfxMuted: false }
    };
  }

  function loadProgress(storage) {
    const store = storage !== undefined ? storage : (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return defaultProgress();
    try {
      const raw = store.getItem(PROGRESS_KEY);
      if (!raw) return defaultProgress();
      const parsed = JSON.parse(raw);
      const base = defaultProgress();
      const ugi = Math.max(0, Math.min(19, Math.floor(Number(parsed.unlockedGlobalIndex ?? parsed.unlockedLevel) || 0)));
      return {
        character: parsed.character === 'moss' ? 'moss' : 'astra',
        unlockedLevel: Math.max(0, Math.min(3, Math.floor(Number(parsed.unlockedLevel) || Math.min(3, ugi)))),
        unlockedGlobalIndex: ugi,
        completedLevels: parsed.completedLevels && typeof parsed.completedLevels === 'object' ? parsed.completedLevels : {},
        campaignCleared: !!parsed.campaignCleared,
        gems: parsed.gems && typeof parsed.gems === 'object' ? parsed.gems : {},
        bestScores: parsed.bestScores && typeof parsed.bestScores === 'object' ? parsed.bestScores : {},
        audio: Object.assign({}, base.audio, parsed.audio && typeof parsed.audio === 'object' ? parsed.audio : {})
      };
    } catch (_) {
      return defaultProgress();
    }
  }

  function saveProgress(prog, storage) {
    const store = storage !== undefined ? storage : (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store || !prog) return false;
    try {
      store.setItem(PROGRESS_KEY, JSON.stringify(prog));
      return true;
    } catch (_) {
      return false;
    }
  }

  function createLuminaSim(levelDef, opts) {
    const o = opts || {};
    const rows = levelDef.map.length;
    const cols = levelDef.map[0].length;
    const worldW = cols * TILE;
    const worldH = rows * TILE;
    const grid = levelDef.map.map(r => r.split(''));

    let spawnX = 96, spawnY = (rows - 3) * TILE - STAND_H;
    let exitBox = null;
    const enemies = [];
    const gems = [];
    const crumble = new Map(); // "c,r" -> { col, row, state: 'solid'|'shaking'|'broken', timer }
    const bumpMap = new Map(); // "c,r" -> timer
    const checkpoints = [];
    const secretZones = (levelDef.secretZones || []).map(z => ({
      ...z,
      x: z.col * TILE,
      y: z.row * TILE,
      w: z.wCols * TILE,
      h: z.hRows * TILE,
      discovered: false,
      fade: 1.0
    }));

    const movingPlatforms = (levelDef.movingPlatforms || []).map((mp, idx) => ({
      id: 'mp_' + idx,
      baseX: mp.x, baseY: mp.y,
      x: mp.x, y: mp.y,
      dx: 0, dy: 0,
      w: mp.w, h: mp.h,
      axis: mp.axis || 'x',
      range: mp.range || 64,
      speed: mp.speed || 1.5,
      phase: mp.phase || 0
    }));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = grid[r][c];
        if (ch === '@') {
          spawnX = c * TILE + 4;
          spawnY = (r + 1) * TILE - STAND_H;
          grid[r][c] = '.';
        } else if (ch === 'E') {
          exitBox = { x: c * TILE - 8, y: (r - 1) * TILE, w: TILE + 16, h: TILE * 2, col: c, row: r };
          grid[r][c] = '.';
        } else if (ch === 'K') {
          checkpoints.push({ x: c * TILE + 6, y: (r + 1) * TILE - 44, w: 20, h: 44, spawnX: c * TILE + 4, spawnY: (r + 1) * TILE - STAND_H, activated: false });
          grid[r][c] = '.';
        } else if (ch === '1' || ch === '2' || ch === '3') {
          gems.push({ id: Number(ch) - 1, x: c * TILE + 6, y: r * TILE + 4, w: 20, h: 24, collected: false, bob: Math.random() * 6.28 });
          grid[r][c] = '.';
        } else if (ch === 'D') {
          crumble.set(c + ',' + r, { col: c, row: r, state: 'solid', timer: 0, shake: 0, sinkY: 0 });
        } else if (ch === 'g') {
          enemies.push({
            type: 'sprout', x: c * TILE + 2, y: (r + 1) * TILE - 28, w: 28, h: 28,
            vx: -62, vy: 0, alive: true, facing: -1, anim: Math.random() * 6
          });
          grid[r][c] = '.';
        } else if (ch === 'h') {
          enemies.push({
            type: 'hopper', x: c * TILE + 2, y: (r + 1) * TILE - 28, w: 28, h: 26,
            vx: -54, vy: 0, alive: true, facing: -1, hopTimer: 0.7 + (c % 3) * 0.35, onGround: false, anim: Math.random() * 6
          });
          grid[r][c] = '.';
        } else if (ch === 'b') {
          enemies.push({
            type: 'beetle', x: c * TILE + 1, y: (r + 1) * TILE - 30, w: 30, h: 30,
            vx: -48, vy: 0, alive: true, facing: -1, armored: true, stunTimer: 0, anim: Math.random() * 6
          });
          grid[r][c] = '.';
        } else if (ch === 'v') {
          enemies.push({
            type: 'bat', x: c * TILE + 2, y: r * TILE, baseY: r * TILE, w: 30, h: 22,
            vx: -78, vy: 0, alive: true, facing: -1, anim: Math.random() * 6
          });
          grid[r][c] = '.';
        }
      }
    }

    const hazards = (levelDef.hazards || []).map(h => ({
      ...h,
      baseX: h.x,
      baseY: h.y != null ? h.y : (h.baseY || 448),
      curX: h.x,
      curY: h.y != null ? h.y : (h.baseY || 448),
      w: h.kind === 'saw' ? (h.r || 16) * 2 : 24,
      h: h.kind === 'saw' ? (h.r || 16) * 2 : 24
    }));

    let boss = null;
    if (levelDef.boss) {
      const b = levelDef.boss;
      boss = {
        id: b.id,
        name: b.name,
        maxHp: b.maxHp || 5,
        hp: b.maxHp || 5,
        phase: 1,
        phases: b.phases || 1,
        x: b.spawnCol * TILE,
        y: (b.spawnRow + 1) * TILE - 76,
        w: 68, h: 76,
        vx: 0, vy: 0,
        facing: -1,
        arenaMinX: b.arenaMinCol * TILE,
        arenaMaxX: b.arenaMaxCol * TILE,
        active: false,
        defeated: false,
        state: 'idle', // idle | leap_telegraph | leap | charge_telegraph | charge | attack_telegraph | attack | vulnerable | defeated
        timer: 1.0,
        hurtFlash: 0,
        onGround: true,
        cycleCount: 0
      };
    }

    const player = {
      id: 'p1',
      characterId: o.characterId === 'moss' ? 'moss' : 'astra',
      x: spawnX, y: spawnY,
      w: PLAYER_W, h: STAND_H,
      vx: 0, vy: 0,
      facing: 1,
      onGround: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      jumpsLeft: 2,
      crouching: false,
      hp: MAX_HP,
      maxHp: MAX_HP,
      lives: Number.isFinite(Number(o.lives)) ? Number(o.lives) : INITIAL_LIVES,
      invulnTimer: 0,
      hurtTimer: 0,
      animState: 'idle',
      animTime: 0,
      expression: 'happy',
      doubleJumpSpin: 0,
      scarfHistory: Array.from({ length: 6 }, () => ({ x: spawnX + 12, y: spawnY + 18 }))
    };

    const sim = {
      levelDef,
      grid, rows, cols, worldW, worldH,
      players: [player],
      player, // convenience alias for 1P
      enemies,
      gems,
      crumble,
      bumpMap,
      checkpoints,
      secretZones,
      movingPlatforms,
      exitBox,
      boss,
      hazards,
      bossProjectiles: [],
      bossBeams: [],
      switchState: false,
      switchCooldown: 0,
      windPush: 0,
      spawnX, spawnY,
      score: Number(o.score) || 0,
      coins: Number(o.coins) || 0,
      gemsCollected: [false, false, false],
      timeLeft: levelDef.time || 240,
      elapsed: 0,
      combo: 0,
      completed: false,
      gameOver: false,
      particles: [],
      popups: []
    };

    function spawnBurst(x, y, color, count, sx, sy, shape) {
      for (let i = 0; i < count; i++) {
        sim.particles.push({
          x, y,
          vx: (Math.random() - 0.5) * (sx || 180),
          vy: -Math.random() * (sy || 200) - 30,
          size: 3.5 + Math.random() * 4.5,
          color: color || '#FEF08A',
          shape: shape || 'circle', // circle | leaf | star | ring
          rot: Math.random() * 6.28,
          vrot: (Math.random() - 0.5) * 10,
          life: 0.45 + Math.random() * 0.4,
          max: 0.85,
          gravity: shape === 'ring' ? 0 : (shape === 'leaf' ? 280 : 720)
        });
      }
    }

    function addPopup(x, y, text, color) {
      sim.popups.push({ x, y, text, color: color || '#FEF08A', life: 0.95, max: 0.95 });
    }

    function tileAt(c, r) {
      if (c < 0 || c >= cols) return 'S';
      if (r < 0 || r >= rows) return '.';
      return grid[r][c];
    }

    function isSolid(c, r) {
      const ch = tileAt(c, r);
      if (SOLID_TILES.has(ch)) return true;
      if (ch === 'X') return !sim.switchState;
      if (ch === 'Y') return !!sim.switchState;
      if (ch === 'D') {
        const cr = crumble.get(c + ',' + r);
        return !!(cr && cr.state !== 'broken');
      }
      return false;
    }

    function toggleSwitch(events) {
      if (sim.switchCooldown > 0) return;
      sim.switchState = !sim.switchState;
      sim.switchCooldown = 0.45;
      spawnBurst(player.x + player.w * 0.5, player.y + player.h * 0.5, sim.switchState ? '#38BDF8' : '#F472B6', 10, 180, 180, 'star');
      addPopup(player.x + player.w * 0.5, player.y - 12, sim.switchState ? 'PUENTE B ON' : 'PUENTE A ON', '#67E8F9');
      events.push({ type: 'switch', state: sim.switchState });
    }

    function hitBlock(c, r, events) {
      const ch = tileAt(c, r);
      const cx = (c + 0.5) * TILE;
      const cy = r * TILE;
      if (ch === '?') {
        grid[r][c] = 'U';
        bumpMap.set(c + ',' + r, 0.16);
        sim.coins += 1;
        sim.score += 200;
        spawnBurst(cx, cy, '#FDE047', 6, 150, 220, 'star');
        addPopup(cx, cy - 10, '+200', '#FDE047');
        events.push({ type: 'coin', c, r, block: true });
      } else if (ch === 'H') {
        grid[r][c] = 'U';
        bumpMap.set(c + ',' + r, 0.16);
        if (player.hp < player.maxHp) {
          player.hp += 1;
          addPopup(cx, cy - 12, '+1 VIDA♥', '#4ADE80');
        } else {
          player.lives += 1;
          addPopup(cx, cy - 12, '1-UP!', '#4ADE80');
        }
        spawnBurst(cx, cy, '#FB7185', 8, 170, 230, 'star');
        events.push({ type: 'gem', c, r, block: true, heart: true });
      } else if (ch === 'B') {
        grid[r][c] = '.';
        spawnBurst(cx, cy + 16, '#D97706', 8, 220, 260, 'circle');
        sim.score += 50;
        addPopup(cx, cy, '+50', '#FDBA74');
        events.push({ type: 'break', c, r });
      } else if (ch === 'T') {
        bumpMap.set(c + ',' + r, 0.14);
        toggleSwitch(events);
      } else if (ch === 'U' || ch === 'S') {
        bumpMap.set(c + ',' + r, 0.1);
        events.push({ type: 'block' });
      }
    }

    function hurtPlayer(instantKill, events) {
      if (sim.completed || sim.gameOver) return;
      if (!instantKill && player.invulnTimer > 0) return;
      if (o.coop) {
        if (!instantKill) {
          player.hp = Math.max(1, player.hp - 1);
          player.invulnTimer = 1.65;
          player.hurtTimer = 0.35;
          player.vy = -310;
          player.vx = -player.facing * 180;
          player.expression = 'ouch';
          sim.combo = 0;
          spawnBurst(player.x + player.w * 0.5, player.y + player.h * 0.5, '#FF5C72', 8, 180, 180, 'star');
          events.push({ type: 'hurt' });
          events.push({ type: 'coopHurt', instantKill: false });
        } else {
          player.hp = player.maxHp;
          player.x = sim.spawnX;
          player.y = sim.spawnY;
          player.vx = 0; player.vy = 0;
          player.jumpsLeft = 2;
          player.invulnTimer = 2.0;
          player.hurtTimer = 0;
          events.push({ type: 'coopHurt', instantKill: true });
        }
        return;
      }
      if (!instantKill) {
        player.hp -= 1;
        player.invulnTimer = 1.65;
        player.hurtTimer = 0.35;
        player.vy = -310;
        player.vx = -player.facing * 180;
        player.expression = 'ouch';
        sim.combo = 0;
        spawnBurst(player.x + player.w * 0.5, player.y + player.h * 0.5, '#FF5C72', 8, 180, 180, 'star');
        events.push({ type: 'hurt' });
      }
      if (instantKill || player.hp <= 0) {
        player.lives -= 1;
        events.push({ type: 'lifeLost', lives: player.lives });
        if (player.lives <= 0) {
          player.lives = 0;
          sim.gameOver = true;
          events.push({ type: 'defeat', score: sim.score });
        } else {
          player.hp = player.maxHp;
          player.x = sim.spawnX;
          player.y = sim.spawnY;
          player.vx = 0; player.vy = 0;
          player.jumpsLeft = 2;
          player.invulnTimer = 2.0;
          player.hurtTimer = 0;
        }
      }
    }

    function updateMovingPlatforms(dt) {
      for (const mp of movingPlatforms) {
        const oldX = mp.x, oldY = mp.y;
        const off = Math.sin(sim.elapsed * mp.speed + mp.phase) * mp.range;
        mp.x = mp.axis === 'x' ? mp.baseX + off : mp.baseX;
        mp.y = mp.axis === 'y' ? mp.baseY + off : mp.baseY;
        mp.dx = dt > 0 ? mp.x - oldX : 0;
        mp.dy = dt > 0 ? mp.y - oldY : 0;
      }
    }

    function updateCrumble(dt, events) {
      const isVolcano = levelDef.atmosphere === 'volcano';
      crumble.forEach(cr => {
        if (cr.state === 'shaking') {
          cr.timer -= dt;
          cr.shake = Math.sin(sim.elapsed * 50) * 2.5;
          if (isVolcano) cr.sinkY = Math.min(26, (cr.sinkY || 0) + dt * 44);
          if (cr.timer <= 0) {
            cr.state = 'broken';
            cr.timer = 3.5;
            cr.shake = 0;
            cr.sinkY = 0;
            spawnBurst((cr.col + 0.5) * TILE, (cr.row + 0.5) * TILE, isVolcano ? '#F97316' : '#A8A29E', 7, 150, 160, 'circle');
            events.push({ type: 'break' });
          }
        } else if (cr.state === 'broken') {
          cr.timer -= dt;
          if (cr.timer <= 0) {
            cr.state = 'solid';
            cr.timer = 0;
            cr.sinkY = 0;
          }
        }
      });
    }

    function updateHazards(dt, events) {
      for (const h of hazards) {
        if (h.kind === 'fireball') {
          const period = h.period || 2.6;
          const phase = ((sim.elapsed + (h.phase || 0)) % period) / period;
          const arc = Math.sin(Math.min(1, phase * 1.35) * Math.PI);
          h.curX = h.baseX;
          h.curY = h.baseY - Math.max(0, arc) * (h.peakH || 220);
          h.active = phase < 0.74;
        } else if (h.kind === 'saw') {
          const off = Math.sin(sim.elapsed * (h.speed || 2.2) + (h.phase || 0)) * (h.range || 64);
          h.curX = h.axis === 'x' ? h.baseX + off : h.baseX;
          h.curY = h.axis === 'y' ? h.baseY + off : h.baseY;
          h.active = true;
        }
        if (h.active && !sim.completed && !sim.gameOver) {
          const box = { x: h.curX - h.w * 0.4, y: h.curY - h.h * 0.4, w: h.w * 0.8, h: h.h * 0.8 };
          if (overlap(player, box)) hurtPlayer(false, events);
        }
      }
    }

    function updateBossProjectilesAndBeams(dt, events) {
      for (let i = sim.bossProjectiles.length - 1; i >= 0; i--) {
        const pr = sim.bossProjectiles[i];
        pr.life -= dt;
        if (pr.gravity) pr.vy += pr.gravity * dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        if (pr.life <= 0 || pr.y > worldH + 40) { sim.bossProjectiles.splice(i, 1); continue; }
        if (!sim.completed && !sim.gameOver && overlap(player, pr)) {
          hurtPlayer(false, events);
          sim.bossProjectiles.splice(i, 1);
        }
      }
      for (let i = sim.bossBeams.length - 1; i >= 0; i--) {
        const bm = sim.bossBeams[i];
        bm.timer -= dt;
        if (bm.state === 'telegraph' && bm.timer <= 0) {
          bm.state = 'active';
          bm.timer = 0.5;
          events.push({ type: bm.kind === 'laser' ? 'laser' : 'bossRoar' });
        } else if (bm.state === 'active') {
          const box = { x: bm.x - bm.w * 0.5, y: 0, w: bm.w, h: 13 * TILE };
          if (!sim.completed && !sim.gameOver && overlap(player, box)) hurtPlayer(false, events);
          if (bm.timer <= 0) sim.bossBeams.splice(i, 1);
        }
      }
    }

    function updateBoss(dt, events) {
      if (!boss || boss.defeated) return;
      if (boss.hurtFlash > 0) boss.hurtFlash = Math.max(0, boss.hurtFlash - dt);
      sim.windPush = 0;

      if (!boss.active) {
        if (player.x >= boss.arenaMinX + 48) {
          boss.active = true;
          boss.state = 'idle';
          boss.timer = 1.0;
          events.push({ type: 'bossAwaken' });
          events.push({ type: 'bossRoar' });
          addPopup(boss.x + boss.w * 0.5, boss.y - 24, '¡' + boss.id.toUpperCase() + '!', '#FACC15');
        }
        return;
      }

      boss.facing = (player.x + player.w * 0.5) < (boss.x + boss.w * 0.5) ? -1 : 1;
      boss.timer -= dt;
      const floorY = 13 * TILE - boss.h;

      if (boss.id === 'cristalon') {
        if (boss.state === 'idle') {
          boss.y += (9.2 * TILE - boss.y) * Math.min(1, dt * 4);
          if (boss.timer <= 0) { boss.state = 'attack_telegraph'; boss.timer = 0.65; }
        } else if (boss.state === 'attack_telegraph') {
          if (boss.timer <= 0) {
            boss.state = 'attack'; boss.timer = 0.9;
            [-140, 0, 140].forEach(dx => {
              sim.bossProjectiles.push({
                kind: 'stalactite', x: clamp(player.x + dx, boss.arenaMinX + 20, boss.arenaMaxX - 20),
                y: 64, w: 20, h: 32, vx: 0, vy: 210, gravity: 240, life: 2.5
              });
            });
            boss.vx = boss.facing * 260;
            events.push({ type: 'bossRoar' });
          }
        } else if (boss.state === 'attack') {
          boss.x += boss.vx * dt;
          if (boss.timer <= 0) { boss.vx = 0; boss.state = 'vulnerable'; boss.timer = 2.6; boss.y = floorY; }
        } else if (boss.state === 'vulnerable') {
          boss.y += (floorY - boss.y) * Math.min(1, dt * 8);
          if (boss.timer <= 0) { boss.state = 'idle'; boss.timer = 0.9; }
        }
      } else if (boss.id === 'cefiro') {
        if (boss.state === 'idle') {
          boss.y += (8.6 * TILE - boss.y) * Math.min(1, dt * 4);
          if (boss.timer <= 0) { boss.state = 'attack_telegraph'; boss.timer = 0.6; }
        } else if (boss.state === 'attack_telegraph') {
          if (boss.timer <= 0) {
            boss.state = 'attack'; boss.timer = 1.25;
            if (boss.cycleCount % 2 === 0) {
              sim.bossBeams.push({ kind: 'lightning', x: player.x + 12, w: 34, state: 'telegraph', timer: 0.72 });
              sim.bossBeams.push({ kind: 'lightning', x: clamp(player.x + 160, boss.arenaMinX + 40, boss.arenaMaxX - 40), w: 34, state: 'telegraph', timer: 0.72 });
            } else {
              events.push({ type: 'wind' });
            }
            boss.cycleCount++;
          }
        } else if (boss.state === 'attack') {
          if (boss.cycleCount % 2 === 1) sim.windPush = boss.facing * -140;
          if (boss.timer <= 0) { boss.state = 'vulnerable'; boss.timer = 2.5; }
        } else if (boss.state === 'vulnerable') {
          boss.y += (floorY - boss.y) * Math.min(1, dt * 8);
          if (boss.timer <= 0) { boss.state = 'idle'; boss.timer = 0.9; }
        }
      } else if (boss.id === 'magnus') {
        if (boss.state === 'idle') {
          if (boss.timer <= 0) { boss.state = 'leap_telegraph'; boss.timer = 0.6; }
        } else if (boss.state === 'leap_telegraph') {
          if (boss.timer <= 0) { boss.state = 'leap'; boss.vy = -560; boss.vx = boss.facing * 180; events.push({ type: 'bossRoar' }); }
        } else if (boss.state === 'leap') {
          boss.vy = Math.min(MAX_FALL, boss.vy + 1350 * dt);
          boss.x += boss.vx * dt; boss.y += boss.vy * dt;
          if (boss.y >= floorY) {
            boss.y = floorY; boss.vy = 0; boss.vx = 0;
            sim.bossProjectiles.push({ kind: 'shockwave', x: boss.x, y: 13 * TILE - 22, w: 26, h: 22, vx: -260, vy: 0, life: 2.2 });
            sim.bossProjectiles.push({ kind: 'shockwave', x: boss.x + boss.w - 26, y: 13 * TILE - 22, w: 26, h: 22, vx: 260, vy: 0, life: 2.2 });
            sim.bossProjectiles.push({ kind: 'lavaRock', x: boss.x + 20, y: boss.y, w: 22, h: 22, vx: boss.facing * 170, vy: -380, gravity: 900, life: 2.2 });
            boss.state = 'vulnerable'; boss.timer = 2.4;
            spawnBurst(boss.x + boss.w * 0.5, 13 * TILE, '#F97316', 14, 260, 140, 'star');
          }
        } else if (boss.state === 'vulnerable') {
          if (boss.timer <= 0) { boss.state = 'idle'; boss.timer = 0.9; }
        }
      } else if (boss.id === 'automata') {
        const fast = boss.phase === 2;
        if (boss.state === 'idle') {
          if (boss.timer <= 0) { boss.state = 'attack_telegraph'; boss.timer = fast ? 0.45 : 0.65; }
        } else if (boss.state === 'attack_telegraph') {
          if (boss.timer <= 0) {
            boss.state = 'attack'; boss.timer = fast ? 1.15 : 1.0;
            if (!fast) {
              sim.bossProjectiles.push({ kind: 'orb', x: boss.x + boss.w * 0.5, y: boss.y + 30, w: 22, h: 22, vx: boss.facing * 240, vy: 0, life: 3.0 });
              sim.bossProjectiles.push({ kind: 'orb', x: boss.x + boss.w * 0.5, y: boss.y + 30, w: 22, h: 22, vx: boss.facing * 190, vy: -90, life: 3.0 });
            } else {
              sim.bossBeams.push({ kind: 'laser', x: player.x + 12, w: 30, state: 'telegraph', timer: 0.65 });
              sim.bossProjectiles.push({ kind: 'shockwave', x: boss.x, y: 13 * TILE - 22, w: 26, h: 22, vx: -300, vy: 0, life: 2.2 });
              sim.bossProjectiles.push({ kind: 'shockwave', x: boss.x + boss.w - 26, y: 13 * TILE - 22, w: 26, h: 22, vx: 300, vy: 0, life: 2.2 });
            }
            events.push({ type: fast ? 'laser' : 'bossRoar' });
          }
        } else if (boss.state === 'attack') {
          boss.x += boss.facing * (fast ? 160 : 90) * dt;
          if (boss.timer <= 0) { boss.state = 'vulnerable'; boss.timer = fast ? 2.1 : 2.5; }
        } else if (boss.state === 'vulnerable') {
          boss.y += (floorY - boss.y) * Math.min(1, dt * 8);
          if (boss.timer <= 0) { boss.state = 'idle'; boss.timer = fast ? 0.65 : 0.9; }
        }
      } else {
        /* Default World 1 Boss: ROBLEÓN */
        if (boss.state === 'idle') {
          boss.vx *= 0.85;
          if (boss.timer <= 0) {
            boss.state = boss.cycleCount % 2 === 0 ? 'leap_telegraph' : 'charge_telegraph';
            boss.timer = 0.65;
          }
        } else if (boss.state === 'leap_telegraph') {
          boss.vx = 0;
          if (boss.timer <= 0) {
            boss.state = 'leap'; boss.vy = -560; boss.vx = boss.facing * 220; boss.onGround = false;
            events.push({ type: 'bossRoar' });
          }
        } else if (boss.state === 'leap') {
          boss.vy = Math.min(MAX_FALL, boss.vy + 1380 * dt);
          boss.x += boss.vx * dt; boss.y += boss.vy * dt;
          if (boss.y >= floorY) {
            boss.y = floorY; boss.vy = 0; boss.vx = 0; boss.onGround = true; boss.cycleCount += 1;
            boss.state = 'vulnerable'; boss.timer = 2.4;
            spawnBurst(boss.x + boss.w * 0.5, floorY + boss.h, '#A3E635', 12, 260, 120, 'leaf');
            events.push({ type: 'land' });
          }
        } else if (boss.state === 'charge_telegraph') {
          boss.vx = 0;
          if (boss.timer <= 0) { boss.state = 'charge'; boss.vx = boss.facing * 320; boss.timer = 0.95; events.push({ type: 'bossRoar' }); }
        } else if (boss.state === 'charge') {
          boss.x += boss.vx * dt;
          if (Math.random() < 0.4) spawnBurst(boss.x + boss.w * 0.5, boss.y + boss.h - 4, '#D6D3D1', 1, 60, 60, 'circle');
          if (boss.x <= boss.arenaMinX) { boss.x = boss.arenaMinX; boss.vx = 0; boss.timer = 0; }
          if (boss.x + boss.w >= boss.arenaMaxX) { boss.x = boss.arenaMaxX - boss.w; boss.vx = 0; boss.timer = 0; }
          if (boss.timer <= 0) { boss.vx = 0; boss.cycleCount += 1; boss.state = 'vulnerable'; boss.timer = 2.5; }
        } else if (boss.state === 'vulnerable') {
          boss.vx = 0;
          if (boss.timer <= 0) { boss.state = 'idle'; boss.timer = 0.9; }
        }
      }

      boss.x = clamp(boss.x, boss.arenaMinX, boss.arenaMaxX - boss.w);

      /* Player vs Boss interaction */
      if (!sim.completed && !sim.gameOver && overlap(player, boss)) {
        const playerBottom = player.y + player.h;
        const canStomp = (boss.state === 'vulnerable' || boss.state === 'idle') && player.vy > 0 && playerBottom <= boss.y + boss.h * 0.52;
        if (canStomp) {
          boss.hp -= 1;
          boss.hurtFlash = 0.4;
          player.vy = -510;
          player.jumpsLeft = 2;
          player.invulnTimer = Math.max(player.invulnTimer, 0.9);
          spawnBurst(boss.x + boss.w * 0.5, boss.y + 12, '#FACC15', 14, 260, 280, 'star');
          if (boss.hp <= 0) {
            boss.hp = 0; boss.defeated = true; boss.state = 'defeated';
            sim.bossProjectiles.length = 0; sim.bossBeams.length = 0; sim.windPush = 0;
            sim.score += boss.id === 'automata' ? 6000 : 3000;
            addPopup(boss.x + boss.w * 0.5, boss.y, '¡JEFE DERROTADO!', '#4ADE80');
            spawnBurst(boss.x + boss.w * 0.5, boss.y + boss.h * 0.5, '#BEF264', 24, 340, 320, 'leaf');
            events.push({ type: 'bossDefeated', bossId: boss.id, hp: 0, maxHp: boss.maxHp, phase: boss.phase });
          } else {
            if (boss.id === 'automata' && boss.phase === 1 && boss.hp <= Math.ceil(boss.maxHp * 0.5)) {
              boss.phase = 2;
              addPopup(boss.x + boss.w * 0.5, boss.y - 26, '¡FASE 2: SOBRECARGA!', '#FF5C72');
              events.push({ type: 'phaseShift', hp: boss.hp, maxHp: boss.maxHp, phase: boss.phase });
            } else {
              addPopup(boss.x + boss.w * 0.5, boss.y - 10, '-1 HP', '#FDE047');
              events.push({ type: 'bossHit', hp: boss.hp, maxHp: boss.maxHp, phase: boss.phase });
            }
            boss.state = 'idle'; boss.timer = 0.75;
            sim.score += 400;
          }
        } else {
          hurtPlayer(false, events);
        }
      }
    }

    function step(dt, rawInput) {
      const events = [];
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      if (safeDt === 0 || sim.completed || sim.gameOver) return events;

      const inp = rawInput || {};
      sim.elapsed += safeDt;
      sim.timeLeft = Math.max(0, sim.timeLeft - safeDt);
      if (sim.timeLeft <= 0) {
        hurtPlayer(true, events);
        return events;
      }

      if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - safeDt);
      if (player.hurtTimer > 0) player.hurtTimer = Math.max(0, player.hurtTimer - safeDt);
      if (player.doubleJumpSpin > 0) player.doubleJumpSpin = Math.max(0, player.doubleJumpSpin - safeDt * 3.5);
      if (sim.switchCooldown > 0) sim.switchCooldown = Math.max(0, sim.switchCooldown - safeDt);

      updateMovingPlatforms(safeDt);
      updateCrumble(safeDt, events);
      updateHazards(safeDt, events);
      updateBossProjectilesAndBeams(safeDt, events);

      /* Carry player if standing on a moving platform */
      if (player.onGround && player.ridingId) {
        const mp = movingPlatforms.find(m => m.id === player.ridingId);
        if (mp) { player.x += mp.dx; player.y += mp.dy; }
      }
      player.ridingId = null;

      /* Crouch (keeps feet anchored, refuses to stand if ceiling blocks) */
      const wantCrouch = !!(inp.down && player.onGround);
      if (wantCrouch && !player.crouching) {
        player.crouching = true;
        player.y += (STAND_H - CROUCH_H);
        player.h = CROUCH_H;
      } else if (!wantCrouch && player.crouching) {
        const lC = Math.floor((player.x + 2) / TILE);
        const rC = Math.floor((player.x + player.w - 2) / TILE);
        const headR = Math.floor((player.y - (STAND_H - CROUCH_H) + 2) / TILE);
        if (!isSolid(lC, headR) && !isSolid(rC, headR)) {
          player.crouching = false;
          player.y -= (STAND_H - CROUCH_H);
          player.h = STAND_H;
        }
      }

      /* Horizontal input */
      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      const maxSpd = player.crouching ? WALK_MAX * 0.42 : (inp.run ? RUN_MAX : WALK_MAX);
      if (dir !== 0) {
        const acc = (player.onGround ? ACCEL_GROUND : ACCEL_AIR) * safeDt;
        player.vx = clamp(player.vx + dir * acc, -maxSpd, maxSpd);
        player.facing = dir;
        if (player.onGround && Math.random() < 0.28) {
          spawnBurst(player.x + player.w * 0.5, player.y + player.h, '#D6D3D1', 1, 50, 35, 'circle');
        }
      } else {
        const fric = (player.onGround ? FRICTION_GROUND : FRICTION_AIR) * safeDt;
        if (Math.abs(player.vx) <= fric) player.vx = 0;
        else player.vx -= Math.sign(player.vx) * fric;
      }

      /* Coyote time & Jump buffer + Double Jump */
      if (player.onGround) {
        player.coyoteTimer = COYOTE_MAX;
        player.jumpsLeft = 2;
        sim.combo = 0;
      } else {
        player.coyoteTimer = Math.max(0, player.coyoteTimer - safeDt);
      }

      if (inp.jumpPressed) player.jumpBufferTimer = JUMP_BUFFER_MAX;
      else player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - safeDt);

      if (player.jumpBufferTimer > 0) {
        if (player.coyoteTimer > 0) {
          player.vy = JUMP_VEL;
          player.onGround = false;
          player.coyoteTimer = 0;
          player.jumpBufferTimer = 0;
          player.jumpsLeft = 1;
          spawnBurst(player.x + player.w * 0.5, player.y + player.h, '#E2E8F0', 5, 110, 60, 'circle');
          events.push({ type: 'jump' });
        } else if (player.jumpsLeft > 0) {
          player.vy = DOUBLE_JUMP_VEL;
          player.jumpBufferTimer = 0;
          player.jumpsLeft -= 1;
          player.doubleJumpSpin = 1.0;
          spawnBurst(player.x + player.w * 0.5, player.y + player.h, '#67E8F9', 7, 140, 80, 'star');
          sim.particles.push({
            x: player.x + player.w * 0.5, y: player.y + player.h,
            vx: 0, vy: 0, size: 12, color: '#A5F3FC', shape: 'ring',
            rot: 0, vrot: 0, life: 0.28, max: 0.28, gravity: 0
          });
          events.push({ type: 'doubleJump' });
        }
      }

      const grav = (player.vy < 0 && inp.jumpHeld) ? GRAVITY_HOLD : GRAVITY;
      player.vy = Math.min(MAX_FALL, player.vy + grav * safeDt);

      /* Horizontal move & collision (+ wind push + conveyor belts) */
      const minArenaX = (boss && boss.active && !boss.defeated) ? boss.arenaMinX : 0;
      const maxArenaX = (boss && boss.active && !boss.defeated) ? boss.arenaMaxX : worldW;
      const beltDir = player.conveyor || 0;
      player.conveyor = 0;
      player.x = clamp(player.x + (player.vx + sim.windPush + beltDir * 120) * safeDt, minArenaX, maxArenaX - player.w);

      const topR = Math.floor((player.y + 2) / TILE);
      const botR = Math.floor((player.y + player.h - 2) / TILE);
      if (player.vx > 0) {
        const rC = Math.floor((player.x + player.w) / TILE);
        for (let r = topR; r <= botR; r++) {
          if (isSolid(rC, r)) { player.x = rC * TILE - player.w; player.vx = 0; break; }
        }
      } else if (player.vx < 0) {
        const lC = Math.floor(player.x / TILE);
        for (let r = topR; r <= botR; r++) {
          if (isSolid(lC, r)) { player.x = (lC + 1) * TILE; player.vx = 0; break; }
        }
      }

      /* Vertical move & collision */
      const wasOnGround = player.onGround;
      const prevBottom = player.y + player.h;
      player.onGround = false;
      player.y += player.vy * safeDt;

      const lC = Math.floor((player.x + 2) / TILE);
      const rC = Math.floor((player.x + player.w - 2) / TILE);
      if (player.vy >= 0) {
        const bR = Math.floor((player.y + player.h) / TILE);
        for (let c = lC; c <= rC; c++) {
          const ch = tileAt(c, bR);
          if (ch === '^' && prevBottom <= bR * TILE + 12) {
            player.y = bR * TILE - player.h;
            player.vy = SPRING_VEL;
            player.jumpsLeft = 2;
            player.onGround = false;
            spawnBurst((c + 0.5) * TILE, bR * TILE, '#FACC15', 8, 160, 220, 'star');
            events.push({ type: 'spring' });
            break;
          }
          if (isSolid(c, bR)) {
            player.y = bR * TILE - player.h;
            player.vy = 0;
            player.onGround = true;
            if (!wasOnGround) {
              spawnBurst(player.x + player.w * 0.5, player.y + player.h, '#D6D3D1', 4, 90, 50, 'circle');
              events.push({ type: 'land' });
            }
            if (ch === 'D') {
              const cr = crumble.get(c + ',' + bR);
              if (cr && cr.state === 'solid') { cr.state = 'shaking'; cr.timer = 0.55; }
            }
            if (ch === '<') player.conveyor = -1;
            else if (ch === '>') player.conveyor = 1;
            if (ch === 'T') toggleSwitch(events);
            break;
          }
        }
        /* Landing on moving platforms */
        if (!player.onGround) {
          for (const mp of movingPlatforms) {
            if (player.x + player.w > mp.x + 2 && player.x < mp.x + mp.w - 2) {
              if (prevBottom <= mp.y + 10 && player.y + player.h >= mp.y - 2) {
                player.y = mp.y - player.h;
                player.vy = 0;
                player.onGround = true;
                player.ridingId = mp.id;
                if (!wasOnGround) events.push({ type: 'land' });
                break;
              }
            }
          }
        }
      } else {
        const tR = Math.floor(player.y / TILE);
        for (let c = lC; c <= rC; c++) {
          if (isSolid(c, tR)) {
            player.y = (tR + 1) * TILE;
            player.vy = 0;
            hitBlock(c, tR, events);
            break;
          }
        }
      }

      /* Coins, upward wind (W), lethal lava (L) & floating pickups */
      const c0 = Math.floor(player.x / TILE), c1 = Math.floor((player.x + player.w) / TILE);
      const r0 = Math.floor(player.y / TILE), r1 = Math.floor((player.y + player.h) / TILE);
      let inWind = false;
      let hitLava = false;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
          const cell = grid[r][c];
          if (cell === 'C') {
            grid[r][c] = '.';
            sim.coins += 1;
            sim.score += 50;
            spawnBurst((c + 0.5) * TILE, (r + 0.5) * TILE, '#FDE047', 4, 120, 120, 'star');
            events.push({ type: 'coin', c, r });
          } else if (cell === 'W') {
            inWind = true;
          } else if (cell === 'L' && !hitLava) {
            hitLava = true;
            spawnBurst(player.x + player.w * 0.5, player.y + player.h, '#F97316', 12, 200, 220, 'star');
            events.push({ type: 'lava' });
            hurtPlayer(true, events);
          }
        }
      }
      if (hitLava) return events;
      if (inWind) {
        player.vy = Math.max(-390, player.vy - 2450 * safeDt);
        player.jumpsLeft = 2;
        if (Math.random() < 0.25) {
          spawnBurst(player.x + player.w * 0.5, player.y + player.h, '#BAE6FD', 1, 40, 120, 'circle');
        }
      }

      /* 3 Collectible gems */
      for (const gm of gems) {
        gm.bob += safeDt * 3.5;
        if (!gm.collected && overlap(player, gm)) {
          gm.collected = true;
          sim.gemsCollected[gm.id] = true;
          sim.score += 500;
          spawnBurst(gm.x + gm.w * 0.5, gm.y + gm.h * 0.5, '#67E8F9', 12, 220, 220, 'star');
          addPopup(gm.x + gm.w * 0.5, gm.y - 6, 'GEMA ' + (gm.id + 1) + '/3 +500', '#67E8F9');
          events.push({ type: 'gem', gemId: gm.id });
        }
      }

      /* Secret zones */
      for (const z of secretZones) {
        if (!z.discovered && overlap(player, z)) {
          z.discovered = true;
          sim.score += 250;
          spawnBurst(player.x + player.w * 0.5, player.y + player.h * 0.5, '#BEF264', 12, 200, 180, 'leaf');
          addPopup(player.x + player.w * 0.5, player.y - 16, '¡ZONA SECRETA +250!', '#BEF264');
          events.push({ type: 'secret', id: z.id });
        }
        if (z.discovered && z.fade > 0.14) z.fade = Math.max(0.14, z.fade - safeDt * 2.5);
      }

      /* Checkpoints */
      for (const cp of checkpoints) {
        if (!cp.activated && overlap(player, cp)) {
          cp.activated = true;
          sim.spawnX = cp.spawnX;
          sim.spawnY = cp.spawnY;
          spawnBurst(cp.x + cp.w * 0.5, cp.y + 10, '#FDE047', 12, 180, 200, 'star');
          addPopup(cp.x + cp.w * 0.5, cp.y - 10, 'CHECKPOINT', '#38BDF8');
          events.push({ type: 'checkpoint', spawnX: cp.spawnX, spawnY: cp.spawnY });
        }
      }

      /* Enemies update */
      for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
        const e = enemies[eIdx];
        if (!e.alive) continue;
        e.anim += safeDt * 7;
        if (e.type === 'beetle' && e.stunTimer > 0) {
          e.stunTimer = Math.max(0, e.stunTimer - safeDt);
          if (e.stunTimer <= 0) e.armored = true;
        }
        if (e.type === 'hopper' && e.onGround) {
          e.hopTimer -= safeDt;
          if (e.hopTimer <= 0) {
            e.vy = -340;
            e.onGround = false;
            e.hopTimer = 1.25;
          }
        }
        if (e.type === 'bat') {
          e.x += e.vx * safeDt;
          const mR = Math.floor((e.y + e.h * 0.5) / TILE);
          if (e.vx > 0 && isSolid(Math.floor((e.x + e.w) / TILE), mR)) { e.x = Math.floor((e.x + e.w) / TILE) * TILE - e.w; e.vx = -Math.abs(e.vx); }
          else if (e.vx < 0 && isSolid(Math.floor(e.x / TILE), mR)) { e.x = (Math.floor(e.x / TILE) + 1) * TILE; e.vx = Math.abs(e.vx); }
          e.facing = e.vx >= 0 ? 1 : -1;
          e.y = e.baseY + Math.sin(e.anim * 0.65) * 32;
        } else {
          e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * safeDt);
          const speedMult = (e.type === 'beetle' && !e.armored) ? 0 : 1;
          e.x += e.vx * speedMult * safeDt;
          const mR = Math.floor((e.y + e.h * 0.5) / TILE);
          if (e.vx > 0 && isSolid(Math.floor((e.x + e.w) / TILE), mR)) { e.x = Math.floor((e.x + e.w) / TILE) * TILE - e.w; e.vx = -Math.abs(e.vx); }
          else if (e.vx < 0 && isSolid(Math.floor(e.x / TILE), mR)) { e.x = (Math.floor(e.x / TILE) + 1) * TILE; e.vx = Math.abs(e.vx); }
          e.facing = e.vx >= 0 ? 1 : -1;

          e.y += e.vy * safeDt;
          const bR = Math.floor((e.y + e.h) / TILE);
          if (e.vy >= 0 && (isSolid(Math.floor((e.x + 4) / TILE), bR) || isSolid(Math.floor((e.x + e.w - 4) / TILE), bR))) {
            e.y = bR * TILE - e.h;
            e.vy = 0;
            e.onGround = true;
            const aheadC = e.vx > 0 ? Math.floor((e.x + e.w + 2) / TILE) : Math.floor((e.x - 2) / TILE);
            if (!isSolid(aheadC, bR)) e.vx = -e.vx;
          }
        }
        if (e.y > worldH + 64) { e.alive = false; continue; }

        if (overlap(player, e)) {
          const isStomp = player.vy > 0 && (player.y + player.h) <= (e.y + e.h * 0.62);
          if (isStomp) {
            player.vy = inp.jumpHeld ? -470 : -360;
            player.jumpsLeft = 2;
            sim.combo += 1;
            if (e.type === 'beetle' && e.armored) {
              e.armored = false;
              e.stunTimer = 3.2;
              sim.score += 100;
              spawnBurst(e.x + e.w * 0.5, e.y + 8, '#CBD5E1', 8, 200, 180, 'star');
              addPopup(e.x + e.w * 0.5, e.y - 6, 'CORAZA ROTA', '#CBD5E1');
              events.push({ type: 'armorClank' });
            } else {
              e.alive = false;
              const pts = (e.type === 'beetle' ? 350 : (e.type === 'hopper' ? 250 : 150)) * Math.min(3, sim.combo);
              sim.score += pts;
              spawnBurst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#86EFAC', 10, 220, 200, 'leaf');
              spawnBurst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#FEF08A', 5, 160, 180, 'star');
              addPopup(e.x + e.w * 0.5, e.y - 6, '+' + pts, '#FEF08A');
              events.push({ type: 'stomp', enemyIndex: eIdx });
            }
          } else {
            hurtPlayer(false, events);
          }
        }
      }

      /* Boss update */
      updateBoss(safeDt, events);

      /* Pit death */
      if (player.y > worldH + 40) hurtPlayer(true, events);

      /* Exit portal */
      const bossClear = !boss || boss.defeated;
      if (exitBox && bossClear && overlap(player, exitBox)) {
        if (o.coop) {
          events.push({ type: 'coopExit' });
        } else {
          sim.completed = true;
          const timeBonus = Math.floor(sim.timeLeft) * 8;
          const gemCount = sim.gemsCollected.filter(Boolean).length;
          sim.score += timeBonus + gemCount * 200;
          player.animState = 'victory';
          player.expression = 'win';
          addPopup(player.x + player.w * 0.5, player.y - 18, '¡NIVEL COMPLETADO!', '#4ADE80');
          events.push({ type: 'levelComplete', levelId: levelDef.id, score: sim.score, gems: sim.gemsCollected.slice() });
        }
      }

      /* Animation & Expression state */
      if (!sim.completed) {
        if (player.hurtTimer > 0) { player.animState = 'hurt'; player.expression = 'ouch'; }
        else if (player.crouching) { player.animState = 'crouch'; player.expression = 'focused'; }
        else if (!player.onGround) {
          if (player.doubleJumpSpin > 0.15) { player.animState = 'doubleJump'; player.expression = 'excited'; }
          else if (player.vy < 0) { player.animState = 'jump'; player.expression = 'excited'; }
          else { player.animState = 'fall'; player.expression = 'surprised'; }
        } else if (Math.abs(player.vx) > WALK_MAX * 0.92) {
          player.animState = 'run'; player.expression = 'focused';
        } else if (Math.abs(player.vx) > 12) {
          player.animState = 'walk'; player.expression = 'happy';
        } else {
          player.animState = 'idle'; player.expression = 'happy';
        }
      }
      player.animTime += safeDt * (player.animState === 'run' ? 14 : (player.animState === 'walk' ? 9 : 4));

      /* Flowing scarf / sprout trail history */
      const anchorX = player.x + player.w * 0.5 - player.facing * 4;
      const anchorY = player.y + (player.crouching ? 10 : 16);
      player.scarfHistory[0] = { x: anchorX, y: anchorY };
      for (let i = 1; i < player.scarfHistory.length; i++) {
        const prev = player.scarfHistory[i - 1];
        const cur = player.scarfHistory[i];
        cur.x += (prev.x - player.facing * 5 - cur.x) * Math.min(1, safeDt * 18);
        cur.y += (prev.y + Math.sin(sim.elapsed * 9 + i) * 1.4 - cur.y) * Math.min(1, safeDt * 16);
      }

      /* Bump tiles & particles & popups */
      bumpMap.forEach((t, k) => { if (t - safeDt <= 0) bumpMap.delete(k); else bumpMap.set(k, t - safeDt); });
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const pt = sim.particles[i];
        pt.life -= safeDt;
        if (pt.life <= 0) { sim.particles.splice(i, 1); continue; }
        if (pt.shape === 'ring') { pt.size += safeDt * 75; continue; }
        pt.vy += pt.gravity * safeDt;
        pt.x += pt.vx * safeDt;
        pt.y += pt.vy * safeDt;
        pt.rot += pt.vrot * safeDt;
      }
      for (let i = sim.popups.length - 1; i >= 0; i--) {
        const pop = sim.popups[i];
        pop.life -= safeDt;
        pop.y -= 36 * safeDt;
        if (pop.life <= 0) sim.popups.splice(i, 1);
      }

      return events;
    }

    function applyCoopShared(shared) {
      if (!shared || typeof shared !== 'object') return;
      if (Array.isArray(shared.collectedCoins)) {
        for (const k of shared.collectedCoins) {
          const [cs, rs] = String(k).split(',');
          const c = Number(cs), r = Number(rs);
          if (r >= 0 && r < rows && c >= 0 && c < cols && grid[r][c] === 'C') grid[r][c] = '.';
        }
      }
      if (Array.isArray(shared.usedBlocks)) {
        for (const k of shared.usedBlocks) {
          const [cs, rs] = String(k).split(',');
          const c = Number(cs), r = Number(rs);
          if (r >= 0 && r < rows && c >= 0 && c < cols && (grid[r][c] === '?' || grid[r][c] === 'H')) grid[r][c] = 'U';
        }
      }
      if (Array.isArray(shared.brokenBlocks)) {
        for (const k of shared.brokenBlocks) {
          const [cs, rs] = String(k).split(',');
          const c = Number(cs), r = Number(rs);
          if (r >= 0 && r < rows && c >= 0 && c < cols && grid[r][c] === 'B') grid[r][c] = '.';
        }
      }
      if (Array.isArray(shared.gems)) {
        for (let i = 0; i < 3; i++) {
          if (shared.gems[i]) {
            sim.gemsCollected[i] = true;
            const gm = gems.find(g => g.id === i);
            if (gm) gm.collected = true;
          }
        }
      }
      if (typeof shared.switchState === 'boolean') sim.switchState = shared.switchState;
      if (shared.checkpoint && Number.isFinite(shared.checkpoint.x) && Number.isFinite(shared.checkpoint.y)) {
        sim.spawnX = shared.checkpoint.x;
        sim.spawnY = shared.checkpoint.y;
        for (const cp of checkpoints) {
          if (Math.abs(cp.spawnX - sim.spawnX) < 12 && Math.abs(cp.spawnY - sim.spawnY) < 12) cp.activated = true;
        }
      }
      if (Array.isArray(shared.secretZones)) {
        for (const id of shared.secretZones) {
          const z = secretZones.find(s => s.id === id);
          if (z) { z.discovered = true; z.fade = 0.14; }
        }
      }
      if (Array.isArray(shared.defeatedEnemies)) {
        for (const idx of shared.defeatedEnemies) {
          if (enemies[idx]) enemies[idx].alive = false;
        }
      }
      if (boss && shared.bossMaxHp > 0) {
        if (typeof shared.bossHp === 'number') boss.hp = Math.min(boss.hp, shared.bossHp);
        if (typeof shared.bossPhase === 'number' && shared.bossPhase > boss.phase) boss.phase = shared.bossPhase;
        if (shared.bossDefeated) {
          boss.hp = 0;
          boss.defeated = true;
          boss.state = 'defeated';
          sim.bossProjectiles.length = 0;
          sim.bossBeams.length = 0;
          sim.windPush = 0;
        }
      }
    }

    sim.spawnBurst = spawnBurst;
    sim.addPopup = addPopup;
    return { sim, step, isSolid, tileAt, applyCoopShared };
  }

  LQ.PROGRESS_KEY = PROGRESS_KEY;
  LQ.loadProgress = loadProgress;
  LQ.saveProgress = saveProgress;
  LQ.createLuminaSim = createLuminaSim;
})();

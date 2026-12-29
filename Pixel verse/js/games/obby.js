/* PIXELVERSE — minigame: obby (OBBY: TORRE DEL CAOS — 3D Three.js, loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});

  const BEST_TIME_KEY = 'pixelverse_obby_best_time_v1';

  /* Physics constants — calibrated for comfortable jumps across every step */
  const GRAVITY = -32;
  const JUMP_VEL = 13.2;         /* apex ≈ 2.72 u, flat air time ≈ 0.825 s */
  const WALK_SPEED = 8.2;        /* max flat jump distance ≈ 6.76 u */
  const SPRINT_SPEED = 10.8;     /* max sprint jump distance ≈ 8.91 u */
  const ACCEL_GROUND = 46;
  const ACCEL_AIR = 24;
  const FRICTION_GROUND = 28;
  const FRICTION_AIR = 3.5;
  const COYOTE_TIME = 0.15;
  const JUMP_BUFFER = 0.16;
  const STEP_TOLERANCE = 0.28;
  const PLAYER_RADIUS = 0.42;
  const PLAYER_HEIGHT = 1.65;
  const INITIAL_LIVES = 5;
  const HIT_COOLDOWN = 0.55;
  const CAM_ROT_SPEED = 2.1;
  const WIN_DELAY = 0.85;

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function yawToward(sx, sz, tx, tz) {
    return Math.atan2(-(tx - sx), -(tz - sz));
  }

  function fmtTime(sec) {
    const s = Math.max(0, sec || 0);
    const m = Math.floor(s / 60);
    const rem = s - m * 60;
    const whole = Math.floor(rem);
    const tenths = Math.floor((rem - whole) * 10);
    return String(m).padStart(2, '0') + ':' + String(whole).padStart(2, '0') + '.' + tenths;
  }

  function loadBestTime() {
    try {
      const raw = window.localStorage && window.localStorage.getItem(BEST_TIME_KEY);
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch (_) {
      return null;
    }
  }

  function saveBestTime(t) {
    try {
      if (!window.localStorage || !Number.isFinite(t) || t <= 0) return null;
      const prev = loadBestTime();
      if (prev == null || t < prev) {
        window.localStorage.setItem(BEST_TIME_KEY, String(Math.round(t * 100) / 100));
        return Math.round(t * 100) / 100;
      }
      return prev;
    } catch (_) {
      return null;
    }
  }

  /* Course definition: vertical spiral tower around (0, y, 0), y: 0 → 42.6 */
  function buildCourse() {
    const platforms = [
      /* Zone 1 — Plaza Neón (0 → 6.8) */
      { id: 'start', x: 0, y: 0, z: 0, w: 6.5, h: 1.0, d: 6.5, color: 0x00e5ff, kind: 'start' },
      { id: 'p1', x: 0, y: 1.0, z: -6.8, w: 4.2, h: 0.9, d: 4.2, color: 0x38bdf8 },
      { id: 'p2', x: 5.2, y: 2.0, z: -9.8, w: 4.2, h: 0.9, d: 4.2, color: 0xa78bfa },
      { id: 'p3', x: 9.8, y: 3.0, z: -6.8, w: 4.5, h: 0.9, d: 7.5, color: 0xf472b6 },
      { id: 'p4', x: 9.8, y: 4.3, z: 0.2, w: 4.0, h: 0.9, d: 4.0, color: 0xfbbf24 },
      { id: 'p5', x: 7.6, y: 5.6, z: 6.2, w: 3.8, h: 0.9, d: 3.8, color: 0x4ade80 },
      { id: 'cp1', x: 2.0, y: 6.8, z: 9.2, w: 5.5, h: 1.0, d: 5.5, color: 0x34d399, kind: 'checkpoint', cpIndex: 1 },

      /* Zone 2 — Puente Deslizante (6.8 → 15.0) */
      { id: 'mov1', x: -3.8, y: 8.0, z: 9.2, w: 3.8, h: 0.85, d: 3.4, color: 0x22d3ee, kind: 'moving', moveAxis: 'x', moveAmp: 2.0, moveSpeed: 1.25, phase: 0 },
      { id: 'p6', x: -8.5, y: 9.3, z: 6.4, w: 4.2, h: 0.9, d: 4.2, color: 0xc084fc },
      { id: 'p7', x: -9.5, y: 10.6, z: -0.5, w: 5.6, h: 0.9, d: 6.2, color: 0xfb7185 },
      { id: 'mov2', x: -9.0, y: 12.1, z: -6.8, w: 3.6, h: 0.85, d: 3.8, color: 0x22d3ee, kind: 'moving', moveAxis: 'z', moveAmp: 1.9, moveSpeed: 1.35, phase: 1.1 },
      { id: 'p8', x: -4.8, y: 13.6, z: -10.2, w: 3.8, h: 0.9, d: 3.8, color: 0xfacc15 },
      { id: 'cp2', x: 1.5, y: 15.0, z: -10.2, w: 5.6, h: 1.0, d: 5.6, color: 0x34d399, kind: 'checkpoint', cpIndex: 2 },

      /* Zone 3 — Vigas del Caos (15.0 → 23.2) */
      { id: 'p9', x: 8.6, y: 16.0, z: -7.8, w: 7.2, h: 0.9, d: 7.2, color: 0x818cf8 },
      { id: 'p10', x: 10.2, y: 17.5, z: 0.2, w: 4.4, h: 0.9, d: 7.6, color: 0xf472b6 },
      { id: 'p11', x: 8.8, y: 19.0, z: 6.8, w: 3.8, h: 0.9, d: 3.8, color: 0x2dd4bf },
      { id: 'p12', x: 4.6, y: 20.4, z: 9.8, w: 3.6, h: 0.9, d: 3.6, color: 0xfbbf24 },
      { id: 'p13', x: -0.8, y: 21.8, z: 9.8, w: 5.2, h: 0.9, d: 4.2, color: 0xfb923c },
      { id: 'cp3', x: -7.2, y: 23.2, z: 7.6, w: 5.6, h: 1.0, d: 5.6, color: 0x34d399, kind: 'checkpoint', cpIndex: 3 },

      /* Zone 4 — Espiral de Magma (23.2 → 33.2) */
      { id: 'mov3', x: -10.2, y: 25.4, z: 1.8, w: 4.0, h: 0.9, d: 4.0, color: 0x06b6d4, kind: 'moving', moveAxis: 'y', moveAmp: 2.1, moveSpeed: 1.1, phase: 0 },
      { id: 'p14', x: -9.4, y: 27.6, z: -4.6, w: 4.0, h: 0.9, d: 4.0, color: 0xe879f9 },
      { id: 'p_lava4', x: -5.6, y: 28.9, z: -9.2, w: 6.4, h: 0.9, d: 4.4, color: 0xf59e0b },
      { id: 'p15', x: 1.8, y: 30.2, z: -9.2, w: 7.4, h: 0.9, d: 7.4, color: 0xa78bfa },
      { id: 'p16', x: 8.2, y: 31.8, z: -5.8, w: 3.8, h: 0.9, d: 3.8, color: 0x38bdf8 },
      { id: 'cp4', x: 9.4, y: 33.2, z: 0.8, w: 5.6, h: 1.0, d: 5.6, color: 0x34d399, kind: 'checkpoint', cpIndex: 4 },

      /* Zone 5 — Cima Real (33.2 → 42.0) */
      { id: 'mov4', x: 7.2, y: 34.6, z: 6.8, w: 3.6, h: 0.85, d: 3.6, color: 0x22d3ee, kind: 'moving', moveAxis: 'x', moveAmp: 1.9, moveSpeed: 1.65, phase: 0.4 },
      { id: 'p17', x: 1.4, y: 36.0, z: 9.2, w: 6.4, h: 0.9, d: 4.6, color: 0xf43f5e },
      { id: 'p18', x: -4.8, y: 37.5, z: 6.8, w: 3.6, h: 0.9, d: 3.6, color: 0x4ade80 },
      { id: 'p19', x: -6.8, y: 39.0, z: 0.6, w: 6.2, h: 0.9, d: 6.2, color: 0x8b5cf6 },
      { id: 'p20', x: -3.2, y: 40.6, z: -4.4, w: 3.8, h: 0.9, d: 3.8, color: 0xf472b6 },
      { id: 'goal', x: 0, y: 42.0, z: 0, w: 6.8, h: 1.2, d: 6.8, color: 0xfacc15, kind: 'goal' }
    ];

    const lavaZones = [
      { id: 'lava1', x: 9.8, y: 3.55, z: -6.8, w: 4.6, h: 0.25, d: 1.4 },
      { id: 'lava2', x: -9.5, y: 11.15, z: -0.5, w: 2.4, h: 0.25, d: 2.4 },
      { id: 'lava3', x: -0.8, y: 22.35, z: 9.8, w: 1.2, h: 0.25, d: 4.3 },
      { id: 'lava4_a', x: -6.8, y: 29.45, z: -9.2, w: 1.0, h: 0.25, d: 4.5 },
      { id: 'lava4_b', x: -4.4, y: 29.45, z: -9.2, w: 1.0, h: 0.25, d: 4.5 }
    ];

    const beams = [
      { id: 'beam1', x: 8.6, y: 17.0, z: -7.8, len: 6.8, h: 0.55, w: 0.55, speed: 1.35, phase: 0, angle: 0 },
      { id: 'beam2', x: 1.8, y: 31.2, z: -9.2, len: 6.8, h: 0.55, w: 0.55, speed: -1.55, phase: 0, angle: 0 },
      { id: 'beam3', x: 1.8, y: 31.2, z: -9.2, len: 6.8, h: 0.55, w: 0.55, speed: -1.55, phase: Math.PI / 2, angle: Math.PI / 2 },
      { id: 'beam4', x: -6.8, y: 40.0, z: 0.6, len: 5.8, h: 0.55, w: 0.55, speed: 1.9, phase: 0, angle: 0 }
    ];

    const pushers = [
      { id: 'pusher1', x: 10.2, y: 18.65, z: 0.2, w: 1.6, h: 1.3, d: 1.6, axis: 'x', amp: 1.7, speed: 2.2, phase: 0 },
      { id: 'pusher2', x: 1.4, y: 37.15, z: 9.2, w: 1.7, h: 1.35, d: 1.7, axis: 'z', amp: 1.75, speed: 2.5, phase: 0.8 }
    ];

    const checkpoints = platforms
      .filter(p => p.kind === 'checkpoint')
      .sort((a, b) => a.cpIndex - b.cpIndex);

    const goal = platforms.find(p => p.kind === 'goal');

    /* Initialize runtime fields cleanly on a fresh clone */
    platforms.forEach(p => {
      p.baseX = p.x; p.baseY = p.y; p.baseZ = p.z;
      p.cx = p.x; p.cy = p.y; p.cz = p.z;
      p.dx = 0; p.dy = 0; p.dz = 0;
      p.activated = false;
    });
    pushers.forEach(b => {
      b.baseX = b.x; b.baseY = b.y; b.baseZ = b.z;
      b.cx = b.x; b.cy = b.y; b.cz = b.z;
    });

    return { platforms, lavaZones, beams, pushers, checkpoints, goal, maxY: goal ? goal.y + goal.h * 0.5 : 42.6 };
  }

  /* Pure physics & game-rules simulation (testable in Node without WebGL) */
  function createSim(course) {
    const c = course || buildCourse();
    const startPlat = c.platforms[0];
    const nextPlat = c.platforms[1] || startPlat;
    const startTop = startPlat.y + startPlat.h * 0.5;
    const initialYaw = yawToward(startPlat.x, startPlat.z, nextPlat.x, nextPlat.z);

    const sim = {
      course: c,
      time: 0,
      elapsed: 0,
      lives: INITIAL_LIVES,
      score: 0,
      cpIndex: 0,
      cpTotal: c.checkpoints.length,
      spawnX: startPlat.x,
      spawnY: startTop + 0.02,
      spawnZ: startPlat.z,
      spawnYaw: initialYaw,
      px: startPlat.x,
      py: startTop,
      pz: startPlat.z,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: initialYaw,
      camYaw: initialYaw,
      camTargetYaw: initialYaw,
      camVel: 0,
      grounded: true,
      groundPlatId: startPlat.id,
      coyote: COYOTE_TIME,
      jumpBuf: 0,
      hitCooldown: 0,
      won: false,
      lost: false,
      winTimer: 0,
      progress: 0,
      shadowY: startTop
    };

    function snapToGround() {
      let bestPlat = null;
      let bestTop = -Infinity;
      for (const p of c.platforms) {
        const hw = p.w * 0.5 + PLAYER_RADIUS * 0.96;
        const hd = p.d * 0.5 + PLAYER_RADIUS * 0.96;
        if (Math.abs(sim.px - p.cx) > hw || Math.abs(sim.pz - p.cz) > hd) continue;
        const top = p.cy + p.h * 0.5;
        if (top <= sim.py + STEP_TOLERANCE + 0.3 && top > bestTop) {
          bestTop = top;
          bestPlat = p;
        }
      }
      if (bestPlat) {
        sim.py = bestTop;
        sim.vy = 0;
        sim.grounded = true;
        sim.groundPlatId = bestPlat.id;
        sim.shadowY = bestTop;
      } else {
        sim.grounded = false;
        sim.groundPlatId = null;
      }
    }

    snapToGround();

    function respawnAtCheckpoint() {
      sim.px = sim.spawnX;
      sim.py = sim.spawnY;
      sim.pz = sim.spawnZ;
      sim.vx = 0;
      sim.vy = 0;
      sim.vz = 0;
      sim.coyote = COYOTE_TIME;
      sim.jumpBuf = 0;
      sim.camYaw = sim.spawnYaw;
      sim.camTargetYaw = sim.spawnYaw;
      sim.camVel = 0;
      sim.facing = sim.spawnYaw;
      sim.hitCooldown = 0.6;
      snapToGround();
    }

    function takeHazard(reason, events) {
      if (sim.won || sim.lost) return;
      sim.lives -= 1;
      events.push({ type: 'hurt', reason, lives: sim.lives });
      if (sim.lives <= 0) {
        sim.lives = 0;
        sim.lost = true;
        events.push({ type: 'lose', score: sim.score });
      } else {
        respawnAtCheckpoint();
      }
    }

    function updateObstacles(dt) {
      const t = sim.time;
      for (const p of c.platforms) {
        const oldX = p.cx, oldY = p.cy, oldZ = p.cz;
        p.cx = p.baseX;
        p.cy = p.baseY;
        p.cz = p.baseZ;
        if (p.kind === 'moving') {
          const offset = Math.sin(t * p.moveSpeed + (p.phase || 0)) * p.moveAmp;
          if (p.moveAxis === 'x') p.cx = p.baseX + offset;
          else if (p.moveAxis === 'y') p.cy = p.baseY + offset;
          else if (p.moveAxis === 'z') p.cz = p.baseZ + offset;
        }
        p.dx = dt > 0 ? p.cx - oldX : 0;
        p.dy = dt > 0 ? p.cy - oldY : 0;
        p.dz = dt > 0 ? p.cz - oldZ : 0;
      }
      for (const b of c.beams) {
        b.angle = t * b.speed + (b.phase || 0);
      }
      for (const k of c.pushers) {
        const offset = Math.sin(t * k.speed + (k.phase || 0)) * k.amp;
        k.cx = k.axis === 'x' ? k.baseX + offset : k.baseX;
        k.cy = k.baseY;
        k.cz = k.axis === 'z' ? k.baseZ + offset : k.baseZ;
      }
    }

    function computeFinalScore() {
      const speedBonus = Math.max(0, Math.round((210 - sim.elapsed) * 100));
      const raw = 10000 + sim.cpIndex * 500 + speedBonus + sim.lives * 600;
      return Math.min(49000, Math.max(1000, raw));
    }

    function stepSingle(safeDt, inp, events) {
      sim.time += safeDt;
      if (!sim.won && !sim.lost) sim.elapsed += safeDt;

      updateObstacles(safeDt);

      if (sim.won) {
        sim.winTimer += safeDt;
        if (sim.winTimer >= WIN_DELAY) {
          events.push({ type: 'finish_win', score: sim.score, elapsed: sim.elapsed });
        }
        return;
      }
      if (sim.lost) return;

      /* Smooth camera yaw rotation from Q / E or touch inertia */
      if (inp.camDelta) {
        sim.camTargetYaw += inp.camDelta;
      } else if (Math.abs(sim.camVel) > 0.0001) {
        sim.camTargetYaw += sim.camVel * safeDt;
        sim.camVel *= Math.exp(-8.5 * safeDt);
      }
      const camLerp = 1 - Math.exp(-15 * safeDt);
      sim.camYaw += (sim.camTargetYaw - sim.camYaw) * camLerp;

      /* Carry player with the moving platform they were standing on */
      if (sim.grounded && sim.groundPlatId) {
        const gp = c.platforms.find(p => p.id === sim.groundPlatId);
        if (gp && gp.kind === 'moving') {
          sim.px += gp.dx;
          sim.py += gp.dy;
          sim.pz += gp.dz;
        }
      }

      /* Jump buffer & coyote time */
      if (inp.jumpPressed) sim.jumpBuf = JUMP_BUFFER;
      else sim.jumpBuf = Math.max(0, sim.jumpBuf - safeDt);

      if (sim.grounded) sim.coyote = COYOTE_TIME;
      else sim.coyote = Math.max(0, sim.coyote - safeDt);

      if (sim.hitCooldown > 0) sim.hitCooldown = Math.max(0, sim.hitCooldown - safeDt);

      /* Camera-relative horizontal movement */
      const inForward = clamp(Number(inp.forward) || 0, -1, 1);
      const inRight = clamp(Number(inp.right) || 0, -1, 1);
      const mag = Math.hypot(inForward, inRight);
      const normF = mag > 1 ? inForward / mag : inForward;
      const normR = mag > 1 ? inRight / mag : inRight;
      const maxSpd = inp.sprint ? SPRINT_SPEED : WALK_SPEED;

      const fwdX = -Math.sin(sim.camYaw);
      const fwdZ = -Math.cos(sim.camYaw);
      const rightX = Math.cos(sim.camYaw);
      const rightZ = -Math.sin(sim.camYaw);

      const wishX = fwdX * normF + rightX * normR;
      const wishZ = fwdZ * normF + rightZ * normR;
      const wishLen = Math.hypot(wishX, wishZ);

      if (wishLen > 0.02) {
        const targetVx = wishX * maxSpd;
        const targetVz = wishZ * maxSpd;
        const accel = sim.grounded ? ACCEL_GROUND : ACCEL_AIR;
        const maxDelta = accel * safeDt;
        const dvx = targetVx - sim.vx;
        const dvz = targetVz - sim.vz;
        const dlen = Math.hypot(dvx, dvz);
        if (dlen <= maxDelta) {
          sim.vx = targetVx;
          sim.vz = targetVz;
        } else {
          sim.vx += (dvx / dlen) * maxDelta;
          sim.vz += (dvz / dlen) * maxDelta;
        }
        /* Smoothly face movement direction */
        const targetFacing = Math.atan2(-wishX, -wishZ);
        let diff = targetFacing - sim.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sim.facing += diff * Math.min(1, safeDt * 14);
      } else {
        const fric = sim.grounded ? FRICTION_GROUND : FRICTION_AIR;
        const spd = Math.hypot(sim.vx, sim.vz);
        if (spd <= fric * safeDt) {
          sim.vx = 0;
          sim.vz = 0;
        } else {
          const factor = (spd - fric * safeDt) / spd;
          sim.vx *= factor;
          sim.vz *= factor;
        }
      }

      /* Jump trigger (supports coyote time + jump buffer) */
      if (sim.jumpBuf > 0 && sim.coyote > 0) {
        sim.vy = JUMP_VEL;
        sim.grounded = false;
        sim.groundPlatId = null;
        sim.coyote = 0;
        sim.jumpBuf = 0;
        events.push({ type: 'jump', x: sim.px, y: sim.py, z: sim.pz });
      }

      /* Integrate motion */
      const wasGrounded = sim.grounded;
      const prevY = sim.py;
      sim.vy += GRAVITY * safeDt;
      if (sim.vy < -36) sim.vy = -36;

      /* Move X and resolve solid horizontal overlap (allow smooth step-up near top edges) */
      const colR = PLAYER_RADIUS * 0.85;
      sim.px += sim.vx * safeDt;
      for (const p of c.platforms) {
        const hw = p.w * 0.5 + colR;
        const hd = p.d * 0.5 + colR;
        const top = p.cy + p.h * 0.5;
        const bot = p.cy - p.h * 0.5;
        if (sim.py + PLAYER_HEIGHT <= bot + 0.05 || sim.py >= top - STEP_TOLERANCE) continue;
        if (Math.abs(sim.px - p.cx) < hw && Math.abs(sim.pz - p.cz) < hd) {
          if (top - sim.py <= STEP_TOLERANCE + 0.08 && sim.vy <= 1.0) {
            sim.py = top;
            continue;
          }
          if (sim.px < p.cx) sim.px = p.cx - hw;
          else sim.px = p.cx + hw;
          sim.vx = 0;
        }
      }

      /* Move Z and resolve solid horizontal overlap */
      sim.pz += sim.vz * safeDt;
      for (const p of c.platforms) {
        const hw = p.w * 0.5 + colR;
        const hd = p.d * 0.5 + colR;
        const top = p.cy + p.h * 0.5;
        const bot = p.cy - p.h * 0.5;
        if (sim.py + PLAYER_HEIGHT <= bot + 0.05 || sim.py >= top - STEP_TOLERANCE) continue;
        if (Math.abs(sim.px - p.cx) < hw && Math.abs(sim.pz - p.cz) < hd) {
          if (top - sim.py <= STEP_TOLERANCE + 0.08 && sim.vy <= 1.0) {
            sim.py = top;
            continue;
          }
          if (sim.pz < p.cz) sim.pz = p.cz - hd;
          else sim.pz = p.cz + hd;
          sim.vz = 0;
        }
      }

      /* Move Y and resolve landing (pick the HIGHEST valid surface) / ceiling */
      sim.py += sim.vy * safeDt;
      sim.grounded = false;
      sim.groundPlatId = null;
      let highestShadow = -12;
      let bestLandPlat = null;
      let bestLandTop = -Infinity;

      for (const p of c.platforms) {
        const hw = p.w * 0.5 + PLAYER_RADIUS * 0.96;
        const hd = p.d * 0.5 + PLAYER_RADIUS * 0.96;
        if (Math.abs(sim.px - p.cx) > hw || Math.abs(sim.pz - p.cz) > hd) continue;

        const top = p.cy + p.h * 0.5;
        const bot = p.cy - p.h * 0.5;

        if (top <= sim.py + 0.4 && top > highestShadow) {
          highestShadow = top;
        }

        if (sim.vy <= 0 && prevY >= top - STEP_TOLERANCE - Math.max(0, p.dy) && sim.py <= top + 0.06) {
          if (top > bestLandTop) {
            bestLandTop = top;
            bestLandPlat = p;
          }
        } else if (sim.vy > 0 && prevY + PLAYER_HEIGHT <= bot + 0.14 && sim.py + PLAYER_HEIGHT >= bot) {
          sim.py = bot - PLAYER_HEIGHT;
          sim.vy = 0;
        }
      }

      if (bestLandPlat) {
        const p = bestLandPlat;
        const top = bestLandTop;
        sim.py = top;
        sim.vy = 0;
        sim.grounded = true;
        sim.groundPlatId = p.id;
        highestShadow = top;
        if (!wasGrounded) {
          events.push({ type: 'land', x: sim.px, y: top, z: sim.pz });
        }
        /* Checkpoint activation on landing */
        if (p.kind === 'checkpoint' && p.cpIndex > sim.cpIndex) {
          sim.cpIndex = p.cpIndex;
          p.activated = true;
          sim.spawnX = p.cx;
          sim.spawnY = top + 0.02;
          sim.spawnZ = p.cz;
          const idx = c.platforms.indexOf(p);
          const nextP = c.platforms[idx + 1] || c.goal;
          if (nextP) sim.spawnYaw = yawToward(p.cx, p.cz, nextP.cx, nextP.cz);
          sim.score += 500;
          events.push({ type: 'checkpoint', cpIndex: p.cpIndex, x: p.cx, y: top + 1.0, z: p.cz });
        }
        /* Victory on summit platform */
        if (p.kind === 'goal' && !sim.won) {
          sim.won = true;
          sim.winTimer = 0;
          sim.score = computeFinalScore();
          events.push({ type: 'win', score: sim.score, elapsed: sim.elapsed, x: p.cx, y: top + 1.5, z: p.cz });
        }
      }
      sim.shadowY = highestShadow;

      /* Progress percentage */
      sim.progress = clamp(Math.round(((sim.py - startTop) / Math.max(1, c.maxY - startTop)) * 100), 0, 100);
      if (sim.won) sim.progress = 100;

      /* Lava hazard detection (fair margin so edge grazes feel forgiving) */
      for (const lv of c.lavaZones) {
        const hw = lv.w * 0.5 + PLAYER_RADIUS * 0.45 - 0.08;
        const hd = lv.d * 0.5 + PLAYER_RADIUS * 0.45 - 0.08;
        const top = lv.y + lv.h * 0.5;
        const bot = lv.y - lv.h * 0.5;
        if (Math.abs(sim.px - lv.x) < hw && Math.abs(sim.pz - lv.z) < hd && sim.py <= top + 0.05 && sim.py + PLAYER_HEIGHT >= bot) {
          takeHazard('lava', events);
          return;
        }
      }

      /* Rotating beam knockback collision */
      if (sim.hitCooldown <= 0) {
        for (const b of c.beams) {
          const halfH = b.h * 0.5;
          if (sim.py > b.y + halfH + 0.05 || sim.py + PLAYER_HEIGHT < b.y - halfH) continue;
          const dx = sim.px - b.x;
          const dz = sim.pz - b.z;
          const cos = Math.cos(-b.angle);
          const sin = Math.sin(-b.angle);
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          if (Math.abs(lx) < b.len * 0.5 + PLAYER_RADIUS * 0.8 && Math.abs(lz) < b.w * 0.5 + PLAYER_RADIUS * 0.8) {
            const sign = lz >= 0 ? 1 : -1;
            const nx = -Math.sin(b.angle) * sign;
            const nz = Math.cos(b.angle) * sign;
            sim.vx = nx * 13.5;
            sim.vz = nz * 13.5;
            sim.vy = 6.2;
            sim.grounded = false;
            sim.hitCooldown = HIT_COOLDOWN;
            events.push({ type: 'knockback', x: sim.px, y: sim.py + 0.8, z: sim.pz });
            break;
          }
        }
      }

      /* Oscillating pusher barrel knockback */
      if (sim.hitCooldown <= 0) {
        for (const k of c.pushers) {
          const hw = k.w * 0.5 + PLAYER_RADIUS * 0.85;
          const hd = k.d * 0.5 + PLAYER_RADIUS * 0.85;
          const top = k.cy + k.h * 0.5;
          const bot = k.cy - k.h * 0.5;
          if (sim.py < top && sim.py + PLAYER_HEIGHT > bot && Math.abs(sim.px - k.cx) < hw && Math.abs(sim.pz - k.cz) < hd) {
            const dx = sim.px - k.cx;
            const dz = sim.pz - k.cz;
            const d = Math.hypot(dx, dz) || 1;
            sim.vx = (dx / d) * 14.0;
            sim.vz = (dz / d) * 14.0;
            sim.vy = 6.0;
            sim.grounded = false;
            sim.hitCooldown = HIT_COOLDOWN;
            events.push({ type: 'knockback', x: sim.px, y: sim.py + 0.8, z: sim.pz });
            break;
          }
        }
      }

      /* Fall into the abyss below the current checkpoint */
      const minRespawnY = sim.spawnY - 12.5;
      if (sim.py < minRespawnY) {
        takeHazard('fall', events);
      }
    }

    function step(dt, input) {
      const events = [];
      const inp = input || {};
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      if (safeDt === 0) return events;

      if (safeDt > 0.02) {
        const subDt = safeDt * 0.5;
        const halfCam = (inp.camDelta || 0) * 0.5;
        stepSingle(subDt, { ...inp, camDelta: halfCam }, events);
        if (!sim.lost) {
          stepSingle(subDt, { ...inp, jumpPressed: false, camDelta: halfCam }, events);
        }
      } else {
        stepSingle(safeDt, inp, events);
      }
      return events;
    }

    return { sim, step, respawnAtCheckpoint, computeFinalScore, snapToGround };
  }

  /* Procedural vertical gradient sky texture */
  function createSkyTexture(THREE) {
    if (typeof document === 'undefined' || !THREE.CanvasTexture) return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = 2;
      cv.height = 256;
      const ctx = cv.getContext('2d');
      if (!ctx) return null;
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, '#0f174d');
      grad.addColorStop(0.38, '#233b96');
      grad.addColorStop(0.68, '#5f3ea8');
      grad.addColorStop(0.92, '#c8509a');
      grad.addColorStop(1.0, '#ff7b54');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 2, 256);
      const tex = new THREE.CanvasTexture(cv);
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      return tex;
    } catch (_) {
      return null;
    }
  }

  function disposeObject3D(root, scene) {
    const mats = new Set();
    const geos = new Set();
    const texs = new Set();
    if (scene && scene.background && typeof scene.background.dispose === 'function') {
      texs.add(scene.background);
    }
    if (root && typeof root.traverse === 'function') {
      root.traverse(obj => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') geos.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          list.forEach(m => {
            if (!m) return;
            mats.add(m);
            if (m.map && typeof m.map.dispose === 'function') texs.add(m.map);
            if (m.bumpMap && typeof m.bumpMap.dispose === 'function') texs.add(m.bumpMap);
            if (m.roughnessMap && typeof m.roughnessMap.dispose === 'function') texs.add(m.roughnessMap);
            if (m.emissiveMap && typeof m.emissiveMap.dispose === 'function') texs.add(m.emissiveMap);
          });
        }
      });
    }
    geos.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
    texs.forEach(t => t.dispose());
  }

  /* Main game factory */
  GAMES.obby = function (container, api) {
    const THREE = window.THREE;
    if (!THREE || !THREE.Scene || !THREE.WebGLRenderer) {
      container.innerHTML = '<div class="obby-fallback">No se pudo cargar el motor 3D (Three.js). Revisa tu conexión e inténtalo de nuevo.</div>';
      return { destroy() { container.innerHTML = ''; } };
    }

    api.hud({ score: true, lives: true, time: true, combo: false, status: true });

    const PBR = (window.PV_PBR && window.PV_PBR.createPBRTextureSet) ? window.PV_PBR : null;
    const perfMode = typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('perf-mode');
    const quality = PBR
      ? PBR.detectQuality({ perfMode })
      : { tier: perfMode ? 'low' : 'high', perfMode, texSize: 128, dpr: Math.min((window.devicePixelRatio || 1), perfMode ? 1 : 1.75), antialias: !perfMode, shadows: !perfMode, shadowMapSize: perfMode ? 512 : 1024, maxParticles: perfMode ? 24 : 56, bumpScale: perfMode ? 0.08 : 0.14 };

    /* Build container DOM: WebGL canvas + compact HUD + multitouch overlay */
    container.innerHTML = '';
    const stage = document.createElement('div');
    stage.className = 'obby-stage';

    const bestInitial = loadBestTime();
    stage.innerHTML =
      '<div class="obby-hud" aria-live="polite">' +
        '<div class="obby-pill obby-timer"><span data-obby-time>00:00.0</span></div>' +
        '<div class="obby-pill obby-prog"><b data-obby-cp>CP 0/4</b><div class="obby-progress-track"><i data-obby-bar></i></div><span data-obby-pct>0%</span></div>' +
        (bestInitial != null ? '<div class="obby-pill obby-best">RÉCORD <b data-obby-best>' + fmtTime(bestInitial) + '</b></div>' : '<div class="obby-pill obby-best hide" data-obby-best-wrap>RÉCORD <b data-obby-best>—</b></div>') +
      '</div>' +
      '<div class="obby-banner" data-obby-banner></div>' +
      '<div class="obby-flash" data-obby-flash></div>' +
      '<div class="obby-cam-hint">Desliza arriba para girar cámara</div>' +
      '<div class="obby-touch-ui" data-obby-touch>' +
        '<div class="obby-joy-zone" data-joy-zone aria-label="Joystick de movimiento">' +
          '<div class="obby-joy-base"><div class="obby-joy-knob" data-joy-knob></div></div>' +
        '</div>' +
        '<div class="obby-actions-right">' +
          '<button type="button" class="obby-sprint-btn" data-btn-sprint aria-label="Correr">CORRER</button>' +
          '<button type="button" class="obby-jump-btn" data-btn-jump aria-label="Saltar">SALTAR</button>' +
        '</div>' +
      '</div>';
    container.appendChild(stage);

    /* Create WebGLRenderer safely */
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
    } catch (_) {
      stage.innerHTML = '<div class="obby-fallback">Tu navegador o dispositivo no tiene WebGL disponible para ejecutar Obby 3D.</div>';
      return { destroy() { container.innerHTML = ''; } };
    }

    if (PBR && PBR.configureRenderer) {
      PBR.configureRenderer(THREE, renderer, quality);
    } else {
      const dpr = Math.min((window.devicePixelRatio || 1), perfMode ? 1 : 1.75);
      if (renderer.setPixelRatio) renderer.setPixelRatio(dpr);
      if (renderer.shadowMap) {
        renderer.shadowMap.enabled = !perfMode;
        if (THREE.PCFSoftShadowMap) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
      if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
        renderer.outputColorSpace = THREE.SRGBColorSpace;
      } else if ('outputEncoding' in renderer && THREE.sRGBEncoding) {
        renderer.outputEncoding = THREE.sRGBEncoding;
      }
    }

    const speedFx = (PBR && PBR.createSpeedLinesEffect)
      ? PBR.createSpeedLinesEffect(stage)
      : null;

    const canvas = renderer.domElement;
    if (canvas) {
      canvas.className = 'obby-canvas';
      stage.insertBefore(canvas, stage.firstChild);
    }

    /* Scene, Atmospheric Sky, Fog & Camera */
    const scene = new THREE.Scene();
    const sky = PBR && PBR.createAtmosphericSky
      ? PBR.createAtmosphericSky(THREE, {
          radius: 175,
          zenithColor: 0x09133d,
          midColor: 0x233b96,
          horizonColor: 0xb84a8e,
          groundGlow: 0xff6b35,
          sunColor: 0xffe8a3,
          fogColor: 0x3b2f7a,
          fogDensity: quality.tier === 'low' ? 0.008 : 0.0068
        })
      : null;

    if (sky) {
      if (sky.background) scene.background = sky.background;
      if (sky.fog) scene.fog = sky.fog;
      if (sky.mesh) scene.add(sky.mesh);
    } else {
      const skyTex = createSkyTexture(THREE);
      scene.background = skyTex || new THREE.Color(0x1b2b74);
      scene.fog = new THREE.Fog(0x283780, 38, 128);
    }

    /* Reusable PBR texture sets */
    const pbrSets = [];
    const makePBR = (kind, opts) => {
      if (!PBR) return null;
      const set = PBR.createPBRTextureSet(THREE, kind, Object.assign({ size: quality.texSize }, opts || {}));
      pbrSets.push(set);
      return set;
    };
    const pbrStone = makePBR('stone', { repeatX: 2, repeatY: 6 });
    const pbrPlatform = makePBR('platform', { repeatX: 2, repeatY: 2 });
    const pbrMetal = makePBR('metal', { repeatX: 2, repeatY: 1 });
    const pbrNeon = makePBR('neon', { repeatX: 2, repeatY: 2, accent: '#00e5ff' });
    const pbrLava = makePBR('lava', { repeatX: 2, repeatY: 2 });
    const pbrAbyssLava = makePBR('lava', { repeatX: 10, repeatY: 10 });
    const pbrGold = makePBR('gold', { repeatX: 2, repeatY: 2 });

    const rectW = () => stage.clientWidth || 800;
    const rectH = () => stage.clientHeight || 500;
    const camera = new THREE.PerspectiveCamera(60, rectW() / Math.max(1, rectH()), 0.1, 240);

    function handleResize() {
      const w = rectW();
      const h = Math.max(1, rectH());
      camera.aspect = w / h;
      if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
      if (renderer.setSize) renderer.setSize(w, h, false);
    }
    handleResize();

    /* Lighting (Sky hemisphere + Solar directional + Warm volcanic under-fill on high quality) */
    const hemi = new THREE.HemisphereLight(0xbdeeff, 0x4c245e, 1.05);
    scene.add(hemi);

    const sunDir = (sky && sky.sunDir) ? sky.sunDir : { x: 0.48, y: 0.72, z: 0.5 };
    const dirLight = new THREE.DirectionalLight(0xfff4d6, 1.2);
    dirLight.position.set(sunDir.x * 36, Math.max(18, sunDir.y * 42), sunDir.z * 36);
    if (!perfMode) {
      dirLight.castShadow = true;
      if (dirLight.shadow) {
        if (dirLight.shadow.mapSize) {
          dirLight.shadow.mapSize.width = quality.shadowMapSize;
          dirLight.shadow.mapSize.height = quality.shadowMapSize;
        }
        const cam = dirLight.shadow.camera;
        if (cam) {
          cam.near = 2; cam.far = 95;
          cam.left = -22; cam.right = 22;
          cam.top = 22; cam.bottom = -22;
        }
        if ('bias' in dirLight.shadow) dirLight.shadow.bias = -0.0005;
      }
    }
    scene.add(dirLight);
    if (dirLight.target) scene.add(dirLight.target);

    if (quality.tier === 'high') {
      const lavaFill = new THREE.DirectionalLight(0xff6b35, 0.38);
      lavaFill.position.set(-14, -22, -16);
      scene.add(lavaFill);
    }

    /* Simulation setup */
    const course = buildCourse();
    const ctrl = createSim(course);
    const sim = ctrl.sim;

    /* Tower central decor & atmosphere (split so start y=0 and goal y=42 are completely clear) */
    const towerGroup = new THREE.Group();
    const coreMat = new THREE.MeshStandardMaterial(Object.assign({
      color: 0x3b4e7a, emissive: 0x0ea5e9, emissiveIntensity: 0.16, roughness: 0.72, metalness: 0.25
    }, pbrStone ? {
      map: pbrStone.map, bumpMap: pbrStone.bumpMap, bumpScale: quality.bumpScale * 1.4, roughnessMap: pbrStone.roughnessMap
    } : {}));
    const basePedestalGeo = new THREE.CylinderGeometry(1.4, 2.0, 13, 12);
    const basePedestal = new THREE.Mesh(basePedestalGeo, coreMat);
    basePedestal.position.set(0, -7.0, 0);
    towerGroup.add(basePedestal);

    const coreGeo = new THREE.CylinderGeometry(0.95, 1.25, 36.4, 12);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(0, 22.8, 0);
    towerGroup.add(core);

    const ringGeo = new THREE.TorusGeometry(6.8, 0.18, 8, 36);
    for (let i = 0; i < 5; i++) {
      const isCyan = i % 2 === 0;
      const rm = new THREE.MeshStandardMaterial(Object.assign({
        color: isCyan ? 0x00e5ff : 0xff5e9c,
        emissive: isCyan ? 0x00e5ff : 0xff5e9c,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.5,
        transparent: true,
        opacity: 0.65
      }, pbrNeon && pbrNeon.emissiveMap ? { emissiveMap: pbrNeon.emissiveMap } : {}));
      const ring = new THREE.Mesh(ringGeo, rm);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 4 + i * 9;
      towerGroup.add(ring);
    }

    /* Animated sea of lava far below the tower */
    const abyssGeo = new THREE.PlaneGeometry(190, 190);
    const abyssMat = pbrAbyssLava
      ? new THREE.MeshStandardMaterial({
          color: 0xff6a1a,
          map: pbrAbyssLava.map,
          emissive: 0xff4500,
          emissiveMap: pbrAbyssLava.emissiveMap,
          emissiveIntensity: 1.25,
          bumpMap: pbrAbyssLava.bumpMap,
          bumpScale: quality.bumpScale,
          roughnessMap: pbrAbyssLava.roughnessMap,
          roughness: 0.65,
          metalness: 0.08
        })
      : new THREE.MeshBasicMaterial({ color: 0xd9460f });
    const abyss = new THREE.Mesh(abyssGeo, abyssMat);
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -13.5;
    towerGroup.add(abyss);

    /* Floating colorful cloud cubes in the background sky */
    const decoGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8);
    const decoColors = [0x67e8f9, 0xf472b6, 0xfde047, 0xc4b5fd, 0x6ee7b7];
    const decoMeshes = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const rad = 26 + (i % 3) * 8;
      const dm = new THREE.Mesh(decoGeo, new THREE.MeshBasicMaterial({
        color: decoColors[i % decoColors.length], transparent: true, opacity: 0.48
      }));
      dm.position.set(Math.cos(ang) * rad, 4 + (i * 2.6) % 42, Math.sin(ang) * rad);
      dm.scale.set(1 + (i % 3) * 0.4, 0.7 + (i % 2) * 0.6, 1 + ((i + 1) % 3) * 0.35);
      towerGroup.add(dm);
      decoMeshes.push({ mesh: dm, baseY: dm.position.y, phase: i * 0.7 });
    }
    scene.add(towerGroup);

    /* Build platforms */
    const platformMeshes = new Map();
    const cpBeaconMeshes = new Map();
    const trimGeoCache = new Map();

    course.platforms.forEach(p => {
      const geo = new THREE.BoxGeometry(p.w, p.h, p.d);
      const texSet = p.kind === 'goal'
        ? pbrGold
        : (p.kind === 'moving'
            ? pbrMetal
            : (p.kind === 'start' ? pbrNeon : pbrPlatform));
      const matCfg = {
        color: p.kind === 'start' ? 0x7df3ff : (p.kind === 'goal' ? 0xfde047 : p.color),
        roughness: p.kind === 'goal' ? 0.28 : (p.kind === 'moving' ? 0.35 : 0.62),
        metalness: p.kind === 'goal' ? 0.78 : (p.kind === 'moving' ? 0.65 : 0.18),
        emissive: p.kind === 'checkpoint' ? 0x064e3b : (p.kind === 'goal' ? 0x92400e : (p.kind === 'start' ? 0x00e5ff : 0x000000)),
        emissiveIntensity: p.kind === 'goal' ? 0.45 : (p.kind === 'start' ? 0.45 : (p.kind === 'checkpoint' ? 0.28 : 0))
      };
      if (texSet) {
        if (texSet.map) matCfg.map = texSet.map;
        if (texSet.bumpMap) { matCfg.bumpMap = texSet.bumpMap; matCfg.bumpScale = quality.bumpScale; }
        if (texSet.roughnessMap) matCfg.roughnessMap = texSet.roughnessMap;
        if (texSet.emissiveMap && (p.kind === 'start' || p.kind === 'goal')) {
          matCfg.emissiveMap = texSet.emissiveMap;
        }
      }
      const mat = new THREE.MeshStandardMaterial(matCfg);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p.x, p.y, p.z);
      mesh.receiveShadow = !perfMode;
      mesh.castShadow = !perfMode;
      scene.add(mesh);
      platformMeshes.set(p.id, mesh);

      /* Neon top trim border on moving & start/goal platforms */
      if (p.kind === 'moving' || p.kind === 'start' || p.kind === 'goal') {
        const key = p.w + 'x' + p.d;
        let tGeo = trimGeoCache.get(key);
        if (!tGeo) {
          tGeo = new THREE.BoxGeometry(p.w + 0.16, 0.16, p.d + 0.16);
          trimGeoCache.set(key, tGeo);
        }
        const trimCol = p.kind === 'goal' ? 0xfef08a : (p.kind === 'moving' ? 0x67e8f9 : 0x38bdf8);
        const tMat = new THREE.MeshStandardMaterial({
          color: trimCol, emissive: trimCol, emissiveIntensity: 0.75, roughness: 0.25, metalness: 0.35
        });
        const trim = new THREE.Mesh(tGeo, tMat);
        trim.position.y = p.h * 0.5 - 0.04;
        mesh.add(trim);
      }

      /* Checkpoint glowing crystal & pole */
      if (p.kind === 'checkpoint') {
        const cpGroup = new THREE.Group();
        const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 2.2, 8);
        const poleMat = new THREE.MeshStandardMaterial(Object.assign({
          color: 0xe2e8f0, roughness: 0.3, metalness: 0.7
        }, pbrMetal ? { map: pbrMetal.map, roughnessMap: pbrMetal.roughnessMap } : {}));
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(0, p.h * 0.5 + 1.1, 0);
        cpGroup.add(pole);

        const gemGeo = new THREE.OctahedronGeometry(0.55, 0);
        const gemMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.95, roughness: 0.14, metalness: 0.45
        });
        const gem = new THREE.Mesh(gemGeo, gemMat);
        gem.position.set(0, p.h * 0.5 + 2.6, 0);
        cpGroup.add(gem);

        const padGeo = new THREE.RingGeometry(0.95, 1.35, 24);
        const padMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide || 2 });
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = p.h * 0.5 + 0.03;
        cpGroup.add(pad);

        mesh.add(cpGroup);
        cpBeaconMeshes.set(p.cpIndex, { gem, gemMat, padMat, platMat: mat });
      }
    });

    /* Build Lava hazard strips with animated PBR magma */
    const lavaMats = [];
    course.lavaZones.forEach(lv => {
      const geo = new THREE.BoxGeometry(lv.w, lv.h, lv.d);
      const mat = new THREE.MeshStandardMaterial(Object.assign({
        color: 0xff621f, emissive: 0xff4500, emissiveIntensity: 1.25, roughness: 0.45, metalness: 0.06
      }, pbrLava ? {
        map: pbrLava.map,
        emissiveMap: pbrLava.emissiveMap,
        bumpMap: pbrLava.bumpMap,
        bumpScale: quality.bumpScale * 0.9,
        roughnessMap: pbrLava.roughnessMap
      } : {}));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(lv.x, lv.y, lv.z);
      scene.add(mesh);
      lavaMats.push(mat);
    });

    /* Build Rotating Chaos Beams */
    const beamMeshes = new Map();
    course.beams.forEach(b => {
      const pivot = new THREE.Group();
      pivot.position.set(b.x, b.y, b.z);
      const barGeo = new THREE.BoxGeometry(b.len, b.h, b.w);
      const barMat = new THREE.MeshStandardMaterial(Object.assign({
        color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.65, roughness: 0.3, metalness: 0.55
      }, pbrMetal ? { map: pbrMetal.map, bumpMap: pbrMetal.bumpMap, bumpScale: quality.bumpScale * 0.7, roughnessMap: pbrMetal.roughnessMap } : {}));
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.castShadow = !perfMode;
      pivot.add(bar);

      /* Glowing tip caps for clear hazard readability */
      const tipGeo = new THREE.BoxGeometry(0.42, b.h + 0.08, b.w + 0.08);
      const tipMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xff6b35, emissiveIntensity: 0.9, roughness: 0.25 });
      const tipL = new THREE.Mesh(tipGeo, tipMat);
      tipL.position.x = -b.len * 0.5 + 0.16;
      const tipR = new THREE.Mesh(tipGeo, tipMat);
      tipR.position.x = b.len * 0.5 - 0.16;
      pivot.add(tipL);
      pivot.add(tipR);

      const capGeo = new THREE.CylinderGeometry(0.45, 0.45, b.h + 0.2, 12);
      const capMat = new THREE.MeshStandardMaterial(Object.assign({
        color: 0xfacc15, roughness: 0.26, metalness: 0.75
      }, pbrGold ? { map: pbrGold.map, roughnessMap: pbrGold.roughnessMap } : {}));
      const cap = new THREE.Mesh(capGeo, capMat);
      pivot.add(cap);

      scene.add(pivot);
      beamMeshes.set(b.id, pivot);
    });

    /* Build Oscillating Pusher Barrels */
    const pusherMeshes = new Map();
    course.pushers.forEach(k => {
      const geo = new THREE.CylinderGeometry(k.w * 0.52, k.w * 0.52, k.h, 16);
      const mat = new THREE.MeshStandardMaterial(Object.assign({
        color: 0xff7a2f, emissive: 0xc2410c, emissiveIntensity: 0.35, roughness: 0.38, metalness: 0.55
      }, pbrMetal ? { map: pbrMetal.map, bumpMap: pbrMetal.bumpMap, bumpScale: quality.bumpScale * 0.85, roughnessMap: pbrMetal.roughnessMap } : {}));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(k.x, k.y, k.z);
      mesh.castShadow = !perfMode;
      /* Glowing hazard belt */
      const beltGeo = new THREE.CylinderGeometry(k.w * 0.55, k.w * 0.55, 0.16, 16);
      const beltMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xff4500, emissiveIntensity: 0.85, roughness: 0.25 });
      const belt = new THREE.Mesh(beltGeo, beltMat);
      mesh.add(belt);
      scene.add(mesh);
      pusherMeshes.set(k.id, mesh);
    });

    /* Summit Crown & Victory Portal */
    const goalGroup = new THREE.Group();
    if (course.goal) {
      goalGroup.position.set(course.goal.x, course.goal.y + course.goal.h * 0.5, course.goal.z);
      const portalGeo = new THREE.TorusGeometry(1.9, 0.18, 12, 32);
      const portalMat = new THREE.MeshStandardMaterial(Object.assign({
        color: 0xfde047, emissive: 0xfacc15, emissiveIntensity: 0.95, roughness: 0.2, metalness: 0.8
      }, pbrGold ? { map: pbrGold.map, roughnessMap: pbrGold.roughnessMap } : {}));
      const portal = new THREE.Mesh(portalGeo, portalMat);
      portal.position.y = 2.0;
      goalGroup.add(portal);

      const crownBaseGeo = new THREE.CylinderGeometry(0.95, 0.78, 0.65, 6);
      const crownMat = new THREE.MeshStandardMaterial(Object.assign({
        color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.6, roughness: 0.18, metalness: 0.88
      }, pbrGold ? { map: pbrGold.map, bumpMap: pbrGold.bumpMap, bumpScale: quality.bumpScale * 0.5 } : {}));
      const crown = new THREE.Group();
      crown.position.y = 2.0;
      const base = new THREE.Mesh(crownBaseGeo, crownMat);
      crown.add(base);
      const spikeGeo = new THREE.ConeGeometry(0.24, 0.55, 6);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(spikeGeo, crownMat);
        sp.position.set(Math.cos(a) * 0.68, 0.52, Math.sin(a) * 0.68);
        crown.add(sp);
      }
      goalGroup.add(crown);
      scene.add(goalGroup);
      goalGroup._portal = portal;
      goalGroup._crown = crown;
    }

    /* Stylized 3D Player Avatar (soles anchored at y=0, helmet + visor + expressive eyes, pauldrons, twin jetpack, defined boots) */
    const player = new THREE.Group();
    const bodyRoot = new THREE.Group();
    player.add(bodyRoot);

    const armorMat = new THREE.MeshStandardMaterial(Object.assign({
      color: 0x0ea5e9, roughness: 0.3, metalness: 0.45
    }, pbrMetal ? { roughnessMap: pbrMetal.roughnessMap } : {}));
    const darkSuitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xff5e9c, roughness: 0.32, metalness: 0.3 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.35 });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x061224, emissive: 0x004e7c, emissiveIntensity: 0.45, roughness: 0.1, metalness: 0.72
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x7df3ff });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.42, roughness: 0.24, metalness: 0.78
    });
    const jetMat = new THREE.MeshStandardMaterial(Object.assign({
      color: 0x64748b, roughness: 0.32, metalness: 0.78
    }, pbrMetal ? { map: pbrMetal.map, roughnessMap: pbrMetal.roughnessMap } : {}));
    const thrusterGlowMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9, emissive: 0x00e5ff, emissiveIntensity: 1.1, roughness: 0.2
    });

    /* Torso, chest plate, energy core & belt */
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.42), darkSuitMat);
    torso.position.y = 0.88;
    torso.castShadow = !perfMode;
    bodyRoot.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.46), armorMat);
    chestPlate.position.y = 0.99;
    chestPlate.castShadow = !perfMode;
    bodyRoot.add(chestPlate);

    const coreEmblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), thrusterGlowMat);
    coreEmblem.position.set(0, 1.0, -0.25);
    bodyRoot.add(coreEmblem);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.45), darkSuitMat);
    belt.position.y = 0.64;
    bodyRoot.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.06), goldTrimMat);
    buckle.position.set(0, 0.64, -0.23);
    bodyRoot.add(buckle);

    /* Twin Jetpack with glowing nozzles on back (+Z) */
    const jetpack = new THREE.Group();
    jetpack.position.set(0, 0.94, 0.28);
    const packFrame = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.16), darkSuitMat);
    jetpack.add(packFrame);
    const podGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.48, 10);
    const nozzleGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.14, 10);
    const flameGeo = new THREE.ConeGeometry(0.09, 0.28, 8);
    const leftFlame = new THREE.Mesh(flameGeo, thrusterGlowMat);
    const rightFlame = new THREE.Mesh(flameGeo, thrusterGlowMat);
    [-0.18, 0.18].forEach((ox, idx) => {
      const pod = new THREE.Mesh(podGeo, jetMat);
      pod.position.set(ox, 0.02, 0.06);
      pod.castShadow = !perfMode;
      jetpack.add(pod);
      const nz = new THREE.Mesh(nozzleGeo, goldTrimMat);
      nz.position.set(ox, -0.25, 0.06);
      jetpack.add(nz);
      const fl = idx === 0 ? leftFlame : rightFlame;
      fl.rotation.x = Math.PI;
      fl.position.set(ox, -0.4, 0.06);
      fl.scale.set(0.65, 0.55, 0.65);
      jetpack.add(fl);
    });
    bodyRoot.add(jetpack);

    /* Stylized Helmet, crest, ear pods, visor & expressive eyes */
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.5;
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.54, 0.58), helmetMat);
    helmet.castShadow = !perfMode;
    headGroup.add(helmet);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.52), accentMat);
    crest.position.set(0, 0.3, 0.02);
    headGroup.add(crest);

    const earGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10);
    [-0.33, 0.33].forEach(ox => {
      const ear = new THREE.Mesh(earGeo, armorMat);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(ox, 0.0, 0.02);
      headGroup.add(ear);
    });

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.09), visorMat);
    visor.position.set(0, 0.01, -0.28);
    headGroup.add(visor);

    const eyeGeo = new THREE.BoxGeometry(0.1, 0.11, 0.04);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.12, 0.01, -0.325);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.12, 0.01, -0.325);
    headGroup.add(leftEye);
    headGroup.add(rightEye);

    const antStem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 0.28, 6), jetMat);
    antStem.position.set(0.16, 0.4, 0.08);
    headGroup.add(antStem);
    const antBall = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), goldTrimMat);
    antBall.position.set(0.16, 0.56, 0.08);
    headGroup.add(antBall);
    bodyRoot.add(headGroup);

    /* Articulated Arms with beveled shoulder pauldrons & gloves */
    const pauldronGeo = new THREE.BoxGeometry(0.28, 0.2, 0.34);
    const upperArmGeo = new THREE.BoxGeometry(0.19, 0.34, 0.2);
    const gloveGeo = new THREE.BoxGeometry(0.22, 0.22, 0.24);
    const makeArm = side => {
      const grp = new THREE.Group();
      grp.position.set(side * 0.47, 1.15, 0);
      const pld = new THREE.Mesh(pauldronGeo, armorMat);
      pld.position.set(side * 0.02, 0.05, 0);
      pld.castShadow = !perfMode;
      grp.add(pld);
      const up = new THREE.Mesh(upperArmGeo, accentMat);
      up.position.y = -0.18;
      up.castShadow = !perfMode;
      grp.add(up);
      const glv = new THREE.Mesh(gloveGeo, helmetMat);
      glv.position.y = -0.44;
      glv.castShadow = !perfMode;
      grp.add(glv);
      return grp;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    bodyRoot.add(leftArm);
    bodyRoot.add(rightArm);

    /* Articulated Legs with defined boots & glowing heel accents (sole at local y=0) */
    const legUpperGeo = new THREE.BoxGeometry(0.22, 0.36, 0.24);
    const bootGeo = new THREE.BoxGeometry(0.25, 0.22, 0.34);
    const soleGeo = new THREE.BoxGeometry(0.26, 0.06, 0.36);
    const heelLightGeo = new THREE.BoxGeometry(0.18, 0.05, 0.05);
    const makeLeg = side => {
      const grp = new THREE.Group();
      grp.position.set(side * 0.19, 0.58, 0);
      const up = new THREE.Mesh(legUpperGeo, darkSuitMat);
      up.position.y = -0.18;
      up.castShadow = !perfMode;
      grp.add(up);
      const boot = new THREE.Mesh(bootGeo, armorMat);
      boot.position.set(0, -0.43, -0.04);
      boot.castShadow = !perfMode;
      grp.add(boot);
      const sole = new THREE.Mesh(soleGeo, helmetMat);
      sole.position.set(0, -0.55, -0.04); /* -0.58 bottom aligns exactly with player y=0 */
      grp.add(sole);
      const heel = new THREE.Mesh(heelLightGeo, eyeMat);
      heel.position.set(0, -0.5, 0.135);
      grp.add(heel);
      return grp;
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);
    bodyRoot.add(leftLeg);
    bodyRoot.add(rightLeg);

    player.position.set(sim.px, sim.py, sim.pz);
    player.rotation.y = sim.facing;
    scene.add(player);

    /* Projected drop-shadow disc directly underneath the player for crisp landing depth */
    const shadowGeo = new THREE.CircleGeometry(0.55, 16);
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x050816, transparent: true, opacity: 0.45 });
    const dropShadow = new THREE.Mesh(shadowGeo, shadowMat);
    dropShadow.rotation.x = -Math.PI / 2;
    dropShadow.position.set(sim.px, sim.shadowY + 0.04, sim.pz);
    scene.add(dropShadow);

    /* GPU Points particle system (with lightweight cube pool fallback when unavailable) */
    const gpuParticles = (PBR && PBR.createGPUParticleSystem)
      ? PBR.createGPUParticleSystem(THREE, { maxParticles: quality.maxParticles, pointScale: quality.tier === 'low' ? 210 : 280 })
      : null;
    if (gpuParticles && gpuParticles.supported && gpuParticles.points) {
      scene.add(gpuParticles.points);
    }

    const useFallbackParticles = !(gpuParticles && gpuParticles.supported);
    const pGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    const particles = [];
    if (useFallbackParticles) {
      const maxParticles = perfMode ? 24 : 56;
      for (let i = 0; i < maxParticles; i++) {
        const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
        m.visible = false;
        scene.add(m);
        particles.push({ mesh: m, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0 });
      }
    }
    let pCursor = 0;

    function spawnBurst(x, y, z, colorHex, count, spread) {
      const sp = spread || 5.5;
      if (gpuParticles && gpuParticles.supported) {
        gpuParticles.emitBurst(x, y, z, colorHex, count, { spread: sp, upSpeed: 2.2, size: 0.65, life: 0.58 });
        return;
      }
      for (let i = 0; i < count; i++) {
        const pt = particles[pCursor];
        pCursor = (pCursor + 1) % particles.length;
        pt.mesh.position.set(x, y, z);
        pt.mesh.material.color.setHex(colorHex);
        pt.mesh.scale.set(1, 1, 1);
        pt.mesh.visible = true;
        pt.vx = (Math.random() - 0.5) * sp;
        pt.vy = 2.0 + Math.random() * sp * 0.8;
        pt.vz = (Math.random() - 0.5) * sp;
        pt.life = 0.45 + Math.random() * 0.35;
        pt.maxLife = pt.life;
      }
    }

    /* HUD DOM refs */
    const elTime = stage.querySelector('[data-obby-time]');
    const elCp = stage.querySelector('[data-obby-cp]');
    const elBar = stage.querySelector('[data-obby-bar]');
    const elPct = stage.querySelector('[data-obby-pct]');
    const elBest = stage.querySelector('[data-obby-best]');
    const elBestWrap = stage.querySelector('[data-obby-best-wrap]');
    const elBanner = stage.querySelector('[data-obby-banner]');
    const elFlash = stage.querySelector('[data-obby-flash]');
    const joyZone = stage.querySelector('[data-joy-zone]');
    const joyKnob = stage.querySelector('[data-joy-knob]');
    const btnJump = stage.querySelector('[data-btn-jump]');
    const btnSprint = stage.querySelector('[data-btn-sprint]');

    let bannerTimer = 0;
    let flashTimer = 0;
    function showBanner(msg, cls) {
      if (!elBanner) return;
      elBanner.textContent = msg;
      elBanner.className = 'obby-banner show ' + (cls || '');
      bannerTimer = 1.65;
    }
    function flashHurt() {
      if (!elFlash) return;
      elFlash.classList.add('show');
      flashTimer = 0.32;
    }

    /* Input state (PC keyboard + mouse + real multitouch pointerId) */
    const ac = new AbortController();
    const sig = ac.signal;
    const keys = new Set();
    let pendingJump = false;

    let joyPointerId = null;
    let joyOriginX = 0, joyOriginY = 0;
    let joyX = 0, joyY = 0;
    let jumpPointerId = null;
    let sprintPointerId = null;
    let touchSprint = false;
    let camPointerId = null;
    let camLastX = 0;
    let camDragDelta = 0;

    function markTouchMode(e) {
      if (e && e.pointerType === 'touch') stage.classList.add('is-touch');
    }

    /* Keyboard */
    window.addEventListener('keydown', e => {
      const code = e.code;
      if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
        if (e.preventDefault) e.preventDefault();
      }
      if (code === 'Space' && !e.repeat) pendingJump = true;
      keys.add(code);
    }, { signal: sig });

    window.addEventListener('keyup', e => {
      keys.delete(e.code);
    }, { signal: sig });

    window.addEventListener('blur', () => {
      keys.clear();
      joyPointerId = null; joyX = 0; joyY = 0;
      jumpPointerId = null;
      sprintPointerId = null; touchSprint = false;
      camPointerId = null;
      if (joyKnob) joyKnob.style.transform = 'translate3d(0,0,0)';
      if (btnJump) btnJump.classList.remove('pressed');
      if (btnSprint) btnSprint.classList.remove('pressed');
    }, { signal: sig });

    /* Virtual Joystick (dynamic origin inside zone, dedicated pointerId) */
    const JOY_MAX_R = 46;
    function updateJoy(clientX, clientY) {
      const dx = clientX - joyOriginX;
      const dy = clientY - joyOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, JOY_MAX_R);
      const nx = dist > 0 ? (dx / dist) * (clamped / JOY_MAX_R) : 0;
      const ny = dist > 0 ? (dy / dist) * (clamped / JOY_MAX_R) : 0;
      const len = Math.hypot(nx, ny);
      if (len < 0.08) {
        joyX = 0; joyY = 0;
      } else {
        const scaled = Math.pow(Math.min(1, (len - 0.08) / 0.92), 1.15);
        joyX = (nx / len) * scaled;
        joyY = (-ny / len) * scaled; /* up on screen = forward (+1) */
      }
      if (joyKnob) {
        joyKnob.style.transform = 'translate3d(' + (nx * JOY_MAX_R).toFixed(1) + 'px,' + (ny * JOY_MAX_R).toFixed(1) + 'px,0)';
      }
    }

    if (joyZone) {
      joyZone.addEventListener('pointerdown', e => {
        markTouchMode(e);
        if (joyPointerId !== null) return;
        e.preventDefault();
        e.stopPropagation();
        joyPointerId = e.pointerId;
        const r = joyZone.getBoundingClientRect();
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        joyOriginX = clamp(e.clientX, cx - 22, cx + 22);
        joyOriginY = clamp(e.clientY, cy - 22, cy + 22);
        if (joyZone.setPointerCapture) {
          try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
        }
        joyZone.classList.add('active');
        updateJoy(e.clientX, e.clientY);
      }, { signal: sig });

      const endJoy = e => {
        if (e.pointerId !== joyPointerId) return;
        joyPointerId = null;
        joyX = 0; joyY = 0;
        joyZone.classList.remove('active');
        if (joyKnob) joyKnob.style.transform = 'translate3d(0,0,0)';
      };
      joyZone.addEventListener('pointermove', e => {
        if (e.pointerId !== joyPointerId) return;
        e.preventDefault();
        updateJoy(e.clientX, e.clientY);
      }, { signal: sig });
      joyZone.addEventListener('pointerup', endJoy, { signal: sig });
      joyZone.addEventListener('pointercancel', endJoy, { signal: sig });
      joyZone.addEventListener('lostpointercapture', endJoy, { signal: sig });
      joyZone.addEventListener('contextmenu', e => e.preventDefault(), { signal: sig });
    }

    /* Jump Button (dedicated pointerId) */
    if (btnJump) {
      btnJump.addEventListener('pointerdown', e => {
        markTouchMode(e);
        e.preventDefault();
        e.stopPropagation();
        jumpPointerId = e.pointerId;
        if (btnJump.setPointerCapture) {
          try { btnJump.setPointerCapture(e.pointerId); } catch (_) {}
        }
        btnJump.classList.add('pressed');
        pendingJump = true;
      }, { signal: sig });
      const endJump = e => {
        if (e.pointerId !== jumpPointerId) return;
        jumpPointerId = null;
        btnJump.classList.remove('pressed');
      };
      btnJump.addEventListener('pointerup', endJump, { signal: sig });
      btnJump.addEventListener('pointercancel', endJump, { signal: sig });
      btnJump.addEventListener('lostpointercapture', endJump, { signal: sig });
      btnJump.addEventListener('contextmenu', e => e.preventDefault(), { signal: sig });
    }

    /* Sprint Button (dedicated pointerId) */
    if (btnSprint) {
      btnSprint.addEventListener('pointerdown', e => {
        markTouchMode(e);
        e.preventDefault();
        e.stopPropagation();
        sprintPointerId = e.pointerId;
        if (btnSprint.setPointerCapture) {
          try { btnSprint.setPointerCapture(e.pointerId); } catch (_) {}
        }
        touchSprint = true;
        btnSprint.classList.add('pressed');
      }, { signal: sig });
      const endSprint = e => {
        if (e.pointerId !== sprintPointerId) return;
        sprintPointerId = null;
        touchSprint = false;
        btnSprint.classList.remove('pressed');
      };
      btnSprint.addEventListener('pointerup', endSprint, { signal: sig });
      btnSprint.addEventListener('pointercancel', endSprint, { signal: sig });
      btnSprint.addEventListener('lostpointercapture', endSprint, { signal: sig });
      btnSprint.addEventListener('contextmenu', e => e.preventDefault(), { signal: sig });
    }

    /* Camera orbit drag on open canvas area (mouse or upper/free touch zone) */
    if (canvas) {
      canvas.addEventListener('pointerdown', e => {
        markTouchMode(e);
        if (camPointerId !== null) return;
        camPointerId = e.pointerId;
        camLastX = e.clientX;
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }
      }, { signal: sig });
      canvas.addEventListener('pointermove', e => {
        if (e.pointerId !== camPointerId) return;
        const dx = e.clientX - camLastX;
        camLastX = e.clientX;
        const delta = -dx * (e.pointerType === 'touch' ? 0.0105 : 0.0065);
        camDragDelta += delta;
        sim.camVel = clamp(delta * 40, -3.5, 3.5);
      }, { signal: sig });
      const endCam = e => {
        if (e.pointerId !== camPointerId) return;
        camPointerId = null;
      };
      canvas.addEventListener('pointerup', endCam, { signal: sig });
      canvas.addEventListener('pointercancel', endCam, { signal: sig });
      canvas.addEventListener('lostpointercapture', endCam, { signal: sig });
      canvas.addEventListener('contextmenu', e => e.preventDefault(), { signal: sig });
    }

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(stage);
    }
    window.addEventListener('resize', handleResize, { signal: sig });

    /* Initial HUD sync */
    api.setScore(0);
    api.setLives(INITIAL_LIVES);
    api.setTime(0);
    api.setStatus('CP 0/' + sim.cpTotal + ' · 0%');

    /* Smooth third-person camera state */
    const CAM_DIST = 9.2;
    const CAM_HEIGHT = 4.6;
    const initCamX = sim.px + Math.sin(sim.camYaw) * CAM_DIST;
    const initCamY = sim.py + CAM_HEIGHT;
    const initCamZ = sim.pz + Math.cos(sim.camYaw) * CAM_DIST;
    camera.position.set(initCamX, initCamY, initCamZ);
    camera.lookAt(sim.px, sim.py + 1.4, sim.pz);

    let animPhase = 0;
    let squashY = 1;
    let sparkAcc = 0;
    let trailAcc = 0;
    let lastNow = performance.now();
    let lastHudSec = -1;
    let lastHudStatus = '';
    let rafId = 0;
    let destroyed = false;
    let finished = false;

    function syncVisuals(dt) {
      /* Moving platforms */
      for (const p of course.platforms) {
        const m = platformMeshes.get(p.id);
        if (m) m.position.set(p.cx, p.cy, p.cz);
      }
      /* Rotating beams */
      for (const b of course.beams) {
        const m = beamMeshes.get(b.id);
        if (m) m.rotation.y = b.angle;
      }
      /* Pushers */
      for (const k of course.pushers) {
        const m = pusherMeshes.get(k.id);
        if (m) m.position.set(k.cx, k.cy, k.cz);
      }
      /* Animated PBR lava flow & thermal pulse */
      if (pbrLava) pbrLava.update(sim.time);
      if (pbrAbyssLava) pbrAbyssLava.update(sim.time * 0.55);
      const lavaPulse = 1.05 + Math.sin(sim.time * 4.2) * 0.32;
      for (let i = 0; i < lavaMats.length; i++) {
        lavaMats[i].emissiveIntensity = lavaPulse;
      }
      /* Checkpoint beacons bobbing */
      cpBeaconMeshes.forEach(b => {
        b.gem.rotation.y += dt * 1.9;
        b.gem.position.y = 3.1 + Math.sin(sim.time * 2.8) * 0.16;
      });
      /* Summit crown & portal */
      if (goalGroup._portal) goalGroup._portal.rotation.y = sim.time * 1.1;
      if (goalGroup._crown) {
        goalGroup._crown.rotation.y = -sim.time * 1.7;
        goalGroup._crown.position.y = 2.0 + Math.sin(sim.time * 2.4) * 0.22;
      }
      /* Floating sky cubes */
      for (let i = 0; i < decoMeshes.length; i++) {
        const d = decoMeshes[i];
        d.mesh.position.y = d.baseY + Math.sin(sim.time * 0.8 + d.phase) * 0.55;
        d.mesh.rotation.y += dt * 0.25;
      }

      /* Avatar position, lean, squash/stretch, eye blink & jetpack glow */
      player.position.set(sim.px, sim.py, sim.pz);
      player.rotation.y = sim.facing;

      const horizSpeed = Math.hypot(sim.vx, sim.vz);
      const isBoosting = horizSpeed > 8.6 || (!sim.grounded && sim.vy > 2.5);
      const targetTilt = sim.grounded
        ? clamp(horizSpeed * 0.022, 0, 0.22)
        : clamp(-sim.vy * 0.012, -0.18, 0.2);
      bodyRoot.rotation.x += (targetTilt - bodyRoot.rotation.x) * Math.min(1, dt * 12 + 0.08);

      squashY += (1 - squashY) * Math.min(1, dt * 11 + 0.05);
      const xzSq = 1 / Math.sqrt(Math.max(0.65, squashY));
      bodyRoot.scale.set(xzSq, squashY, xzSq);

      const blink = (sim.time % 3.8) > 3.68;
      const eyeSy = blink ? 0.15 : (!sim.grounded ? 1.25 : 1);
      leftEye.scale.y = eyeSy;
      rightEye.scale.y = eyeSy;

      const flScale = isBoosting ? (1.15 + Math.sin(sim.time * 42) * 0.25) : 0.48;
      leftFlame.scale.set(isBoosting ? 1.0 : 0.6, flScale, isBoosting ? 1.0 : 0.6);
      rightFlame.scale.set(isBoosting ? 1.0 : 0.6, flScale, isBoosting ? 1.0 : 0.6);
      thrusterGlowMat.emissiveIntensity = isBoosting ? 1.6 : 0.75;

      if (sim.grounded) {
        if (horizSpeed > 0.3) {
          animPhase += dt * (7.5 + horizSpeed * 0.9);
          const swing = Math.sin(animPhase) * Math.min(0.9, horizSpeed * 0.095);
          leftLeg.rotation.x = swing;
          rightLeg.rotation.x = -swing;
          leftArm.rotation.x = -swing * 0.85;
          rightArm.rotation.x = swing * 0.85;
          bodyRoot.position.y = Math.abs(Math.cos(animPhase)) * 0.06;
        } else {
          leftLeg.rotation.x *= 0.8;
          rightLeg.rotation.x *= 0.8;
          leftArm.rotation.x *= 0.8;
          rightArm.rotation.x *= 0.8;
          bodyRoot.position.y = Math.sin(sim.time * 3.0) * 0.025;
        }
      } else {
        const airTilt = clamp(sim.vy * 0.04, -0.5, 0.55);
        leftLeg.rotation.x = 0.45;
        rightLeg.rotation.x = -0.35;
        leftArm.rotation.x = -1.1 + airTilt * 0.4;
        rightArm.rotation.x = -1.1 - airTilt * 0.4;
        bodyRoot.position.y = 0;
      }

      /* Projected drop shadow directly below player */
      const heightAbove = sim.py - sim.shadowY;
      if (heightAbove >= -0.2 && heightAbove < 14) {
        dropShadow.visible = true;
        dropShadow.position.set(sim.px, sim.shadowY + 0.04, sim.pz);
        const s = clamp(1.0 - heightAbove * 0.055, 0.45, 1.05);
        dropShadow.scale.set(s, s, 1);
        shadowMat.opacity = clamp(0.48 - heightAbove * 0.032, 0.12, 0.48);
      } else {
        dropShadow.visible = false;
      }

      /* Directional light shadow frustum follows player up the tower */
      if (dirLight.target) {
        dirLight.target.position.set(sim.px, sim.py, sim.pz);
        dirLight.position.set(sim.px + sunDir.x * 32, sim.py + Math.max(22, sunDir.y * 36), sim.pz + sunDir.z * 32);
      }

      /* Smooth third-person camera follow + dynamic FOV & speed lines */
      const targetCamX = sim.px + Math.sin(sim.camYaw) * CAM_DIST;
      const targetCamY = sim.py + CAM_HEIGHT;
      const targetCamZ = sim.pz + Math.cos(sim.camYaw) * CAM_DIST;
      const follow = 1 - Math.exp(-9.5 * dt);
      camera.position.x += (targetCamX - camera.position.x) * follow;
      camera.position.y += (targetCamY - camera.position.y) * follow;
      camera.position.z += (targetCamZ - camera.position.z) * follow;
      camera.lookAt(sim.px, sim.py + 1.45, sim.pz);

      const speedFactor = clamp(Math.max(0, (horizSpeed - 8.4) / 3.0) + Math.max(0, (-sim.vy - 13) / 14), 0, 1);
      if ('fov' in camera && typeof camera.updateProjectionMatrix === 'function') {
        const targetFov = 60 + speedFactor * 6.5;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8 + 0.05);
          camera.updateProjectionMatrix();
        }
      }
      if (speedFx) speedFx.update(speedFactor * (quality.tier === 'low' ? 0.55 : 0.9));

      /* Atmospheric sky dome tracks camera */
      if (sky) sky.update(camera.position, sim.time);

      /* GPU particles (lava embers + jetpack boost trails) or cube fallback */
      if (gpuParticles && gpuParticles.supported) {
        if (dt > 0) {
          sparkAcc += dt;
          if (sparkAcc >= (quality.tier === 'low' ? 0.16 : 0.08)) {
            sparkAcc = 0;
            const lv = course.lavaZones[Math.floor(Math.random() * course.lavaZones.length)];
            if (lv) {
              gpuParticles.emitTrail(
                lv.x + (Math.random() - 0.5) * lv.w,
                lv.y + 0.2,
                lv.z + (Math.random() - 0.5) * lv.d,
                Math.random() > 0.35 ? 0xff7b00 : 0xfde047,
                { count: 1, size: 0.45, life: 1.05, gravity: 2.2, vy: 1.5, jitter: 0.25 }
              );
            }
          }
          if (isBoosting) {
            trailAcc += dt;
            if (trailAcc >= 0.04) {
              trailAcc = 0;
              const bx = sim.px + Math.sin(sim.facing) * 0.36;
              const bz = sim.pz + Math.cos(sim.facing) * 0.36;
              gpuParticles.emitTrail(bx, sim.py + 0.65, bz, 0x00e5ff, {
                count: 2, size: 0.44, life: 0.36, gravity: -2.0, vy: -1.4, jitter: 0.28
              });
            }
          }
          gpuParticles.update(dt, sim.time);
        }
      } else {
        for (let i = 0; i < particles.length; i++) {
          const pt = particles[i];
          if (!pt.mesh.visible) continue;
          pt.life -= dt;
          if (pt.life <= 0) { pt.mesh.visible = false; continue; }
          pt.vy += -18 * dt;
          pt.mesh.position.x += pt.vx * dt;
          pt.mesh.position.y += pt.vy * dt;
          pt.mesh.position.z += pt.vz * dt;
          const sc = clamp(pt.life / pt.maxLife, 0.1, 1);
          pt.mesh.scale.set(sc, sc, sc);
        }
      }

      /* Overlay banners / flash timers */
      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0 && elBanner) elBanner.className = 'obby-banner';
      }
      if (flashTimer > 0) {
        flashTimer -= dt;
        if (flashTimer <= 0 && elFlash) elFlash.classList.remove('show');
      }
    }

    function handleEvents(events) {
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'jump') {
          api.beep('jump');
          squashY = 1.24;
          spawnBurst(ev.x, ev.y, ev.z, 0x67e8f9, 10, 4.2);
        } else if (ev.type === 'land') {
          api.beep('land');
          squashY = 0.78;
          spawnBurst(ev.x, ev.y, ev.z, 0xe2e8f0, 8, 3.4);
        } else if (ev.type === 'knockback') {
          api.beep('hit');
          squashY = 0.72;
          spawnBurst(ev.x, ev.y, ev.z, 0xfbbf24, 14, 6.4);
          showBanner('¡GOLPE!', 'warn');
        } else if (ev.type === 'checkpoint') {
          api.beep('clear');
          api.setScore(sim.score);
          spawnBurst(ev.x, ev.y, ev.z, 0x34d399, 24, 7.2);
          showBanner('CHECKPOINT ' + ev.cpIndex + '/' + sim.cpTotal + ' · +500', 'ok');
          const b = cpBeaconMeshes.get(ev.cpIndex);
          if (b) {
            b.gemMat.color.setHex(0x34d399);
            b.gemMat.emissive.setHex(0x10b981);
            b.padMat.color.setHex(0x6ee7b7);
            b.platMat.color.setHex(0x10b981);
            b.platMat.emissiveIntensity = 0.55;
          }
        } else if (ev.type === 'hurt') {
          api.beep('bad');
          api.setLives(sim.lives);
          flashHurt();
          spawnBurst(sim.px, sim.py + 0.5, sim.pz, 0xff5a1f, 18, 6.8);
          showBanner(ev.reason === 'lava' ? '¡LAVA! -1 VIDA' : '¡CAÍDA! -1 VIDA', 'bad');
        } else if (ev.type === 'win') {
          api.beep('win');
          api.setScore(ev.score);
          const best = saveBestTime(ev.elapsed);
          if (best != null && elBest) {
            elBest.textContent = fmtTime(best);
            if (elBestWrap) elBestWrap.classList.remove('hide');
          }
          spawnBurst(ev.x, ev.y, ev.z, 0xfacc15, 42, 9.8);
          showBanner('¡CIMA CONQUISTADA!', 'ok');
        } else if (ev.type === 'lose' && !finished) {
          finished = true;
          api.end(ev.score, { win: false });
        } else if (ev.type === 'finish_win' && !finished) {
          finished = true;
          api.end(ev.score, { win: true });
        }
      }
    }

    function updateHudDom() {
      if (elTime) elTime.textContent = fmtTime(sim.elapsed);
      if (elCp) elCp.textContent = 'CP ' + sim.cpIndex + '/' + sim.cpTotal;
      if (elBar) elBar.style.width = sim.progress + '%';
      if (elPct) elPct.textContent = sim.progress + '%';

      const sec = Math.floor(sim.elapsed);
      if (sec !== lastHudSec) {
        lastHudSec = sec;
        api.setTime(sec);
      }
      const st = 'CP ' + sim.cpIndex + '/' + sim.cpTotal + ' · ' + sim.progress + '%';
      if (st !== lastHudStatus) {
        lastHudStatus = st;
        api.setStatus(st);
      }
    }

    function loop(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(loop);

      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      if (api.paused || finished) {
        renderer.render(scene, camera);
        return;
      }

      const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + joyY;
      const right = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + joyX;
      const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprint;
      const camKeys = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);
      const camDelta = camKeys * CAM_ROT_SPEED * dt + camDragDelta;
      camDragDelta = 0;
      const jumpPressed = pendingJump;
      pendingJump = false;

      const events = ctrl.step(dt, { forward: fwd, right, sprint, jumpPressed, camDelta });
      handleEvents(events);
      syncVisuals(dt);
      updateHudDom();
      renderer.render(scene, camera);
    }

    syncVisuals(0);
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(loop);

    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        ac.abort();
        if (ro) { ro.disconnect(); ro = null; }
        if (speedFx) speedFx.dispose();
        if (gpuParticles) gpuParticles.dispose();
        if (sky) sky.dispose();
        pbrSets.forEach(s => s.dispose());
        disposeObject3D(scene, scene);
        if (renderer && typeof renderer.dispose === 'function') renderer.dispose();
        container.innerHTML = '';
      }
    };
  };

  GAMES.obby._course = buildCourse;
  GAMES.obby._createSim = createSim;
  GAMES.obby._constants = { INITIAL_LIVES, GRAVITY, JUMP_VEL, WALK_SPEED, SPRINT_SPEED, COYOTE_TIME, JUMP_BUFFER };
})();

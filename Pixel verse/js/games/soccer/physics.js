/* PIXELVERSE — PIXEL SOCCER 3D deterministic physics, match rules, tournament & training (UMD)
   Zero Three.js dependency so Fase 18B Online 1v1 / 2v2 server/client can reuse it directly. */
(function (root, factory) {
  const deps = typeof module === 'object' && module.exports
    ? { stadiums: require('./stadiums'), characters: require('./characters'), ai: require('./ai') }
    : { stadiums: root.PV_SOCCER.stadiums, characters: root.PV_SOCCER.characters, ai: root.PV_SOCCER.ai };
  const api = factory(deps.stadiums, deps.characters, deps.ai);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_SOCCER = root.PV_SOCCER || {};
    root.PV_SOCCER.physics = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (ST, CH, AI) {
  'use strict';

  const FIELD = ST.FIELD;
  const GRAVITY = -26.0;
  const BALL_RESTITUTION = 0.62;
  const POST_RESTITUTION = 0.78;
  const NET_DAMPING = 0.22;
  const PLAYER_RADIUS = 0.72;
  const PLAYER_GRAVITY = -24.0;
  const DIFFICULTIES = ['easy', 'normal', 'hard'];
  const DRILLS = [
    { id: 'shooting', name: 'Tiros a Portería', desc: 'Acierta a las dianas luminosas superando al portero (10 tiros).' },
    { id: 'passing', name: 'Pases de Precisión', desc: 'Envía el balón a los anillos iluminados para encadenar combos (10 objetivos).' },
    { id: 'penalties', name: 'Tanda de Penaltis', desc: '5 penaltis decisivos contra el portero IA.' }
  ];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /* Cylinder-vs-sphere collision for vertical goalposts */
  function collideVerticalPost(ball, px, pz, events) {
    const r = ball.radius;
    const minDist = r + FIELD.postRadius;
    if (ball.y > FIELD.goalHeight + minDist) return false;
    const dx = ball.x - px;
    const dz = ball.z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minDist * minDist || d2 < 1e-8) return false;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const nz = dz / d;
    // Push outside post surface
    ball.x = px + nx * minDist;
    ball.z = pz + nz * minDist;
    const vn = ball.vx * nx + ball.vz * nz;
    if (vn < 0) {
      ball.vx -= (1 + POST_RESTITUTION) * vn * nx;
      ball.vz -= (1 + POST_RESTITUTION) * vn * nz;
      if (events) events.push({ type: 'post_hit', x: px, y: ball.y, z: pz, speed: Math.abs(vn) });
      return true;
    }
    return false;
  }

  /* Horizontal crossbar cylinder-vs-sphere collision */
  function collideCrossbar(ball, cx, events) {
    const r = ball.radius;
    const minDist = r + FIELD.postRadius;
    if (Math.abs(ball.z) > FIELD.goalHalfWidth + minDist) return false;
    const dx = ball.x - cx;
    const dy = ball.y - FIELD.goalHeight;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minDist * minDist || d2 < 1e-8) return false;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    ball.x = cx + nx * minDist;
    ball.y = FIELD.goalHeight + ny * minDist;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + POST_RESTITUTION) * vn * nx;
      ball.vy -= (1 + POST_RESTITUTION) * vn * ny;
      if (events) events.push({ type: 'post_hit', x: cx, y: FIELD.goalHeight, z: ball.z, speed: Math.abs(vn) });
      return true;
    }
    return false;
  }

  /* Deterministic 3D ball physics with substepping to prevent tunneling on power shots */
  function stepBallPhysics(ball, dt, events, opts) {
    const o = opts || {};
    const safeDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
    if (safeDt <= 0) return null;

    const r = ball.radius || FIELD.ballRadius;
    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    const steps = Math.max(1, Math.min(10, Math.ceil((speed * safeDt) / Math.max(0.12, r * 0.45))));
    const subDt = safeDt / steps;
    let scoredTeam = null;

    for (let s = 0; s < steps; s++) {
      // Gravity & subtle air drag
      ball.vy += GRAVITY * subDt;
      const airDrag = Math.max(0, 1 - 0.18 * subDt);
      ball.vx *= airDrag;
      ball.vz *= airDrag;

      // Advance position
      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;
      ball.z += ball.vz * subDt;

      // Visual physical spin accumulation (roll matches horizontal velocity)
      ball.rotZ = (ball.rotZ || 0) - (ball.vx * subDt) / r;
      ball.rotX = (ball.rotX || 0) + (ball.vz * subDt) / r;

      // Ground bounce & turf rolling friction
      if (ball.y < r) {
        ball.y = r;
        if (ball.vy < -1.1) {
          if (events && Math.abs(ball.vy) > 2.2) events.push({ type: 'bounce', speed: Math.abs(ball.vy) });
          ball.vy = -ball.vy * BALL_RESTITUTION;
          ball.vx *= 0.92;
          ball.vz *= 0.92;
        } else {
          ball.vy = 0;
          const groundFric = Math.exp(-1.85 * subDt);
          ball.vx *= groundFric;
          ball.vz *= groundFric;
          if (Math.hypot(ball.vx, ball.vz) < 0.08) {
            ball.vx = 0; ball.vz = 0; ball.isPowerShot = false;
          }
        }
      }

      // Cool down power shot visual flag when speed falls
      if (ball.isPowerShot && Math.hypot(ball.vx, ball.vy, ball.vz) < 16) {
        ball.isPowerShot = false;
      }

      // Side touchline boundaries
      if (ball.z > FIELD.halfWidth - r) {
        ball.z = FIELD.halfWidth - r;
        if (ball.vz > 0) ball.vz = -ball.vz * 0.68;
      } else if (ball.z < -FIELD.halfWidth + r) {
        ball.z = -FIELD.halfWidth + r;
        if (ball.vz < 0) ball.vz = -ball.vz * 0.68;
      }

      // Post & crossbar cylinder-sphere collisions (checked on BOTH goals)
      const sides = [-1, 1];
      for (let i = 0; i < sides.length; i++) {
        const sx = sides[i] * FIELD.halfLength;
        collideVerticalPost(ball, sx, -FIELD.goalHalfWidth, events);
        collideVerticalPost(ball, sx, FIELD.goalHalfWidth, events);
        collideCrossbar(ball, sx, events);
      }

      // Check goal mouth vs back wall
      const insideGoalMouth = Math.abs(ball.z) < (FIELD.goalHalfWidth - 0.08) && ball.y < (FIELD.goalHeight - 0.06);
      const inGoalCorridor = Math.abs(ball.z) < FIELD.goalHalfWidth && ball.y < FIELD.goalHeight;

      if (ball.x > FIELD.halfLength - r) {
        if (inGoalCorridor) {
          // Goal scored for HOME (team 0) once center crosses line
          if (!o.ignoreGoals && scoredTeam === null && ball.x > FIELD.halfLength + 0.12 && insideGoalMouth) {
            scoredTeam = 0;
          }
          // Contain inside rear & side goal nets
          const maxGoalX = FIELD.halfLength + FIELD.goalDepth - r;
          if (ball.x > maxGoalX) {
            ball.x = maxGoalX;
            ball.vx = -Math.abs(ball.vx) * NET_DAMPING;
            ball.vz *= 0.45;
          }
          if (Math.abs(ball.x) > FIELD.halfLength) {
            if (ball.z > FIELD.goalHalfWidth - r) { ball.z = FIELD.goalHalfWidth - r; ball.vz = -Math.abs(ball.vz) * NET_DAMPING; }
            if (ball.z < -FIELD.goalHalfWidth + r) { ball.z = -FIELD.goalHalfWidth + r; ball.vz = Math.abs(ball.vz) * NET_DAMPING; }
            if (ball.y > FIELD.goalHeight - r) { ball.y = FIELD.goalHeight - r; ball.vy = -Math.abs(ball.vy) * NET_DAMPING; }
          }
        } else {
          // End line bounce outside goal frame
          ball.x = FIELD.halfLength - r;
          if (ball.vx > 0) ball.vx = -ball.vx * 0.65;
        }
      } else if (ball.x < -FIELD.halfLength + r) {
        if (inGoalCorridor) {
          // Goal scored for AWAY (team 1) once center crosses line
          if (!o.ignoreGoals && scoredTeam === null && ball.x < -FIELD.halfLength - 0.12 && insideGoalMouth) {
            scoredTeam = 1;
          }
          const minGoalX = -(FIELD.halfLength + FIELD.goalDepth - r);
          if (ball.x < minGoalX) {
            ball.x = minGoalX;
            ball.vx = Math.abs(ball.vx) * NET_DAMPING;
            ball.vz *= 0.45;
          }
          if (Math.abs(ball.x) > FIELD.halfLength) {
            if (ball.z > FIELD.goalHalfWidth - r) { ball.z = FIELD.goalHalfWidth - r; ball.vz = -Math.abs(ball.vz) * NET_DAMPING; }
            if (ball.z < -FIELD.goalHalfWidth + r) { ball.z = -FIELD.goalHalfWidth + r; ball.vz = Math.abs(ball.vz) * NET_DAMPING; }
            if (ball.y > FIELD.goalHeight - r) { ball.y = FIELD.goalHeight - r; ball.vy = -Math.abs(ball.vy) * NET_DAMPING; }
          }
        } else {
          ball.x = -FIELD.halfLength + r;
          if (ball.vx < 0) ball.vx = -ball.vx * 0.65;
        }
      }
    }

    return scoredTeam;
  }

  /* 4v4 formation kickoff positions (home faces +X, away mirrored) */
  const FORMATION = [
    { role: 'gk', x: -29.2, z: 0, number: 1 },
    { role: 'def', x: -17.5, z: 0, number: 4 },
    { role: 'mid', x: -8.5, z: 7.5, number: 8 },
    { role: 'fwd', x: -3.2, z: -2.0, number: 10 }
  ];

  function createMatchSim(opts) {
    const o = opts || {};
    const homeTeam = CH.getTeam(o.homeTeamId || 'pixel_fc');
    const awayTeam = CH.getTeam(o.awayTeamId || 'neon_united');
    const difficulty = DIFFICULTIES.includes(o.difficulty) ? o.difficulty : 'normal';
    const durationSec = Math.max(30, Number(o.durationSec) || 180);
    const knockout = !!o.knockout;

    const ball = {
      x: 0, y: FIELD.ballRadius, z: 0,
      vx: 0, vy: 0, vz: 0,
      radius: FIELD.ballRadius,
      rotX: 0, rotZ: 0,
      ownerId: null,
      lastTouchId: null,
      lastTouchTeam: null,
      isPowerShot: false,
      kickCooldown: 0
    };

    const players = [];
    const makePlayer = (teamIdx, teamDef, slot, idx) => {
      const side = teamIdx === 0 ? 1 : -1;
      const hx = slot.x * side;
      const hz = slot.z * side;
      return {
        id: (teamIdx === 0 ? 'h_' : 'a_') + slot.role,
        team: teamIdx,
        teamDef,
        role: slot.role,
        number: (teamIdx === 0 && slot.role === 'fwd' && o.playerCustom) ? (o.playerCustom.number || 10) : slot.number,
        isHuman: teamIdx === 0 && idx === 3,
        isControlled: teamIdx === 0 && idx === 3,
        homeX: hx,
        homeZ: hz,
        x: hx,
        y: 0,
        z: hz,
        vx: 0,
        vy: 0,
        vz: 0,
        facing: teamIdx === 0 ? 0 : Math.PI,
        stamina: 100,
        shootCharge: 0,
        chargingShoot: false,
        kickAnimTimer: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        celebrateTimer: 0,
        prevPass: false,
        prevLongPass: false,
        prevTackle: false,
        prevJump: false,
        prevSwitch: false,
        prevShoot: false
      };
    };

    FORMATION.forEach((slot, i) => players.push(makePlayer(0, homeTeam, slot, i)));
    FORMATION.forEach((slot, i) => players.push(makePlayer(1, awayTeam, slot, i)));

    const sim = {
      homeTeam,
      awayTeam,
      difficulty,
      durationSec,
      knockout,
      stadiumId: o.stadiumId || 'pixel_arena',
      score: [0, 0],
      timeLeft: durationSec,
      elapsedSec: 0,
      phase: 'playing', // playing | goal | finished
      goalTimer: 0,
      lastScorer: null,
      lastGoalTeam: null,
      goldenGoal: false,
      stats: { shots: [0, 0], passes: [0, 0], tackles: [0, 0] },
      players,
      ball,
      controlledId: 'h_fwd',
      mode: 'match'
    };

    function resetKickoff(kickoffTeam) {
      ball.x = 0; ball.y = FIELD.ballRadius; ball.z = 0;
      ball.vx = 0; ball.vy = 0; ball.vz = 0;
      ball.ownerId = null;
      ball.isPowerShot = false;
      ball.kickCooldown = 0.25;
      players.forEach(p => {
        const pushBack = (p.role === 'fwd' && p.team !== kickoffTeam) ? -3.0 : 0;
        const dir = p.team === 0 ? 1 : -1;
        p.x = p.homeX + pushBack * dir;
        p.y = 0;
        p.z = p.homeZ;
        p.vx = 0; p.vy = 0; p.vz = 0;
        p.facing = p.team === 0 ? 0 : Math.PI;
        p.shootCharge = 0;
        p.chargingShoot = false;
        p.tackleTimer = 0;
        p.stunTimer = 0;
        p.celebrateTimer = 0;
      });
    }

    function getControlledPlayer() {
      return players.find(p => p.id === sim.controlledId) || players.find(p => p.team === 0 && p.role === 'fwd') || players[0];
    }

    function switchControlledPlayer(preferredTeam) {
      const team = preferredTeam != null ? preferredTeam : 0;
      const cur = getControlledPlayer();
      const candidates = players.filter(p => p.team === team && p.role !== 'gk' && p.id !== cur.id);
      if (!candidates.length) return cur;
      candidates.sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z));
      const next = candidates[0];
      players.forEach(p => { p.isControlled = p.id === next.id; p.isHuman = p.id === next.id; });
      sim.controlledId = next.id;
      return next;
    }

    function findBestPassTarget(passer, aimX, aimZ, isLong) {
      const mates = players.filter(p => p.team === passer.team && p.id !== passer.id);
      let best = null;
      let bestScore = -Infinity;
      const len = Math.hypot(aimX, aimZ) || 1;
      const ax = aimX / len, az = aimZ / len;
      for (let i = 0; i < mates.length; i++) {
        const m = mates[i];
        const dx = m.x - passer.x, dz = m.z - passer.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.2) continue;
        const align = (dx / d) * ax + (dz / d) * az;
        const distPref = isLong ? (d > 10 ? 0.6 : -0.3) : (d < 24 ? 0.4 : -0.4);
        const s = align * 2.0 + distPref;
        if (s > bestScore) { bestScore = s; best = m; }
      }
      return best;
    }

    function releaseKick(p, vx, vy, vz, isPower, events, kind) {
      ball.ownerId = null;
      ball.lastTouchId = p.id;
      ball.lastTouchTeam = p.team;
      ball.vx = vx;
      ball.vy = vy;
      ball.vz = vz;
      ball.isPowerShot = !!isPower;
      ball.kickCooldown = 0.28;
      p.kickAnimTimer = 0.26;
      if (kind === 'shot') sim.stats.shots[p.team]++;
      else if (kind === 'pass') sim.stats.passes[p.team]++;
      if (events) {
        events.push({
          type: isPower ? 'power_shot' : (kind === 'pass' ? 'pass' : 'kick'),
          team: p.team,
          playerId: p.id,
          x: ball.x, y: ball.y, z: ball.z
        });
      }
    }

    function updatePlayer(p, inp, dt, events) {
      const i = inp || {};
      if (p.kickAnimTimer > 0) p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);
      if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
      if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
      if (p.celebrateTimer > 0) p.celebrateTimer = Math.max(0, p.celebrateTimer - dt);

      // Vertical jump physics
      if (p.y > 0 || p.vy > 0) {
        p.vy += PLAYER_GRAVITY * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) { p.y = 0; p.vy = 0; }
      }

      // Switch player trigger (only human)
      if (i.switchPlayer && !p.prevSwitch && p.isControlled) {
        switchControlledPlayer(p.team);
      }
      p.prevSwitch = !!i.switchPlayer;

      // Active sliding tackle motion
      if (p.tackleTimer > 0) {
        p.tackleTimer = Math.max(0, p.tackleTimer - dt);
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        const drag = Math.exp(-3.2 * dt);
        p.vx *= drag;
        p.vz *= drag;
        // Steal ball on tackle contact
        const db = Math.hypot(ball.x - p.x, ball.z - p.z);
        if (db < 1.9 && ball.y < 1.5 && ball.ownerId !== p.id) {
          const prevOwner = players.find(o => o.id === ball.ownerId);
          if (prevOwner && prevOwner.team !== p.team) {
            prevOwner.stunTimer = 0.65;
            ball.ownerId = p.id;
            ball.lastTouchId = p.id;
            ball.lastTouchTeam = p.team;
            events.push({ type: 'tackle_steal', team: p.team, playerId: p.id });
          } else if (!prevOwner) {
            ball.ownerId = p.id;
            ball.lastTouchId = p.id;
            ball.lastTouchTeam = p.team;
          }
        }
      } else if (p.stunTimer <= 0) {
        const mx = clamp(Number(i.moveX) || 0, -1, 1);
        const mz = clamp(Number(i.moveZ) || 0, -1, 1);
        const mLen = Math.hypot(mx, mz);
        const wantSprint = !!i.sprint && mLen > 0.1 && p.stamina > 8;
        if (wantSprint) p.stamina = Math.max(0, p.stamina - 28 * dt);
        else p.stamina = Math.min(100, p.stamina + (mLen > 0.1 ? 14 : 24) * dt);

        const baseSpeed = p.role === 'gk' ? 9.0 : 9.8;
        const diffBonus = p.isControlled ? 1.04 : (difficulty === 'easy' ? 0.8 : (difficulty === 'hard' ? 1.05 : 0.93));
        const hasBallPenalty = ball.ownerId === p.id ? 0.92 : 1.0;
        const sprintMult = wantSprint ? 1.38 : 1.0;
        const maxSpd = baseSpeed * diffBonus * hasBallPenalty * sprintMult;

        if (mLen > 0.05) {
          const nx = mx / mLen, nz = mz / mLen;
          p.vx += (nx * maxSpd - p.vx) * Math.min(1, dt * 13);
          p.vz += (nz * maxSpd - p.vz) * Math.min(1, dt * 13);
          p.facing = Math.atan2(nz, nx);
        } else {
          const fr = Math.exp(-12 * dt);
          p.vx *= fr;
          p.vz *= fr;
        }
        p.x += p.vx * dt;
        p.z += p.vz * dt;
      }

      // Clamp players inside pitch apron
      p.x = clamp(p.x, -(FIELD.halfLength + 1.8), FIELD.halfLength + 1.8);
      p.z = clamp(p.z, -(FIELD.halfWidth + 1.2), FIELD.halfWidth + 1.2);

      // Jump / Header trigger
      if (i.jump && !p.prevJump && p.y <= 0.02 && p.stunTimer <= 0) {
        p.vy = 9.2;
        events.push({ type: 'jump', playerId: p.id });
      }
      p.prevJump = !!i.jump;

      // Defensive tackle trigger
      if (i.tackle && !p.prevTackle && p.tackleCooldown <= 0 && p.stunTimer <= 0 && ball.ownerId !== p.id) {
        p.tackleTimer = 0.34;
        p.tackleCooldown = 1.1;
        const spd = 16.5;
        p.vx = Math.cos(p.facing) * spd;
        p.vz = Math.sin(p.facing) * spd;
        sim.stats.tackles[p.team]++;
        events.push({ type: 'tackle', team: p.team, playerId: p.id });
      }
      p.prevTackle = !!i.tackle;

      const hasBall = ball.ownerId === p.id;
      const distBall = Math.hypot(ball.x - p.x, ball.z - p.z);
      const canKickLoose = !hasBall && distBall < 1.9 && ball.y < (p.y + 2.2) && ball.kickCooldown <= 0;

      // Short pass action
      if (i.pass && !p.prevPass && (hasBall || canKickLoose)) {
        const dirX = Math.cos(p.facing), dirZ = Math.sin(p.facing);
        const target = findBestPassTarget(p, dirX, dirZ, false);
        if (target) {
          const dx = target.x - ball.x, dz = target.z - ball.z;
          const d = Math.hypot(dx, dz) || 1;
          const spd = clamp(12 + d * 0.55, 13, 24);
          releaseKick(p, (dx / d) * spd, 1.4, (dz / d) * spd, false, events, 'pass');
          if (p.isControlled && target.team === p.team && target.role !== 'gk') {
            players.forEach(q => { q.isControlled = q.id === target.id; q.isHuman = q.id === target.id; });
            sim.controlledId = target.id;
          }
        } else {
          releaseKick(p, dirX * 19, 1.5, dirZ * 19, false, events, 'pass');
        }
      }
      p.prevPass = !!i.pass;

      // Long pass / lob cross (or switch player if without ball & human)
      if (i.longPass && !p.prevLongPass) {
        if (hasBall || canKickLoose) {
          const dirX = Math.cos(p.facing), dirZ = Math.sin(p.facing);
          const target = findBestPassTarget(p, dirX, dirZ, true);
          if (target) {
            const dx = target.x - ball.x, dz = target.z - ball.z;
            const d = Math.hypot(dx, dz) || 1;
            const spd = clamp(16 + d * 0.5, 18, 30);
            releaseKick(p, (dx / d) * spd, 7.6, (dz / d) * spd, false, events, 'pass');
          } else {
            releaseKick(p, dirX * 26, 8.2, dirZ * 26, false, events, 'pass');
          }
        } else if (p.isControlled) {
          switchControlledPlayer(p.team);
        }
      }
      p.prevLongPass = !!i.longPass;

      // Chargeable shot & Power Shot release
      if (i.shoot && (hasBall || canKickLoose || p.chargingShoot)) {
        p.chargingShoot = true;
        p.shootCharge = Math.min(1, p.shootCharge + dt * 1.45);
      } else if (p.chargingShoot && !i.shoot) {
        if (hasBall || canKickLoose) {
          const charge = clamp(p.shootCharge, 0.15, 1);
          const isPower = charge >= 0.65;
          const speed = 20 + charge * 20; // 23..40 m/s
          const loft = 2.2 + charge * 4.4 + (p.y > 0.2 ? 1.5 : 0);
          releaseKick(p, Math.cos(p.facing) * speed, loft, Math.sin(p.facing) * speed, isPower, events, 'shot');
        }
        p.chargingShoot = false;
        p.shootCharge = 0;
      }
      p.prevShoot = !!i.shoot;
    }

    function resolvePlayerCollisions() {
      const minD = PLAYER_RADIUS * 2;
      for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
          const a = players[i], b = players[j];
          const dx = b.x - a.x, dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d > 1e-4 && d < minD) {
            const push = (minD - d) * 0.5;
            const nx = dx / d, nz = dz / d;
            a.x -= nx * push; a.z -= nz * push;
            b.x += nx * push; b.z += nz * push;
          }
        }
      }
    }

    function resolveBallTouch(events) {
      if (ball.kickCooldown > 0) return;

      const owner = ball.ownerId ? players.find(p => p.id === ball.ownerId) : null;
      if (owner) {
        // Keep dribbled ball smoothly tucked in front of boots
        const targetX = owner.x + Math.cos(owner.facing) * 1.02;
        const targetZ = owner.z + Math.sin(owner.facing) * 1.02;
        ball.x += (targetX - ball.x) * 0.42;
        ball.z += (targetZ - ball.z) * 0.42;
        ball.y = FIELD.ballRadius;
        ball.vx = owner.vx;
        ball.vz = owner.vz;
        ball.vy = 0;
        ball.rotZ = (ball.rotZ || 0) - (owner.vx * 0.016) / ball.radius;
        ball.rotX = (ball.rotX || 0) + (owner.vz * 0.016) / ball.radius;

        // Check opponent interception
        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          if (p.id === owner.id || p.stunTimer > 0) continue;
          const d = Math.hypot(p.x - ball.x, p.z - ball.z);
          if (d < 1.15 && p.team !== owner.team) {
            ball.ownerId = p.id;
            ball.lastTouchId = p.id;
            ball.lastTouchTeam = p.team;
            owner.stunTimer = 0.25;
            events.push({ type: 'steal', team: p.team, playerId: p.id });
            break;
          }
        }
        return;
      }

      // Free ball pickup or high-speed GK/player deflection
      let closest = null;
      let minD = 1.25;
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (p.stunTimer > 0) continue;
        const d = Math.hypot(ball.x - p.x, ball.z - p.z);
        const reachY = p.role === 'gk' ? (p.y + 2.5) : (p.y + 2.0);
        if (d < (p.role === 'gk' ? 1.48 : minD) && ball.y < reachY) {
          minD = d;
          closest = p;
        }
      }

      if (closest) {
        const bSpd = Math.hypot(ball.vx, ball.vz);
        if (closest.role === 'gk' && bSpd > 14 && ball.lastTouchTeam !== closest.team) {
          // Goalkeeper save deflection!
          const dirX = closest.team === 0 ? 1 : -1;
          ball.vx = dirX * 13 + (Math.random() - 0.5) * 3;
          ball.vy = 4.2;
          ball.vz = (Math.random() - 0.5) * 14;
          ball.lastTouchId = closest.id;
          ball.lastTouchTeam = closest.team;
          ball.isPowerShot = false;
          ball.kickCooldown = 0.35;
          events.push({ type: 'save', team: closest.team, playerId: closest.id });
        } else if (ball.y < 1.65 && bSpd < 24) {
          // Close dribble control
          ball.ownerId = closest.id;
          ball.lastTouchId = closest.id;
          ball.lastTouchTeam = closest.team;
          ball.isPowerShot = false;
          if (closest.team === 0 && closest.role !== 'gk' && !closest.isControlled) {
            players.forEach(q => { q.isControlled = q.id === closest.id; q.isHuman = q.id === closest.id; });
            sim.controlledId = closest.id;
          }
          events.push({ type: 'touch', team: closest.team, playerId: closest.id });
        } else {
          // Crisp deflection off body / header
          const dx = ball.x - closest.x, dz = ball.z - closest.z;
          const d = Math.hypot(dx, dz) || 1;
          ball.vx = (dx / d) * Math.max(8, bSpd * 0.55);
          ball.vz = (dz / d) * Math.max(8, bSpd * 0.55);
          ball.lastTouchId = closest.id;
          ball.lastTouchTeam = closest.team;
          ball.kickCooldown = 0.16;
          events.push({ type: 'touch', team: closest.team, playerId: closest.id });
        }
      }
    }

    function step(dt, humanInput) {
      const events = [];
      const safeDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
      if (safeDt <= 0 || sim.phase === 'finished') return events;

      if (ball.kickCooldown > 0) ball.kickCooldown = Math.max(0, ball.kickCooldown - safeDt);

      // Goal celebration phase
      if (sim.phase === 'goal') {
        sim.goalTimer -= safeDt;
        stepBallPhysics(ball, safeDt, events, { ignoreGoals: true });
        players.forEach(p => { if (p.celebrateTimer > 0) p.celebrateTimer = Math.max(0, p.celebrateTimer - safeDt); });
        if (sim.goalTimer <= 0) {
          if (sim.goldenGoal) {
            sim.phase = 'finished';
            events.push({ type: 'whistle', kind: 'fulltime' });
          } else {
            const concededTeam = sim.lastGoalTeam === 0 ? 1 : 0;
            resetKickoff(concededTeam);
            sim.phase = 'playing';
            events.push({ type: 'whistle', kind: 'kickoff' });
          }
        }
        return events;
      }

      sim.elapsedSec += safeDt;
      if (!sim.goldenGoal) {
        sim.timeLeft = Math.max(0, sim.timeLeft - safeDt);
      }

      // Compute team AI assignments and update players
      const ctrl = getControlledPlayer();
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        const inp = p.id === ctrl.id ? (humanInput || {}) : AI.computeAIInput(p, sim, safeDt);
        updatePlayer(p, inp, safeDt, events);
      }
      resolvePlayerCollisions();

      // Update ball physics & control
      resolveBallTouch(events);
      if (!ball.ownerId) {
        const scored = stepBallPhysics(ball, safeDt, events, { ignoreGoals: false });
        if (scored === 0 || scored === 1) {
          sim.score[scored] += 1;
          sim.lastGoalTeam = scored;
          sim.lastScorer = ball.lastTouchId;
          sim.phase = 'goal';
          sim.goalTimer = 2.6;
          players.forEach(p => {
            if (p.team === scored) p.celebrateTimer = 2.5;
          });
          events.push({ type: 'goal', team: scored, score: sim.score.slice(), scorerId: ball.lastTouchId });
          return events;
        }
      }

      // Full-time check
      if (!sim.goldenGoal && sim.timeLeft <= 0) {
        if (sim.knockout && sim.score[0] === sim.score[1]) {
          sim.goldenGoal = true;
          events.push({ type: 'golden_goal' });
        } else {
          sim.phase = 'finished';
          events.push({ type: 'whistle', kind: 'fulltime' });
        }
      }

      return events;
    }

    resetKickoff(0);

    return {
      sim,
      step,
      resetKickoff,
      switchControlledPlayer,
      getControlledPlayer
    };
  }

  /* Knockout tournament bracket (8 teams: Quarters -> Semis -> Final) */
  function createTournament(opts) {
    const o = opts || {};
    const playerTeam = CH.getTeam(o.playerTeamId || 'pixel_fc');
    const others = CH.TEAMS.filter(t => t.id !== playerTeam.id);
    const pool = [playerTeam, ...others.slice(0, 7)];
    return {
      active: true,
      difficulty: o.difficulty || 'normal',
      stadiumId: o.stadiumId || 'pixel_arena',
      playerTeamId: playerTeam.id,
      round: 0, // 0 = QF, 1 = SF, 2 = Final, 3 = Finished
      eliminated: false,
      champion: false,
      quarters: [
        { home: pool[0], away: pool[1], score: null, winner: null, isPlayer: true },
        { home: pool[2], away: pool[3], score: null, winner: null, isPlayer: false },
        { home: pool[4], away: pool[5], score: null, winner: null, isPlayer: false },
        { home: pool[6], away: pool[7], score: null, winner: null, isPlayer: false }
      ],
      semis: [],
      final: null
    };
  }

  function simBotScore(seedIdx) {
    const a = 1 + ((seedIdx * 7 + 3) % 3);
    let b = ((seedIdx * 5 + 1) % 3);
    if (a === b) b += 1;
    return [a, b];
  }

  function getNextTournamentMatch(cup) {
    if (!cup || cup.round >= 3 || cup.eliminated) return null;
    if (cup.round === 0) return cup.quarters.find(m => m.isPlayer);
    if (cup.round === 1) return cup.semis.find(m => m.isPlayer);
    if (cup.round === 2) return cup.final;
    return null;
  }

  function recordTournamentMatch(cup, homeGoals, awayGoals) {
    const h = Math.max(0, Math.floor(Number(homeGoals) || 0));
    const a = Math.max(0, Math.floor(Number(awayGoals) || 0));
    const safeH = h === a ? h + 1 : h; // knockout tie resolved in favor of extra-time goal
    const won = safeH > a;

    if (cup.round === 0) {
      cup.quarters.forEach((m, i) => {
        if (m.isPlayer) {
          m.score = [safeH, a];
          m.winner = won ? m.home : m.away;
        } else {
          const [g1, g2] = simBotScore(i + 1);
          m.score = [g1, g2];
          m.winner = g1 > g2 ? m.home : m.away;
        }
      });
      cup.semis = [
        { home: cup.quarters[0].winner, away: cup.quarters[1].winner, score: null, winner: null, isPlayer: cup.quarters[0].winner.id === cup.playerTeamId },
        { home: cup.quarters[2].winner, away: cup.quarters[3].winner, score: null, winner: null, isPlayer: false }
      ];
      cup.round = won ? 1 : 3;
      if (!won) cup.eliminated = true;
    } else if (cup.round === 1) {
      cup.semis.forEach((m, i) => {
        if (m.isPlayer) {
          m.score = [safeH, a];
          m.winner = won ? m.home : m.away;
        } else {
          const [g1, g2] = simBotScore(i + 11);
          m.score = [g1, g2];
          m.winner = g1 > g2 ? m.home : m.away;
        }
      });
      cup.final = {
        home: cup.semis[0].winner,
        away: cup.semis[1].winner,
        score: null,
        winner: null,
        isPlayer: cup.semis[0].winner.id === cup.playerTeamId
      };
      cup.round = won ? 2 : 3;
      if (!won) cup.eliminated = true;
    } else if (cup.round === 2 && cup.final) {
      cup.final.score = [safeH, a];
      cup.final.winner = won ? cup.final.home : cup.final.away;
      cup.round = 3;
      cup.champion = won;
      cup.eliminated = !won;
    }

    return {
      won,
      round: cup.round,
      champion: cup.champion,
      eliminated: cup.eliminated,
      nextMatch: getNextTournamentMatch(cup)
    };
  }

  /* Interactive Training Drills (shooting, passing, penalties) */
  function createTrainingSim(drillId, opts) {
    const o = opts || {};
    const drill = DRILLS.find(d => d.id === drillId) || DRILLS[0];
    const team = CH.getTeam(o.homeTeamId || 'pixel_fc');
    const away = CH.getTeam('neon_united');
    const maxAttempts = drill.id === 'penalties' ? 5 : 10;

    const ball = {
      x: 0, y: FIELD.ballRadius, z: 0,
      vx: 0, vy: 0, vz: 0,
      radius: FIELD.ballRadius,
      rotX: 0, rotZ: 0,
      ownerId: null,
      lastTouchId: null,
      lastTouchTeam: null,
      isPowerShot: false,
      kickCooldown: 0
    };

    const player = {
      id: 'h_fwd', team: 0, teamDef: team, role: 'fwd', number: 10,
      isHuman: true, isControlled: true,
      x: 10, y: 0, z: 0, vx: 0, vy: 0, vz: 0, facing: 0,
      stamina: 100, shootCharge: 0, chargingShoot: false,
      kickAnimTimer: 0, tackleTimer: 0, tackleCooldown: 0, stunTimer: 0, celebrateTimer: 0,
      prevPass: false, prevLongPass: false, prevTackle: false, prevJump: false, prevSwitch: false, prevShoot: false
    };

    const gk = {
      id: 'a_gk', team: 1, teamDef: away, role: 'gk', number: 1,
      isHuman: false, isControlled: false,
      x: FIELD.halfLength - 1.5, y: 0, z: 0, vx: 0, vy: 0, vz: 0, facing: Math.PI,
      stamina: 100, shootCharge: 0, chargingShoot: false,
      kickAnimTimer: 0, tackleTimer: 0, tackleCooldown: 0, stunTimer: 0, celebrateTimer: 0
    };

    const targets = [];
    function spawnTarget(attemptIdx) {
      targets.length = 0;
      if (drill.id === 'shooting') {
        const zOpts = [-3.1, 3.1, 0, -2.5, 2.5];
        targets.push({ x: FIELD.halfLength - 0.35, y: attemptIdx % 2 === 0 ? 2.1 : 1.0, z: zOpts[attemptIdx % zOpts.length], r: 1.35, active: true });
      } else if (drill.id === 'passing') {
        const spots = [[18, -9], [22, 8], [14, 12], [25, -4], [19, 0]];
        const sp = spots[attemptIdx % spots.length];
        targets.push({ x: sp[0], y: 0.2, z: sp[1], r: 2.35, active: true });
      }
    }

    const sim = {
      mode: 'training',
      drill,
      stadiumId: o.stadiumId || 'pixel_arena',
      score: [0, 0],
      trainingScore: 0,
      attempts: 0,
      hits: 0,
      streak: 0,
      maxAttempts,
      phase: 'playing', // playing | reset | finished
      resetTimer: 0,
      timeLeft: 0,
      targets,
      players: drill.id === 'passing' ? [player] : [player, gk],
      ball,
      controlledId: player.id
    };

    function resetAttempt() {
      const startX = drill.id === 'penalties' ? (FIELD.halfLength - FIELD.penaltySpotDist - 0.8) : (drill.id === 'passing' ? 0 : 12);
      player.x = startX - 1.1; player.y = 0; player.z = 0;
      player.vx = 0; player.vy = 0; player.vz = 0; player.facing = 0;
      player.shootCharge = 0; player.chargingShoot = false;
      ball.x = startX; ball.y = FIELD.ballRadius; ball.z = 0;
      ball.vx = 0; ball.vy = 0; ball.vz = 0;
      ball.ownerId = drill.id === 'penalties' ? null : player.id;
      ball.isPowerShot = false;
      ball.kickCooldown = 0;
      gk.x = FIELD.halfLength - 1.2; gk.z = 0; gk.vx = 0; gk.vz = 0;
      spawnTarget(sim.attempts);
    }

    function advanceAttempt(hit, pts, events, msgType) {
      sim.attempts += 1;
      if (hit) {
        sim.hits += 1;
        sim.streak += 1;
        sim.trainingScore += pts + sim.streak * 40;
        sim.score[0] = sim.hits;
        events.push({ type: msgType || 'target_hit', pts, streak: sim.streak });
      } else {
        sim.streak = 0;
        events.push({ type: 'miss' });
      }
      if (sim.attempts >= sim.maxAttempts) {
        sim.phase = 'finished';
      } else {
        sim.phase = 'reset';
        sim.resetTimer = 1.05;
      }
    }

    function step(dt, humanInput) {
      const events = [];
      const safeDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
      if (safeDt <= 0 || sim.phase === 'finished') return events;
      if (ball.kickCooldown > 0) ball.kickCooldown = Math.max(0, ball.kickCooldown - safeDt);

      if (sim.phase === 'reset') {
        sim.resetTimer -= safeDt;
        stepBallPhysics(ball, safeDt, events, { ignoreGoals: true });
        if (sim.resetTimer <= 0) {
          sim.phase = 'playing';
          resetAttempt();
        }
        return events;
      }

      const inp = humanInput || {};
      if (player.kickAnimTimer > 0) player.kickAnimTimer = Math.max(0, player.kickAnimTimer - safeDt);

      // Movement (locked near spot in penalties for authentic aim)
      const mx = clamp(Number(inp.moveX) || 0, -1, 1);
      const mz = clamp(Number(inp.moveZ) || 0, -1, 1);
      if (drill.id === 'penalties') {
        player.facing = clamp(player.facing + mz * safeDt * 1.4, -0.52, 0.52);
      } else if (Math.hypot(mx, mz) > 0.05) {
        const len = Math.hypot(mx, mz);
        const spd = inp.sprint ? 12.6 : 9.2;
        player.vx = (mx / len) * spd;
        player.vz = (mz / len) * spd;
        player.x = clamp(player.x + player.vx * safeDt, -12, FIELD.halfLength - 4);
        player.z = clamp(player.z + player.vz * safeDt, -16, 16);
        player.facing = Math.atan2(mz, mx);
      } else {
        player.vx *= 0.8; player.vz *= 0.8;
      }

      // Shoot / pass actions
      const canKick = ball.ownerId === player.id || Math.hypot(ball.x - player.x, ball.z - player.z) < 2.1;
      if (drill.id === 'passing' && inp.pass && !player.prevPass && canKick) {
        ball.ownerId = null;
        ball.vx = Math.cos(player.facing) * 20;
        ball.vy = 1.6;
        ball.vz = Math.sin(player.facing) * 20;
        ball.kickCooldown = 0.25;
        player.kickAnimTimer = 0.24;
        events.push({ type: 'pass', team: 0 });
      }
      player.prevPass = !!inp.pass;

      if (inp.shoot && (canKick || player.chargingShoot)) {
        player.chargingShoot = true;
        player.shootCharge = Math.min(1, player.shootCharge + safeDt * 1.5);
      } else if (player.chargingShoot && !inp.shoot) {
        if (canKick) {
          const ch = clamp(player.shootCharge, 0.2, 1);
          const spd = 21 + ch * 19;
          ball.ownerId = null;
          ball.vx = Math.cos(player.facing) * spd;
          ball.vy = 1.8 + ch * 3.8;
          ball.vz = Math.sin(player.facing) * spd;
          ball.isPowerShot = ch >= 0.65;
          ball.kickCooldown = 0.25;
          player.kickAnimTimer = 0.26;
          events.push({ type: ball.isPowerShot ? 'power_shot' : 'kick', team: 0 });
        }
        player.chargingShoot = false;
        player.shootCharge = 0;
      }

      // Dribble attachment or free ball physics
      if (ball.ownerId === player.id) {
        ball.x = player.x + Math.cos(player.facing) * 1.02;
        ball.z = player.z + Math.sin(player.facing) * 1.02;
        ball.y = FIELD.ballRadius;
      } else {
        const scored = stepBallPhysics(ball, safeDt, events, { ignoreGoals: false });

        // GK AI movement & save check (shooting & penalties)
        if (drill.id !== 'passing') {
          const gkTargetZ = clamp(ball.z, -FIELD.goalHalfWidth + 0.9, FIELD.goalHalfWidth - 0.9);
          const gkSpeed = drill.id === 'penalties' ? 5.6 : 4.8;
          const dz = gkTargetZ - gk.z;
          gk.vz = clamp(dz * 5.0, -gkSpeed, gkSpeed);
          gk.z = clamp(gk.z + gk.vz * safeDt, -FIELD.goalHalfWidth + 0.8, FIELD.goalHalfWidth - 0.8);
          if (Math.hypot(ball.x - gk.x, ball.z - gk.z) < 1.28 && ball.y < 2.4 && ball.vx > 0 && ball.kickCooldown <= 0) {
            ball.vx = -Math.abs(ball.vx) * 0.45;
            ball.vy = 3.2;
            ball.kickCooldown = 0.4;
            events.push({ type: 'save', team: 1 });
            advanceAttempt(false, 0, events);
            return events;
          }
        }

        // Check active target hits
        for (let i = 0; i < targets.length; i++) {
          const tg = targets[i];
          if (!tg.active) continue;
          const d = drill.id === 'passing'
            ? Math.hypot(ball.x - tg.x, ball.z - tg.z)
            : Math.hypot(ball.x - tg.x, ball.y - tg.y, ball.z - tg.z);
          if (d <= tg.r + ball.radius) {
            tg.active = false;
            advanceAttempt(true, 250, events, 'target_hit');
            return events;
          }
        }

        if (scored === 0) {
          advanceAttempt(true, drill.id === 'penalties' ? 200 : 120, events, 'goal');
          return events;
        }

        // Ball stopped or left drill area
        if (ball.x > FIELD.halfLength + 0.2 || (ball.kickCooldown <= 0 && Math.hypot(ball.vx, ball.vz) < 1.2 && ball.y <= FIELD.ballRadius + 0.05 && drill.id !== 'passing')) {
          advanceAttempt(false, 0, events);
        }
      }

      return events;
    }

    resetAttempt();
    return { sim, step, resetAttempt };
  }

  return {
    FIELD,
    DIFFICULTIES,
    DRILLS,
    stepBallPhysics,
    createMatchSim,
    createTournament,
    getNextTournamentMatch,
    recordTournamentMatch,
    createTrainingSim
  };
});

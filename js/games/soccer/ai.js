/* PIXELVERSE — PIXEL SOCCER 3D tactical AI module (UMD)
   Role-based positioning (GK, DEF, MID, FWD) with single-presser coordination
   so bots NEVER clump together chasing the ball like a swarm. */
(function (root, factory) {
  const deps = typeof module === 'object' && module.exports
    ? { stadiums: require('./stadiums') }
    : { stadiums: root.PV_SOCCER.stadiums };
  const api = factory(deps.stadiums);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_SOCCER = root.PV_SOCCER || {};
    root.PV_SOCCER.ai = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (ST) {
  'use strict';

  const FIELD = ST.FIELD;

  const DIFFICULTY_PROFILES = {
    easy: {
      speedScale: 0.78,
      shotRange: 17,
      powerShotChance: 0.12,
      tackleChance: 0.18,
      passRate: 0.35,
      gkReaction: 0.62
    },
    normal: {
      speedScale: 0.93,
      shotRange: 22,
      powerShotChance: 0.42,
      tackleChance: 0.45,
      passRate: 0.62,
      gkReaction: 0.85
    },
    hard: {
      speedScale: 1.06,
      shotRange: 26,
      powerShotChance: 0.72,
      tackleChance: 0.68,
      passRate: 0.82,
      gkReaction: 1.0
    }
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* Pick the single closest outfield player on a team to press the ball */
  function getTeamPresserId(players, team, ball) {
    let bestId = null;
    let bestD = Infinity;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.team !== team || p.role === 'gk') continue;
      // Avoid dragging defender out unless ball is deep in own half
      const roleBias = p.role === 'def' ? 5.5 : (p.role === 'mid' ? 0.5 : 0);
      const d = Math.hypot(p.x - ball.x, p.z - ball.z) + roleBias;
      if (d < bestD) { bestD = d; bestId = p.id; }
    }
    return bestId;
  }

  function moveToward(p, tx, tz, sprint) {
    const dx = tx - p.x;
    const dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.75) return { moveX: 0, moveZ: 0, sprint: false };
    return { moveX: dx / d, moveZ: dz / d, sprint: !!sprint && d > 4.2 };
  }

  function computeAIInput(p, sim) {
    const profile = DIFFICULTY_PROFILES[sim.difficulty] || DIFFICULTY_PROFILES.normal;
    const ball = sim.ball;
    const ownGoalX = p.team === 0 ? -FIELD.halfLength : FIELD.halfLength;
    const enemyGoalX = -ownGoalX;
    const atkDir = p.team === 0 ? 1 : -1;
    const hasBall = ball.ownerId === p.id;
    const teamHasBall = (() => {
      if (!ball.ownerId) return false;
      const o = sim.players.find(q => q.id === ball.ownerId);
      return !!o && o.team === p.team;
    })();

    const distToBall = Math.hypot(ball.x - p.x, ball.z - p.z);
    const distToEnemyGoal = Math.hypot(enemyGoalX - p.x, 0 - p.z);

    /* 1. GOALKEEPER */
    if (p.role === 'gk') {
      const gkLineX = ownGoalX + atkDir * 2.1;
      if (hasBall) {
        // Clear/pass forward to an open teammate
        const mv = moveToward(p, enemyGoalX, 0, false);
        return Object.assign(mv, { pass: true, longPass: false, shoot: false, tackle: false });
      }
      const ballInBox = Math.abs(ball.x - ownGoalX) < FIELD.penaltyDepth * 0.88 && Math.abs(ball.z) < FIELD.penaltyHalfWidth * 0.82;
      if (ballInBox && !teamHasBall && distToBall < 9.5) {
        const mv = moveToward(p, ball.x, ball.z, true);
        return Object.assign(mv, { tackle: false });
      }
      const guardZ = clamp(ball.z * 0.72 * profile.gkReaction, -FIELD.goalHalfWidth + 0.9, FIELD.goalHalfWidth - 0.9);
      const mv = moveToward(p, gkLineX, guardZ, Math.abs(ball.vx) > 12);
      return mv;
    }

    /* 2. PLAYER CURRENTLY DRIBBLING THE BALL */
    if (hasBall) {
      // Check if an opponent is closing in directly ahead
      let nearestOppDist = Infinity;
      for (let i = 0; i < sim.players.length; i++) {
        const o = sim.players[i];
        if (o.team === p.team) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < nearestOppDist) nearestOppDist = d;
      }

      // Defenders build up safely by passing forward to mid/fwd
      if (p.role === 'def' && nearestOppDist < 6.8) {
        return { moveX: atkDir, moveZ: -p.z * 0.04, sprint: false, pass: true, longPass: false, shoot: false };
      }

      // Shoot when within range and angle
      if (distToEnemyGoal < profile.shotRange && Math.abs(p.z) < 13.5) {
        const wantPower = distToEnemyGoal > 12 && ((Math.floor(sim.elapsedSec * 10) + p.number) % 100) / 100 < profile.powerShotChance;
        // Release slightly aimed toward open corner
        const aimZ = ball.z >= 0 ? -2.4 : 2.4;
        const dx = enemyGoalX - p.x, dz = aimZ - p.z;
        const d = Math.hypot(dx, dz) || 1;
        return {
          moveX: dx / d,
          moveZ: dz / d,
          sprint: false,
          shoot: wantPower && p.shootCharge < 0.76,
          pass: false
        };
      }

      // Pass if pressed hard by an opponent
      if (nearestOppDist < 3.6 && profile.passRate > 0.45 && p.role !== 'fwd') {
        return { moveX: atkDir, moveZ: p.z > 0 ? -0.4 : 0.4, sprint: false, pass: true, shoot: false };
      }

      // Dribble purposefully toward opponent goal
      const targetZ = clamp(p.z * 0.65, -7, 7);
      const mv = moveToward(p, enemyGoalX - atkDir * 4, targetZ, nearestOppDist > 4.8);
      return mv;
    }

    /* 3. WITHOUT POSSESSION — STRICT ROLE SPACING + SINGLE PRESSER */
    const presserId = getTeamPresserId(sim.players, p.team, ball);
    const isPresser = !teamHasBall && p.id === presserId;

    if (isPresser) {
      const mv = moveToward(p, ball.x, ball.z, true);
      const closeEnough = distToBall < 2.6 && Math.abs(ball.y) < 1.2 && ball.ownerId && ball.ownerId !== p.id;
      const shouldTackle = closeEnough && profile.tackleChance > 0.35 && p.tackleCooldown <= 0;
      return Object.assign(mv, { tackle: shouldTackle });
    }

    // Tactical formation targets based on role & ball position
    let targetX = p.homeX;
    let targetZ = p.homeZ;
    const ballProgress = (ball.x - ownGoalX) * atkDir / (FIELD.halfLength * 2); // 0 own goal .. 1 enemy goal

    if (p.role === 'def') {
      targetX = clamp(ownGoalX + atkDir * (10 + ballProgress * 22), -26, 26);
      targetZ = clamp(ball.z * 0.52, -10.5, 10.5);
    } else if (p.role === 'mid') {
      targetX = clamp(ball.x + atkDir * (teamHasBall ? 7.5 : -6.5), -24, 24);
      // Stay on opposite lane from the ball to provide crisp passing angle
      targetZ = ball.z >= 0 ? -9.5 : 9.5;
    } else {
      // Forward makes attacking runs ahead of the ball into space
      targetX = clamp(teamHasBall ? Math.max(ball.x * atkDir + 10, 4) * atkDir : atkDir * 4, -26, 26);
      targetZ = clamp(-ball.z * 0.45 + (p.team === 0 ? 2.5 : -2.5), -11, 11);
    }

    return moveToward(p, targetX, targetZ, teamHasBall && p.role === 'fwd');
  }

  return {
    DIFFICULTY_PROFILES,
    getTeamPresserId,
    computeAIInput
  };
});

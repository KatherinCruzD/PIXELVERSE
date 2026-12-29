'use strict';
/* PIXELVERSE — PIXEL SOCCER 3D (authoritative online football engine, 1v1 & 2v2).
   Reuses js/games/soccer/{stadiums,characters,ai,physics}.js directly on the server:
   - Authoritative ball (x, y, z, vx, vy, vz), goalposts, crossbar, goal detection,
     kickoff resets, match clock, golden-goal overtime and official final score.
   - Clients send only clamped control intents (rate-limited, skipBroadcast: true);
     fake goal/score/win events are explicitly rejected.
   - 1v1: 2 humans (4v4 pitch with AI teammates + GK; switch active player anytime).
   - 2v2: up to 4 humans (3v3 pitch: GK AI + 2 independent outfielders per team) with
     synchronized quick tactical signals.
   - Disconnect gracefully hands control to AI without freezing the match; room:rejoin
     restores the exact same team & entityId. */
const { BaseGame } = require('./base');
const { GameError, clamp } = require('./util');
const { createRateLimiter } = require('../realtime/rateLimit');
const ST = require('../../js/games/soccer/stadiums');
const CH = require('../../js/games/soccer/characters');
const AI = require('../../js/games/soccer/ai');
const P = require('../../js/games/soccer/physics');

const FIELD = ST.FIELD;
const PLAYER_RADIUS = 0.72;
const PLAYER_GRAVITY = -24.0;
const FIXED_DT = 1 / 40; // 0.025s <= 0.05s cap inside physics.stepBallPhysics
const MAX_SUBSTEPS = 10;

const COUNTDOWN_MS = 3200;
const GOAL_CELEBRATION_SEC = 2.6;
const OVERTIME_SEC = 45;
const RESULT_MS = 6000;

const SOCCER_STADIUM_MAP = Object.freeze({
  arena: 'pixel_arena',
  neon: 'neon_stadium',
  tropical: 'tropical_field',
  sky: 'sky_dome',
  pixel_arena: 'pixel_arena',
  neon_stadium: 'neon_stadium',
  tropical_field: 'tropical_field',
  sky_dome: 'sky_dome'
});
const SOCCER_KEY_FROM_ID = Object.freeze({
  pixel_arena: 'arena',
  neon_stadium: 'neon',
  tropical_field: 'tropical',
  sky_dome: 'sky'
});
const SOCCER_DURATIONS = [120, 180, 300];
const QUICK_SIGNALS = Object.freeze({
  pass: '¡Pásala!',
  attack: '¡Ataco!',
  defend: '¡Defiendo!',
  nice_shot: '¡Buen tiro!'
});

const FRAUD_ACTIONS = new Set([
  'goal', 'score', 'win', 'finish', 'set_score', 'set_ball', 'teleport', 'claim_win', 'end_match'
]);

const FORMATION_1V1 = [
  { role: 'gk', x: -29.2, z: 0, number: 1 },
  { role: 'def', x: -17.5, z: 0, number: 4 },
  { role: 'mid', x: -8.5, z: 7.5, number: 8 },
  { role: 'fwd', x: -3.2, z: -2.0, number: 10 }
];
const FORMATION_2V2 = [
  { role: 'gk', x: -29.2, z: 0, number: 1 },
  { role: 'fwd', x: -4.2, z: -4.2, number: 10 },
  { role: 'mid', x: -10.5, z: 4.2, number: 8 }
];

const PRIMARY_IDS = new Set(CH.CUSTOM_OPTIONS.primaries.map(x => x.id));
const SECONDARY_IDS = new Set(CH.CUSTOM_OPTIONS.secondaries.map(x => x.id));
const EMBLEM_IDS = new Set(CH.CUSTOM_OPTIONS.emblems.map(x => x.id));
const ACCESSORY_IDS = new Set(CH.CUSTOM_OPTIONS.accessories.map(x => x.id));
const HAIR_IDS = new Set(CH.CUSTOM_OPTIONS.hairs.map(x => x.id));
const BOOT_IDS = new Set(CH.CUSTOM_OPTIONS.boots.map(x => x.id));

function sanitizeCustom(raw, teamIdx) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const def = CH.defaultCustom();
  const teamPrimary = teamIdx === 0 ? 'cyan' : 'red';
  return {
    primary: PRIMARY_IDS.has(src.primary) ? src.primary : teamPrimary,
    secondary: SECONDARY_IDS.has(src.secondary) ? src.secondary : def.secondary,
    number: Math.max(1, Math.min(99, Math.floor(Number(src.number) || def.number))),
    emblem: EMBLEM_IDS.has(src.emblem) ? src.emblem : def.emblem,
    accessory: ACCESSORY_IDS.has(src.accessory) ? src.accessory : def.accessory,
    hair: HAIR_IDS.has(src.hair) ? src.hair : def.hair,
    boots: BOOT_IDS.has(src.boots) ? src.boots : def.boots
  };
}

function emptyInput() {
  return {
    moveX: 0,
    moveZ: 0,
    sprint: false,
    pass: false,
    longPass: false,
    shoot: false,
    tackle: false,
    jump: false,
    switchPlayer: false,
    pendingPass: false,
    pendingLongPass: false,
    pendingTackle: false,
    pendingJump: false,
    pendingSwitch: false,
    pendingShootRelease: false
  };
}

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function round3(n) { return Math.round((Number(n) || 0) * 1000) / 1000; }

function parseTeam(raw) {
  if (raw === 1 || raw === '1') return 1;
  if (typeof raw === 'string') {
    const c = raw.trim().toLowerCase();
    if (c === 'b' || c === 'red' || c === 'rojo') return 1;
  }
  return 0;
}

class PixelSoccerGame extends BaseGame {
  constructor(ctx, opts = {}) {
    super(ctx, opts);
    const go = (opts && opts.gameOptions && typeof opts.gameOptions === 'object') ? opts.gameOptions : {};
    const mappedStadium = SOCCER_STADIUM_MAP[String(go.soccerStadium || '').trim().toLowerCase()] || 'pixel_arena';
    this.stadium = ST.getStadium(mappedStadium);
    this.stadiumId = this.stadium.id;
    this.stadiumKey = SOCCER_KEY_FROM_ID[this.stadiumId] || 'arena';

    this.format = (this.players.length > 2 || go.soccerFormat === '2v2') ? '2v2' : '1v1';
    const rawOptDur = Number(opts.durationSec);
    const goDur = Math.floor(Number(go.soccerDuration));
    this.durationSec = (Number.isFinite(rawOptDur) && rawOptDur > 0)
      ? rawOptDur
      : (SOCCER_DURATIONS.includes(goDur) ? goDur : 180);

    this.countdownMs = Number.isFinite(Number(opts.countdownMs)) && Number(opts.countdownMs) >= 0
      ? Number(opts.countdownMs) : COUNTDOWN_MS;
    this.goalCelebrationSec = Number.isFinite(Number(opts.goalCelebrationSec)) && Number(opts.goalCelebrationSec) >= 0
      ? Number(opts.goalCelebrationSec) : GOAL_CELEBRATION_SEC;
    this.overtimeSec = Number.isFinite(Number(opts.overtimeSec)) && Number(opts.overtimeSec) > 0
      ? Number(opts.overtimeSec) : OVERTIME_SEC;
    this.resultMs = Number.isFinite(Number(opts.resultMs)) && Number(opts.resultMs) >= 0
      ? Number(opts.resultMs) : RESULT_MS;

    const optPlayerMap = new Map();
    if (Array.isArray(opts.players)) {
      for (const op of opts.players) {
        if (op && op.userId != null) optPlayerMap.set(String(op.userId), op);
      }
    }

    // Balance human teams deterministically respecting lobby selection
    const teamCap = this.format === '2v2' ? 2 : 1;
    const assignedTeam = new Map();
    const bucketA = [];
    const bucketB = [];
    this.players.forEach(p => {
      const op = optPlayerMap.get(p.userId);
      const t = parseTeam(op && op.soccerTeam);
      if (t === 1) bucketB.push(p.userId);
      else bucketA.push(p.userId);
    });
    while (bucketA.length > teamCap) bucketB.push(bucketA.pop());
    while (bucketB.length > teamCap) bucketA.push(bucketB.pop());
    if (bucketA.length === 0 && bucketB.length >= 2) bucketA.push(bucketB.pop());
    if (bucketB.length === 0 && bucketA.length >= 2) bucketB.push(bucketA.pop());
    bucketA.forEach(uid => assignedTeam.set(uid, 0));
    bucketB.forEach(uid => assignedTeam.set(uid, 1));

    this.homeTeam = CH.getTeam('sky_athletic');
    this.awayTeam = CH.getTeam('crimson_rovers');
    this.forfeitWinnerTeam = null;

    // Build entities on pitch
    const formation = this.format === '2v2' ? FORMATION_2V2 : FORMATION_1V1;
    const entities = [];
    const makeEntity = (teamIdx, teamDef, slot) => {
      const side = teamIdx === 0 ? 1 : -1;
      const hx = slot.x * side;
      const hz = slot.z * side;
      return {
        id: (teamIdx === 0 ? 'h_' : 'a_') + slot.role,
        team: teamIdx,
        teamDef,
        role: slot.role,
        number: slot.number,
        isHuman: false,
        isControlled: false,
        controllerId: null,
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
    formation.forEach(slot => entities.push(makeEntity(0, this.homeTeam, slot)));
    formation.forEach(slot => entities.push(makeEntity(1, this.awayTeam, slot)));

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

    this.sim = {
      homeTeam: this.homeTeam,
      awayTeam: this.awayTeam,
      difficulty: 'normal',
      durationSec: this.durationSec,
      stadiumId: this.stadiumId,
      score: [0, 0],
      timeLeft: this.durationSec,
      overtimeLeft: this.overtimeSec,
      elapsedSec: 0,
      phase: 'playing', // internal sim phase: playing | goal | finished
      goalTimer: 0,
      lastScorer: null,
      lastScorerUserId: null,
      lastScorerName: null,
      lastGoalTeam: null,
      goldenGoal: false,
      stats: { shots: [0, 0], passes: [0, 0], tackles: [0, 0] },
      players: entities,
      ball,
      controlledId: 'h_fwd',
      mode: 'match'
    };

    // Map humans to their assigned team & starting outfield entity
    const slotsByTeam = {
      0: entities.filter(e => e.team === 0 && e.role !== 'gk').sort((a, b) => (a.role === 'fwd' ? -1 : 1) - (b.role === 'fwd' ? -1 : 1)),
      1: entities.filter(e => e.team === 1 && e.role !== 'gk').sort((a, b) => (a.role === 'fwd' ? -1 : 1) - (b.role === 'fwd' ? -1 : 1))
    };
    const teamSlotIdx = { 0: 0, 1: 0 };

    this.humans = new Map();
    this.players.forEach(p => {
      const team = assignedTeam.get(p.userId) || 0;
      const list = slotsByTeam[team];
      const ent = list[teamSlotIdx[team] % list.length];
      teamSlotIdx[team] += 1;
      ent.controllerId = p.userId;
      ent.isHuman = true;
      ent.isControlled = true;
      this.humans.set(p.userId, {
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        team,
        entityId: ent.id,
        custom: sanitizeCustom(null, team),
        input: emptyInput(),
        connected: true,
        left: false,
        goals: 0,
        shots: 0,
        passes: 0,
        tackles: 0,
        saves: 0,
        lastSignal: null
      });
    });

    this.recentSignals = [];
    this.phase = this.countdownMs > 0 ? 'countdown' : 'playing';
    this.countdownEndsAt = this.startedAt + this.countdownMs;
    this.resultEndsAt = null;
    this.readyResult = new Set();
    this._lastTickAt = this.phase === 'playing' ? this.startedAt : null;
    this._accum = 0;

    this._inputLimiter = createRateLimiter({ capacity: 60, refillPerSec: 45, now: () => this.ctx.now() });
    this._signalLimiter = createRateLimiter({ capacity: 3, refillPerSec: 0.9, now: () => this.ctx.now() });

    this._resetKickoff(0);
  }

  /* ---------------- internal physics helpers ---------------- */

  _entityById(id) {
    return this.sim.players.find(e => e.id === id) || null;
  }

  _resetKickoff(kickoffTeam) {
    const ball = this.sim.ball;
    ball.x = 0; ball.y = FIELD.ballRadius; ball.z = 0;
    ball.vx = 0; ball.vy = 0; ball.vz = 0;
    ball.ownerId = null;
    ball.isPowerShot = false;
    ball.kickCooldown = 0.25;
    this.sim.players.forEach(p => {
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

  _assignHumanEntity(human, nextEnt) {
    if (!human || !nextEnt || nextEnt.team !== human.team || nextEnt.role === 'gk') return false;
    if (nextEnt.controllerId && nextEnt.controllerId !== human.userId) return false;
    const prevEnt = this._entityById(human.entityId);
    if (prevEnt && prevEnt.id !== nextEnt.id && prevEnt.controllerId === human.userId) {
      prevEnt.controllerId = null;
      prevEnt.isHuman = false;
      prevEnt.isControlled = false;
      prevEnt.shootCharge = 0;
      prevEnt.chargingShoot = false;
    }
    nextEnt.controllerId = human.userId;
    nextEnt.isHuman = true;
    nextEnt.isControlled = true;
    human.entityId = nextEnt.id;
    return true;
  }

  _switchEntityForHuman(human) {
    if (this.format !== '1v1' || !human) return null;
    const ball = this.sim.ball;
    const candidates = this.sim.players.filter(p =>
      p.team === human.team && p.role !== 'gk' && p.id !== human.entityId &&
      (!p.controllerId || p.controllerId === human.userId)
    );
    if (!candidates.length) return null;
    candidates.sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z));
    const next = candidates[0];
    this._assignHumanEntity(human, next);
    return next;
  }

  _findBestPassTarget(passer, aimX, aimZ, isLong) {
    const mates = this.sim.players.filter(p => p.team === passer.team && p.id !== passer.id);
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

  _releaseKick(p, vx, vy, vz, isPower, events, kind) {
    const ball = this.sim.ball;
    ball.ownerId = null;
    ball.lastTouchId = p.id;
    ball.lastTouchTeam = p.team;
    ball.vx = vx;
    ball.vy = vy;
    ball.vz = vz;
    ball.isPowerShot = !!isPower;
    ball.kickCooldown = 0.28;
    p.kickAnimTimer = 0.26;
    if (kind === 'shot') this.sim.stats.shots[p.team]++;
    else if (kind === 'pass') this.sim.stats.passes[p.team]++;
    const h = p.controllerId ? this.humans.get(p.controllerId) : null;
    if (h) {
      if (kind === 'shot') h.shots++;
      else if (kind === 'pass') h.passes++;
    }
    events.push({
      type: isPower ? 'power_shot' : (kind === 'pass' ? 'pass' : 'kick'),
      team: p.team,
      playerId: p.id,
      x: round2(ball.x), y: round2(ball.y), z: round2(ball.z)
    });
  }

  _updateEntity(p, inp, dt, events, human) {
    const i = inp || {};
    const ball = this.sim.ball;
    if (p.kickAnimTimer > 0) p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.celebrateTimer > 0) p.celebrateTimer = Math.max(0, p.celebrateTimer - dt);

    if (p.y > 0 || p.vy > 0) {
      p.vy += PLAYER_GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.y <= 0) { p.y = 0; p.vy = 0; }
    }

    if (human && i.switchPlayer && !p.prevSwitch && this.format === '1v1') {
      this._switchEntityForHuman(human);
    }
    p.prevSwitch = !!i.switchPlayer;

    if (p.tackleTimer > 0) {
      p.tackleTimer = Math.max(0, p.tackleTimer - dt);
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const drag = Math.exp(-3.2 * dt);
      p.vx *= drag;
      p.vz *= drag;
      const db = Math.hypot(ball.x - p.x, ball.z - p.z);
      if (db < 1.9 && ball.y < 1.5 && ball.ownerId !== p.id) {
        const prevOwner = this._entityById(ball.ownerId);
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
      const roleMult = human ? 1.04 : 0.92;
      const hasBallPenalty = ball.ownerId === p.id ? 0.92 : 1.0;
      const sprintMult = wantSprint ? 1.38 : 1.0;
      const maxSpd = baseSpeed * roleMult * hasBallPenalty * sprintMult;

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

    p.x = clamp(p.x, -(FIELD.halfLength + 1.8), FIELD.halfLength + 1.8);
    p.z = clamp(p.z, -(FIELD.halfWidth + 1.2), FIELD.halfWidth + 1.2);

    if (i.jump && !p.prevJump && p.y <= 0.02 && p.stunTimer <= 0) {
      p.vy = 9.2;
      events.push({ type: 'jump', playerId: p.id });
    }
    p.prevJump = !!i.jump;

    if (i.tackle && !p.prevTackle && p.tackleCooldown <= 0 && p.stunTimer <= 0 && ball.ownerId !== p.id) {
      p.tackleTimer = 0.34;
      p.tackleCooldown = 1.1;
      const spd = 16.5;
      p.vx = Math.cos(p.facing) * spd;
      p.vz = Math.sin(p.facing) * spd;
      this.sim.stats.tackles[p.team]++;
      if (human) human.tackles++;
      events.push({ type: 'tackle', team: p.team, playerId: p.id });
    }
    p.prevTackle = !!i.tackle;

    const hasBall = ball.ownerId === p.id;
    const distBall = Math.hypot(ball.x - p.x, ball.z - p.z);
    const canKickLoose = !hasBall && distBall < 1.9 && ball.y < (p.y + 2.2) && ball.kickCooldown <= 0;

    if (i.pass && !p.prevPass && (hasBall || canKickLoose)) {
      const dirX = Math.cos(p.facing), dirZ = Math.sin(p.facing);
      const target = this._findBestPassTarget(p, dirX, dirZ, false);
      if (target) {
        const dx = target.x - ball.x, dz = target.z - ball.z;
        const d = Math.hypot(dx, dz) || 1;
        const spd = clamp(12 + d * 0.55, 13, 24);
        this._releaseKick(p, (dx / d) * spd, 1.4, (dz / d) * spd, false, events, 'pass');
        if (human && this.format === '1v1' && target.team === p.team && target.role !== 'gk') {
          this._assignHumanEntity(human, target);
        }
      } else {
        this._releaseKick(p, dirX * 19, 1.5, dirZ * 19, false, events, 'pass');
      }
    }
    p.prevPass = !!i.pass;

    if (i.longPass && !p.prevLongPass) {
      if (hasBall || canKickLoose) {
        const dirX = Math.cos(p.facing), dirZ = Math.sin(p.facing);
        const target = this._findBestPassTarget(p, dirX, dirZ, true);
        if (target) {
          const dx = target.x - ball.x, dz = target.z - ball.z;
          const d = Math.hypot(dx, dz) || 1;
          const spd = clamp(16 + d * 0.5, 18, 30);
          this._releaseKick(p, (dx / d) * spd, 7.6, (dz / d) * spd, false, events, 'pass');
        } else {
          this._releaseKick(p, dirX * 26, 8.2, dirZ * 26, false, events, 'pass');
        }
      } else if (human && this.format === '1v1') {
        this._switchEntityForHuman(human);
      }
    }
    p.prevLongPass = !!i.longPass;

    // Chargeable shot & latched release
    if (i.shoot && (hasBall || canKickLoose || p.chargingShoot)) {
      p.chargingShoot = true;
      p.shootCharge = Math.min(1, p.shootCharge + dt * 1.45);
    } else if ((p.chargingShoot || i.shootRelease) && !i.shoot) {
      if (hasBall || canKickLoose) {
        const charge = clamp(Math.max(p.shootCharge, i.shootRelease ? 0.25 : 0.15), 0.15, 1);
        const isPower = charge >= 0.65;
        const speed = 20 + charge * 20;
        const loft = 2.2 + charge * 4.4 + (p.y > 0.2 ? 1.5 : 0);
        this._releaseKick(p, Math.cos(p.facing) * speed, loft, Math.sin(p.facing) * speed, isPower, events, 'shot');
      }
      p.chargingShoot = false;
      p.shootCharge = 0;
    }
    p.prevShoot = !!i.shoot;
  }

  _resolveCollisions() {
    const players = this.sim.players;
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

  _resolveBallTouch(events) {
    const ball = this.sim.ball;
    if (ball.kickCooldown > 0) return;

    const owner = ball.ownerId ? this._entityById(ball.ownerId) : null;
    if (owner) {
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

      for (let i = 0; i < this.sim.players.length; i++) {
        const p = this.sim.players[i];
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

    let closest = null;
    let minD = 1.25;
    for (let i = 0; i < this.sim.players.length; i++) {
      const p = this.sim.players[i];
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
        ball.ownerId = closest.id;
        ball.lastTouchId = closest.id;
        ball.lastTouchTeam = closest.team;
        ball.isPowerShot = false;
        if (this.format === '1v1' && closest.role !== 'gk' && !closest.controllerId) {
          for (const h of this.humans.values()) {
            if (h.connected && !h.left && h.team === closest.team) {
              this._assignHumanEntity(h, closest);
              break;
            }
          }
        }
        events.push({ type: 'touch', team: closest.team, playerId: closest.id });
      } else {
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

  _enterResult(now, reason) {
    if (this.phase === 'result' || this.finished) return;
    this.phase = 'result';
    this.sim.phase = 'finished';
    this.endReason = reason;
    this.resultEndsAt = now + this.resultMs;
    this.readyResult = new Set();
    this.touch();
  }

  _stepSim(dt, now, collectedEvents) {
    const sim = this.sim;
    const ball = sim.ball;
    const events = [];
    if (this.phase !== 'playing' && this.phase !== 'goal') return;

    if (ball.kickCooldown > 0) ball.kickCooldown = Math.max(0, ball.kickCooldown - dt);

    if (this.phase === 'goal') {
      sim.goalTimer -= dt;
      P.stepBallPhysics(ball, dt, events, { ignoreGoals: true });
      sim.players.forEach(p => { if (p.celebrateTimer > 0) p.celebrateTimer = Math.max(0, p.celebrateTimer - dt); });
      if (sim.goalTimer <= 0) {
        if (sim.goldenGoal) {
          this._enterResult(now, 'soccer_golden_goal');
        } else {
          const concededTeam = sim.lastGoalTeam === 0 ? 1 : 0;
          this._resetKickoff(concededTeam);
          this.phase = 'playing';
          sim.phase = 'playing';
          this.ctx.broadcast('game:event', {
            roomCode: this.ctx.roomCode,
            matchId: this.ctx.matchId,
            type: 'kickoff',
            kickoffTeam: concededTeam,
            t: now
          });
          this.touch();
        }
      }
      if (collectedEvents) collectedEvents.push(...events);
      return;
    }

    // Playing phase
    sim.elapsedSec += dt;
    if (!sim.goldenGoal) {
      sim.timeLeft = Math.max(0, sim.timeLeft - dt);
    } else {
      sim.overtimeLeft = Math.max(0, sim.overtimeLeft - dt);
    }

    for (let i = 0; i < sim.players.length; i++) {
      const p = sim.players[i];
      const h = p.controllerId ? this.humans.get(p.controllerId) : null;
      const activeHuman = (h && h.connected && !h.left) ? h : null;
      let inp;
      if (activeHuman) {
        const hi = activeHuman.input;
        inp = {
          moveX: hi.moveX,
          moveZ: hi.moveZ,
          sprint: hi.sprint,
          pass: hi.pass || hi.pendingPass,
          longPass: hi.longPass || hi.pendingLongPass,
          shoot: hi.shoot,
          shootRelease: hi.pendingShootRelease,
          tackle: hi.tackle || hi.pendingTackle,
          jump: hi.jump || hi.pendingJump,
          switchPlayer: hi.switchPlayer || hi.pendingSwitch
        };
        hi.pendingPass = false;
        hi.pendingLongPass = false;
        hi.pendingTackle = false;
        hi.pendingJump = false;
        hi.pendingSwitch = false;
        hi.pendingShootRelease = false;
      } else {
        inp = AI.computeAIInput(p, sim);
      }
      this._updateEntity(p, inp, dt, events, activeHuman);
    }

    this._resolveCollisions();
    this._resolveBallTouch(events);

    if (!ball.ownerId) {
      const scored = P.stepBallPhysics(ball, dt, events, { ignoreGoals: false });
      if (scored === 0 || scored === 1) {
        sim.score[scored] += 1;
        sim.lastGoalTeam = scored;
        sim.lastScorer = ball.lastTouchId;
        const scorerEnt = this._entityById(ball.lastTouchId);
        const scorerHuman = (scorerEnt && scorerEnt.controllerId && scorerEnt.team === scored)
          ? this.humans.get(scorerEnt.controllerId) : null;
        sim.lastScorerUserId = scorerHuman ? scorerHuman.userId : null;
        sim.lastScorerName = scorerHuman ? scorerHuman.name : (scored === 0 ? 'AZUL' : 'ROJO');
        if (scorerHuman) scorerHuman.goals += 1;

        this.phase = 'goal';
        sim.phase = 'goal';
        sim.goalTimer = this.goalCelebrationSec;
        sim.players.forEach(p => { if (p.team === scored) p.celebrateTimer = Math.max(0, this.goalCelebrationSec - 0.1); });

        const goalEv = {
          type: 'goal',
          team: scored,
          score: sim.score.slice(),
          scorerId: sim.lastScorerUserId || ball.lastTouchId,
          scorerName: sim.lastScorerName
        };
        events.push(goalEv);
        this.ctx.broadcast('game:event', Object.assign({
          roomCode: this.ctx.roomCode,
          matchId: this.ctx.matchId,
          t: now
        }, goalEv));
        this.touch();
        if (collectedEvents) collectedEvents.push(...events);
        return;
      }
    }

    if (!sim.goldenGoal && sim.timeLeft <= 0) {
      if (sim.score[0] === sim.score[1]) {
        sim.goldenGoal = true;
        sim.overtimeLeft = this.overtimeSec;
        this.ctx.broadcast('game:event', {
          roomCode: this.ctx.roomCode,
          matchId: this.ctx.matchId,
          type: 'golden_goal',
          t: now
        });
        this.touch();
      } else {
        this._enterResult(now, 'soccer_complete');
      }
    } else if (sim.goldenGoal && sim.overtimeLeft <= 0) {
      this._enterResult(now, 'soccer_complete');
    }

    if (collectedEvents) collectedEvents.push(...events);
  }

  _compactSnap(now, events) {
    const b = this.sim.ball;
    const important = [];
    if (Array.isArray(events)) {
      for (const ev of events) {
        if (ev.type === 'post_hit' || ev.type === 'power_shot' || ev.type === 'save' ||
            ev.type === 'kick' || ev.type === 'pass' || ev.type === 'tackle_steal' || ev.type === 'tackle') {
          important.push({ type: ev.type, team: ev.team, x: ev.x, y: ev.y, z: ev.z });
        }
      }
    }
    return {
      roomCode: this.ctx.roomCode,
      matchId: this.ctx.matchId,
      type: 'snap',
      t: now,
      phase: this.phase,
      score: this.sim.score.slice(),
      timeLeft: round2(this.sim.timeLeft),
      goldenGoal: this.sim.goldenGoal,
      overtimeLeft: round2(this.sim.overtimeLeft),
      goalTimer: round2(this.sim.goalTimer),
      ball: {
        x: round2(b.x), y: round2(b.y), z: round2(b.z),
        vx: round2(b.vx), vy: round2(b.vy), vz: round2(b.vz),
        rotX: round2(b.rotX), rotZ: round2(b.rotZ),
        ownerId: b.ownerId,
        isPowerShot: !!b.isPowerShot
      },
      entities: this.sim.players.map(p => {
        const h = p.controllerId ? this.humans.get(p.controllerId) : null;
        return {
          id: p.id,
          team: p.team,
          role: p.role,
          x: round2(p.x), y: round2(p.y), z: round2(p.z),
          vx: round2(p.vx), vz: round2(p.vz),
          facing: round3(p.facing),
          stamina: Math.round(p.stamina),
          shootCharge: round2(p.shootCharge),
          kick: p.kickAnimTimer > 0,
          tackle: p.tackleTimer > 0,
          cel: p.celebrateTimer > 0,
          ctrlBy: p.controllerId,
          isAI: !h || !h.connected || h.left
        };
      }),
      events: important
    };
  }

  /* ---------------- lifecycle ---------------- */

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'countdown') {
      if (now >= this.countdownEndsAt) {
        this.phase = 'playing';
        this.sim.phase = 'playing';
        this._lastTickAt = now;
        this._accum = 0;
        this.ctx.broadcast('game:event', {
          roomCode: this.ctx.roomCode,
          matchId: this.ctx.matchId,
          type: 'kickoff',
          kickoffTeam: 0,
          startedAt: now
        });
        this.touch();
      }
      return;
    }

    if (this.phase === 'result') {
      const connected = this.connectedIds();
      if ((connected.length > 0 && connected.every(id => this.readyResult.has(id))) || now >= this.resultEndsAt) {
        this.finish(this.endReason);
      }
      return;
    }

    // Playing or goal phase: run deterministic fixed-step simulation
    if (this._lastTickAt === null) this._lastTickAt = now;
    const elapsed = clamp((now - this._lastTickAt) / 1000, 0, 0.25);
    this._lastTickAt = now;
    this._accum += elapsed;

    const events = [];
    let steps = 0;
    while (this._accum >= FIXED_DT && steps < MAX_SUBSTEPS && (this.phase === 'playing' || this.phase === 'goal')) {
      this._stepSim(FIXED_DT, now, events);
      this._accum -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_SUBSTEPS && this._accum > FIXED_DT) this._accum = 0;

    if (this.phase === 'playing' || this.phase === 'goal') {
      this.ctx.broadcast('game:event', this._compactSnap(now, events));
    }
  }

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    const uid = String(userId);
    const human = this.humans.get(uid);
    if (!human || human.left || this._left.has(uid)) throw new GameError('left_match', 'Has abandonado este partido');
    const p = payload && typeof payload === 'object' ? payload : {};
    const t = Number.isFinite(now) ? now : this.ctx.now();

    if (FRAUD_ACTIONS.has(type)) {
      throw new GameError('invalid_action', 'El servidor valida el balón, los goles y el resultado automáticamente');
    }

    if (type === 'custom') {
      human.custom = sanitizeCustom(p, human.team);
      this.touch();
      return;
    }

    if (type === 'ready_result') {
      if (this.phase !== 'result') throw new GameError('wrong_phase', 'El resultado no está activo');
      this.readyResult.add(uid);
      const connected = this.connectedIds();
      if (connected.length > 0 && connected.every(id => this.readyResult.has(id))) {
        this.finish(this.endReason);
      } else {
        this.touch();
      }
      return;
    }

    if (type === 'signal') {
      const gate = this._signalLimiter.take(uid);
      if (!gate.ok) throw new GameError('rate_limited', 'Espera un momento antes de enviar otra señal');
      const sigId = typeof p.signalId === 'string' ? p.signalId.trim().toLowerCase() : '';
      const text = QUICK_SIGNALS[sigId];
      if (!text) throw new GameError('invalid_signal', 'Señal rápida no válida');
      const ev = {
        roomCode: this.ctx.roomCode,
        matchId: this.ctx.matchId,
        type: 'signal',
        userId: uid,
        name: human.name,
        team: human.team,
        entityId: human.entityId,
        signalId: sigId,
        text,
        at: t
      };
      human.lastSignal = { signalId: sigId, text, at: t };
      this.recentSignals.push({ userId: uid, name: human.name, team: human.team, entityId: human.entityId, signalId: sigId, text, at: t });
      if (this.recentSignals.length > 10) this.recentSignals.splice(0, this.recentSignals.length - 10);
      this.ctx.broadcast('game:event', ev);
      return { skipBroadcast: true };
    }

    if (type !== 'input') {
      throw new GameError('invalid_action', 'Acción no válida');
    }

    const gate = this._inputLimiter.take(uid);
    if (!gate.ok) throw new GameError('rate_limited', 'Demasiadas entradas seguidas');

    if (this.phase !== 'playing' && this.phase !== 'goal') {
      return { skipBroadcast: true };
    }

    const inp = human.input;
    const prevShoot = inp.shoot;
    inp.moveX = clamp(Number(p.moveX) || 0, -1, 1);
    inp.moveZ = clamp(Number(p.moveZ) || 0, -1, 1);
    inp.sprint = !!p.sprint;
    if (p.pass && !inp.pass) inp.pendingPass = true;
    inp.pass = !!p.pass;
    if (p.longPass && !inp.longPass) inp.pendingLongPass = true;
    inp.longPass = !!p.longPass;
    if (p.tackle && !inp.tackle) inp.pendingTackle = true;
    inp.tackle = !!p.tackle;
    if (p.jump && !inp.jump) inp.pendingJump = true;
    inp.jump = !!p.jump;
    if (p.switchPlayer && !inp.switchPlayer) inp.pendingSwitch = true;
    inp.switchPlayer = !!p.switchPlayer;
    inp.shoot = !!p.shoot;
    if (prevShoot && !inp.shoot) inp.pendingShootRelease = true;

    return { skipBroadcast: true };
  }

  onDisconnect(userId, now) {
    super.onDisconnect(userId, now);
    const h = this.humans.get(String(userId));
    if (h) {
      h.connected = false;
      h.input = emptyInput();
    }
    this.touch();
  }

  onReconnect(userId, now) {
    super.onReconnect(userId, now);
    const h = this.humans.get(String(userId));
    if (h && !h.left) {
      h.connected = true;
      h.input = emptyInput();
      const ent = this._entityById(h.entityId);
      if (ent) {
        ent.controllerId = h.userId;
        ent.isHuman = true;
        ent.isControlled = true;
      }
    }
    this.touch();
  }

  onLeave(userId, now, reason) {
    super.onLeave(userId, now, reason);
    const uid = String(userId);
    const h = this.humans.get(uid);
    if (h) {
      h.left = true;
      h.connected = false;
      h.input = emptyInput();
      const ent = this._entityById(h.entityId);
      if (ent && ent.controllerId === uid) {
        ent.controllerId = null;
        ent.isHuman = false;
        ent.isControlled = false;
      }
    }
    if (this.finished) return;

    const active = Array.from(this.humans.values()).filter(x => !x.left);
    if (active.length === 0) {
      this.finish('abandoned');
      return;
    }

    const activeA = active.filter(x => x.team === 0);
    const activeB = active.filter(x => x.team === 1);
    if (activeA.length === 0) {
      this.forfeitWinnerTeam = 1;
      this.finish('team_abandoned');
      return;
    }
    if (activeB.length === 0) {
      this.forfeitWinnerTeam = 0;
      this.finish('team_abandoned');
      return;
    }

    if (this.phase === 'result') {
      const conn = this.connectedIds();
      if (conn.length > 0 && conn.every(id => this.readyResult.has(id))) {
        this.finish(this.endReason);
        return;
      }
    }
    this.touch();
  }

  /* ---------------- views / results ---------------- */

  _winnerTeam() {
    if (this.forfeitWinnerTeam === 0 || this.forfeitWinnerTeam === 1) return this.forfeitWinnerTeam;
    if (this.sim.score[0] > this.sim.score[1]) return 0;
    if (this.sim.score[1] > this.sim.score[0]) return 1;
    return null; // draw
  }

  _scoreFor(h) {
    if (h.left) return 0;
    const wt = this._winnerTeam();
    const base = wt === null ? 800 : (wt === h.team ? 1400 : 450);
    return base + h.goals * 400 + h.shots * 40 + h.passes * 25 + h.tackles * 30;
  }

  getState(userId) {
    const uid = String(userId);
    const mine = this.humans.get(uid) || null;
    const b = this.sim.ball;
    const done = this.phase === 'result' || this.finished;

    const players = Array.from(this.humans.values()).map(h => ({
      userId: h.userId,
      name: h.name,
      avatar: h.avatar,
      team: h.team,
      entityId: h.entityId,
      custom: { ...h.custom },
      connected: !h.left && h.connected,
      left: h.left,
      ready: this.readyResult.has(h.userId),
      goals: h.goals,
      shots: h.shots,
      passes: h.passes,
      tackles: h.tackles,
      lastSignal: h.lastSignal,
      score: this._scoreFor(h),
      scoreLabel: 'pts'
    }));

    const state = {
      phase: this.phase,
      stadiumId: this.stadiumId,
      stadiumKey: this.stadiumKey,
      stadiumName: this.stadium.name,
      stadiumTheme: this.stadium.theme,
      format: this.format,
      durationSec: this.durationSec,
      score: this.sim.score.slice(),
      timeLeft: round2(this.sim.timeLeft),
      goldenGoal: this.sim.goldenGoal,
      overtimeLeft: round2(this.sim.overtimeLeft),
      countdownEndsAt: this.countdownEndsAt,
      resultEndsAt: this.resultEndsAt,
      lastGoalTeam: this.sim.lastGoalTeam,
      lastScorerName: this.sim.lastScorerName,
      ball: {
        x: round2(b.x), y: round2(b.y), z: round2(b.z),
        vx: round2(b.vx), vy: round2(b.vy), vz: round2(b.vz),
        rotX: round2(b.rotX), rotZ: round2(b.rotZ),
        ownerId: b.ownerId,
        isPowerShot: !!b.isPowerShot
      },
      entities: this.sim.players.map(p => {
        const h = p.controllerId ? this.humans.get(p.controllerId) : null;
        return {
          id: p.id,
          team: p.team,
          role: p.role,
          number: p.number,
          x: round2(p.x), y: round2(p.y), z: round2(p.z),
          vx: round2(p.vx), vz: round2(p.vz),
          facing: round3(p.facing),
          stamina: Math.round(p.stamina),
          shootCharge: round2(p.shootCharge),
          kick: p.kickAnimTimer > 0,
          tackle: p.tackleTimer > 0,
          cel: p.celebrateTimer > 0,
          ctrlBy: p.controllerId,
          isAI: !h || !h.connected || h.left
        };
      }),
      players,
      recentSignals: this.recentSignals.slice(-6),
      you: mine ? {
        team: mine.team,
        entityId: mine.entityId,
        custom: { ...mine.custom },
        goals: mine.goals,
        shots: mine.shots,
        passes: mine.passes,
        tackles: mine.tackles,
        ready: this.readyResult.has(uid)
      } : null
    };
    if (done) state.results = this.getResults();
    return state;
  }

  getResults() {
    const wt = this._winnerTeam();
    const scoreStr = `${this.sim.score[0]}-${this.sim.score[1]}`;
    const list = Array.from(this.humans.values()).map(h => {
      const outcome = h.left ? 'dnf' : (wt === null ? 'draw' : (wt === h.team ? 'win' : 'loss'));
      const teamLabel = h.team === 0 ? 'AZUL' : 'ROJO';
      let detail = `${teamLabel} (${scoreStr})`;
      if (h.left) detail += ' · abandonó';
      else if (h.goals > 0) detail += ` · ${h.goals} ${h.goals === 1 ? 'gol' : 'goles'}`;
      return {
        userId: h.userId,
        name: h.name,
        avatar: h.avatar,
        team: h.team,
        score: this._scoreFor(h),
        scoreLabel: 'pts',
        outcome,
        goals: h.goals,
        shots: h.shots,
        passes: h.passes,
        tackles: h.tackles,
        detail
      };
    });
    const orderVal = o => (o === 'win' ? 0 : (o === 'draw' ? 1 : (o === 'loss' ? 2 : 3)));
    list.sort((a, b) => {
      const d = orderVal(a.outcome) - orderVal(b.outcome);
      if (d !== 0) return d;
      return b.score - a.score;
    });
    list.forEach((r, idx) => { r.rank = idx + 1; });
    return list;
  }
}

module.exports = {
  id: 'pixelsoccer',
  title: 'PIXEL SOCCER 3D',
  minPlayers: 2,
  maxPlayers: 4,
  create(ctx, opts) { return new PixelSoccerGame(ctx, opts); },
  PixelSoccerGame,
  SOCCER_STADIUM_MAP,
  SOCCER_DURATIONS,
  QUICK_SIGNALS,
  COUNTDOWN_MS,
  GOAL_CELEBRATION_SEC,
  OVERTIME_SEC,
  RESULT_MS
};

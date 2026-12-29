'use strict';
/* PIXELVERSE — PIXEL KART (authoritative realtime racing engine, 2–8 players).
   Reuses js/games/kart/tracks.js & vehicles.js for identical track splines,
   checkpoints, vehicle metadata and anti-cheat lap validation.
   - countdown (3.2 s): synchronized start grid with zero overlap; movement locked.
   - racing: high-frequency state updates (skipBroadcast: true) with rate limiting,
     anti-teleport clamping, sequential checkpoint/lap verification and compact
     position broadcasts in tick().
   - finish grace timer (22 s default) after 1st finisher to avoid hung races.
   - result (6 s or everyone ready): official standings before lobby return. */
const { BaseGame } = require('./base');
const { GameError, clamp } = require('./util');
const { createRateLimiter } = require('../realtime/rateLimit');
const T = require('../../js/games/kart/tracks');
const V = require('../../js/games/kart/vehicles');

const KART_TRACKS = ['forest', 'cyber', 'desert', 'sky'];
const KART_MODES = ['standard', 'neon'];
const KART_LAPS = [2, 3, 5];
const KART_VEHICLES_BY_MODE = Object.freeze({
  standard: ['turbo_bolt', 'apex_gt', 'drift_fox', 'titan_4x4'],
  neon: ['hyper_pulse', 'void_glider']
});

const COUNTDOWN_MS = 3200;
const FINISH_GRACE_MS = 22000;
const RESULT_MS = 6000;
const MAX_DELTA_FORWARD = 35;
const MAX_DELTA_BACKWARD = 20;
const MAX_SPEED_CAP = 88;
const PLACE_SCORES = [1500, 1200, 1000, 820, 660, 520, 400, 300];

const PAINT_IDS = new Set(V.CUSTOM_OPTIONS.paints.map(x => x.id));
const RIM_IDS = new Set(V.CUSTOM_OPTIONS.rims.map(x => x.id));
const LIGHT_IDS = new Set(V.CUSTOM_OPTIONS.lights.map(x => x.id));
const TRAIL_IDS = new Set(V.CUSTOM_OPTIONS.trails.map(x => x.id));

function normalizeKartVehicle(vehicleId, mode) {
  const allowed = KART_VEHICLES_BY_MODE[mode === 'neon' ? 'neon' : 'standard'];
  const clean = typeof vehicleId === 'string' ? vehicleId.trim().toLowerCase() : '';
  return allowed.includes(clean) ? clean : allowed[0];
}

function sanitizeCustom(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const def = V.defaultCustom();
  return {
    paint: PAINT_IDS.has(src.paint) ? src.paint : def.paint,
    rim: RIM_IDS.has(src.rim) ? src.rim : def.rim,
    light: LIGHT_IDS.has(src.light) ? src.light : def.light,
    trail: TRAIL_IDS.has(src.trail) ? src.trail : def.trail
  };
}

function fmtMs(ms) {
  const t = Math.max(0, Math.round(ms || 0));
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const dec = Math.floor((t % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(dec).padStart(2, '0')}`;
}

class PixelKartGame extends BaseGame {
  constructor(ctx, opts = {}) {
    super(ctx, opts);
    const go = (opts && opts.gameOptions && typeof opts.gameOptions === 'object') ? opts.gameOptions : {};
    const trackId = KART_TRACKS.includes(go.kartTrack) ? go.kartTrack : 'forest';
    this.mode = go.kartMode === 'neon' ? 'neon' : 'standard';
    this.track = T.getTrack(trackId);
    this.trackId = this.track.id;

    const rawOptLaps = Number(opts.laps);
    const goLaps = Math.floor(Number(go.kartLaps));
    this.totalLaps = (Number.isFinite(rawOptLaps) && rawOptLaps >= 1 && rawOptLaps <= 10)
      ? Math.floor(rawOptLaps)
      : (KART_LAPS.includes(goLaps) ? goLaps : 3);

    this.countdownMs = Number.isFinite(Number(opts.countdownMs)) && Number(opts.countdownMs) >= 0
      ? Number(opts.countdownMs) : COUNTDOWN_MS;
    this.finishGraceMs = Number.isFinite(Number(opts.finishGraceMs)) && Number(opts.finishGraceMs) >= 0
      ? Number(opts.finishGraceMs) : FINISH_GRACE_MS;
    this.resultMs = Number.isFinite(Number(opts.resultMs)) && Number(opts.resultMs) >= 0
      ? Number(opts.resultMs) : RESULT_MS;

    const optPlayerMap = new Map();
    if (Array.isArray(opts.players)) {
      for (const op of opts.players) {
        if (op && op.userId != null) optPlayerMap.set(String(op.userId), op);
      }
    }

    const s0 = this.track.samples[0];
    const startYaw = Math.atan2(-s0.tx, -s0.tz);

    this.racers = new Map();
    this.players.forEach((p, idx) => {
      const row = Math.floor(idx / 2);
      const col = idx % 2 === 0 ? -1 : 1;
      const back = 2.8 + row * 4.6;
      const lat = col * 3.2;
      const x = s0.x - s0.tx * back + s0.rx * lat;
      const y = s0.y;
      const z = s0.z - s0.tz * back + s0.rz * lat;
      const proj = T.projectOnTrack(this.track, x, z);
      const op = optPlayerMap.get(p.userId);
      const vehicleId = normalizeKartVehicle(op && op.kartVehicle, this.mode);

      this.racers.set(p.userId, {
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        slotIdx: idx,
        vehicleId,
        custom: V.defaultCustom(),
        x, y, z,
        yaw: startYaw,
        speed: 0,
        steer: 0,
        drift: false,
        boost: false,
        driftScore: 0,
        // Authoritative track progress
        sampleIdx: proj.idx,
        u: proj.u,
        lap: 1,
        checkpoint: 0,
        nextCheckpoint: 1,
        passedCheckpoints: new Set([0]),
        progress: proj.u > 0.75 ? proj.u - 1 : proj.u,
        lapStartAt: this.startedAt + this.countdownMs,
        lapTimes: [],
        bestLapMs: null,
        finished: false,
        finishMs: null,
        finishOrder: null,
        rank: idx + 1,
        connected: true,
        left: false,
        lastUpdateAt: this.startedAt
      });
    });

    this.phase = this.countdownMs > 0 ? 'countdown' : 'racing';
    this.countdownEndsAt = this.startedAt + this.countdownMs;
    this.raceStartedAt = this.phase === 'racing' ? this.startedAt : null;
    this.finishDeadlineAt = null;
    this.resultEndsAt = null;
    this._finishCounter = 0;
    this._dirtyPos = false;
    this.readyResult = new Set();

    this._stateLimiter = createRateLimiter({
      capacity: 60,
      refillPerSec: 45,
      now: () => this.ctx.now()
    });
  }

  /* ---------------- internal helpers ---------------- */

  _activeRacers() {
    const out = [];
    for (const r of this.racers.values()) if (!r.left) out.push(r);
    return out;
  }

  _allConnectedReadyResult() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.readyResult.has(id));
  }

  _updateProgressAndStandings() {
    const all = Array.from(this.racers.values());
    for (const r of all) {
      if (r.finished) {
        r.progress = this.totalLaps + 100000 / Math.max(1, r.finishMs || 1);
      } else {
        const behindStart = r.lap === 1 && r.checkpoint === 0 && r.u > 0.75;
        if (behindStart) {
          r.progress = r.u - 1;
        } else {
          const maxU = Math.min(1, (r.checkpoint + 1) / T.CHECKPOINT_COUNT);
          r.progress = (r.lap - 1) + Math.min(r.u, maxU);
        }
      }
    }
    const ordered = all.slice().sort((a, b) => {
      if (a.left !== b.left) return a.left ? 1 : -1;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return (a.finishMs || 0) - (b.finishMs || 0);
      return b.progress - a.progress;
    });
    ordered.forEach((r, idx) => { r.rank = idx + 1; });
    return ordered;
  }

  _startRace(now) {
    if (this.phase !== 'countdown' || this.finished) return;
    this.phase = 'racing';
    this.raceStartedAt = now;
    for (const r of this.racers.values()) {
      r.lapStartAt = now;
      r.lastUpdateAt = now;
    }
    this.ctx.broadcast('game:event', {
      roomCode: this.ctx.roomCode,
      matchId: this.ctx.matchId,
      type: 'race_go',
      startedAt: now
    });
    this.touch();
  }

  _enterResult(now, reason) {
    if (this.phase === 'result' || this.finished) return;
    this._updateProgressAndStandings();
    this.phase = 'result';
    this.endReason = reason;
    this.resultEndsAt = now + this.resultMs;
    this.readyResult = new Set();
    this._dirtyPos = false;
    this.touch();
  }

  _compactRacersPayload(now) {
    this._updateProgressAndStandings();
    const out = [];
    for (const r of this.racers.values()) {
      if (r.left) continue;
      out.push({
        id: r.userId,
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        z: Math.round(r.z * 100) / 100,
        yaw: Math.round(r.yaw * 1000) / 1000,
        speed: Math.round(r.speed * 10) / 10,
        steer: Math.round(r.steer * 100) / 100,
        drift: r.drift,
        boost: r.boost,
        lap: r.lap,
        cp: r.checkpoint,
        rank: r.rank,
        conn: r.connected,
        fin: r.finished
      });
    }
    return {
      roomCode: this.ctx.roomCode,
      matchId: this.ctx.matchId,
      type: 'racers',
      t: now,
      racers: out
    };
  }

  /* ---------------- actions ---------------- */

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    const uid = String(userId);
    const r = this.racers.get(uid);
    if (!r || r.left || this._left.has(uid)) throw new GameError('left_match', 'Has abandonado esta carrera');
    const p = payload && typeof payload === 'object' ? payload : {};
    const t = Number.isFinite(now) ? now : this.ctx.now();

    if (type === 'finish' || type === 'skip_lap' || type === 'set_lap') {
      throw new GameError('invalid_action', 'El servidor valida las vueltas y la meta automáticamente');
    }

    if (type === 'custom') {
      r.custom = sanitizeCustom(p);
      this.touch();
      return;
    }

    if (type === 'ready_result') {
      if (this.phase !== 'result') throw new GameError('wrong_phase', 'El resultado no está activo');
      this.readyResult.add(uid);
      if (this._allConnectedReadyResult()) this.finish(this.endReason);
      else this.touch();
      return;
    }

    if (type !== 'state') {
      throw new GameError('invalid_action', 'Acción no válida');
    }

    // Keep racers locked on starting grid during synchronized countdown
    if (this.phase === 'countdown') {
      return { skipBroadcast: true };
    }
    if (this.phase !== 'racing') {
      throw new GameError('wrong_phase', 'La carrera no está en curso');
    }

    const gate = this._stateLimiter.take(uid);
    if (!gate.ok) {
      throw new GameError('rate_limited', 'Demasiadas actualizaciones seguidas');
    }

    const nx = Number(p.x), ny = Number(p.y), nz = Number(p.z), nyaw = Number(p.yaw);
    if (![nx, ny, nz, nyaw].every(Number.isFinite)) {
      throw new GameError('invalid_action', 'Posición inválida');
    }

    const speed = clamp(Number.isFinite(Number(p.speed)) ? Number(p.speed) : 0, -25, MAX_SPEED_CAP);
    const steer = clamp(Number.isFinite(Number(p.steer)) ? Number(p.steer) : 0, -1, 1);
    const drift = !!p.drift;
    const boost = !!p.boost;

    // Anti-teleport horizontal movement clamping
    const dt = clamp((t - r.lastUpdateAt) / 1000, 0.03, 0.6);
    const maxStep = Math.max(82 * dt + 10, 18);
    const dx = nx - r.x;
    const dz = nz - r.z;
    const stepDist = Math.hypot(dx, dz);

    let tx = nx;
    let tz = nz;
    if (stepDist > maxStep) {
      const checkProj = T.projectOnTrack(this.track, nx, nz, r.sampleIdx);
      const nSamples = this.track.samples.length;
      const fwdDelta = (checkProj.idx - r.sampleIdx + nSamples) % nSamples;
      const backDelta = (r.sampleIdx - checkProj.idx + nSamples) % nSamples;
      const isTrackCenterRecovery = checkProj.dist <= 4.0 && Math.min(fwdDelta, backDelta) <= 4;
      if (!isTrackCenterRecovery) {
        const scale = maxStep / stepDist;
        tx = r.x + dx * scale;
        tz = r.z + dz * scale;
      }
    }

    r.x = clamp(tx, -420, 420);
    r.y = clamp(ny, -40, 140);
    r.z = clamp(tz, -420, 420);
    r.yaw = nyaw;
    r.speed = speed;
    r.steer = steer;
    r.drift = drift;
    r.boost = boost;
    r.lastUpdateAt = t;

    if (this.mode === 'neon' && !r.finished && Number.isFinite(Number(p.driftScore))) {
      const ds = Math.floor(Number(p.driftScore));
      if (ds > r.driftScore) {
        const maxGain = Math.ceil(650 * dt + 80);
        r.driftScore = Math.min(r.driftScore + maxGain, ds, 100000);
      }
    }

    // Finished racers may still coast visually without altering race progress
    if (r.finished) {
      this._dirtyPos = true;
      return { skipBroadcast: true };
    }

    // Authoritative sequential checkpoint & lap validation (ignores client lap/checkpoint/rank/finished)
    const nSamples = this.track.samples.length;
    const prevIdx = r.sampleIdx;
    const proj = T.projectOnTrack(this.track, r.x, r.z, prevIdx);
    const newIdx = proj.idx;
    const deltaForward = (newIdx - prevIdx + nSamples) % nSamples;
    let stateChanged = false;

    if (deltaForward > 0 && deltaForward <= MAX_DELTA_FORWARD) {
      // Advance sequential checkpoints whose sampleIdx falls in (prevIdx, newIdx] mod nSamples
      for (let k = 1; k < T.CHECKPOINT_COUNT; k++) {
        if (k !== r.nextCheckpoint) continue;
        const cpSample = this.track.checkpoints[k].sampleIdx;
        const distFromPrev = (cpSample - prevIdx + nSamples) % nSamples;
        if (distFromPrev > 0 && distFromPrev <= deltaForward) {
          r.passedCheckpoints.add(k);
          r.checkpoint = k;
          r.nextCheckpoint = k + 1;
        }
      }

      // Crossing start/finish line forward only counts when ALL checkpoints 1..7 were hit sequentially
      const crossedFinish = prevIdx > nSamples * 0.75 && newIdx < nSamples * 0.25;
      if (crossedFinish && r.nextCheckpoint === T.CHECKPOINT_COUNT) {
        const lapMs = Math.max(1, t - r.lapStartAt);
        r.lapTimes.push(lapMs);
        if (r.bestLapMs == null || lapMs < r.bestLapMs) r.bestLapMs = lapMs;
        r.lapStartAt = t;
        r.passedCheckpoints = new Set([0]);
        r.checkpoint = 0;
        r.nextCheckpoint = 1;
        stateChanged = true;

        if (r.lap >= this.totalLaps) {
          r.finished = true;
          r.finishMs = Math.max(1, t - (this.raceStartedAt || this.startedAt));
          r.finishOrder = ++this._finishCounter;
          this.ctx.broadcast('game:event', {
            roomCode: this.ctx.roomCode,
            matchId: this.ctx.matchId,
            type: 'racer_finished',
            userId: uid,
            name: r.name,
            rank: r.finishOrder,
            finishMs: r.finishMs
          });

          if (this.finishDeadlineAt === null) {
            this.finishDeadlineAt = t + this.finishGraceMs;
            this.ctx.broadcast('game:event', {
              roomCode: this.ctx.roomCode,
              matchId: this.ctx.matchId,
              type: 'finish_countdown',
              deadlineAt: this.finishDeadlineAt
            });
          }

          const active = this._activeRacers();
          if (active.length > 0 && active.every(x => x.finished)) {
            this._enterResult(t, 'race_complete');
            return;
          }
        } else {
          r.lap += 1;
          this.ctx.broadcast('game:event', {
            roomCode: this.ctx.roomCode,
            matchId: this.ctx.matchId,
            type: 'lap',
            userId: uid,
            lap: r.lap,
            totalLaps: this.totalLaps,
            lapMs
          });
        }
      }

      r.sampleIdx = newIdx;
      r.u = proj.u;
    } else if (deltaForward >= nSamples - MAX_DELTA_BACKWARD) {
      // Allow short reverse movements accurately
      r.sampleIdx = newIdx;
      r.u = proj.u;
    }

    this._dirtyPos = true;
    if (stateChanged) {
      this._updateProgressAndStandings();
      this.touch();
      return;
    }
    return { skipBroadcast: true };
  }

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'countdown' && now >= this.countdownEndsAt) {
      this._startRace(now);
      return;
    }
    if (this.phase === 'racing' && this.finishDeadlineAt !== null && now >= this.finishDeadlineAt) {
      this._enterResult(now, 'race_timeout');
      return;
    }
    if (this.phase === 'result') {
      if (this._allConnectedReadyResult() || now >= this.resultEndsAt) {
        this.finish(this.endReason);
      }
      return;
    }
    if (this._dirtyPos && this.phase === 'racing') {
      this._dirtyPos = false;
      this.ctx.broadcast('game:event', this._compactRacersPayload(now));
    }
  }

  onDisconnect(userId, now) {
    super.onDisconnect(userId, now);
    const r = this.racers.get(String(userId));
    if (r) {
      r.connected = false;
      r.speed = 0;
      r.drift = false;
      r.boost = false;
    }
    this.touch();
  }

  onReconnect(userId, now) {
    super.onReconnect(userId, now);
    const r = this.racers.get(String(userId));
    if (r) {
      r.connected = true;
      r.lastUpdateAt = Number.isFinite(now) ? now : this.ctx.now();
    }
    this.touch();
  }

  onLeave(userId, now, reason) {
    super.onLeave(userId, now, reason);
    const uid = String(userId);
    const r = this.racers.get(uid);
    if (r) {
      r.left = true;
      r.connected = false;
    }
    if (this.finished) return;
    const active = this._activeRacers();
    if (active.length === 0) {
      this.finish('abandoned');
      return;
    }
    if (this.phase === 'result') {
      if (this._allConnectedReadyResult() || active.length < 2) {
        this.finish(this.endReason);
      } else {
        this.touch();
      }
      return;
    }
    if (active.length === 1) {
      const winner = active[0];
      if (!winner.finished) {
        winner.finished = true;
        winner.finishMs = Math.max(1, now - (this.raceStartedAt || this.startedAt));
        winner.finishOrder = ++this._finishCounter;
      }
      this._updateProgressAndStandings();
      this.finish('opponents_left');
      return;
    }
    if (active.every(x => x.finished)) {
      this._enterResult(now, 'race_complete');
      return;
    }
    this._updateProgressAndStandings();
    this.touch();
  }

  /* ---------------- views / results ---------------- */

  getState(userId) {
    const uid = String(userId);
    const ordered = this._updateProgressAndStandings();
    const mine = this.racers.get(uid) || null;
    const done = this.phase === 'result' || this.finished;

    const players = ordered.map(r => ({
      userId: r.userId,
      name: r.name,
      avatar: r.avatar,
      slotIdx: r.slotIdx,
      vehicleId: r.vehicleId,
      custom: { ...r.custom },
      x: Math.round(r.x * 100) / 100,
      y: Math.round(r.y * 100) / 100,
      z: Math.round(r.z * 100) / 100,
      yaw: Math.round(r.yaw * 1000) / 1000,
      speed: Math.round(r.speed * 10) / 10,
      steer: Math.round(r.steer * 100) / 100,
      drift: r.drift,
      boost: r.boost,
      driftScore: r.driftScore,
      lap: r.lap,
      checkpoint: r.checkpoint,
      rank: r.rank,
      finished: r.finished,
      finishMs: r.finishMs != null ? Math.round(r.finishMs) : null,
      bestLapMs: r.bestLapMs != null ? Math.round(r.bestLapMs) : null,
      connected: !r.left && r.connected,
      left: r.left,
      ready: this.readyResult.has(r.userId),
      score: this._scoreFor(r),
      scoreLabel: 'pts'
    }));

    const state = {
      phase: this.phase,
      trackId: this.trackId,
      trackName: this.track.name,
      mode: this.mode,
      totalLaps: this.totalLaps,
      countdownEndsAt: this.countdownEndsAt,
      raceStartedAt: this.raceStartedAt,
      finishDeadlineAt: this.finishDeadlineAt,
      resultEndsAt: this.resultEndsAt,
      players,
      you: mine ? {
        slotIdx: mine.slotIdx,
        vehicleId: mine.vehicleId,
        custom: { ...mine.custom },
        x: Math.round(mine.x * 100) / 100,
        y: Math.round(mine.y * 100) / 100,
        z: Math.round(mine.z * 100) / 100,
        yaw: Math.round(mine.yaw * 1000) / 1000,
        speed: Math.round(mine.speed * 10) / 10,
        sampleIdx: mine.sampleIdx,
        lap: mine.lap,
        checkpoint: mine.checkpoint,
        nextCheckpoint: mine.nextCheckpoint,
        passedCheckpoints: Array.from(mine.passedCheckpoints),
        driftScore: mine.driftScore,
        rank: mine.rank,
        finished: mine.finished,
        finishMs: mine.finishMs != null ? Math.round(mine.finishMs) : null,
        bestLapMs: mine.bestLapMs != null ? Math.round(mine.bestLapMs) : null,
        ready: this.readyResult.has(uid)
      } : null
    };
    if (done) state.results = this.getResults();
    return state;
  }

  _scoreFor(r) {
    if (r.left) return 0;
    const base = PLACE_SCORES[(r.rank || 8) - 1] || 200;
    const finishBonus = r.finished ? 200 : 0;
    const driftBonus = this.mode === 'neon' ? Math.min(800, Math.floor((r.driftScore || 0) * 0.2)) : 0;
    return base + finishBonus + driftBonus;
  }

  getResults() {
    const ordered = this._updateProgressAndStandings();
    return ordered.map(r => {
      const outcome = r.left ? 'dnf' : (r.rank === 1 ? 'win' : 'loss');
      const vDef = V.getVehicle(r.vehicleId);
      let detail = vDef.name;
      if (r.left) detail += ' · abandonó';
      else if (r.finished && r.finishMs != null) detail = fmtMs(r.finishMs) + ' · ' + vDef.name;
      else detail = `V${r.lap}/${this.totalLaps} · ${vDef.name}`;
      if (this.mode === 'neon' && r.driftScore > 0) detail += ` · ${r.driftScore} drift`;
      return {
        userId: r.userId,
        name: r.name,
        avatar: r.avatar,
        rank: r.rank,
        score: this._scoreFor(r),
        scoreLabel: 'pts',
        outcome,
        vehicleId: r.vehicleId,
        finishMs: r.finishMs != null ? Math.round(r.finishMs) : null,
        bestLapMs: r.bestLapMs != null ? Math.round(r.bestLapMs) : null,
        driftScore: r.driftScore || 0,
        detail
      };
    });
  }
}

module.exports = {
  id: 'pixelkart',
  title: 'PIXEL KART',
  minPlayers: 2,
  maxPlayers: 8,
  create(ctx, opts) { return new PixelKartGame(ctx, opts); },
  PixelKartGame,
  KART_TRACKS,
  KART_MODES,
  KART_LAPS,
  KART_VEHICLES_BY_MODE,
  COUNTDOWN_MS,
  FINISH_GRACE_MS,
  RESULT_MS
};

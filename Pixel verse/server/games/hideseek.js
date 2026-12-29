'use strict';
/* PIXELVERSE — HIDE & SEEK 3D (authoritative realtime engine, 2–8 players).
   1 Seeker vs N-1 Hiders in a 56×56 stylized voxel park.
   - hiding (20–30 s): Hiders explore and hide; Seeker is locked at center with
     blinded view and NEVER receives hiders' coordinates.
   - seeking (120–180 s): Seeker hunts. Caught hiders become spectators with a
     separate chat channel so they cannot reveal survivors' locations.
   - result (6 s or everyone ready): summary before official GameHub results. */
const { BaseGame } = require('./base');
const { GameError, makeRng, clamp, rankResults } = require('./util');
const { createRateLimiter } = require('../realtime/rateLimit');

const MAP_BOUNDS = Object.freeze({
  minX: -27.2, maxX: 27.2,
  minZ: -27.2, maxZ: 27.2,
  minY: 0, maxY: 10.5
});

const SEEKER_SPAWN = Object.freeze({ x: 0, y: 0, z: 0 });
const SEEKER_LOCK_RADIUS = 2.2;

const HIDER_SPAWNS = Object.freeze([
  { x: -13.5, y: 0, z: -13.5 },
  { x: 13.5, y: 0, z: -13.5 },
  { x: -13.5, y: 0, z: 13.5 },
  { x: 13.5, y: 0, z: 13.5 },
  { x: -20.0, y: 0, z: -2.0 },
  { x: 20.0, y: 0, z: 2.0 },
  { x: -2.0, y: 0, z: -20.0 },
  { x: 2.0, y: 0, z: 20.0 }
]);

const SPAWN_POINTS = Object.freeze({ seeker: SEEKER_SPAWN, hiders: HIDER_SPAWNS });

const CATCH_RANGE = 3.2;
const CATCH_MAX_DY = 2.6;
const CONTACT_CATCH_RANGE = 1.35;
const MAX_MOVE_SPEED = 14.5;
const DEFAULT_HIDE_SEC = 25;
const DEFAULT_SEEK_SEC = 150;
const RESULT_MS = 6000;
const VALID_ANIMS = new Set(['idle', 'run', 'jump']);

const SEEKER_WIN_BASE = 800;
const SEEKER_CATCH_BONUS = 200;
const HIDER_SURVIVE_BASE = 900;
const HIDER_SECOND_PTS = 4;

class HideSeekGame extends BaseGame {
  constructor(ctx, opts = {}) {
    super(ctx, opts);
    const go = (opts && opts.gameOptions && typeof opts.gameOptions === 'object') ? opts.gameOptions : {};
    const rawHideSec = Math.round(Number(go.hideTimeSec) || DEFAULT_HIDE_SEC);
    const rawSeekSec = Math.round(Number(go.seekTimeSec) || DEFAULT_SEEK_SEC);
    this.hideTimeSec = clamp(rawHideSec, 20, 30);
    this.seekTimeSec = clamp(rawSeekSec, 120, 180);
    this.hideMs = Number.isFinite(Number(opts.hideMs)) && Number(opts.hideMs) > 0
      ? Number(opts.hideMs) : this.hideTimeSec * 1000;
    this.seekMs = Number.isFinite(Number(opts.seekMs)) && Number(opts.seekMs) > 0
      ? Number(opts.seekMs) : this.seekTimeSec * 1000;
    this.resultMs = Number.isFinite(Number(opts.resultMs)) && Number(opts.resultMs) >= 0
      ? Number(opts.resultMs) : RESULT_MS;

    this.rng = makeRng((ctx.seed ^ 0x51a7e3) >>> 0);
    const matchCount = Math.max(0, Math.floor(Number(opts.matchCount) || 0));

    if (opts.seekerId && this.player(String(opts.seekerId))) {
      this.seekerId = String(opts.seekerId);
    } else {
      const idx = (Math.floor(this.rng() * this.playerIds.length) + matchCount) % this.playerIds.length;
      this.seekerId = this.playerIds[idx];
    }

    this.states = new Map();
    this.scores = {};
    let hiderIdx = 0;
    for (const p of this.players) {
      const isSeeker = p.userId === this.seekerId;
      const sp = isSeeker ? SEEKER_SPAWN : HIDER_SPAWNS[hiderIdx++ % HIDER_SPAWNS.length];
      this.scores[p.userId] = 0;
      this.states.set(p.userId, {
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        yaw: isSeeker ? 0 : Math.atan2(-sp.x, -sp.z),
        anim: 'idle',
        role: isSeeker ? 'seeker' : 'hider',
        originalRole: isSeeker ? 'seeker' : 'hider',
        caught: false,
        caughtAt: null,
        caughtBy: null,
        survivedMs: 0,
        catches: 0,
        lastMoveAt: this.startedAt
      });
    }

    this.totalHiders = this.players.length - 1;
    this.phase = 'hiding';
    this.phaseEndsAt = this.startedAt + this.hideMs;
    this.seekStartedAt = null;
    this.winner = null;
    this.readyResult = new Set();
    this._dirtyPos = false;
    this._moveLimiter = createRateLimiter({
      capacity: 14,
      refillPerSec: 25,
      now: () => this.ctx.now()
    });
  }

  /* ---------------- internal helpers ---------------- */

  _uncaughtActiveHiders() {
    const out = [];
    for (const uid of this.activeIds()) {
      const st = this.states.get(uid);
      if (st && st.originalRole === 'hider' && !st.caught) out.push(st);
    }
    return out;
  }

  _allConnectedReadyResult() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.readyResult.has(id));
  }

  _distanceInfo(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return { horiz: Math.hypot(dx, dz), dy: Math.abs(dy) };
  }

  _startSeeking(now) {
    if (this.phase !== 'hiding' || this.finished) return;
    this.phase = 'seeking';
    this.seekStartedAt = now;
    this.phaseEndsAt = now + this.seekMs;
    this._dirtyPos = true;
    this.ctx.broadcast('game:event', {
      roomCode: this.ctx.roomCode,
      matchId: this.ctx.matchId,
      type: 'phase_seeking',
      endsAt: this.phaseEndsAt
    });
    this.touch();
  }

  _catchHider(victimId, now) {
    const v = this.states.get(victimId);
    const seeker = this.states.get(this.seekerId);
    if (!v || v.originalRole !== 'hider' || v.caught || this._left.has(victimId)) return false;

    v.caught = true;
    v.caughtAt = now;
    v.caughtBy = this.seekerId;
    v.role = 'spectator';
    v.anim = 'idle';
    v.survivedMs = this.seekStartedAt != null ? Math.max(0, now - this.seekStartedAt) : 0;
    if (seeker) seeker.catches += 1;

    const remainingHiders = this._uncaughtActiveHiders().length;
    this.ctx.broadcast('game:event', {
      roomCode: this.ctx.roomCode,
      matchId: this.ctx.matchId,
      type: 'caught',
      victimId,
      victimName: v.name,
      seekerId: this.seekerId,
      remainingHiders
    });

    if (remainingHiders === 0) {
      this._awardSeekerWin(now, 'seeker_win');
    } else {
      this.touch();
    }
    return true;
  }

  _awardSeekerWin(now, reason) {
    if (this.phase === 'result' || this.finished) return;
    this.winner = 'seeker';
    const elapsedSeek = this.seekStartedAt != null ? Math.max(0, now - this.seekStartedAt) : 0;
    for (const p of this.players) {
      const uid = p.userId;
      const st = this.states.get(uid);
      if (this._left.has(uid)) { this.scores[uid] = 0; continue; }
      if (uid === this.seekerId) {
        this.scores[uid] = SEEKER_WIN_BASE + (st.catches * SEEKER_CATCH_BONUS);
      } else {
        const survMs = st.caught ? st.survivedMs : elapsedSeek;
        this.scores[uid] = Math.min(600, Math.floor((survMs / 1000) * HIDER_SECOND_PTS));
      }
    }
    this._enterResult(now, reason);
  }

  _awardHidersWin(now, reason) {
    if (this.phase === 'result' || this.finished) return;
    this.winner = 'hiders';
    const elapsedSeek = this.seekStartedAt != null ? Math.max(0, now - this.seekStartedAt) : 0;
    const seeker = this.states.get(this.seekerId);
    for (const p of this.players) {
      const uid = p.userId;
      const st = this.states.get(uid);
      if (this._left.has(uid)) { this.scores[uid] = 0; continue; }
      if (uid === this.seekerId) {
        this.scores[uid] = (seeker ? seeker.catches : 0) * SEEKER_CATCH_BONUS;
      } else if (!st.caught) {
        st.survivedMs = elapsedSeek;
        this.scores[uid] = HIDER_SURVIVE_BASE + Math.min(400, Math.floor((elapsedSeek / 1000) * 2));
      } else {
        this.scores[uid] = Math.min(500, Math.floor((st.survivedMs / 1000) * HIDER_SECOND_PTS));
      }
    }
    this._enterResult(now, reason);
  }

  _enterResult(now, reason) {
    this.phase = 'result';
    this.endReason = reason;
    this.phaseEndsAt = now + this.resultMs;
    this.readyResult = new Set();
    this._dirtyPos = false;
    this.touch();
  }

  _compactPositionsFor(viewerId) {
    const blindSeeker = this.phase === 'hiding' && viewerId === this.seekerId;
    const out = [];
    for (const p of this.players) {
      const uid = p.userId;
      if (this._left.has(uid)) continue;
      const st = this.states.get(uid);
      if (!st) continue;
      if (blindSeeker && uid !== viewerId) continue;
      out.push({
        id: uid,
        x: Math.round(st.x * 100) / 100,
        y: Math.round(st.y * 100) / 100,
        z: Math.round(st.z * 100) / 100,
        yaw: Math.round(st.yaw * 1000) / 1000,
        anim: st.anim
      });
    }
    return out;
  }

  /* ---------------- chat isolation helpers ---------------- */

  getChatChannel(userId) {
    if (this.phase !== 'hiding' && this.phase !== 'seeking') return 'all';
    const st = this.states.get(String(userId));
    return st && st.role === 'spectator' ? 'spectator' : 'all';
  }

  getSpectatorIds() {
    const out = [];
    for (const uid of this.activeIds()) {
      const st = this.states.get(uid);
      if (st && st.role === 'spectator') out.push(uid);
    }
    return out;
  }

  /* ---------------- actions ---------------- */

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    if (this._left.has(userId)) throw new GameError('left_match', 'Has abandonado esta partida');
    const p = payload && typeof payload === 'object' ? payload : {};
    const t = Number.isFinite(now) ? now : this.ctx.now();

    if (type === 'move') {
      if (this.phase !== 'hiding' && this.phase !== 'seeking') {
        throw new GameError('wrong_phase', 'No puedes moverte en esta fase');
      }
      const st = this.states.get(userId);
      if (!st || st.role === 'spectator') {
        throw new GameError('wrong_phase', 'Los espectadores no pueden mover su avatar');
      }
      const gate = this._moveLimiter.take(userId);
      if (!gate.ok) {
        throw new GameError('rate_limited', 'Demasiadas actualizaciones de posición');
      }

      const nx = Number(p.x), ny = Number(p.y), nz = Number(p.z), nyaw = Number(p.yaw);
      if (![nx, ny, nz, nyaw].every(Number.isFinite)) {
        throw new GameError('invalid_action', 'Posición inválida');
      }
      const anim = VALID_ANIMS.has(p.anim) ? p.anim : 'idle';

      if (this.phase === 'hiding' && st.role === 'seeker') {
        const dx = nx - SEEKER_SPAWN.x;
        const dz = nz - SEEKER_SPAWN.z;
        const dist = Math.hypot(dx, dz);
        if (dist > SEEKER_LOCK_RADIUS && dist > 0) {
          st.x = SEEKER_SPAWN.x + (dx / dist) * SEEKER_LOCK_RADIUS;
          st.z = SEEKER_SPAWN.z + (dz / dist) * SEEKER_LOCK_RADIUS;
        } else {
          st.x = nx;
          st.z = nz;
        }
        st.y = 0;
        st.yaw = nyaw;
        st.anim = 'idle';
        st.lastMoveAt = t;
        this._dirtyPos = true;
        return { skipBroadcast: true };
      }

      const targetX = clamp(nx, MAP_BOUNDS.minX, MAP_BOUNDS.maxX);
      const targetY = clamp(ny, MAP_BOUNDS.minY, MAP_BOUNDS.maxY);
      const targetZ = clamp(nz, MAP_BOUNDS.minZ, MAP_BOUNDS.maxZ);
      const dt = clamp((t - st.lastMoveAt) / 1000, 0.05, 0.65);
      const maxDist = MAX_MOVE_SPEED * dt + 2.5;
      const dx = targetX - st.x;
      const dz = targetZ - st.z;
      const horiz = Math.hypot(dx, dz);
      if (horiz > maxDist && horiz > 0) {
        const scale = maxDist / horiz;
        st.x = clamp(st.x + dx * scale, MAP_BOUNDS.minX, MAP_BOUNDS.maxX);
        st.z = clamp(st.z + dz * scale, MAP_BOUNDS.minZ, MAP_BOUNDS.maxZ);
      } else {
        st.x = targetX;
        st.z = targetZ;
      }
      st.y = targetY;
      st.yaw = nyaw;
      st.anim = anim;
      st.lastMoveAt = t;
      this._dirtyPos = true;

      if (this.phase === 'seeking') {
        const seeker = this.states.get(this.seekerId);
        if (seeker && !this._left.has(this.seekerId)) {
          if (userId === this.seekerId) {
            for (const h of this._uncaughtActiveHiders()) {
              const d = this._distanceInfo(seeker, h);
              if (d.horiz <= CONTACT_CATCH_RANGE && d.dy <= CATCH_MAX_DY) {
                this._catchHider(h.userId, t);
                if (this.phase === 'result') break;
              }
            }
          } else if (st.originalRole === 'hider' && !st.caught) {
            const d = this._distanceInfo(seeker, st);
            if (d.horiz <= CONTACT_CATCH_RANGE && d.dy <= CATCH_MAX_DY) {
              this._catchHider(userId, t);
            }
          }
        }
      }

      if (this.phase === 'result' || this.finished) return undefined;
      return { skipBroadcast: true };
    }

    if (type === 'catch') {
      if (this.phase !== 'seeking') throw new GameError('wrong_phase', 'Solo puedes atrapar durante la búsqueda');
      if (userId !== this.seekerId) throw new GameError('not_seeker', 'Solo el Buscador puede atrapar');
      const seeker = this.states.get(this.seekerId);
      let target = null;

      if (p.targetId != null && p.targetId !== '') {
        const tid = String(p.targetId);
        const cand = this.states.get(tid);
        if (!cand || cand.originalRole !== 'hider' || this._left.has(tid)) {
          throw new GameError('invalid_action', 'Jugador objetivo no válido');
        }
        if (cand.caught) throw new GameError('already_caught', 'Ese jugador ya fue atrapado');
        const d = this._distanceInfo(seeker, cand);
        if (d.horiz > CATCH_RANGE || d.dy > CATCH_MAX_DY) {
          throw new GameError('out_of_range', 'Acércate más para atrapar');
        }
        target = cand;
      } else {
        let bestDist = Infinity;
        for (const h of this._uncaughtActiveHiders()) {
          const d = this._distanceInfo(seeker, h);
          if (d.horiz <= CATCH_RANGE && d.dy <= CATCH_MAX_DY && d.horiz < bestDist) {
            bestDist = d.horiz;
            target = h;
          }
        }
        if (!target) throw new GameError('out_of_range', 'Acércate más para atrapar');
      }

      this._catchHider(target.userId, t);
      return;
    }

    if (type === 'ready_result') {
      if (this.phase !== 'result') throw new GameError('wrong_phase', 'El resultado no está activo');
      this.readyResult.add(userId);
      if (this._allConnectedReadyResult()) this.finish(this.endReason);
      else this.touch();
      return;
    }

    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'hiding' && now >= this.phaseEndsAt) {
      this._startSeeking(now);
      return;
    }
    if (this.phase === 'seeking' && now >= this.phaseEndsAt) {
      this._awardHidersWin(now, 'hiders_win');
      return;
    }
    if (this.phase === 'result') {
      if (this._allConnectedReadyResult() || now >= this.phaseEndsAt) {
        this.finish(this.endReason);
      }
      return;
    }
    if (this._dirtyPos && (this.phase === 'hiding' || this.phase === 'seeking')) {
      this._dirtyPos = false;
      for (const uid of this.playerIds) {
        if (this._left.has(uid)) continue;
        this.ctx.send(uid, 'game:event', {
          roomCode: this.ctx.roomCode,
          matchId: this.ctx.matchId,
          type: 'positions',
          t: now,
          players: this._compactPositionsFor(uid)
        });
      }
    }
  }

  onLeave(userId, now, reason) {
    super.onLeave(userId, now, reason);
    if (this.finished) return;
    if (this.phase === 'result') {
      if (this._allConnectedReadyResult() || this.activeIds().length < 2) {
        this.finish(this.endReason);
      } else {
        this.touch();
      }
      return;
    }
    if (userId === this.seekerId) {
      this._awardHidersWin(now, 'seeker_left');
      if (this.activeIds().length < 2) this.finish('seeker_left');
      return;
    }
    if (this._uncaughtActiveHiders().length === 0) {
      this._awardSeekerWin(now, 'hiders_left');
      if (this.activeIds().length < 2) this.finish('hiders_left');
      return;
    }
    if (this.activeIds().length < 2) {
      this.finish('not_enough_players');
      return;
    }
    this.touch();
  }

  /* ---------------- views / results ---------------- */

  getState(userId) {
    const uid = String(userId);
    const mine = this.states.get(uid) || null;
    const isSeeker = uid === this.seekerId;
    const blindSeeker = this.phase === 'hiding' && isSeeker;
    const seeker = this.player(this.seekerId);
    const remainingHiders = this._uncaughtActiveHiders().length;
    const done = this.phase === 'result' || this.finished;

    const players = this.players.map(p => {
      const id = p.userId;
      const st = this.states.get(id);
      const hidePos = blindSeeker && id !== uid;
      return {
        userId: id,
        name: p.name,
        avatar: p.avatar,
        connected: !this._left.has(id) && this._connected.get(id) !== false,
        left: this._left.has(id),
        role: st ? st.role : 'hider',
        originalRole: st ? st.originalRole : 'hider',
        caught: st ? st.caught : false,
        catches: st ? st.catches : 0,
        score: this.scores[id] || 0,
        scoreLabel: 'pts',
        ready: this.readyResult.has(id),
        hidden: hidePos,
        x: hidePos || !st ? null : Math.round(st.x * 100) / 100,
        y: hidePos || !st ? null : Math.round(st.y * 100) / 100,
        z: hidePos || !st ? null : Math.round(st.z * 100) / 100,
        yaw: hidePos || !st ? 0 : Math.round(st.yaw * 1000) / 1000,
        anim: hidePos || !st ? 'idle' : st.anim
      };
    });

    const state = {
      phase: this.phase,
      endsAt: this.phaseEndsAt,
      hideTimeSec: this.hideTimeSec,
      seekTimeSec: this.seekTimeSec,
      seekerId: this.seekerId,
      seekerName: seeker ? seeker.name : 'BUSCADOR',
      seekerBlind: this.phase === 'hiding',
      remainingHiders,
      totalHiders: this.totalHiders,
      mapBounds: MAP_BOUNDS,
      winner: this.winner,
      players,
      you: {
        role: mine ? mine.role : 'hider',
        originalRole: mine ? mine.originalRole : 'hider',
        isSeeker,
        isSpectator: !!(mine && mine.role === 'spectator'),
        caught: !!(mine && mine.caught),
        x: mine ? mine.x : 0,
        y: mine ? mine.y : 0,
        z: mine ? mine.z : 0,
        yaw: mine ? mine.yaw : 0,
        catches: mine ? mine.catches : 0,
        ready: this.readyResult.has(uid)
      }
    };
    if (done) state.results = this.getResults();
    return state;
  }

  getResults() {
    const active = this.activeIds();
    let winnerIds = [];
    if (this.winner === 'seeker') {
      winnerIds = active.includes(this.seekerId) ? [this.seekerId] : [];
    } else if (this.winner === 'hiders') {
      winnerIds = active.filter(id => {
        const st = this.states.get(id);
        return st && st.originalRole === 'hider' && !st.caught;
      });
    }
    const rows = rankResults(
      this.players.map(p => ({ ...p, left: this._left.has(p.userId) })),
      p => this.scores[p.userId] || 0,
      { winnerIds }
    );
    return rows.map(r => {
      const st = this.states.get(r.userId);
      let detail = 'Escondido';
      if (r.userId === this.seekerId) {
        detail = 'Buscador · ' + (st ? st.catches : 0) + ' atrapado' + (st && st.catches === 1 ? '' : 's');
      } else if (st && st.caught) {
        detail = 'Atrapado';
      } else if (this.winner === 'hiders' && r.outcome !== 'dnf') {
        detail = 'Sobrevivió';
      }
      if (r.outcome === 'dnf') detail += ' · abandonó';
      return { ...r, scoreLabel: 'pts', detail };
    });
  }
}

module.exports = {
  id: 'hideseek',
  title: 'HIDE & SEEK 3D',
  minPlayers: 2,
  maxPlayers: 8,
  create(ctx, opts) { return new HideSeekGame(ctx, opts); },
  HideSeekGame,
  MAP_BOUNDS,
  SPAWN_POINTS,
  CATCH_RANGE,
  CATCH_MAX_DY,
  CONTACT_CATCH_RANGE,
  RESULT_MS
};

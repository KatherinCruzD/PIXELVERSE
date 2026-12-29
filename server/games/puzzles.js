'use strict';
/* PIXELVERSE — PIXEL PUZZLES (puzzles) Authoritative Online Engine (2–8 players).
   Supports:
   - Cooperative ('coop'): shared board, temporary piece locks (TTL 5s), live move relay,
     authoritative placement (late move_piece NEVER undoes a placed piece), exact reconnect sync.
   - Competitive ('competitive'): each player assembles their own copy of the same image;
     first to place all pieces wins.
   Custom images stay strictly in room memory and are never persisted to the database. */
const { BaseGame } = require('./base');
const { GameError, clamp } = require('./util');
const { createRateLimiter } = require('../realtime/rateLimit');

const PIECE_COUNTS = [12, 24, 48, 100, 200, 300, 500];
const GRID_MAP = {
  12: { cols: 4, rows: 3 },
  24: { cols: 6, rows: 4 },
  48: { cols: 8, rows: 6 },
  100: { cols: 10, rows: 10 },
  200: { cols: 20, rows: 10 },
  300: { cols: 20, rows: 15 },
  500: { cols: 25, rows: 20 }
};
const BOARD_W = 900;
const BOARD_H = 600;
const LOCK_TTL_MS = 5000;
const DATAURL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_CUSTOM_LEN = 400000;

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class PuzzlesGame extends BaseGame {
  constructor(ctx, opts = {}) {
    super(ctx, opts);
    const go = (opts && opts.gameOptions && typeof opts.gameOptions === 'object') ? opts.gameOptions : {};
    this.mode = go.puzzleMode === 'competitive' ? 'competitive' : 'coop';
    const rawCount = Math.floor(Number(go.puzzlePieces) || 24);
    this.pieceCount = PIECE_COUNTS.includes(rawCount) ? rawCount : 24;
    this.grid = GRID_MAP[this.pieceCount] || GRID_MAP[24];
    this.pw = BOARD_W / this.grid.cols;
    this.ph = BOARD_H / this.grid.rows;
    this.snapTol = Math.max(20, Math.min(this.pw, this.ph) * 0.45);
    this.imageId = (typeof go.puzzleImageId === 'string' && /^[a-z0-9_-]{2,40}$/.test(go.puzzleImageId))
      ? go.puzzleImageId
      : 'animales_fox';
    this.rotationEnabled = !!go.puzzleRotation;
    const rawCustom = typeof go.puzzleCustomImage === 'string' ? go.puzzleCustomImage.trim() : '';
    this.customImage = (rawCustom && rawCustom.length <= MAX_CUSTOM_LEN && DATAURL_RE.test(rawCustom))
      ? rawCustom
      : null;

    this._moveLimiter = createRateLimiter({ capacity: 45, refillPerSec: 30 });
    this.phase = 'playing';
    this.winnerId = null;

    // Build shared initial pieces layout (used directly in coop)
    const rng = mulberry32(this.seed + 77);
    this.pieces = [];
    for (let r = 0; r < this.grid.rows; r++) {
      for (let c = 0; c < this.grid.cols; c++) {
        const id = r * this.grid.cols + c;
        this.pieces.push({
          id,
          row: r,
          col: c,
          targetX: Math.round(c * this.pw * 10) / 10,
          targetY: Math.round(r * this.ph * 10) / 10,
          x: Math.round(60 + rng() * (BOARD_W - 120 - this.pw)),
          y: Math.round(BOARD_H + 30 + rng() * 140),
          rot: this.rotationEnabled ? (Math.floor(rng() * 4) * 90) : 0,
          placed: false,
          placedBy: null,
          lockedBy: null,
          lockedAt: 0
        });
      }
    }

    // Per-player scores & competitive progress
    this._placedByUser = new Map();
    this._raceSets = new Map();
    this._finishTimes = new Map();
    for (const uid of this.playerIds) {
      this._placedByUser.set(uid, 0);
      this._raceSets.set(uid, new Set());
    }
  }

  _emitEvent(type, payload) {
    if (this.ctx && typeof this.ctx.broadcast === 'function') {
      this.ctx.broadcast('game:event', {
        roomCode: this.ctx.roomCode,
        matchId: this.ctx.matchId,
        type,
        serverNow: this.ctx.now(),
        ...payload
      });
    }
  }

  _expireLocks(now) {
    let changed = false;
    for (const p of this.pieces) {
      if (p.lockedBy && now - p.lockedAt > LOCK_TTL_MS) {
        p.lockedBy = null;
        p.lockedAt = 0;
        changed = true;
      }
    }
    return changed;
  }

  _coopPlacedCount() {
    let n = 0;
    for (let i = 0; i < this.pieces.length; i++) if (this.pieces[i].placed) n++;
    return n;
  }

  _releaseUserLocks(userId) {
    let changed = false;
    for (const p of this.pieces) {
      if (p.lockedBy === userId) {
        p.lockedBy = null;
        p.lockedAt = 0;
        changed = true;
      }
    }
    return changed;
  }

  start() {
    this.phase = 'playing';
    this.touch();
  }

  action(userId, type, payload, now) {
    this.requirePlayer(userId);
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    const p = payload && typeof payload === 'object' ? payload : {};
    const t = now || this.ctx.now();
    this._expireLocks(t);

    /* ---------- COMPETITIVE RACE MODE ---------- */
    if (this.mode === 'competitive') {
      if (type === 'place_piece') {
        const pid = Math.floor(Number(p.pieceId));
        if (!Number.isInteger(pid) || pid < 0 || pid >= this.pieceCount) {
          throw new GameError('invalid_piece', 'Pieza inválida');
        }
        const set = this._raceSets.get(userId);
        if (set.has(pid)) return { skipBroadcast: true };
        set.add(pid);
        this._placedByUser.set(userId, set.size);
        this.touch();
        if (set.size >= this.pieceCount) {
          this._finishTimes.set(userId, t - this.startedAt);
          this.winnerId = userId;
          this.finish('puzzle_race_win');
        }
        return {};
      }
      return { skipBroadcast: true };
    }

    /* ---------- COOPERATIVE SHARED BOARD MODE ---------- */
    const pieceId = Math.floor(Number(p.pieceId));
    const piece = (Number.isInteger(pieceId) && pieceId >= 0 && pieceId < this.pieces.length)
      ? this.pieces[pieceId]
      : null;

    if (type === 'grab_piece') {
      if (!piece) throw new GameError('invalid_piece', 'Pieza inválida');
      if (piece.placed) throw new GameError('piece_placed', 'Esta pieza ya está encajada');
      if (piece.lockedBy && piece.lockedBy !== userId && t - piece.lockedAt <= LOCK_TTL_MS) {
        throw new GameError('piece_locked', 'Otro jugador está moviendo esa pieza');
      }
      this._releaseUserLocks(userId);
      piece.lockedBy = userId;
      piece.lockedAt = t;
      this.touch();
      const pl = this.player(userId);
      this._emitEvent('puzzle_lock', { pieceId: piece.id, userId, name: pl ? pl.name : 'JUGADOR' });
      return {};
    }

    if (type === 'move_piece') {
      if (!piece) return { skipBroadcast: true };
      // Authoritative protection: a delayed move MUST NEVER undo or move a placed piece
      if (piece.placed) return { skipBroadcast: true };
      if (piece.lockedBy && piece.lockedBy !== userId && t - piece.lockedAt <= LOCK_TTL_MS) {
        return { skipBroadcast: true };
      }
      const gate = this._moveLimiter.take(userId);
      if (!gate.ok) return { skipBroadcast: true };

      const nx = Number(p.x), ny = Number(p.y);
      if (Number.isFinite(nx)) piece.x = Math.round(clamp(nx, -300, BOARD_W + 300) * 10) / 10;
      if (Number.isFinite(ny)) piece.y = Math.round(clamp(ny, -200, BOARD_H + 520) * 10) / 10;
      if (this.rotationEnabled && Number.isFinite(Number(p.rot))) {
        piece.rot = ((Math.round(Number(p.rot) / 90) * 90) % 360 + 360) % 360;
      }
      piece.lockedBy = userId;
      piece.lockedAt = t;
      const pl = this.player(userId);
      this._emitEvent('puzzle_move', {
        pieceId: piece.id,
        userId,
        name: pl ? pl.name : 'JUGADOR',
        x: piece.x,
        y: piece.y,
        rot: piece.rot
      });
      return { skipBroadcast: true };
    }

    if (type === 'release_piece') {
      if (!piece || piece.placed) return { skipBroadcast: true };
      if (piece.lockedBy === userId) {
        piece.lockedBy = null;
        piece.lockedAt = 0;
        this.touch();
      }
      return {};
    }

    if (type === 'place_piece') {
      if (!piece) throw new GameError('invalid_piece', 'Pieza inválida');
      if (piece.placed) return { skipBroadcast: true }; // idempotent
      if (piece.lockedBy && piece.lockedBy !== userId && t - piece.lockedAt <= LOCK_TTL_MS) {
        throw new GameError('piece_locked', 'Otro jugador está moviendo esa pieza');
      }

      const nx = Number.isFinite(Number(p.x)) ? clamp(Number(p.x), -300, BOARD_W + 300) : piece.x;
      const ny = Number.isFinite(Number(p.y)) ? clamp(Number(p.y), -200, BOARD_H + 520) : piece.y;
      const rot = this.rotationEnabled && Number.isFinite(Number(p.rot))
        ? (((Math.round(Number(p.rot) / 90) * 90) % 360 + 360) % 360)
        : 0;
      const dist = Math.hypot(nx - piece.targetX, ny - piece.targetY);
      const shouldSnap = (dist <= this.snapTol && rot === 0) || (p.snapped === true && dist <= this.snapTol * 1.35 && rot === 0);

      if (shouldSnap) {
        piece.placed = true;
        piece.placedBy = userId;
        piece.x = piece.targetX;
        piece.y = piece.targetY;
        piece.rot = 0;
        piece.lockedBy = null;
        piece.lockedAt = 0;
        this._placedByUser.set(userId, (this._placedByUser.get(userId) || 0) + 1);
        this.touch();
        const done = this._coopPlacedCount();
        const pl = this.player(userId);
        this._emitEvent('puzzle_placed', {
          pieceId: piece.id,
          userId,
          name: pl ? pl.name : 'JUGADOR',
          placedCount: done
        });
        if (done >= this.pieceCount) {
          this.finish('puzzle_complete');
        }
      } else {
        piece.x = Math.round(nx * 10) / 10;
        piece.y = Math.round(ny * 10) / 10;
        piece.rot = rot;
        piece.lockedBy = null;
        piece.lockedAt = 0;
        this.touch();
      }
      return {};
    }

    throw new GameError('invalid_action', 'Acción no válida en PIXEL PUZZLES');
  }

  tick(now) {
    if (this.finished) return;
    if (this._expireLocks(now)) {
      this.touch();
    }
  }

  onDisconnect(userId) {
    this.setConnected(userId, false);
    this._releaseUserLocks(userId);
    this.touch();
  }

  onReconnect(userId) {
    this.setConnected(userId, true);
    this.touch();
  }

  onLeave(userId) {
    super.onLeave(userId);
    this._releaseUserLocks(userId);
    if (!this.finished && this.connectedIds().length === 0) {
      this.finish('abandoned');
    }
    this.touch();
  }

  getState(userId) {
    const now = this.ctx.now();
    this._expireLocks(now);
    const players = this.playerIds.map(uid => {
      const pl = this.player(uid);
      return {
        userId: uid,
        name: pl ? pl.name : 'JUGADOR',
        avatar: pl ? pl.avatar : 'astro',
        connected: !!(this._connected.get(uid) && !this._left.has(uid)),
        placedCount: this._placedByUser.get(uid) || 0
      };
    });
    const nameMap = Object.fromEntries(players.map(pl => [pl.userId, pl.name]));
    return {
      gameId: 'puzzles',
      phase: this.phase,
      mode: this.mode,
      pieceCount: this.pieceCount,
      seed: this.seed,
      imageId: this.imageId,
      customImage: this.customImage,
      rotationEnabled: this.rotationEnabled,
      startedAt: this.startedAt,
      elapsedMs: Math.max(0, now - this.startedAt),
      placedCount: this.mode === 'coop' ? this._coopPlacedCount() : (this._raceSets.get(userId)?.size || 0),
      winnerId: this.winnerId,
      players,
      pieces: this.mode === 'coop'
        ? this.pieces.map(p => ({
            id: p.id,
            row: p.row,
            col: p.col,
            x: p.x,
            y: p.y,
            rot: p.rot,
            placed: p.placed,
            placedBy: p.placedBy,
            lockedBy: p.lockedBy,
            lockedName: p.lockedBy ? (nameMap[p.lockedBy] || 'Compañero') : null
          }))
        : []
    };
  }

  getResults() {
    const elapsedSec = Math.max(1, Math.round((this.ctx.now() - this.startedAt) / 1000));
    const list = this.playerIds.map(uid => {
      const pl = this.player(uid);
      const placed = this._placedByUser.get(uid) || 0;
      const isLeft = this._left.has(uid);
      let outcome = 'loss';
      if (isLeft) outcome = 'dnf';
      else if (this.mode === 'coop' && this.endReason === 'puzzle_complete') outcome = 'win';
      else if (this.mode === 'competitive' && this.winnerId === uid) outcome = 'win';
      const score = outcome === 'dnf'
        ? 0
        : (this.mode === 'coop'
            ? Math.min(99000, placed * 120 + (outcome === 'win' ? Math.max(500, 3000 - elapsedSec) : 0))
            : Math.min(99000, placed * 140 + (outcome === 'win' ? Math.max(1000, 5000 - elapsedSec) : 0)));
      return {
        userId: uid,
        name: pl ? pl.name : 'JUGADOR',
        avatar: pl ? pl.avatar : 'astro',
        score,
        scoreLabel: 'pts',
        outcome,
        detail: `${placed} pzs · ${elapsedSec}s`
      };
    });
    list.sort((a, b) => {
      const rankOrd = o => (o === 'win' ? 0 : (o === 'loss' ? 1 : 2));
      if (rankOrd(a.outcome) !== rankOrd(b.outcome)) return rankOrd(a.outcome) - rankOrd(b.outcome);
      return b.score - a.score;
    });
    return list.map((r, idx) => ({ ...r, rank: idx + 1 }));
  }
}

module.exports = {
  id: 'puzzles',
  title: 'PIXEL PUZZLES',
  minPlayers: 2,
  maxPlayers: 8,
  create: (ctx, opts) => new PuzzlesGame(ctx, opts),
  PuzzlesGame
};

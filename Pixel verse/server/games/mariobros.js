'use strict';
/* PIXELVERSE — SUPER MARIO BROS (mariobros) 2-Player Online Cooperative Engine.
   Authoritative server state for Mario (Host) & Luigi (Guest) sharing:
   coins (100 = 1-UP), blocks, bricks, enemies, checkpoints, flag completion,
   fireball relays, team lives & disconnect pause without resetting the level. */
const { BaseGame } = require('./base');
const { GameError, clamp } = require('./util');
const { createRateLimiter } = require('../realtime/rateLimit');

const VALID_ANIMS = new Set(['idle', 'walk', 'run', 'jump', 'fall', 'skid', 'crouch', 'victory']);
const VALID_POWERS = new Set(['small', 'big', 'fire']);
const SPAWN_MARIO = Object.freeze({ x: 96, y: 418 });
const SPAWN_LUIGI = Object.freeze({ x: 132, y: 416 });
const INITIAL_TEAM_LIVES = 5;
const MAX_TEAM_LIVES = 9;
const MAX_SET_SIZE = 320;
const KEY_RE = /^\d{1,3},\d{1,2}$/;

class MarioCoopGame extends BaseGame {
  constructor(ctx, opts = {}) {
    super(ctx, opts);
    const go = (opts && opts.gameOptions && typeof opts.gameOptions === 'object') ? opts.gameOptions : {};
    this.hostId = (opts.hostId && this.player(String(opts.hostId))) ? String(opts.hostId) : this.playerIds[0];
    this.level = clamp(Math.floor(Number(go.marioLevel) || 1), 1, 4);
    this.phase = 'playing'; // playing | paused_disconnect | level_clear
    this.pausedAt = null;
    this.disconnectedUserId = null;
    this.levelClearAt = null;
    this.teamLives = INITIAL_TEAM_LIVES;
    this.teamCoins = 0;
    this.teamScore = 0;
    this.levelsCleared = 0;
    this._dirtyPos = false;
    this._syncLimiter = createRateLimiter({ capacity: 35, refillPerSec: 22 });

    this._pState = new Map();
    const ordered = [
      this.hostId,
      ...this.playerIds.filter(id => id !== this.hostId)
    ];
    ordered.forEach((uid, idx) => {
      const isMario = idx === 0;
      const sp = isMario ? SPAWN_MARIO : SPAWN_LUIGI;
      this._pState.set(uid, {
        userId: uid,
        characterId: isMario ? 'mario' : 'luigi',
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: 1,
        animState: 'idle',
        power: 'small',
        crouching: false,
        score: 0,
        lastSyncAt: this.startedAt
      });
    });

    this.shared = this._freshShared();
  }

  get levelId() {
    return '1-' + this.level;
  }

  _freshShared() {
    return {
      collectedCoins: new Set(),
      usedBlocks: new Set(),
      brokenBlocks: new Set(),
      defeatedEnemies: new Set(),
      checkpoint: null,
      flagReached: new Set(),
      flagBonus: 0
    };
  }

  _resetPositions() {
    for (const st of this._pState.values()) {
      const sp = st.characterId === 'mario' ? SPAWN_MARIO : SPAWN_LUIGI;
      st.x = sp.x;
      st.y = sp.y;
      st.vx = 0;
      st.vy = 0;
      st.facing = 1;
      st.animState = 'idle';
      st.crouching = false;
    }
  }

  _emitCoopEvent(payload) {
    if (this.ctx && typeof this.ctx.broadcast === 'function') {
      this.ctx.broadcast('game:event', {
        roomCode: this.ctx.roomCode,
        matchId: this.ctx.matchId,
        type: 'coop_event',
        serverNow: this.ctx.now(),
        ...payload
      });
    }
  }

  _checkFlagComplete(now) {
    const needed = this.connectedIds();
    if (!needed.length) return false;
    for (const uid of needed) {
      if (!this.shared.flagReached.has(uid)) return false;
    }
    this.levelsCleared += 1;
    const bonus = 500 + (this.shared.flagBonus || 0);
    this.teamScore += bonus;
    const split = Math.round(bonus / Math.max(1, needed.length));
    for (const uid of needed) {
      const ps = this._pState.get(uid);
      if (ps) ps.score += split;
    }
    this._emitCoopEvent({ kind: 'level_clear', levelId: this.levelId, bonus });
    if (this.level >= 4) {
      this.finish('campaign_complete');
    } else {
      this.phase = 'level_clear';
      this.levelClearAt = now;
      this.touch();
    }
    return true;
  }

  start() {
    this.phase = 'playing';
    this.touch();
  }

  action(userId, type, payload, now) {
    this.requirePlayer(userId);
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    const p = payload && typeof payload === 'object' ? payload : {};

    if (type === 'sync_player') {
      if (this.phase !== 'playing') return { skipBroadcast: true };
      const gate = this._syncLimiter.take(userId);
      if (!gate.ok) return { skipBroadcast: true };
      const st = this._pState.get(userId);
      if (!st) return { skipBroadcast: true };
      const nx = Number(p.x), ny = Number(p.y);
      if (Number.isFinite(nx)) st.x = Math.round(clamp(nx, -64, 5200) * 10) / 10;
      if (Number.isFinite(ny)) st.y = Math.round(clamp(ny, -128, 900) * 10) / 10;
      const nvx = Number(p.vx), nvy = Number(p.vy);
      if (Number.isFinite(nvx)) st.vx = Math.round(clamp(nvx, -900, 900));
      if (Number.isFinite(nvy)) st.vy = Math.round(clamp(nvy, -1200, 1200));
      st.facing = Number(p.facing) < 0 ? -1 : 1;
      if (VALID_ANIMS.has(p.animState)) st.animState = p.animState;
      if (VALID_POWERS.has(p.power)) st.power = p.power;
      st.crouching = Boolean(p.crouching);
      st.lastSyncAt = now;
      this._dirtyPos = true;
      return { skipBroadcast: true };
    }

    if (type === 'world_event') {
      if (this.phase !== 'playing') throw new GameError('wrong_phase', 'La partida no está activa ahora');
      const st = this._pState.get(userId);
      const kind = typeof p.kind === 'string' ? p.kind : '';
      const sh = this.shared;

      if (kind === 'coin') {
        const c = Math.floor(Number(p.c)), r = Math.floor(Number(p.r));
        const key = c + ',' + r;
        if (!KEY_RE.test(key) || sh.collectedCoins.has(key) || sh.collectedCoins.size >= MAX_SET_SIZE) {
          return { skipBroadcast: true };
        }
        sh.collectedCoins.add(key);
        this.teamCoins += 1;
        this.teamScore += 100;
        if (st) st.score += 100;
        let gainedLife = false;
        if (this.teamCoins >= 100) {
          this.teamCoins -= 100;
          if (this.teamLives < MAX_TEAM_LIVES) {
            this.teamLives += 1;
            gainedLife = true;
          }
        }
        this.touch();
        this._emitCoopEvent({ kind: 'coin', by: userId, c, r, teamCoins: this.teamCoins, gainedLife });
        return {};
      }

      if (kind === 'block_use') {
        const c = Math.floor(Number(p.c)), r = Math.floor(Number(p.r));
        const key = c + ',' + r;
        if (!KEY_RE.test(key) || sh.usedBlocks.has(key) || sh.usedBlocks.size >= MAX_SET_SIZE) {
          return { skipBroadcast: true };
        }
        sh.usedBlocks.add(key);
        this.teamScore += 200;
        if (st) st.score += 200;
        if (p.itemKind === 'coin') {
          this.teamCoins += 1;
          if (this.teamCoins >= 100) {
            this.teamCoins -= 100;
            if (this.teamLives < MAX_TEAM_LIVES) this.teamLives += 1;
          }
        }
        this.touch();
        this._emitCoopEvent({ kind: 'block_use', by: userId, c, r, itemKind: p.itemKind || 'coin' });
        return {};
      }

      if (kind === 'block_break') {
        const c = Math.floor(Number(p.c)), r = Math.floor(Number(p.r));
        const key = c + ',' + r;
        if (!KEY_RE.test(key) || sh.brokenBlocks.has(key) || sh.brokenBlocks.size >= MAX_SET_SIZE) {
          return { skipBroadcast: true };
        }
        sh.brokenBlocks.add(key);
        this.teamScore += 50;
        if (st) st.score += 50;
        this.touch();
        this._emitCoopEvent({ kind: 'block_break', by: userId, c, r });
        return {};
      }

      if (kind === 'powerup') {
        if (st && VALID_POWERS.has(p.power)) {
          st.power = p.power;
          this.teamScore += 1000;
          st.score += 1000;
          this.touch();
          this._emitCoopEvent({ kind: 'powerup', by: userId, power: st.power });
        }
        return { skipBroadcast: true };
      }

      if (kind === 'fireball') {
        const fx = Number(p.x), fy = Number(p.y);
        const dir = Number(p.dir) < 0 ? -1 : 1;
        if (Number.isFinite(fx) && Number.isFinite(fy)) {
          this._emitCoopEvent({ kind: 'fireball', by: userId, x: clamp(fx, 0, 5200), y: clamp(fy, 0, 900), dir });
        }
        return { skipBroadcast: true };
      }

      if (kind === 'enemy_defeat') {
        const idx = Math.floor(Number(p.enemyIndex));
        if (!Number.isInteger(idx) || idx < 0 || idx > 200 || sh.defeatedEnemies.has(idx)) {
          return { skipBroadcast: true };
        }
        sh.defeatedEnemies.add(idx);
        const pts = clamp(Math.floor(Number(p.bonus) || 200), 100, 800);
        this.teamScore += pts;
        if (st) st.score += pts;
        this.touch();
        this._emitCoopEvent({ kind: 'enemy_defeat', by: userId, enemyIndex: idx, bonus: pts });
        return {};
      }

      if (kind === 'shell_kick') {
        const idx = Math.floor(Number(p.enemyIndex));
        const sx = Number(p.x), sy = Number(p.y), svx = Number(p.vx);
        if (Number.isInteger(idx) && idx >= 0 && idx <= 200 && Number.isFinite(sx) && Number.isFinite(sy)) {
          this._emitCoopEvent({ kind: 'shell_kick', by: userId, enemyIndex: idx, x: sx, y: sy, vx: clamp(svx || 420, -600, 600) });
        }
        return { skipBroadcast: true };
      }

      if (kind === 'checkpoint') {
        const cx = Number(p.x), cy = Number(p.y);
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) return { skipBroadcast: true };
        sh.checkpoint = { x: clamp(cx, 0, 5200), y: clamp(cy, 0, 900) };
        this.touch();
        this._emitCoopEvent({ kind: 'checkpoint', by: userId, x: sh.checkpoint.x, y: sh.checkpoint.y });
        return {};
      }

      if (kind === 'player_hurt') {
        if (p.instantKill) {
          if (st) st.power = 'small';
          this.teamLives = Math.max(0, this.teamLives - 1);
          this._emitCoopEvent({ kind: 'life_lost', by: userId, teamLives: this.teamLives });
          if (this.teamLives <= 0) {
            this.finish('team_defeat');
            return {};
          }
          this.touch();
        } else if (st && VALID_POWERS.has(p.newPower)) {
          st.power = p.newPower;
          this.touch();
        }
        return { skipBroadcast: true };
      }

      if (kind === 'rescue') {
        if (st) {
          const rx = Number(p.x), ry = Number(p.y);
          if (Number.isFinite(rx)) st.x = clamp(rx, 0, 5200);
          if (Number.isFinite(ry)) st.y = clamp(ry, 0, 900);
          this._dirtyPos = true;
          this._emitCoopEvent({ kind: 'rescue', by: userId, x: st.x, y: st.y });
        }
        return { skipBroadcast: true };
      }

      if (kind === 'reach_flag') {
        if (sh.flagReached.has(userId)) return { skipBroadcast: true };
        const hBonus = clamp(Math.floor(Number(p.heightBonus) || 100), 100, 5000);
        if (hBonus > sh.flagBonus) sh.flagBonus = hBonus;
        sh.flagReached.add(userId);
        this._emitCoopEvent({ kind: 'reach_flag', by: userId, heightBonus: hBonus });
        if (!this._checkFlagComplete(now)) this.touch();
        return {};
      }

      throw new GameError('invalid_action', 'Evento cooperativo desconocido');
    }

    if (type === 'next_level') {
      if (userId !== this.hostId) throw new GameError('not_host', 'Solo el anfitrión puede avanzar de nivel');
      if (this.phase !== 'level_clear') throw new GameError('level_not_ready', 'El nivel todavía no ha terminado');
      if (this.level < 4) {
        this.level += 1;
      } else {
        this.finish('campaign_complete');
        return {};
      }
      this.shared = this._freshShared();
      this._resetPositions();
      this.phase = 'playing';
      this.levelClearAt = null;
      this.touch();
      this._emitCoopEvent({ kind: 'next_level', level: this.level, levelId: this.levelId });
      return {};
    }

    if (type === 'finish_coop') {
      if (userId !== this.hostId) throw new GameError('not_host', 'Solo el anfitrión puede finalizar la sesión');
      if (this.phase !== 'level_clear') throw new GameError('level_not_ready', 'Completa el nivel actual primero');
      this.finish('coop_victory');
      return {};
    }

    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished || this.phase !== 'playing' || !this._dirtyPos) return;
    this._dirtyPos = false;
    const players = [];
    for (const p of this.players) {
      if (this._left.has(p.userId)) continue;
      const st = this._pState.get(p.userId);
      if (!st) continue;
      players.push({
        userId: p.userId,
        characterId: st.characterId,
        x: st.x,
        y: st.y,
        vx: st.vx,
        vy: st.vy,
        facing: st.facing,
        animState: st.animState,
        power: st.power,
        crouching: st.crouching
      });
    }
    if (this.ctx && typeof this.ctx.broadcast === 'function') {
      this.ctx.broadcast('game:event', {
        roomCode: this.ctx.roomCode,
        matchId: this.ctx.matchId,
        type: 'coop_pos',
        serverNow: now,
        players
      });
    }
  }

  onDisconnect(userId, now) {
    this.setConnected(userId, false);
    if (!this.finished && this.phase === 'playing') {
      this.phase = 'paused_disconnect';
      this.disconnectedUserId = userId;
      this.pausedAt = now;
      this.touch();
    }
  }

  onReconnect(userId, now) {
    this.setConnected(userId, true);
    if (!this.finished && this.phase === 'paused_disconnect' && this.connectedIds().length === this.activeIds().length) {
      this.phase = 'playing';
      this.disconnectedUserId = null;
      this.pausedAt = null;
      this.touch();
    }
  }

  onLeave(userId, now, reason) {
    super.onLeave(userId, now, reason);
    if (!this.finished) {
      this.finish('partner_left');
    }
  }

  getState(userId) {
    const uid = String(userId);
    const mine = this._pState.get(uid) || null;
    const discPlayer = this.disconnectedUserId ? this.player(this.disconnectedUserId) : null;
    const sh = this.shared;
    return {
      gameId: 'mariobros',
      phase: this.phase,
      hostId: this.hostId,
      level: this.level,
      levelId: this.levelId,
      teamLives: this.teamLives,
      teamCoins: this.teamCoins,
      teamScore: this.teamScore,
      levelsCleared: this.levelsCleared,
      disconnectedUserId: this.disconnectedUserId,
      disconnectedName: discPlayer ? discPlayer.name : null,
      you: uid,
      myCharacter: mine ? mine.characterId : 'mario',
      shared: {
        collectedCoins: Array.from(sh.collectedCoins),
        usedBlocks: Array.from(sh.usedBlocks),
        brokenBlocks: Array.from(sh.brokenBlocks),
        defeatedEnemies: Array.from(sh.defeatedEnemies),
        checkpoint: sh.checkpoint ? { ...sh.checkpoint } : null,
        flagReached: Array.from(sh.flagReached),
        flagBonus: sh.flagBonus
      },
      players: this.players.map(p => {
        const st = this._pState.get(p.userId);
        return {
          userId: p.userId,
          name: p.name,
          avatar: p.avatar,
          connected: this._connected.get(p.userId) !== false,
          left: this._left.has(p.userId),
          characterId: st ? st.characterId : 'luigi',
          x: st ? st.x : SPAWN_MARIO.x,
          y: st ? st.y : SPAWN_MARIO.y,
          vx: st ? st.vx : 0,
          vy: st ? st.vy : 0,
          facing: st ? st.facing : 1,
          animState: st ? st.animState : 'idle',
          power: st ? st.power : 'small',
          crouching: st ? st.crouching : false,
          score: st ? st.score : 0,
          scoreLabel: 'pts'
        };
      })
    };
  }

  getResults() {
    const winAll = this.endReason === 'coop_victory' || this.endReason === 'campaign_complete';
    return this.players.map(p => {
      const st = this._pState.get(p.userId);
      const left = this._left.has(p.userId);
      const charName = st && st.characterId === 'mario' ? 'Mario' : 'Luigi';
      const detail = charName + ' · ' + this.levelsCleared + ' nivel' + (this.levelsCleared === 1 ? '' : 'es');
      if (this.endReason === 'partner_left') {
        if (left) {
          return { userId: p.userId, name: p.name, avatar: p.avatar, score: 0, rank: 2, outcome: 'dnf', scoreLabel: 'pts', detail: detail + ' · abandonó' };
        }
        return {
          userId: p.userId, name: p.name, avatar: p.avatar,
          score: Math.max(0, this.teamScore),
          rank: 1,
          outcome: this.levelsCleared > 0 ? 'win' : 'draw',
          scoreLabel: 'pts', detail
        };
      }
      if (winAll) {
        return {
          userId: p.userId, name: p.name, avatar: p.avatar,
          score: Math.max(100, this.teamScore + (st ? st.score : 0)),
          rank: 1, outcome: 'win', scoreLabel: 'pts', detail
        };
      }
      return {
        userId: p.userId, name: p.name, avatar: p.avatar,
        score: Math.max(0, this.teamScore + (st ? st.score : 0)),
        rank: 1,
        outcome: this.levelsCleared > 0 ? 'win' : 'loss',
        scoreLabel: 'pts', detail
      };
    });
  }
}

module.exports = {
  id: 'mariobros',
  title: 'SUPER MARIO BROS',
  minPlayers: 2,
  maxPlayers: 2,
  create(ctx, opts) { return new MarioCoopGame(ctx, opts); },
  MarioCoopGame
};

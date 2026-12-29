'use strict';
/* PIXELVERSE — LUMINA QUEST (superpixel) 2-Player Online Cooperative Engine.
   Authoritative server state for Astra (Host) & Moss (Partner) sharing:
   coins, gems (1/2/3), blocks, toggle switches, checkpoints, secret zones,
   defeated enemies, boss HP/phase, team lives, exit portal & disconnect pause. */
const { BaseGame } = require('./base');
const { GameError, clamp } = require('./util');
const { createRateLimiter } = require('../realtime/rateLimit');

const BOSS_MAX_HP = Object.freeze({
  '1-4': 5,
  '2-4': 6,
  '3-4': 6,
  '4-4': 7,
  '5-4': 8
});

const VALID_ANIMS = new Set(['idle', 'walk', 'run', 'jump', 'doubleJump', 'fall', 'crouch', 'hurt', 'victory']);
const VALID_EXPRS = new Set(['happy', 'focused', 'excited', 'surprised', 'ouch', 'win']);
const SPAWN_ASTRA = Object.freeze({ x: 96, y: 378 });
const SPAWN_MOSS = Object.freeze({ x: 132, y: 378 });
const INITIAL_TEAM_LIVES = 5;
const MAX_TEAM_LIVES = 9;
const MAX_SET_SIZE = 300;
const KEY_RE = /^\d{1,3},\d{1,2}$/;

class LuminaCoopGame extends BaseGame {
  constructor(ctx, opts = {}) {
    super(ctx, opts);
    const go = (opts && opts.gameOptions && typeof opts.gameOptions === 'object') ? opts.gameOptions : {};
    this.hostId = (opts.hostId && this.player(String(opts.hostId))) ? String(opts.hostId) : this.playerIds[0];
    this.world = clamp(Math.floor(Number(go.luminaWorld) || 1), 1, 5);
    this.level = clamp(Math.floor(Number(go.luminaLevel) || 1), 1, 4);
    this.phase = 'playing'; // playing | paused_disconnect | level_clear
    this.pausedAt = null;
    this.disconnectedUserId = null;
    this.levelClearAt = null;
    this.teamLives = INITIAL_TEAM_LIVES;
    this.teamScore = 0;
    this.levelsCleared = 0;
    this.totalGems = 0;
    this._dirtyPos = false;
    this._syncLimiter = createRateLimiter({ capacity: 35, refillPerSec: 22 });

    this._pState = new Map();
    const ordered = [
      this.hostId,
      ...this.playerIds.filter(id => id !== this.hostId)
    ];
    ordered.forEach((uid, idx) => {
      const isAstra = idx === 0;
      const sp = isAstra ? SPAWN_ASTRA : SPAWN_MOSS;
      this._pState.set(uid, {
        userId: uid,
        characterId: isAstra ? 'astra' : 'moss',
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: 1,
        animState: 'idle',
        expression: 'happy',
        crouching: false,
        hp: 3,
        alive: true,
        score: 0,
        lastSyncAt: this.startedAt
      });
    });

    this.shared = this._freshShared(this.levelId);
  }

  get levelId() {
    return this.world + '-' + this.level;
  }

  _freshShared(lvlId) {
    const bossMaxHp = BOSS_MAX_HP[lvlId] || 0;
    return {
      collectedCoins: new Set(),
      gems: [false, false, false],
      brokenBlocks: new Set(),
      usedBlocks: new Set(),
      switchState: false,
      checkpoint: null,
      secretZones: new Set(),
      defeatedEnemies: new Set(),
      bossHp: bossMaxHp > 0 ? bossMaxHp : 0,
      bossMaxHp,
      bossPhase: 1,
      bossDefeated: false,
      exitReached: new Set()
    };
  }

  _resetPositions() {
    for (const st of this._pState.values()) {
      const sp = st.characterId === 'astra' ? SPAWN_ASTRA : SPAWN_MOSS;
      st.x = sp.x;
      st.y = sp.y;
      st.vx = 0;
      st.vy = 0;
      st.facing = 1;
      st.animState = 'idle';
      st.expression = 'happy';
      st.crouching = false;
      st.hp = 3;
      st.alive = true;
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

  _checkExitComplete(now) {
    const needed = this.connectedIds();
    if (!needed.length) return false;
    for (const uid of needed) {
      if (!this.shared.exitReached.has(uid)) return false;
    }
    this.levelsCleared += 1;
    const gemBonus = this.shared.gems.filter(Boolean).length * 200;
    const bonus = 500 + gemBonus;
    this.teamScore += bonus;
    const split = Math.round(bonus / Math.max(1, needed.length));
    for (const uid of needed) {
      const ps = this._pState.get(uid);
      if (ps) ps.score += split;
    }
    this._emitCoopEvent({ kind: 'level_clear', levelId: this.levelId, bonus });
    if (this.world === 5 && this.level === 4) {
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
      if (Number.isFinite(nx)) st.x = Math.round(clamp(nx, -64, 6400) * 10) / 10;
      if (Number.isFinite(ny)) st.y = Math.round(clamp(ny, -128, 1200) * 10) / 10;
      const nvx = Number(p.vx), nvy = Number(p.vy);
      if (Number.isFinite(nvx)) st.vx = Math.round(clamp(nvx, -900, 900));
      if (Number.isFinite(nvy)) st.vy = Math.round(clamp(nvy, -1200, 1200));
      st.facing = Number(p.facing) < 0 ? -1 : 1;
      if (VALID_ANIMS.has(p.animState)) st.animState = p.animState;
      if (VALID_EXPRS.has(p.expression)) st.expression = p.expression;
      st.crouching = Boolean(p.crouching);
      const nhp = Math.floor(Number(p.hp));
      if (Number.isFinite(nhp)) st.hp = clamp(nhp, 0, 3);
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
        this.teamScore += 50;
        if (st) st.score += 50;
        this.touch();
        this._emitCoopEvent({ kind: 'coin', by: userId, c, r });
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
        if (p.heart && this.teamLives < MAX_TEAM_LIVES) this.teamLives += 1;
        this.touch();
        this._emitCoopEvent({ kind: 'block_use', by: userId, c, r, heart: Boolean(p.heart) });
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

      if (kind === 'gem') {
        const gemId = Math.floor(Number(p.gemId));
        if (!Number.isInteger(gemId) || gemId < 0 || gemId > 2 || sh.gems[gemId]) {
          return { skipBroadcast: true };
        }
        sh.gems[gemId] = true;
        this.totalGems += 1;
        this.teamScore += 500;
        if (st) st.score += 500;
        this.touch();
        this._emitCoopEvent({ kind: 'gem', by: userId, gemId });
        return {};
      }

      if (kind === 'switch') {
        sh.switchState = Boolean(p.state);
        this.touch();
        this._emitCoopEvent({ kind: 'switch', by: userId, state: sh.switchState });
        return {};
      }

      if (kind === 'checkpoint') {
        const cx = Number(p.x), cy = Number(p.y);
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) return { skipBroadcast: true };
        sh.checkpoint = { x: clamp(cx, 0, 6400), y: clamp(cy, 0, 900) };
        this.touch();
        this._emitCoopEvent({ kind: 'checkpoint', by: userId, x: sh.checkpoint.x, y: sh.checkpoint.y });
        return {};
      }

      if (kind === 'secret') {
        const id = typeof p.id === 'string' ? p.id.trim().slice(0, 24) : '';
        if (!id || sh.secretZones.has(id) || sh.secretZones.size >= 32) return { skipBroadcast: true };
        sh.secretZones.add(id);
        this.teamScore += 250;
        if (st) st.score += 250;
        this.touch();
        this._emitCoopEvent({ kind: 'secret', by: userId, id });
        return {};
      }

      if (kind === 'enemy_defeat') {
        const idx = Math.floor(Number(p.enemyIndex));
        if (!Number.isInteger(idx) || idx < 0 || idx > 200 || sh.defeatedEnemies.has(idx)) {
          return { skipBroadcast: true };
        }
        sh.defeatedEnemies.add(idx);
        this.teamScore += 200;
        if (st) st.score += 200;
        this.touch();
        this._emitCoopEvent({ kind: 'enemy_defeat', by: userId, enemyIndex: idx });
        return {};
      }

      if (kind === 'boss_hit') {
        if (sh.bossMaxHp <= 0 || sh.bossDefeated) return { skipBroadcast: true };
        sh.bossHp = Math.max(0, sh.bossHp - 1);
        this.teamScore += 400;
        if (st) st.score += 400;
        if (this.levelId === '5-4' && sh.bossPhase === 1 && sh.bossHp <= Math.ceil(sh.bossMaxHp * 0.5)) {
          sh.bossPhase = 2;
        }
        if (sh.bossHp === 0) {
          sh.bossDefeated = true;
          this.teamScore += (this.levelId === '5-4' ? 6000 : 3000);
          if (st) st.score += 1500;
        }
        this.touch();
        this._emitCoopEvent({
          kind: 'boss_hit', by: userId,
          bossHp: sh.bossHp, bossMaxHp: sh.bossMaxHp,
          bossPhase: sh.bossPhase, bossDefeated: sh.bossDefeated
        });
        return {};
      }

      if (kind === 'player_hurt') {
        if (p.instantKill) {
          this.teamLives = Math.max(0, this.teamLives - 1);
          this._emitCoopEvent({ kind: 'life_lost', by: userId, teamLives: this.teamLives });
          if (this.teamLives <= 0) {
            this.finish('team_defeat');
            return {};
          }
          this.touch();
        }
        return { skipBroadcast: true };
      }

      if (kind === 'rescue') {
        if (st) {
          const rx = Number(p.x), ry = Number(p.y);
          if (Number.isFinite(rx)) st.x = clamp(rx, 0, 6400);
          if (Number.isFinite(ry)) st.y = clamp(ry, 0, 900);
          this._dirtyPos = true;
          this._emitCoopEvent({ kind: 'rescue', by: userId, x: st.x, y: st.y });
        }
        return { skipBroadcast: true };
      }

      if (kind === 'reach_exit') {
        if (sh.bossMaxHp > 0 && !sh.bossDefeated) return { skipBroadcast: true };
        if (sh.exitReached.has(userId)) return { skipBroadcast: true };
        sh.exitReached.add(userId);
        this._emitCoopEvent({ kind: 'reach_exit', by: userId });
        if (!this._checkExitComplete(now)) this.touch();
        return {};
      }

      throw new GameError('invalid_action', 'Evento cooperativo desconocido');
    }

    if (type === 'next_level') {
      if (userId !== this.hostId) throw new GameError('not_host', 'Solo el anfitrión puede avanzar de nivel');
      if (this.phase !== 'level_clear') throw new GameError('level_not_ready', 'El nivel todavía no ha terminado');
      if (this.level < 4) {
        this.level += 1;
      } else if (this.world < 5) {
        this.world += 1;
        this.level = 1;
      } else {
        this.finish('campaign_complete');
        return {};
      }
      this.shared = this._freshShared(this.levelId);
      this._resetPositions();
      this.phase = 'playing';
      this.levelClearAt = null;
      this.touch();
      this._emitCoopEvent({ kind: 'next_level', world: this.world, level: this.level, levelId: this.levelId });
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
        expression: st.expression,
        crouching: st.crouching,
        hp: st.hp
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
      gameId: 'superpixel',
      phase: this.phase,
      hostId: this.hostId,
      world: this.world,
      level: this.level,
      levelId: this.levelId,
      teamLives: this.teamLives,
      teamScore: this.teamScore,
      levelsCleared: this.levelsCleared,
      totalGems: this.totalGems,
      disconnectedUserId: this.disconnectedUserId,
      disconnectedName: discPlayer ? discPlayer.name : null,
      you: uid,
      myCharacter: mine ? mine.characterId : 'astra',
      shared: {
        collectedCoins: Array.from(sh.collectedCoins),
        gems: sh.gems.slice(),
        brokenBlocks: Array.from(sh.brokenBlocks),
        usedBlocks: Array.from(sh.usedBlocks),
        switchState: sh.switchState,
        checkpoint: sh.checkpoint ? { ...sh.checkpoint } : null,
        secretZones: Array.from(sh.secretZones),
        defeatedEnemies: Array.from(sh.defeatedEnemies),
        bossHp: sh.bossHp,
        bossMaxHp: sh.bossMaxHp,
        bossPhase: sh.bossPhase,
        bossDefeated: sh.bossDefeated,
        exitReached: Array.from(sh.exitReached)
      },
      players: this.players.map(p => {
        const st = this._pState.get(p.userId);
        return {
          userId: p.userId,
          name: p.name,
          avatar: p.avatar,
          connected: this._connected.get(p.userId) !== false,
          left: this._left.has(p.userId),
          characterId: st ? st.characterId : 'moss',
          x: st ? st.x : SPAWN_ASTRA.x,
          y: st ? st.y : SPAWN_ASTRA.y,
          vx: st ? st.vx : 0,
          vy: st ? st.vy : 0,
          facing: st ? st.facing : 1,
          animState: st ? st.animState : 'idle',
          expression: st ? st.expression : 'happy',
          crouching: st ? st.crouching : false,
          hp: st ? st.hp : 3,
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
      const charName = st && st.characterId === 'astra' ? 'Astra' : 'Moss';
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
  id: 'superpixel',
  title: 'LUMINA QUEST',
  minPlayers: 2,
  maxPlayers: 2,
  create(ctx, opts) { return new LuminaCoopGame(ctx, opts); },
  LuminaCoopGame,
  BOSS_MAX_HP
};

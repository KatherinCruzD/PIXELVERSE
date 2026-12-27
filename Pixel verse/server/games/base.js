'use strict';
/* Base class for authoritative game engines. Each engine keeps ALL authoritative
   state on the server and returns a personalized view through getState(userId),
   so hidden information (answers, roles, words) never leaks to other clients. */
const { GameError } = require('./util');

class BaseGame {
  constructor(ctx, opts = {}) {
    this.ctx = ctx;
    this.players = ctx.players.map(p => ({ userId: p.userId, name: p.name, avatar: p.avatar }));
    this.playerIds = this.players.map(p => p.userId);
    this.seed = ctx.seed;
    this.startedAt = ctx.now();
    this.version = 0;
    this.finished = false;
    this.status = 'playing'; // playing | finished | aborted
    this.endReason = null;
    this._left = new Set();
    this._connected = new Map(this.playerIds.map(id => [id, true]));
  }

  touch() { this.version += 1; }

  player(userId) {
    for (const p of this.players) if (p.userId === userId) return p;
    return null;
  }

  requirePlayer(userId) {
    const p = this.player(userId);
    if (!p) throw new GameError('not_in_match', 'No estás en esta partida');
    return p;
  }

  connectedIds() {
    return this.playerIds.filter(id => !this._left.has(id) && this._connected.get(id) !== false);
  }

  activeIds() {
    return this.playerIds.filter(id => !this._left.has(id));
  }

  finish(reason) {
    if (this.finished) return;
    this.finished = true;
    this.status = 'finished';
    this.endReason = reason || null;
    this.touch();
  }

  /* Subclasses override the ones they need. */
  action(userId, type, payload, now) {
    throw new GameError('invalid_action', 'Acción no válida');
  }
  tick(now) {}
  getState(userId) { return {}; }
  getResults() { return []; }
  setConnected(userId, connected) {
    const next = !!connected;
    if (this._connected.get(userId) === next) return false;
    this._connected.set(userId, next);
    this.touch();
    return true;
  }
  onDisconnect(userId, now) { this.setConnected(userId, false); }
  onReconnect(userId, now) { this.setConnected(userId, true); }
  onLeave(userId, now, reason) {
    if (!this._left.has(userId)) {
      this._left.add(userId);
      this._connected.set(userId, false);
      this.touch();
    }
  }
  destroy() {}
}

module.exports = { BaseGame };

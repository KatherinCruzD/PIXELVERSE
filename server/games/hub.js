'use strict';
/* PIXELVERSE — authoritative match hub. Sits on top of RoomManager: when the host
   starts a match, the hub creates the game engine for the selected minigame, routes
   validated player actions to it, ticks phase timers and broadcasts personalized
   snapshots (game:state) plus one game:ended event with the official results. */
const { EventEmitter } = require('events');
const { GameError, hashSeed } = require('./util');

class GameHub extends EventEmitter {
  constructor({ roomManager, games, now, tickIntervalMs = 100, logger = console, transport } = {}) {
    super();
    this.roomManager = roomManager;
    this.games = games || {};
    this.now = typeof now === 'function' ? now : () => Date.now();
    this.logger = logger;
    this.sessions = new Map();
    this.transport = transport || { sendToUser() {}, broadcast() {}, sendToOthers() {} };
    this._handlers = [];
    this._tickTimer = null;

    if (roomManager) {
      if (typeof roomManager.setDeferMatchAbort === 'function') {
        /* Only defer disconnect aborts while a hub engine owns the match; legacy
           games (not yet migrated) keep the original abort-on-disconnect. */
        roomManager.setDeferMatchAbort(code => this.sessions.has(String(code || '').toUpperCase()));
      }
      if (typeof roomManager.setGameMeta === 'function') {
        const meta = {};
        for (const id of Object.keys(this.games)) {
          const g = this.games[id];
          meta[id] = { minPlayers: g.minPlayers || 2, maxPlayers: g.maxPlayers || 8, title: g.title };
        }
        roomManager.setGameMeta(meta);
      }
      const on = (ev, fn) => { roomManager.on(ev, fn); this._handlers.push([ev, fn]); };
      on('player:disconnected', (code, userId) => this.handleDisconnect(code, userId));
      on('player:reconnected', (code, userId) => this.handleReconnect(code, userId));
      on('player:removed', (code, userId, reason) => this.handleRemoved(code, userId, reason));
      on('room:closed', code => this._dropSession(code));
      on('match:aborted', code => this._dropSession(code));
    }
    if (tickIntervalMs > 0) {
      this._tickTimer = setInterval(() => this.tick(), tickIntervalMs);
      if (this._tickTimer.unref) this._tickTimer.unref();
    }
  }

  setTransport(transport) {
    this.transport = transport || { sendToUser() {}, broadcast() {}, sendToOthers() {} };
  }

  hasSession(code) { return this.sessions.has(String(code || '').toUpperCase()); }
  getSession(code) { return this.sessions.get(String(code || '').toUpperCase()) || null; }
  hasEngine(gameId) { return !!this.games[gameId]; }

  /* ---------------- match lifecycle ---------------- */

  startMatch(code, userId) {
    const pre = this.roomManager.getSnapshot(code);
    if (pre && pre.gameId && !this.games[pre.gameId]) {
      throw new GameError('unsupported_game', 'Este minijuego todavía no tiene modo online jugable');
    }
    const snap = this.roomManager.startMatch(code, userId);
    const match = snap.match;
    const def = this.games[match.gameId];
    if (!def) {
      /* Should be unreachable: RoomManager validates game ids against the hub registry. */
      this.roomManager.finishMatch(snap.code, { results: [], status: 'aborted', reason: 'unknown_game' });
      throw new GameError('unsupported_game', 'Este minijuego no tiene modo online');
    }
    const playerIds = match.playerIds.slice();
    const players = snap.players.filter(p => playerIds.includes(p.userId)).map(p => ({
      userId: p.userId, name: p.name, avatar: p.avatar, kartVehicle: p.kartVehicle || null, soccerTeam: p.soccerTeam === 'B' ? 'B' : 'A'
    }));
    const seed = hashSeed(match.id + ':' + match.gameId);
    const ctx = this._makeCtx(snap.code, match, seed);
    let engine;
    try {
      engine = def.create(ctx, { players, seed, meta: def, hostId: snap.hostId, gameOptions: snap.gameOptions, matchCount: snap.matchCount || 0 });
      if (engine && typeof engine.start === 'function') engine.start();
    } catch (err) {
      this.logger.error('[gamehub] create failed:', err && err.stack ? err.stack : err);
      try { this.roomManager.finishMatch(snap.code, { results: [], status: 'aborted', reason: 'start_failed' }); } catch (e) { /* room may be gone */ }
      throw new GameError('start_failed', 'No se pudo iniciar la partida');
    }
    const session = {
      code: snap.code, matchId: match.id, gameId: match.gameId, engine,
      playerIds, seed, createdAt: snap.match.startedAt,
      equipped: Object.fromEntries(snap.players.map(p => [p.userId, p.equipped || {}]))
    };
    this.sessions.set(snap.code, session);
    this.emit('match:started', { code: snap.code, matchId: match.id, gameId: match.gameId });
    this._afterChange(session);
    return this.roomManager.getSnapshot(snap.code);
  }

  action(code, userId, payload) {
    const c = String(code || '').toUpperCase();
    const session = this.sessions.get(c);
    if (!session) throw new GameError('no_active_game', 'No hay una partida en curso en esta sala');
    const p = payload && typeof payload === 'object' ? payload : {};
    if (p.matchId && p.matchId !== session.matchId) {
      throw new GameError('stale_match', 'Esta partida ya terminó', { state: session.engine.getState(userId), matchId: session.matchId });
    }
    const type = typeof p.type === 'string' ? p.type : '';
    const data = p.payload && typeof p.payload === 'object' ? p.payload : {};
    const now = this.now();
    const before = session.engine.version;
    let res;
    try {
      res = session.engine.action(userId, type, data, now);
    } catch (err) {
      if (err instanceof GameError) {
        err.extra = Object.assign({}, err.extra || {}, { state: session.engine.getState(userId), matchId: session.matchId });
      }
      throw err;
    }
    if (res && res.skipBroadcast && session.engine.version === before && !session.engine.finished) {
      return { matchId: session.matchId };
    }
    this._afterChange(session);
    return { matchId: session.matchId };
  }

  abortMatch(code, userId) {
    const c = String(code || '').toUpperCase();
    const snap = this.roomManager.getSnapshot(c);
    if (!snap) throw new GameError('room_not_found', 'La sala no existe o se cerró');
    if (snap.hostId !== String(userId)) throw new GameError('not_host', 'Solo el anfitrión puede cancelar la partida');
    const session = this.sessions.get(c);
    if (!session) {
      // Already finished between clicks: nothing to abort.
      return snap;
    }
    this.sessions.delete(c);
    let results = [];
    try { results = session.engine.getResults() || []; } catch (e) { results = []; }
    for (const uid of session.playerIds) {
      this.transport.sendToUser(c, uid, 'game:ended', {
        roomCode: c, matchId: session.matchId, gameId: session.gameId, aborted: true, reason: 'host_ended', results: [], state: null
      });
    }
    try { session.engine.destroy(); } catch (e) { /* ignore */ }
    return this._complete(c, session, { results: [], status: 'aborted', reason: 'host_ended' });
  }

  syncPlayer(code, userId) {
    const c = String(code || '').toUpperCase();
    const session = this.sessions.get(c);
    if (!session) return false;
    const uid = String(userId);
    if (!session.playerIds.includes(uid)) return false;
    this.transport.sendToUser(c, uid, 'game:state', this._statePayload(session, uid));
    return true;
  }

  handleDisconnect(code, userId) {
    const session = this.sessions.get(String(code || '').toUpperCase());
    if (!session) return;
    const uid = String(userId);
    if (!session.playerIds.includes(uid)) return;
    try { session.engine.onDisconnect(uid, this.now()); }
    catch (err) { this.logger.error('[gamehub] onDisconnect:', err && err.stack ? err.stack : err); }
    this._afterChange(session);
  }

  handleReconnect(code, userId) {
    const session = this.sessions.get(String(code || '').toUpperCase());
    if (!session) return;
    const uid = String(userId);
    if (!session.playerIds.includes(uid)) return;
    if (typeof session.engine.onReconnect === 'function') {
      try { session.engine.onReconnect(uid, this.now()); }
      catch (err) { this.logger.error('[gamehub] onReconnect:', err && err.stack ? err.stack : err); }
      this._afterChange(session);
    }
  }

  handleRemoved(code, userId, reason) {
    const c = String(code || '').toUpperCase();
    const session = this.sessions.get(c);
    if (!session) return;
    const uid = String(userId);
    if (!session.playerIds.includes(uid)) return;
    try { session.engine.onLeave(uid, this.now(), reason || 'left'); }
    catch (err) { this.logger.error('[gamehub] onLeave:', err && err.stack ? err.stack : err); }
    this._afterChange(session);
  }

  tick(now) {
    const t = now === undefined ? this.now() : now;
    for (const session of Array.from(this.sessions.values())) {
      const before = session.engine.version;
      try { session.engine.tick(t); }
      catch (err) { this.logger.error('[gamehub] tick:', err && err.stack ? err.stack : err); continue; }
      if (session.engine.version !== before || session.engine.finished) this._afterChange(session);
    }
  }

  /* ---------------- internals ---------------- */

  _makeCtx(code, match, seed) {
    const transport = this.transport;
    const hub = this;
    return {
      roomCode: code, matchId: match.id, gameId: match.gameId, seed,
      now: () => hub.now(),
      players: match.playerIds.map(uid => {
        const info = hub.roomManager.getSnapshot(code);
        const p = info && info.players.find(x => x.userId === uid);
        return { userId: uid, name: p ? p.name : 'JUGADOR', avatar: p ? p.avatar : 'robot' };
      }),
      send(userId, event, payload) { hub.transport.sendToUser(code, userId, event, payload); },
      broadcast(event, payload) { hub.transport.broadcast(code, event, payload); },
      sendToOthers(userId, event, payload) {
        if (hub.transport.sendToOthers) return hub.transport.sendToOthers(code, userId, event, payload);
        for (const uid of match.playerIds) if (uid !== userId) hub.transport.sendToUser(code, uid, event, payload);
      }
    };
  }

  /* Recreate ctx.players after RoomManager metadata changed? ctx.players is fixed
     at match start (names/avatars don't change inside a match). */
  _statePayload(session, uid) {
    return {
      roomCode: session.code,
      matchId: session.matchId,
      gameId: session.gameId,
      version: session.engine.version,
      serverNow: this.now(),
      you: uid,
      state: this._viewState(session, uid)
    };
  }

  _viewState(session, uid) {
    const state = session.engine.getState(uid);
    if (!Array.isArray(state.players)) return state;
    return { ...state, players: state.players.map(p => ({ ...p, equipped: session.equipped[p.userId] || {} })) };
  }

  _broadcast(session) {
    for (const uid of session.playerIds) {
      this.transport.sendToUser(session.code, uid, 'game:state', this._statePayload(session, uid));
    }
  }

  _afterChange(session) {
    if (this.sessions.get(session.code) !== session) return;
    if (!session.engine.finished) {
      this._broadcast(session);
      return;
    }
    const results = session.engine.getResults() || [];
    this.sessions.delete(session.code);
    const payloadFor = uid => ({
      roomCode: session.code, matchId: session.matchId, gameId: session.gameId,
      aborted: false, reason: session.engine.endReason || null, results,
      state: this._viewState(session, uid)
    });
    for (const uid of session.playerIds) {
      this.transport.sendToUser(session.code, uid, 'game:ended', payloadFor(uid));
    }
    try { session.engine.destroy(); } catch (e) { /* ignore */ }
    this._complete(session.code, session, {
      results, status: 'finished', reason: session.engine.endReason || null
    });
    this.emit('match:ended', {
      code: session.code,
      matchId: session.matchId,
      gameId: session.gameId,
      startedAt: session.createdAt,
      results
    });
  }

  _complete(code, session, info) {
    try {
      return this.roomManager.finishMatch(code, info);
    } catch (err) {
      // Room may have been closed by all players leaving at once.
      return this.roomManager.getSnapshot(code);
    }
  }

  _dropSession(code) {
    const c = String(code || '').toUpperCase();
    const session = this.sessions.get(c);
    if (!session) return;
    this.sessions.delete(c);
    try { session.engine.destroy(); } catch (e) { /* ignore */ }
    this.emit('match:dropped', { code: c, matchId: session.matchId, gameId: session.gameId });
  }

  dispose() {
    if (this._tickTimer) { clearInterval(this._tickTimer); this._tickTimer = null; }
    for (const session of this.sessions.values()) {
      try { session.engine.destroy(); } catch (e) { /* ignore */ }
    }
    this.sessions.clear();
    if (this.roomManager) {
      for (const [ev, fn] of this._handlers) this.roomManager.removeListener(ev, fn);
    }
    this._handlers = [];
  }
}

module.exports = { GameHub, GameError };

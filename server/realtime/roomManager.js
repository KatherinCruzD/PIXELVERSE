'use strict';
/* PIXELVERSE authoritative room manager (in-memory, transport-agnostic).
   Owns room/player lifecycle, host migration, ready checks, disconnect grace
   timers, public lobby listing and versioned snapshots. Transport (Socket.IO)
   is wired in server/realtime/io.js; tests drive this class directly. */
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { randomCode, randomToken, sha256, normalizeCode, isValidCode, uuid } = require('../util/ids');
const { validGameId, validAvatar, normalizeUsername, USERNAME_RE, GAME_TITLES } = require('../util/validate');

class RoomError extends Error {
  constructor(code, message, extra) {
    super(message || code);
    this.name = 'RoomError';
    this.code = code;
    this.extra = extra || null;
  }
}

function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')); } catch (e) { return false; }
}

function normalizeUser(user) {
  if (!user || typeof user !== 'object' || !user.id) throw new RoomError('invalid_user');
  const name = normalizeUsername(user.name || user.username || '');
  return {
    id: String(user.id),
    name: USERNAME_RE.test(name) ? name : 'JUGADOR',
    avatar: validAvatar(user.avatar) ? user.avatar : 'robot',
    isGuest: !!user.isGuest
  };
}

class RoomManager extends EventEmitter {
  constructor(options = {}) {
    super();
    const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
    this.graceMs = num(options.graceMs, 45000);
    this.roomTtlMs = num(options.roomTtlMs, 30 * 60 * 1000);
    this.minPlayers = 2;
    this.maxPlayersHard = num(options.maxPlayersHard, 8) || 8;
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.codeFactory = typeof options.codeFactory === 'function' ? options.codeFactory : () => randomCode(6);
    this.tokenFactory = typeof options.tokenFactory === 'function' ? options.tokenFactory : () => randomToken(18);
    this._joinSeq = 0;
    this._rooms = new Map();

    const interval = options.cleanupIntervalMs === undefined ? 30000 : num(options.cleanupIntervalMs, 30000);
    this._sweepTimer = null;
    if (interval > 0) {
      this._sweepTimer = setInterval(() => this.sweep(), interval);
      if (this._sweepTimer.unref) this._sweepTimer.unref();
    }
  }

  /* ---------------- internals ---------------- */

  _emit(event, ...args) {
    try { this.emit(event, ...args); } catch (err) { /* listeners must never break room state */ }
  }

  _bump(room) {
    const t = this.now();
    room.version += 1;
    room.updatedAt = t;
    room.lastActivity = t;
    return t;
  }

  _touch(room) {
    room.lastActivity = this.now();
  }

  _getRoom(code) {
    const c = normalizeCode(code);
    return isValidCode(c) ? this._rooms.get(c) || null : null;
  }

  _mustRoom(code) {
    const room = this._getRoom(code);
    if (!room) throw new RoomError('room_not_found', 'La sala no existe o se cerró');
    return room;
  }

  _mustPlayer(room, userId) {
    const p = room.players.get(String(userId));
    if (!p) throw new RoomError('not_in_room', 'No estás en esta sala');
    return p;
  }

  _mustHost(room, userId) {
    this._mustPlayer(room, userId);
    if (room.hostId !== String(userId)) throw new RoomError('not_host', 'Solo el anfitrión puede hacer esto');
  }

  _sortedPlayers(room) {
    return Array.from(room.players.values()).sort((a, b) => a.joinedSeq - b.joinedSeq);
  }

  _connectedCount(room) {
    let n = 0;
    for (const p of room.players.values()) if (p.connected) n++;
    return n;
  }

  _resetReady(room) {
    for (const p of room.players.values()) p.ready = false;
  }

  _clearGrace(player) {
    if (player._graceTimer) {
      clearTimeout(player._graceTimer);
      player._graceTimer = null;
    }
  }

  _issueToken(room, player) {
    const token = this.tokenFactory();
    player.tokenHash = sha256(token);
    return token;
  }

  _makePlayer(user, socketId, seq) {
    const t = this.now();
    return {
      userId: user.id,
      name: user.name,
      avatar: user.avatar,
      isGuest: user.isGuest,
      ready: false,
      connected: true,
      socketId: socketId || null,
      tokenHash: null,
      joinedSeq: seq,
      joinedAt: t,
      disconnectedAt: null,
      _graceTimer: null
    };
  }

  _notifyLobby(room) {
    if (room && room.isPublic) this._emit('lobby:changed');
  }

  _closeRoom(room, reason) {
    for (const p of room.players.values()) this._clearGrace(p);
    this._rooms.delete(room.code);
    this._emit('room:closed', room.code, reason, room.isPublic);
    if (room.isPublic) this._emit('lobby:changed');
  }

  _migrateHost(room) {
    if (room.players.has(room.hostId)) return;
    const players = this._sortedPlayers(room);
    const next = players.find(p => p.connected) || players[0];
    room.hostId = next ? next.userId : null;
    if (next) next.ready = false;
  }

  _abortMatch(room, reason) {
    if (room.state !== 'in_game') return;
    room.state = 'lobby';
    room.match = null;
    this._resetReady(room);
    this._emit('match:aborted', room.code, reason || 'players_disconnected');
  }

  /* Remove a player (leave, grace expiry or kick). Returns {closed}. */
  _removePlayer(room, userId, reason) {
    const player = room.players.get(userId);
    if (!player) return { closed: false };
    this._clearGrace(player);
    room.players.delete(userId);
    this._bump(room);

    if (room.players.size === 0) {
      this._closeRoom(room, 'empty');
      return { closed: true };
    }
    if (room.hostId === userId) {
      this._migrateHost(room);
      this._bump(room);
    }
    if (room.state === 'in_game' && this._connectedCount(room) < this.minPlayers) {
      this._abortMatch(room, reason || 'player_left');
    }
    this._touch(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    this._notifyLobby(room);
    return { closed: false };
  }

  _scheduleGrace(room, player, userId) {
    this._clearGrace(player);
    const disconnectedAt = player.disconnectedAt;
    const timer = setTimeout(() => {
      try {
        player._graceTimer = null;
        const live = this._rooms.get(room.code);
        if (!live) return;
        const p = live.players.get(userId);
        if (!p || p.connected || p.disconnectedAt !== disconnectedAt) return;
        this._removePlayer(live, userId, 'disconnect_timeout');
      } catch (err) { /* never crash the process from a timer */ }
    }, this.graceMs);
    if (timer && timer.unref) timer.unref();
    player._graceTimer = timer;
  }

  _requireLobby(room) {
    if (room.state !== 'lobby') throw new RoomError('invalid_state', 'La partida ya está en curso');
  }

  /* ---------------- public API ---------------- */

  createRoom(user, opts = {}) {
    const u = normalizeUser(user);
    const isPublic = !!opts.isPublic;
    let gameId = opts.gameId === undefined ? null : opts.gameId;
    if (gameId !== null) {
      if (typeof gameId !== 'string' || !validGameId(gameId)) throw new RoomError('invalid_game', 'Minijuego inválido');
    }
    const rawMax = opts.maxPlayers === undefined ? 4 : Number(opts.maxPlayers);
    if (!Number.isInteger(rawMax) || rawMax < this.minPlayers || rawMax > this.maxPlayersHard) {
      throw new RoomError('invalid_max_players', 'Jugadores permitidos: ' + this.minPlayers + '–' + this.maxPlayersHard);
    }

    let code = null;
    for (let i = 0; i < 32; i++) {
      const candidate = normalizeCode(this.codeFactory());
      if (isValidCode(candidate) && !this._rooms.has(candidate)) { code = candidate; break; }
    }
    if (!code) throw new RoomError('room_code_exhausted', 'No se pudo generar un código de sala');

    const t = this.now();
    const room = {
      code,
      isPublic,
      gameId,
      hostId: u.id,
      state: 'lobby',
      maxPlayers: rawMax,
      players: new Map(),
      kicked: new Set(),
      createdAt: t,
      updatedAt: t,
      lastActivity: t,
      match: null,
      lastMatch: null,
      matchCount: 0,
      version: 0
    };
    const player = this._makePlayer(u, opts.socketId, ++this._joinSeq);
    const token = this._issueToken(room, player);
    room.players.set(u.id, player);
    this._rooms.set(code, room);
    this._bump(room);
    if (isPublic) this._emit('lobby:changed');
    return { token, snapshot: this.getSnapshot(code) };
  }

  joinRoom(code, user, opts = {}) {
    const u = normalizeUser(user);
    const room = this._mustRoom(code);
    const socketId = opts.socketId || null;

    if (room.kicked.has(u.id)) throw new RoomError('kicked', 'Has sido expulsado de esta sala');
    const existing = room.players.get(u.id);
    if (existing) {
      /* Same account/session joining again (new tab, socket reconnect): re-attach. */
      this._clearGrace(existing);
      existing.connected = true;
      existing.socketId = socketId;
      existing.disconnectedAt = null;
      existing.name = u.name;
      existing.avatar = u.avatar;
      existing.isGuest = u.isGuest;
      const token = this._issueToken(room, existing);
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
      this._notifyLobby(room);
      return { token, snapshot: this.getSnapshot(room.code), rejoined: true };
    }

    if (room.state !== 'lobby') throw new RoomError('match_in_progress', 'La partida ya comenzó; espera a la próxima');
    if (room.players.size >= room.maxPlayers) throw new RoomError('room_full', 'La sala está llena');

    const player = this._makePlayer(u, socketId, ++this._joinSeq);
    const token = this._issueToken(room, player);
    room.players.set(u.id, player);
    this._bump(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    this._notifyLobby(room);
    return { token, snapshot: this.getSnapshot(room.code), rejoined: false };
  }

  rejoinRoom(code, userId, token, socketId) {
    const room = this._mustRoom(code);
    const uid = String(userId);
    const player = room.players.get(uid);
    if (!player || typeof token !== 'string' || !token || !sameHash(player.tokenHash, sha256(token))) {
      throw new RoomError('rejoin_failed', 'No se pudo recuperar tu lugar en la sala');
    }
    this._clearGrace(player);
    player.connected = true;
    player.socketId = socketId || null;
    player.disconnectedAt = null;
    this._bump(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    this._notifyLobby(room);
    return { snapshot: this.getSnapshot(room.code), token };
  }

  leaveRoom(code, userId) {
    const room = this._getRoom(code);
    if (!room) return { ok: true, closed: true };
    const uid = String(userId);
    if (!room.players.has(uid)) return { ok: true, closed: false };
    const out = this._removePlayer(room, uid, 'leave');
    return { ok: true, closed: out.closed };
  }

  handleDisconnect(code, userId, socketId) {
    const room = this._getRoom(code);
    if (!room) return false;
    const player = room.players.get(String(userId));
    if (!player || !player.connected) return false;
    if (socketId && player.socketId && player.socketId !== socketId) return false;
    player.connected = false;
    player.socketId = null;
    player.disconnectedAt = this.now();
    player.ready = false;
    this._bump(room);
    this._scheduleGrace(room, player, player.userId);
    if (room.state === 'in_game') this._abortMatch(room, 'players_disconnected');
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    this._notifyLobby(room);
    return true;
  }

  setReady(code, userId, ready) {
    const room = this._mustRoom(code);
    const player = this._mustPlayer(room, userId);
    this._requireLobby(room);
    player.ready = !!ready;
    this._bump(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    return this.getSnapshot(room.code);
  }

  selectGame(code, userId, gameId) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    this._requireLobby(room);
    if (typeof gameId !== 'string' || !validGameId(gameId)) throw new RoomError('invalid_game', 'Minijuego inválido');
    if (room.gameId !== gameId) {
      room.gameId = gameId;
      this._resetReady(room);
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
      if (room.isPublic) this._emit('lobby:changed');
    }
    return this.getSnapshot(room.code);
  }

  setPublic(code, userId, isPublic) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    this._requireLobby(room);
    const next = !!isPublic;
    if (room.isPublic !== next) {
      room.isPublic = next;
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
      this._emit('lobby:changed');
    }
    return this.getSnapshot(room.code);
  }

  kickPlayer(code, userId, targetId) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    this._requireLobby(room);
    const uid = String(userId);
    const target = String(targetId);
    if (target === uid) throw new RoomError('cannot_kick_self', 'No puedes expulsarte a ti mismo; abandona la sala');
    if (!room.players.has(target)) throw new RoomError('not_in_room', 'Ese jugador no está en la sala');
    room.kicked.add(target);
    this._emit('player:kicked', room.code, target);
    this._removePlayer(room, target, 'kicked');
    return this.getSnapshot(room.code);
  }

  startMatch(code, userId) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    this._requireLobby(room);
    if (!room.gameId) throw new RoomError('no_game_selected', 'Elige un minijuego antes de iniciar');
    if (room.players.size < this.minPlayers) throw new RoomError('not_enough_players', 'Se necesitan al menos ' + this.minPlayers + ' jugadores');
    if (this._connectedCount(room) < room.players.size) throw new RoomError('players_disconnected', 'Hay jugadores desconectados; espera a que vuelvan');
    for (const p of room.players.values()) {
      if (!p.ready) throw new RoomError('not_all_ready', 'Todos los jugadores deben estar listos');
    }
    const t = this.now();
    room.state = 'in_game';
    room.match = { id: uuid(), gameId: room.gameId, startedAt: t, playerIds: this._sortedPlayers(room).map(p => p.userId), status: 'in_progress' };
    this._bump(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    if (room.isPublic) this._emit('lobby:changed');
    return this.getSnapshot(room.code);
  }

  endMatch(code, userId) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    if (room.state !== 'in_game' || !room.match) throw new RoomError('invalid_state', 'No hay una partida en curso');
    const t = this.now();
    room.lastMatch = { id: room.match.id, gameId: room.match.gameId, startedAt: room.match.startedAt, finishedAt: t, status: 'finished' };
    room.match = null;
    room.state = 'lobby';
    room.matchCount += 1;
    this._resetReady(room);
    this._bump(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    if (room.isPublic) this._emit('lobby:changed');
    return this.getSnapshot(room.code);
  }

  getSnapshot(code) {
    const room = this._getRoom(code);
    if (!room) return null;
    return {
      code: room.code,
      isPublic: room.isPublic,
      gameId: room.gameId,
      gameTitle: room.gameId ? (GAME_TITLES[room.gameId] || room.gameId) : null,
      hostId: room.hostId,
      state: room.state,
      maxPlayers: room.maxPlayers,
      minPlayers: this.minPlayers,
      version: room.version,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      match: room.match ? { ...room.match } : null,
      lastMatch: room.lastMatch ? { ...room.lastMatch } : null,
      matchCount: room.matchCount,
      players: this._sortedPlayers(room).map(p => ({
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        isGuest: p.isGuest,
        ready: p.ready,
        connected: p.connected,
        isHost: p.userId === room.hostId,
        joinedAt: p.joinedAt
      }))
    };
  }

  listPublicRooms(filter = {}) {
    const out = [];
    const gameId = filter && typeof filter.gameId === 'string' && validGameId(filter.gameId) ? filter.gameId : null;
    for (const room of this._rooms.values()) {
      if (!room.isPublic) continue;
      if (gameId && room.gameId !== gameId) continue;
      const s = this.getSnapshot(room.code);
      out.push({
        code: s.code,
        gameId: s.gameId,
        gameTitle: s.gameTitle,
        state: s.state,
        players: s.players.length,
        connected: s.players.filter(p => p.connected).length,
        maxPlayers: s.maxPlayers,
        hostName: (s.players.find(p => p.isHost) || {}).name || null,
        createdAt: s.createdAt
      });
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out.slice(0, 50);
  }

  getRoomCount() { return this._rooms.size; }
  hasRoom(code) { return !!this._getRoom(code); }
  isCurrentSocket(code, userId, socketId) {
    const room = this._getRoom(code);
    const p = room && room.players.get(String(userId));
    return !!(p && p.connected && p.socketId && p.socketId === socketId);
  }
  getSocketIds(code, userId) {
    const room = this._getRoom(code);
    const p = room && room.players.get(String(userId));
    return p && p.socketId ? [p.socketId] : [];
  }

  /* Close rooms idle for longer than roomTtlMs. Returns number of rooms closed. */
  sweep() {
    const t = this.now();
    let closed = 0;
    for (const room of Array.from(this._rooms.values())) {
      if (t - room.lastActivity > this.roomTtlMs) {
        this._closeRoom(room, 'ttl');
        closed++;
      }
    }
    return closed;
  }

  dispose() {
    if (this._sweepTimer) { clearInterval(this._sweepTimer); this._sweepTimer = null; }
    for (const room of Array.from(this._rooms.values())) {
      for (const p of room.players.values()) this._clearGrace(p);
    }
    this._rooms.clear();
  }
}

module.exports = { RoomManager, RoomError };

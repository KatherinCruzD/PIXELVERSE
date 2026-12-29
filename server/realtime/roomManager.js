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
    equipped: Object.fromEntries(['palette', 'expression', 'accessory', 'frame', 'banner', 'title', 'nameStyle', 'outfit', 'hat', 'hair', 'style', 'face', 'extra'].filter(k => typeof user.equipped?.[k] === 'string').map(k => [k, user.equipped[k]])),
    isGuest: !!user.isGuest
  };
}

const TELEPHONE_MODES = ['normal', 'imitation', 'animation', 'icebreaker', 'exquisite', 'complement', 'masterpiece', 'story', 'missing'];
const TELEPHONE_SPEEDS = ['fast', 'normal', 'slow', 'unlimited'];
const HIDE_TIMES = [20, 25, 30];
const SEEK_TIMES = [120, 150, 180];
const PUZZLE_PIECES = [12, 24, 48, 100, 200, 300, 500];
const PUZZLE_IMG_ID_RE = /^[a-z0-9_-]{2,40}$/;
const PUZZLE_DATAURL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PUZZLE_CUSTOM_LEN = 400000;
const KART_TRACKS = ['forest', 'cyber', 'desert', 'sky'];
const KART_MODES = ['standard', 'neon'];
const KART_LAPS = [2, 3, 5];
const KART_VEHICLES_BY_MODE = {
  standard: ['turbo_bolt', 'apex_gt', 'drift_fox', 'titan_4x4'],
  neon: ['hyper_pulse', 'void_glider']
};
const SOCCER_STADIUMS = ['arena', 'neon', 'tropical', 'sky'];
const SOCCER_STADIUM_ALIASES = {
  pixel_arena: 'arena',
  neon_stadium: 'neon',
  tropical_field: 'tropical',
  sky_dome: 'sky'
};
const SOCCER_FORMATS = ['1v1', '2v2'];
const SOCCER_DURATIONS = [120, 180, 300];

function normalizeSoccerTeam(raw) {
  if (raw === 0 || raw === '0') return 'A';
  if (raw === 1 || raw === '1') return 'B';
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (clean === 'a' || clean === 'blue' || clean === 'azul') return 'A';
  if (clean === 'b' || clean === 'red' || clean === 'rojo') return 'B';
  return null;
}

function normalizeKartVehicle(vehicleId, kartMode) {
  const mode = kartMode === 'neon' ? 'neon' : 'standard';
  const allowed = KART_VEHICLES_BY_MODE[mode];
  const clean = typeof vehicleId === 'string' ? vehicleId.trim().toLowerCase() : '';
  return allowed.includes(clean) ? clean : allowed[0];
}

function sanitizeGameOptions(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const stopMode = (src.stopMode === 'random' || src.stopMode === 'chaos') ? 'random' : 'classic';
  const telephoneMode = TELEPHONE_MODES.includes(src.telephoneMode) ? src.telephoneMode : 'normal';
  const telephoneSpeed = TELEPHONE_SPEEDS.includes(src.telephoneSpeed) ? src.telephoneSpeed : 'normal';
  const rawRounds = Math.floor(Number(src.telephoneRounds));
  const telephoneRounds = (Number.isFinite(rawRounds) && rawRounds >= 3 && rawRounds <= 6) ? rawRounds : 0;
  const rawHide = Math.floor(Number(src.hideTimeSec));
  const hideTimeSec = HIDE_TIMES.includes(rawHide) ? rawHide : 25;
  const rawSeek = Math.floor(Number(src.seekTimeSec));
  const seekTimeSec = SEEK_TIMES.includes(rawSeek) ? rawSeek : 150;
  const rawLw = Math.floor(Number(src.luminaWorld));
  const luminaWorld = Number.isFinite(rawLw) ? Math.max(1, Math.min(5, rawLw)) : 1;
  const rawLl = Math.floor(Number(src.luminaLevel));
  const luminaLevel = Number.isFinite(rawLl) ? Math.max(1, Math.min(4, rawLl)) : 1;
  const rawMl = Math.floor(Number(src.marioLevel));
  const marioLevel = Number.isFinite(rawMl) ? Math.max(1, Math.min(4, rawMl)) : 1;
  const puzzleMode = src.puzzleMode === 'competitive' ? 'competitive' : 'coop';
  const rawPz = Math.floor(Number(src.puzzlePieces));
  const puzzlePieces = PUZZLE_PIECES.includes(rawPz) ? rawPz : 24;
  const rawImgId = typeof src.puzzleImageId === 'string' ? src.puzzleImageId.trim().toLowerCase() : '';
  const puzzleImageId = PUZZLE_IMG_ID_RE.test(rawImgId) ? rawImgId : 'animales_fox';
  const puzzleRotation = !!src.puzzleRotation;
  const rawCustom = typeof src.puzzleCustomImage === 'string' ? src.puzzleCustomImage.trim() : '';
  const puzzleCustomImage = (rawCustom && rawCustom.length <= MAX_PUZZLE_CUSTOM_LEN && PUZZLE_DATAURL_RE.test(rawCustom))
    ? rawCustom
    : null;
  const rawKt = typeof src.kartTrack === 'string' ? src.kartTrack.trim().toLowerCase() : '';
  const kartTrack = KART_TRACKS.includes(rawKt) ? rawKt : 'forest';
  const rawKm = typeof src.kartMode === 'string' ? src.kartMode.trim().toLowerCase() : '';
  const kartMode = KART_MODES.includes(rawKm) ? rawKm : 'standard';
  const rawKl = Math.floor(Number(src.kartLaps));
  const kartLaps = KART_LAPS.includes(rawKl) ? rawKl : 3;
  const rawSs = typeof src.soccerStadium === 'string' ? src.soccerStadium.trim().toLowerCase() : '';
  const mappedSs = SOCCER_STADIUM_ALIASES[rawSs] || rawSs;
  const soccerStadium = SOCCER_STADIUMS.includes(mappedSs) ? mappedSs : 'arena';
  const rawSf = typeof src.soccerFormat === 'string' ? src.soccerFormat.trim().toLowerCase() : '';
  const soccerFormat = SOCCER_FORMATS.includes(rawSf) ? rawSf : '1v1';
  const rawSd = Math.floor(Number(src.soccerDuration));
  const soccerDuration = SOCCER_DURATIONS.includes(rawSd) ? rawSd : 180;
  return {
    stopMode, telephoneMode, telephoneSpeed, telephoneRounds,
    hideTimeSec, seekTimeSec, luminaWorld, luminaLevel, marioLevel,
    puzzleMode, puzzlePieces, puzzleImageId, puzzleRotation, puzzleCustomImage,
    kartTrack, kartMode, kartLaps,
    soccerStadium, soccerFormat, soccerDuration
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
    this.deferMatchAbort = false;
    this.gameMeta = {};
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

  _makePlayer(user, socketId, seq, kartMode, soccerTeam) {
    const t = this.now();
    return {
      userId: user.id,
      name: user.name,
      avatar: user.avatar,
      equipped: user.equipped,
      isGuest: user.isGuest,
      kartVehicle: normalizeKartVehicle(null, kartMode),
      soccerTeam: soccerTeam === 'B' ? 'B' : 'A',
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

  _pickBalancedTeam(room) {
    let countA = 0;
    let countB = 0;
    for (const p of room.players.values()) {
      if (p.soccerTeam === 'B') countB++;
      else countA++;
    }
    return countA <= countB ? 'A' : 'B';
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

  /* Per-game rules metadata (min/max players/title). Without metadata the
     legacy defaults (global minPlayers, room capacity) apply unchanged. */
  setGameMeta(map) {
    const out = {};
    if (map && typeof map === 'object') {
      for (const id of Object.keys(map)) {
        const m = map[id];
        if (!m || typeof m !== 'object') continue;
        const min = Math.min(this.maxPlayersHard, Math.max(2, Math.floor(Number(m.minPlayers) || 2)));
        const max = Math.min(this.maxPlayersHard, Math.max(min, Math.floor(Number(m.maxPlayers) || this.maxPlayersHard)));
        out[id] = { minPlayers: min, maxPlayers: max, title: typeof m.title === 'string' ? m.title : (GAME_TITLES[id] || id) };
      }
    }
    this.gameMeta = out;
  }

  /* true/false or a predicate (code) => boolean, so deferred abort can be
     enabled only while an authoritative game session actually exists. */
  setDeferMatchAbort(value) { this.deferMatchAbort = value; }

  _shouldDefer(room) {
    const d = this.deferMatchAbort;
    return typeof d === 'function' ? !!d(room.code) : !!d;
  }

  _metaFor(gameId) {
    return gameId && this.gameMeta ? this.gameMeta[gameId] || null : null;
  }

  _minPlayersForRoom(room) {
    const m = this._metaFor(room.gameId);
    return m ? m.minPlayers : this.minPlayers;
  }

  _maxPlayersForRoom(room) {
    const m = this._metaFor(room.gameId);
    return m ? Math.min(room.maxPlayers, m.maxPlayers) : room.maxPlayers;
  }

  /* Finish the active match (engine result, host cancel or legacy end) and
     return the room to the lobby with an authoritative lastMatch record. */
  finishMatch(code, info = {}) {
    const room = this._getRoom(code);
    if (!room) throw new RoomError('room_not_found', 'La sala no existe o se cerró');
    if (room.state !== 'in_game' || !room.match) return this.getSnapshot(room.code);
    const t = this.now();
    const results = Array.isArray(info.results) ? info.results.slice(0, 64) : [];
    room.lastMatch = {
      id: room.match.id,
      gameId: room.match.gameId,
      startedAt: room.match.startedAt,
      finishedAt: t,
      status: info.status || 'finished',
      reason: info.reason || null,
      results
    };
    room.match = null;
    room.state = 'lobby';
    room.matchCount += 1;
    this._resetReady(room);
    this._bump(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    if (room.isPublic) this._emit('lobby:changed');
    return this.getSnapshot(room.code);
  }

  /* Remove a player (leave, grace expiry or kick). Returns {closed}. */
  _removePlayer(room, userId, reason) {
    const player = room.players.get(userId);
    if (!player) return { closed: false };
    const wasInGame = room.state === 'in_game';
    const defer = this._shouldDefer(room);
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
    if (wasInGame && !defer) {
      const m = this._metaFor(room.gameId);
      const need = m ? this._minPlayersForRoom(room) : this.minPlayers;
      if (this._connectedCount(room) < need) this._abortMatch(room, reason || 'player_left');
    }
    this._touch(room);
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    this._notifyLobby(room);
    if (wasInGame && defer && this._rooms.has(room.code)) {
      this._emit('player:removed', room.code, String(userId), reason || 'left');
    }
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
    let capacity = rawMax;
    const meta = this._metaFor(gameId);
    if (meta) {
      if (capacity < meta.minPlayers) throw new RoomError('invalid_max_players', 'Este minijuego necesita al menos ' + meta.minPlayers + ' jugadores');
      if (capacity > meta.maxPlayers) capacity = meta.maxPlayers;
    }

    let code = null;
    for (let i = 0; i < 32; i++) {
      const candidate = normalizeCode(this.codeFactory());
      if (isValidCode(candidate) && !this._rooms.has(candidate)) { code = candidate; break; }
    }
    if (!code) throw new RoomError('room_code_exhausted', 'No se pudo generar un código de sala');

    const gameOptions = sanitizeGameOptions(opts.gameOptions);
    if (gameId === 'pixelsoccer' && !(opts.gameOptions && typeof opts.gameOptions === 'object' && opts.gameOptions.soccerFormat)) {
      gameOptions.soccerFormat = capacity >= 4 ? '2v2' : '1v1';
    }
    if (isPublic) gameOptions.puzzleCustomImage = null;

    const t = this.now();
    const room = {
      code,
      isPublic,
      gameId,
      gameOptions,
      hostId: u.id,
      state: 'lobby',
      maxPlayers: capacity,
      players: new Map(),
      kicked: new Set(),
      createdAt: t,
      updatedAt: t,
      lastActivity: t,
      match: null,
      lastMatch: null,
      matchCount: 0,
      chat: [],
      version: 0
    };
    const player = this._makePlayer(u, opts.socketId, ++this._joinSeq, gameOptions.kartMode, 'A');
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
      existing.equipped = u.equipped;
      existing.isGuest = u.isGuest;
      const token = this._issueToken(room, existing);
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
      this._notifyLobby(room);
      this._emit('player:reconnected', room.code, existing.userId);
      return { token, snapshot: this.getSnapshot(room.code), rejoined: true };
    }

    if (room.state !== 'lobby') throw new RoomError('match_in_progress', 'La partida ya comenzó; espera a la próxima');
    if (room.players.size >= this._maxPlayersForRoom(room)) throw new RoomError('room_full', 'La sala está llena');

    const player = this._makePlayer(u, socketId, ++this._joinSeq, room.gameOptions && room.gameOptions.kartMode, this._pickBalancedTeam(room));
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
    this._emit('player:reconnected', room.code, uid);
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
    const defer = this._shouldDefer(room);
    if (room.state === 'in_game' && !defer) this._abortMatch(room, 'players_disconnected');
    this._emit('room:update', room.code, this.getSnapshot(room.code));
    this._notifyLobby(room);
    if (defer) this._emit('player:disconnected', room.code, player.userId);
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
      const meta = this._metaFor(gameId);
      if (meta && room.players.size > meta.maxPlayers) {
        throw new RoomError('too_many_players', 'Ese minijuego admite como máximo ' + meta.maxPlayers + ' jugadores; expulsa a alguno antes de cambiarlo');
      }
      room.gameId = gameId;
      this._resetReady(room);
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
      if (room.isPublic) this._emit('lobby:changed');
    }
    return this.getSnapshot(room.code);
  }

  setGameOptions(code, userId, options) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    this._requireLobby(room);
    const prev = room.gameOptions || sanitizeGameOptions({});
    const next = sanitizeGameOptions({ ...prev, ...(options || {}) });
    if (room.isPublic) next.puzzleCustomImage = null;
    const changed = prev.stopMode !== next.stopMode
      || prev.telephoneMode !== next.telephoneMode
      || prev.telephoneSpeed !== next.telephoneSpeed
      || prev.telephoneRounds !== next.telephoneRounds
      || prev.hideTimeSec !== next.hideTimeSec
      || prev.seekTimeSec !== next.seekTimeSec
      || prev.luminaWorld !== next.luminaWorld
      || prev.luminaLevel !== next.luminaLevel
      || prev.marioLevel !== next.marioLevel
      || prev.puzzleMode !== next.puzzleMode
      || prev.puzzlePieces !== next.puzzlePieces
      || prev.puzzleImageId !== next.puzzleImageId
      || prev.puzzleRotation !== next.puzzleRotation
      || prev.puzzleCustomImage !== next.puzzleCustomImage
      || prev.kartTrack !== next.kartTrack
      || prev.kartMode !== next.kartMode
      || prev.kartLaps !== next.kartLaps
      || prev.soccerStadium !== next.soccerStadium
      || prev.soccerFormat !== next.soccerFormat
      || prev.soccerDuration !== next.soccerDuration;
    if (changed) {
      room.gameOptions = next;
      if (prev.kartMode !== next.kartMode) {
        for (const p of room.players.values()) {
          p.kartVehicle = normalizeKartVehicle(p.kartVehicle, next.kartMode);
        }
      }
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
    }
    return this.getSnapshot(room.code);
  }

  setPlayerVehicle(code, userId, vehicleId) {
    const room = this._mustRoom(code);
    const player = this._mustPlayer(room, userId);
    this._requireLobby(room);
    const mode = (room.gameOptions && room.gameOptions.kartMode === 'neon') ? 'neon' : 'standard';
    const allowed = KART_VEHICLES_BY_MODE[mode];
    const clean = typeof vehicleId === 'string' ? vehicleId.trim().toLowerCase() : '';
    if (!allowed.includes(clean)) {
      throw new RoomError('invalid_vehicle', 'Vehículo no compatible con el modo actual');
    }
    if (player.kartVehicle !== clean) {
      player.kartVehicle = clean;
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
    }
    return this.getSnapshot(room.code);
  }

  setPlayerTeam(code, userId, team) {
    const room = this._mustRoom(code);
    const player = this._mustPlayer(room, userId);
    this._requireLobby(room);
    const clean = normalizeSoccerTeam(team);
    if (!clean) {
      throw new RoomError('invalid_team', 'Equipo no válido (elige Azul o Rojo)');
    }
    if (player.soccerTeam !== clean) {
      player.soccerTeam = clean;
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
    }
    return this.getSnapshot(room.code);
  }

  balanceTeams(code, userId) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    this._requireLobby(room);
    const ordered = this._sortedPlayers(room);
    let changed = false;
    ordered.forEach((p, idx) => {
      const next = idx % 2 === 0 ? 'A' : 'B';
      if (p.soccerTeam !== next) {
        p.soccerTeam = next;
        changed = true;
      }
    });
    if (changed) {
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
    }
    return this.getSnapshot(room.code);
  }

  addChatMessage(code, userId, rawText, opts = {}) {
    const room = this._mustRoom(code);
    const player = this._mustPlayer(room, userId);
    const text = String(rawText == null ? '' : rawText)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    if (!text) throw new RoomError('empty_message', 'Escribe un mensaje');
    const msg = {
      id: uuid(),
      userId: player.userId,
      name: player.name,
      avatar: player.avatar,
      text,
      channel: opts && opts.channel === 'spectator' ? 'spectator' : 'all',
      at: this.now()
    };
    if (!Array.isArray(room.chat)) room.chat = [];
    room.chat.push(msg);
    if (room.chat.length > 40) room.chat.splice(0, room.chat.length - 40);
    this._touch(room);
    return msg;
  }

  getChatHistory(code, opts = {}) {
    const room = this._mustRoom(code);
    const includeSpectator = !!(opts && opts.includeSpectator);
    const list = Array.isArray(room.chat) ? room.chat : [];
    return list
      .filter(m => includeSpectator || m.channel !== 'spectator')
      .slice(-30)
      .map(m => ({ ...m }));
  }

  setPublic(code, userId, isPublic) {
    const room = this._mustRoom(code);
    this._mustHost(room, userId);
    this._requireLobby(room);
    const next = !!isPublic;
    if (room.isPublic !== next) {
      room.isPublic = next;
      if (next && room.gameOptions && room.gameOptions.puzzleCustomImage) {
        room.gameOptions = { ...room.gameOptions, puzzleCustomImage: null };
      }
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
    const minPlayers = this._minPlayersForRoom(room);
    if (room.players.size < minPlayers) throw new RoomError('not_enough_players', 'Se necesitan al menos ' + minPlayers + ' jugadores');
    if (room.players.size > room.maxPlayers) throw new RoomError('too_many_players', 'Hay demasiados jugadores para este minijuego');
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
    return this.finishMatch(code, { results: [], status: 'finished', reason: 'host_ended' });
  }

  getSnapshot(code) {
    const room = this._getRoom(code);
    if (!room) return null;
    const meta = this._metaFor(room.gameId);
    return {
      code: room.code,
      isPublic: room.isPublic,
      gameId: room.gameId,
      gameOptions: { ...(room.gameOptions || sanitizeGameOptions({})) },
      gameTitle: room.gameId ? ((meta && meta.title) || GAME_TITLES[room.gameId] || room.gameId) : null,
      hostId: room.hostId,
      state: room.state,
      maxPlayers: meta ? Math.min(room.maxPlayers, meta.maxPlayers) : room.maxPlayers,
      minPlayers: meta ? meta.minPlayers : this.minPlayers,
      gameMeta: meta ? { minPlayers: meta.minPlayers, maxPlayers: meta.maxPlayers } : null,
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
        equipped: p.equipped,
        isGuest: p.isGuest,
        kartVehicle: p.kartVehicle || normalizeKartVehicle(null, room.gameOptions && room.gameOptions.kartMode),
        soccerTeam: p.soccerTeam === 'B' ? 'B' : 'A',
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
  updatePlayerProfile(user) {
    const u = normalizeUser(user);
    let updated = 0;
    for (const room of this._rooms.values()) {
      const p = room.players.get(u.id);
      if (!p) continue;
      const eqChanged = JSON.stringify(p.equipped || {}) !== JSON.stringify(u.equipped || {});
      const changed = p.name !== u.name || p.avatar !== u.avatar || p.isGuest !== u.isGuest || eqChanged;
      if (!changed) continue;
      p.name = u.name;
      p.avatar = u.avatar;
      p.equipped = u.equipped;
      p.isGuest = u.isGuest;
      this._bump(room);
      this._emit('room:update', room.code, this.getSnapshot(room.code));
      this._notifyLobby(room);
      updated += 1;
    }
    return updated;
  }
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

'use strict';
/* Socket.IO gateway: cookie-session authentication, per-socket rate limiting,
   room lifecycle events and server-authoritative version checks.
   The browser never mutates room state directly: every action is validated here
   and in RoomManager, then broadcast as an authoritative snapshot ('room:state'). */
const { Server } = require('socket.io');
const { parseCookies, bearerTokenFromHeader } = require('../middleware/auth');
const { createRateLimiter } = require('./rateLimit');
const { RoomError } = require('./roomManager');
const { normalizeCode, isValidCode } = require('../util/ids');

function attachRealtime({ httpServer, auth, config, roomManager, gameHub, jwtVerifier, economy, logger = console }) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 1024 * 1024,
    serveClient: true,
    cors: config.clientOrigins && config.clientOrigins.length
      ? { origin: config.clientOrigins, credentials: true, allowedHeaders: ['Content-Type', 'Authorization'] }
      : undefined
  });

  const limiter = createRateLimiter({ capacity: 60, refillPerSec: 20 });
  const gameLimiter = createRateLimiter({ capacity: 120, refillPerSec: 40 });
  const chatLimiter = createRateLimiter({ capacity: 6, refillPerSec: 1.5 });
  let lobbyDebounce = null;

  async function resolveSocketUser(handshake) {
    const authPayload = (handshake && handshake.auth) || {};
    const token = (typeof authPayload.token === 'string' && authPayload.token.trim())
      || bearerTokenFromHeader(handshake && handshake.headers && handshake.headers.authorization);

    if (token && jwtVerifier && jwtVerifier.enabled) {
      const claims = await jwtVerifier.verify(token);
      if (claims) {
        const user = economy ? await economy.ensureProfileFromClaims(claims) : { id: claims.userId, name: 'JUGADOR', avatar: 'astro', isGuest: claims.isAnonymous };
        return { user, authType: 'supabase', tokenExp: Number(claims.exp) || null };
      }
    }

    if (config.allowLegacyCookieAuth) {
      const cookieToken = parseCookies(handshake && handshake.headers && handshake.headers.cookie)[config.cookieName];
      if (cookieToken) {
        const user = await auth.userByToken(cookieToken);
        if (user) return { user, authType: 'cookie', tokenExp: null };
      }
    }
    return null;
  }

  function isTokenExpired(socket) {
    return socket.data.authType === 'supabase'
      && Number.isFinite(socket.data.tokenExp)
      && socket.data.tokenExp > 0
      && Math.floor(Date.now() / 1000) >= socket.data.tokenExp;
  }

  function expireSocket(socket) {
    if (!socket.connected) return;
    socket.emit('auth:expired', { code: 'token_expired', message: 'Tu sesión expiró; reconectando…' });
    setTimeout(() => { if (socket.connected) socket.disconnect(true); }, 150).unref?.();
  }

  const expirySweepMs = Math.max(1000, Math.min(30000, Number(config.authExpirySweepMs) || 15000));
  const expiryTimer = setInterval(() => {
    for (const s of io.sockets.sockets.values()) {
      if (isTokenExpired(s)) expireSocket(s);
    }
  }, expirySweepMs);
  if (expiryTimer.unref) expiryTimer.unref();

  io.use(async (socket, next) => {
    try {
      const resolved = await resolveSocketUser(socket.handshake);
      if (!resolved || !resolved.user) {
        const err = new Error('unauthorized');
        err.data = { code: 'unauthorized' };
        return next(err);
      }
      socket.data.user = resolved.user;
      socket.data.authType = resolved.authType;
      socket.data.tokenExp = resolved.tokenExp;
      socket.data.roomCode = null;
      next();
    } catch (err) {
      const e = new Error('unauthorized');
      e.data = { code: 'unauthorized' };
      next(e);
    }
  });

  function reply(ack, payload) {
    if (typeof ack === 'function') {
      try { ack(payload); } catch (err) { /* client ack must not crash the server */ }
    }
  }

  function fail(ack, err) {
    if (err && (err instanceof RoomError || err.name === 'RoomError' || err.name === 'GameError') && typeof err.code === 'string') {
      const out = { ok: false, error: err.code, message: err.message };
      const extra = err.extra || null;
      if (extra) {
        if (extra.room !== undefined) out.room = extra.room;
        if (extra.state !== undefined) out.state = extra.state;
        if (extra.matchId !== undefined) out.matchId = extra.matchId;
      }
      return reply(ack, out);
    }
    logger.error('[realtime] handler error:', err && err.stack ? err.stack : err);
    reply(ack, { ok: false, error: 'internal_error', message: 'Error interno del servidor' });
  }

  function payloadOf(raw) {
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  }

  function bind(socket, code) {
    const prev = socket.data.roomCode;
    if (prev && prev !== code) socket.leave('room:' + prev);
    socket.join('room:' + code);
    socket.data.roomCode = code;
  }

  function boundCode(socket) {
    const code = socket.data.roomCode;
    if (!code) throw new RoomError('not_in_room', 'No estás en ninguna sala');
    return code;
  }

  function currentSnapshot(socket, code) {
    if (!roomManager.isCurrentSocket(code, socket.data.user.id, socket.id)) {
      throw new RoomError('stale_connection', 'Tu sesión de sala se abrió en otra pestaña o reconectó');
    }
    const snap = roomManager.getSnapshot(code);
    if (!snap) throw new RoomError('room_not_found', 'La sala no existe o se cerró');
    return snap;
  }

  /* Optimistic-concurrency guard: when the client sends expectedVersion it must
     match the authoritative room version, otherwise the action is rejected. */
  function checkVersion(payload, snap) {
    if (payload.expectedVersion === undefined || payload.expectedVersion === null) return;
    const expected = Number(payload.expectedVersion);
    if (!Number.isFinite(expected) || expected !== snap.version) {
      throw new RoomError('stale_state', 'El estado de la sala cambió; actualizando…', { room: snap });
    }
  }

  function withAction(ack, socket, fn, whichLimiter) {
    if (isTokenExpired(socket)) {
      expireSocket(socket);
      return reply(ack, { ok: false, error: 'token_expired', message: 'Tu sesión expiró; renueva tu token' });
    }
    const gate = (whichLimiter || limiter).take(socket.id);
    if (!gate.ok) {
      return reply(ack, { ok: false, error: 'rate_limited', message: 'Demasiadas acciones seguidas; espera un momento', retryAfterMs: gate.retryAfterMs });
    }
    try {
      const out = fn();
      reply(ack, { ok: true, ...out });
    } catch (err) {
      fail(ack, err);
    }
  }

  function withGameAction(ack, socket, fn) { withAction(ack, socket, fn, gameLimiter); }

  function hasEngine(gameId) { return !!(gameHub && gameHub.hasEngine(gameId)); }

  function lobbyList() {
    return roomManager.listPublicRooms();
  }

  function scheduleLobbyBroadcast() {
    if (lobbyDebounce) return;
    lobbyDebounce = setTimeout(() => {
      lobbyDebounce = null;
      io.emit('lobby:update', { rooms: lobbyList() });
    }, 400);
    if (lobbyDebounce.unref) lobbyDebounce.unref();
  }

  /* ---------------- roomManager → sockets ---------------- */
  const onRoomUpdate = (code, snapshot) => {
    io.to('room:' + code).emit('room:state', snapshot);
  };
  const onKicked = (code, userId) => {
    for (const sid of roomManager.getSocketIds(code, userId)) {
      const target = io.sockets.sockets.get(sid);
      if (target) {
        target.emit('room:kicked', { code });
        target.leave('room:' + code);
        if (target.data.roomCode === code) target.data.roomCode = null;
      }
    }
  };
  const onClosed = (code, reason) => {
    io.to('room:' + code).emit('room:closed', { code, reason });
    const room = io.sockets.adapter.rooms.get('room:' + code);
    if (room) {
      for (const sid of Array.from(room)) {
        const s = io.sockets.sockets.get(sid);
        if (s) {
          s.leave('room:' + code);
          if (s.data.roomCode === code) s.data.roomCode = null;
        }
      }
    }
  };
  const onAborted = (code, reason) => {
    io.to('room:' + code).emit('match:aborted', { code, reason });
  };

  roomManager.on('room:update', onRoomUpdate);
  roomManager.on('player:kicked', onKicked);
  roomManager.on('room:closed', onClosed);
  roomManager.on('match:aborted', onAborted);
  roomManager.on('lobby:changed', scheduleLobbyBroadcast);

  /* ---------------- hub → sockets ---------------- */
  if (gameHub) {
    gameHub.setTransport({
      sendToUser(code, userId, event, payload) {
        for (const sid of roomManager.getSocketIds(code, userId)) {
          const s = io.sockets.sockets.get(sid);
          if (s) s.emit(event, payload);
        }
      },
      broadcast(code, event, payload) {
        io.to('room:' + code).emit(event, payload);
      },
      sendToOthers(code, excludedUserId, event, payload) {
        const excluded = roomManager.getSocketIds(code, excludedUserId);
        let target = io.to('room:' + code);
        if (excluded.length && typeof target.except === 'function') target = target.except(excluded);
        target.emit(event, payload);
      }
    });
  }

  /* ---------------- socket handlers ---------------- */
  io.on('connection', socket => {
    const getUser = () => socket.data.user;

    socket.on('auth:refresh', async (raw, ack) => {
      const p = payloadOf(raw);
      const token = typeof p.token === 'string' ? p.token.trim() : '';
      if (!token || !jwtVerifier || !jwtVerifier.enabled) {
        return reply(ack, { ok: false, error: 'invalid_token', message: 'Token no válido' });
      }
      try {
        const claims = await jwtVerifier.verify(token);
        const curUser = getUser();
        if (!claims || !curUser || claims.userId !== curUser.id) {
          return reply(ack, { ok: false, error: 'unauthorized', message: 'Sesión no coincide' });
        }
        socket.data.authType = 'supabase';
        socket.data.tokenExp = Number(claims.exp) || null;
        if (economy) {
          try {
            const refreshedUser = await economy.ensureProfileFromClaims(claims);
            if (refreshedUser) {
              socket.data.user = refreshedUser;
              roomManager.updatePlayerProfile(refreshedUser);
            }
          } catch (e) { /* keep existing profile if DB lookup is transiently slow */ }
        }
        reply(ack, { ok: true, exp: claims.exp });
      } catch (err) {
        reply(ack, { ok: false, error: 'unauthorized', message: 'Token expirado o inválido' });
      }
    });

    socket.on('lobby:list', (raw, ack) => {
      if (typeof raw === 'function') { ack = raw; raw = {}; }
      withAction(ack, socket, () => ({ rooms: lobbyList() }));
    });

    socket.on('room:create', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const out = roomManager.createRoom(getUser(), { isPublic: p.isPublic, gameId: p.gameId, maxPlayers: p.maxPlayers, gameOptions: p.gameOptions, socketId: socket.id });
        bind(socket, out.snapshot.code);
        return { token: out.token, room: out.snapshot };
      });
    });

    socket.on('room:join', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = normalizeCode(p.code);
        if (!isValidCode(code)) throw new RoomError('room_not_found', 'Código de sala inválido');
        const user = getUser();
        const out = roomManager.joinRoom(code, user, { socketId: socket.id });
        bind(socket, out.snapshot.code);
        if (gameHub) gameHub.syncPlayer(out.snapshot.code, user.id);
        return { token: out.token, room: out.snapshot, rejoined: !!out.rejoined };
      });
    });

    socket.on('room:rejoin', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = normalizeCode(p.code);
        if (!isValidCode(code)) throw new RoomError('rejoin_failed', 'No se pudo recuperar tu lugar en la sala');
        const user = getUser();
        const out = roomManager.rejoinRoom(code, user.id, typeof p.token === 'string' ? p.token : '', socket.id);
        bind(socket, out.snapshot.code);
        if (gameHub) gameHub.syncPlayer(out.snapshot.code, user.id);
        return { room: out.snapshot };
      });
    });

    socket.on('room:leave', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = socket.data.roomCode || normalizeCode(p.code);
        const user = getUser();
        if (code) {
          const current = roomManager.isCurrentSocket(code, user.id, socket.id);
          socket.leave('room:' + code);
          if (socket.data.roomCode === code) socket.data.roomCode = null;
          /* A stale tab must never remove the player that is active in another tab. */
          if (current) roomManager.leaveRoom(code, user.id);
        }
        return { left: true };
      });
    });

    socket.on('room:ready', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const room = roomManager.setReady(code, getUser().id, !!p.ready);
        return { room };
      });
    });

    socket.on('room:selectGame', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const room = roomManager.selectGame(code, getUser().id, p.gameId);
        return { room };
      });
    });

    socket.on('room:setGameOptions', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const opts = p.gameOptions && typeof p.gameOptions === 'object' ? p.gameOptions : p;
        const room = roomManager.setGameOptions(code, getUser().id, opts);
        return { room };
      });
    });

    socket.on('room:setVehicle', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const room = roomManager.setPlayerVehicle(code, getUser().id, p.vehicleId);
        return { room };
      });
    });

    socket.on('room:setTeam', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const room = roomManager.setPlayerTeam(code, getUser().id, p.team);
        return { room };
      });
    });

    socket.on('room:balanceTeams', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const room = roomManager.balanceTeams(code, getUser().id);
        return { room };
      });
    });

    socket.on('room:setPublic', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const room = roomManager.setPublic(code, getUser().id, !!p.isPublic);
        return { room };
      });
    });

    socket.on('room:kick', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const room = roomManager.kickPlayer(code, getUser().id, String(p.userId == null ? '' : p.userId));
        return { room };
      });
    });

    socket.on('room:start', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        const snap = currentSnapshot(socket, code);
        checkVersion(p, snap);
        const uid = getUser().id;
        const room = gameHub && hasEngine(snap.gameId)
          ? gameHub.startMatch(code, uid)
          : roomManager.startMatch(code, uid);
        return { room };
      });
    });

    socket.on('room:end', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        checkVersion(p, currentSnapshot(socket, code));
        const uid = getUser().id;
        const room = gameHub && gameHub.hasSession(code)
          ? gameHub.abortMatch(code, uid)
          : roomManager.endMatch(code, uid);
        return { room };
      });
    });

    socket.on('room:chat', (raw, ack) => {
      const p = payloadOf(raw);
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        currentSnapshot(socket, code);
        const user = getUser();
        const sess = gameHub && gameHub.hasSession(code) ? gameHub.getSession(code) : null;
        const channel = sess && sess.engine && typeof sess.engine.getChatChannel === 'function'
          ? sess.engine.getChatChannel(user.id)
          : 'all';
        const msg = roomManager.addChatMessage(code, user.id, p.text, { channel });
        if (channel === 'spectator' && sess && sess.engine && typeof sess.engine.getSpectatorIds === 'function') {
          const targets = sess.engine.getSpectatorIds();
          for (const uid of targets) {
            for (const sid of roomManager.getSocketIds(code, uid)) {
              const s = io.sockets.sockets.get(sid);
              if (s) s.emit('room:chat', msg);
            }
          }
        } else {
          io.to('room:' + code).emit('room:chat', msg);
        }
        return { message: msg };
      }, chatLimiter);
    });

    socket.on('room:chatHistory', (raw, ack) => {
      if (typeof raw === 'function') { ack = raw; raw = {}; }
      withAction(ack, socket, () => {
        const code = boundCode(socket);
        currentSnapshot(socket, code);
        const user = getUser();
        const sess = gameHub && gameHub.hasSession(code) ? gameHub.getSession(code) : null;
        const includeSpectator = !!(
          sess && sess.engine && typeof sess.engine.getChatChannel === 'function'
          && sess.engine.getChatChannel(user.id) === 'spectator'
        );
        return { messages: roomManager.getChatHistory(code, { includeSpectator }) };
      });
    });

    socket.on('game:action', (raw, ack) => {
      const p = payloadOf(raw);
      withGameAction(ack, socket, () => {
        const code = boundCode(socket);
        currentSnapshot(socket, code);
        if (!gameHub) throw new RoomError('no_active_game', 'No hay una partida en curso en esta sala');
        const out = gameHub.action(code, getUser().id, p);
        return { matchId: out.matchId };
      });
    });

    socket.on('game:sync', (raw, ack) => {
      const p = payloadOf(raw);
      withGameAction(ack, socket, () => {
        const code = boundCode(socket);
        currentSnapshot(socket, code);
        if (!gameHub || !gameHub.hasSession(code)) throw new RoomError('no_active_game', 'No hay una partida en curso en esta sala');
        const sent = gameHub.syncPlayer(code, getUser().id);
        return { synced: !!sent };
      });
    });

    socket.on('disconnect', () => {
      const code = socket.data.roomCode;
      if (!code) return;
      try {
        roomManager.handleDisconnect(code, getUser().id, socket.id);
      } catch (err) {
        logger.error('[realtime] disconnect error:', err && err.stack ? err.stack : err);
      }
      socket.data.roomCode = null;
    });
  });

  function syncUserProfile(updatedUser) {
    if (!updatedUser || !updatedUser.id) return 0;
    const uid = String(updatedUser.id);
    for (const s of io.sockets.sockets.values()) {
      if (s.data && s.data.user && String(s.data.user.id) === uid) {
        s.data.user = { ...s.data.user, ...updatedUser };
      }
    }
    return roomManager.updatePlayerProfile(updatedUser);
  }

  function close() {
    clearInterval(expiryTimer);
    if (lobbyDebounce) { clearTimeout(lobbyDebounce); lobbyDebounce = null; }
    roomManager.removeListener('room:update', onRoomUpdate);
    roomManager.removeListener('player:kicked', onKicked);
    roomManager.removeListener('room:closed', onClosed);
    roomManager.removeListener('match:aborted', onAborted);
    roomManager.removeListener('lobby:changed', scheduleLobbyBroadcast);
    return new Promise(resolve => io.close(() => resolve()));
  }

  return { io, close, syncUserProfile };
}

module.exports = { attachRealtime };

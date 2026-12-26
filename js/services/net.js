/* PIXELVERSE — network layer for the online rooms (same-origin API + Socket.IO).
   - api(): JSON fetch helper with normalized errors ({ code, status, message }).
   - ensureGuest(): cookie session backed by /api/auth/* (guest-first).
   - connect(): singleton Socket.IO connection; loads /socket.io/socket.io.js on demand.
   - request(): emit with acknowledgement, resolves { ok… } or rejects with code.
   No secrets are stored here: the session lives in an HttpOnly cookie. */
(function () {
  'use strict';
  const PV = window.PV;
  const net = (PV.net = {});
  const SOCKET_SRC = '/socket.io/socket.io.js';
  const AVATARS = ['robot', 'ninja', 'knight', 'alienArt'];

  net.user = null;
  net.socket = null;
  net.status = 'idle'; // idle | connecting | connected | disconnected | error

  /* ---------------- status listeners ---------------- */
  const statusListeners = new Set();
  net.onStatus = function (fn) {
    if (typeof fn !== 'function') return () => {};
    statusListeners.add(fn);
    return () => statusListeners.delete(fn);
  };
  function setStatus(status, detail) {
    net.status = status;
    statusListeners.forEach(fn => { try { fn(status, detail); } catch (e) { console.error('[net status]', e); } });
  }

  /* ---------------- HTTP API ---------------- */
  net.api = async function (method, path, body) {
    const init = { method, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res;
    try { res = await fetch(path, init); }
    catch (e) {
      const err = new Error('No se pudo conectar con el servidor');
      err.code = 'network'; err.status = 0;
      throw err;
    }
    let data = null;
    try { const text = await res.text(); data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.message) || ('Error del servidor (' + res.status + ')'));
      err.code = (data && data.error) || ('http_' + res.status);
      err.status = res.status;
      throw err;
    }
    return data;
  };

  net.me = async function () {
    const out = await net.api('GET', '/api/auth/me');
    net.user = out && out.user ? out.user : null;
    return net.user;
  };

  /* Returns the current session user, creating a guest account (cookie) if needed. */
  let guestPromise = null;
  net.ensureGuest = async function (prefs) {
    if (net.user && net.user.id) return net.user;
    if (guestPromise) return guestPromise;
    guestPromise = (async () => {
      try {
        const user = await net.me();
        if (user) return user;
        const st = (PV.state || {});
        let name = String(prefs && prefs.name != null ? prefs.name : (st.name || '')).trim().toUpperCase();
        if (!/^[A-Z0-9_-]{3,16}$/.test(name)) name = '';
        const avatar = AVATARS.indexOf(prefs && prefs.avatar) >= 0 ? prefs.avatar : (AVATARS.indexOf(st.avatar) >= 0 ? st.avatar : 'robot');
        const body = { avatar };
        if (name) body.name = name;
        const out = await net.api('POST', '/api/auth/guest', body);
        net.user = out.user;
        return net.user;
      } finally { guestPromise = null; }
    })();
    return guestPromise;
  };

  /* ---------------- Socket.IO client ---------------- */
  let ioPromise = null;
  function loadIoClient() {
    if (window.io) return Promise.resolve(window.io);
    if (ioPromise) return ioPromise;
    ioPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SOCKET_SRC;
      s.async = true;
      s.onload = () => {
        if (window.io) resolve(window.io);
        else { ioPromise = null; if (s.parentNode) s.parentNode.removeChild(s); reject(new Error('Socket.IO no disponible')); }
      };
      s.onerror = () => {
        ioPromise = null;
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('No se pudo cargar Socket.IO'));
      };
      document.head.appendChild(s);
    });
    return ioPromise;
  }

  let connectPromise = null;
  let reauthTried = false;

  net.connect = function () {
    if (net.socket && net.socket.connected) return Promise.resolve(net.socket);
    if (connectPromise) return connectPromise;
    connectPromise = (async () => {
      const user = await net.ensureGuest();
      net.user = user;
      const io = await loadIoClient();
      if (net.socket) {
        reauthTried = false;
        if (!net.socket.connected) { setStatus('connecting'); net.socket.connect(); }
        return net.socket;
      }
      setStatus('connecting');
      const socket = io({
        withCredentials: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 600,
        reconnectionDelayMax: 5000,
        timeout: 8000
      });
      net.socket = socket;
      socket.on('connect', () => { reauthTried = false; setStatus('connected'); });
      socket.on('disconnect', reason => {
        if (reason === 'io client disconnect') return;
        setStatus('disconnected', reason);
      });
      socket.on('connect_error', async err => {
        const unauthorized = !!(err && (err.message === 'unauthorized' || (err.data && err.data.code === 'unauthorized')));
        setStatus('error', unauthorized ? 'unauthorized' : 'network');
        if (unauthorized && !reauthTried) {
          /* Session cookie expired or was revoked: obtain a fresh guest session and retry once. */
          reauthTried = true;
          net.user = null;
          try {
            await net.ensureGuest();
            socket.connect();
          } catch (e) { /* surfaced through status */ }
        }
      });
      return socket;
    })().finally(() => { connectPromise = null; });
    return connectPromise;
  };

  /* Resolves with the connected socket, or rejects ({ code:'offline' }) if the
     connection cannot be established within timeoutMs. */
  net.ready = function (timeoutMs = 7000) {
    return net.connect().then(socket => new Promise((resolve, reject) => {
      if (socket.connected) return resolve(socket);
      const cleanup = () => { clearTimeout(timer); socket.off('connect', onConnect); socket.off('connect_error', onError); };
      const fail = () => {
        cleanup();
        const e = new Error('No se pudo conectar con el servidor');
        e.code = 'offline';
        reject(e);
      };
      const onConnect = () => { cleanup(); resolve(socket); };
      const onError = err => {
        const unauthorized = !!(err && (err.message === 'unauthorized' || (err.data && err.data.code === 'unauthorized')));
        if (!unauthorized) fail();
      };
      const timer = setTimeout(fail, timeoutMs);
      socket.once('connect', onConnect);
      socket.on('connect_error', onError);
    }));
  };

  /* Emit with ack. Resolves with the ack payload when ok; rejects with Error { code, room }. */
  net.request = function (event, payload) {
    return new Promise((resolve, reject) => {
      const s = net.socket;
      if (!s || !s.connected) {
        const err = new Error('Sin conexión con el servidor');
        err.code = 'offline';
        return reject(err);
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const err = new Error('El servidor no respondió a tiempo');
        err.code = 'timeout';
        reject(err);
      }, 9000);
      s.emit(event, payload || {}, res => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (res && res.ok) return resolve(res);
        const err = new Error((res && res.message) || 'Acción rechazada por el servidor');
        err.code = (res && res.error) || 'unknown';
        err.room = (res && res.room) || null;
        err.state = (res && res.state) || null;
        err.matchId = (res && res.matchId) || null;
        reject(err);
      });
    });
  };

  net.isConnected = () => !!(net.socket && net.socket.connected);
})();

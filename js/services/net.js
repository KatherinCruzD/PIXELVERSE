/* PIXELVERSE — network layer for online rooms (supports same-origin local dev
   AND cross-origin Cloudflare Pages + Render Free + Supabase Auth JWT).
   - Uses Authorization: Bearer <jwt> when Supabase Auth is configured.
   - Falls back cleanly to legacy same-origin HttpOnly cookie in local dev.
   - Surfaces 'waking' status when Render Free is spinning up from sleep. */
(function () {
  'use strict';
  const PV = window.PV;
  const cfg = window.PV_CONFIG || {};
  const API_BASE = String(cfg.API_URL || '').replace(/\/+$/, '');
  const CROSS_ORIGIN = !!API_BASE;
  const LOCAL_SOCKET_SRC = 'js/vendor/socket.io.min.js';
  const FALLBACK_SOCKET_SRC = (API_BASE || '') + '/socket.io/socket.io.js';
  const AVATARS = ['astro', 'robot', 'ninja', 'knight', 'fox', 'ghost', 'alienArt'];

  const net = (PV.net = {});
  net.apiBase = API_BASE;
  net.user = null;
  net.socket = null;
  net.status = 'idle'; // idle | connecting | waking | connected | disconnected | error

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

  function fullUrl(path) {
    return /^https?:\/\//i.test(path) ? path : (API_BASE + path);
  }

  async function authHeaders() {
    if (PV.supaAuth && PV.supaAuth.enabled) {
      const token = await PV.supaAuth.getAccessToken();
      if (token) return { Authorization: 'Bearer ' + token };
    }
    return {};
  }

  /* ---------------- HTTP API ---------------- */
  net.api = async function (method, path, body, opts) {
    const authH = await authHeaders();
    const init = {
      method,
      credentials: CROSS_ORIGIN ? 'omit' : 'same-origin',
      cache: 'no-store',
      headers: Object.assign({ Accept: 'application/json' }, authH)
    };
    if (opts && opts.idempotencyKey) init.headers['Idempotency-Key'] = String(opts.idempotencyKey);
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res;
    try { res = await fetch(fullUrl(path), init); }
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

  /* Lightweight Render Free wake-up probe */
  net.wake = async function () {
    const wakeTimer = setTimeout(() => {
      if (net.status === 'connecting' || net.status === 'idle') setStatus('waking');
    }, 2500);
    try {
      await fetch(fullUrl('/api/health'), { cache: 'no-store' });
    } catch (e) { /* handled later by socket connect */ }
    finally { clearTimeout(wakeTimer); }
  };

  net.me = async function () {
    const out = await net.api('GET', '/api/auth/me');
    net.user = out && out.user ? out.user : null;
    return net.user;
  };

  net.hasStoredSession = function () {
    if (net.user && net.user.id) return true;
    return !!(PV.supaAuth && PV.supaAuth.enabled && PV.supaAuth.session && PV.supaAuth.session.access_token);
  };

  net.disconnect = function () {
    if (net.socket) {
      try { net.socket.disconnect(); } catch (e) {}
      net.socket = null;
    }
    net.user = null;
    setStatus('idle');
  };

  let guestPromise = null;
  net.ensureGuest = async function (prefs) {
    if (net.user && net.user.id) return net.user;
    if (guestPromise) return guestPromise;
    guestPromise = (async () => {
      try {
        const st = (PV.state || {});
        const explicit = !!(prefs && prefs.explicit === true);
        let name = String(prefs && prefs.name != null ? prefs.name : (st.name || '')).trim().toUpperCase();
        if (!/^[A-Z0-9_-]{3,16}$/.test(name)) name = '';
        const avatar = AVATARS.indexOf(prefs && prefs.avatar) >= 0 ? prefs.avatar : (AVATARS.indexOf(st.avatar) >= 0 ? st.avatar : 'astro');

        /* Preferred: Supabase Auth (never auto-creates an anonymous account without explicit onboarding) */
        if (PV.supaAuth && PV.supaAuth.enabled) {
          let token = await PV.supaAuth.getAccessToken();
          if (!token) {
            if (!explicit) {
              const authErr = new Error('Inicia sesión o crea tu perfil para continuar');
              authErr.code = 'auth_required';
              authErr.status = 401;
              throw authErr;
            }
            const meta = { avatar };
            if (name) meta.username = name;
            await PV.supaAuth.signInAnonymously(meta);
          }
          const user = await net.me();
          if (user) return user;
          throw new Error('No se pudo validar tu sesión con el servidor');
        }

        /* Legacy local cookie fallback */
        const user = await net.me();
        if (user) return user;
        if (!explicit) {
          const authErr = new Error('Inicia sesión o crea tu perfil para continuar');
          authErr.code = 'auth_required';
          authErr.status = 401;
          throw authErr;
        }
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
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => (window.io ? resolve(window.io) : reject(new Error('Socket.IO missing')));
      s.onerror = () => { if (s.parentNode) s.parentNode.removeChild(s); reject(new Error('Script load failed')); };
      document.head.appendChild(s);
    });
  }
  function loadIoClient() {
    if (window.io) return Promise.resolve(window.io);
    if (ioPromise) return ioPromise;
    ioPromise = loadScript(LOCAL_SOCKET_SRC)
      .catch(() => loadScript(FALLBACK_SOCKET_SRC))
      .catch(err => { ioPromise = null; throw err; });
    return ioPromise;
  }

  let connectPromise = null;
  let reauthTried = false;

  net.connect = function () {
    if (net.socket && net.socket.connected) return Promise.resolve(net.socket);
    if (connectPromise) return connectPromise;
    connectPromise = (async () => {
      setStatus('connecting');
      const wakeTimer = setTimeout(() => { if (!net.isConnected()) setStatus('waking'); }, 2800);
      try {
        const user = await net.ensureGuest();
        net.user = user;
        const io = await loadIoClient();
        const supaToken = (PV.supaAuth && PV.supaAuth.enabled) ? await PV.supaAuth.getAccessToken() : null;

        if (net.socket) {
          reauthTried = false;
          if (supaToken) net.socket.auth = { token: supaToken };
          if (!net.socket.connected) { net.socket.connect(); }
          return net.socket;
        }
        const socketOpts = {
          withCredentials: !CROSS_ORIGIN,
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 800,
          reconnectionDelayMax: 6000,
          timeout: 15000
        };
        if (supaToken) socketOpts.auth = { token: supaToken };

        const socket = API_BASE ? io(API_BASE, socketOpts) : io(socketOpts);
        net.socket = socket;
        socket.on('connect', () => { clearTimeout(wakeTimer); reauthTried = false; setStatus('connected'); });
        socket.on('auth:expired', async () => {
          if (!PV.supaAuth || !PV.supaAuth.enabled) return;
          try {
            await PV.supaAuth.refresh();
            const nextTok = await PV.supaAuth.getAccessToken();
            if (nextTok) {
              socket.auth = { token: nextTok };
              socket.emit('auth:refresh', { token: nextTok });
            }
          } catch (e) { /* handled on reconnect */ }
        });
        socket.on('disconnect', reason => {
          if (reason === 'io client disconnect') return;
          setStatus('disconnected', reason);
        });
        socket.on('connect_error', async err => {
          const unauthorized = !!(err && (err.message === 'unauthorized' || (err.data && err.data.code === 'unauthorized')));
          if (!unauthorized && net.status === 'waking') return;
          setStatus('error', unauthorized ? 'unauthorized' : 'network');
          if (unauthorized && !reauthTried) {
            reauthTried = true;
            net.user = null;
            try {
              if (PV.supaAuth && PV.supaAuth.enabled) await PV.supaAuth.refresh();
              await net.ensureGuest();
              const nextTok = (PV.supaAuth && PV.supaAuth.enabled) ? await PV.supaAuth.getAccessToken() : null;
              if (nextTok) socket.auth = { token: nextTok };
              socket.connect();
            } catch (e) {
              if (e && e.code === 'auth_required') setStatus('idle');
              else setTimeout(() => { reauthTried = false; }, 10000);
            }
          }
        });
        window.addEventListener('online', () => { reauthTried = false; });
        return socket;
      } catch (err) {
        if (err && err.code === 'auth_required') setStatus('idle');
        throw err;
      } finally {
        clearTimeout(wakeTimer);
        connectPromise = null;
      }
    })();
    return connectPromise;
  };

  /* Allow longer timeout (default 75s when cross-origin Render Free may be waking up). */
  net.ready = function (timeoutMs) {
    const waitMs = timeoutMs != null ? timeoutMs : (CROSS_ORIGIN ? 75000 : 8000);
    return net.connect().then(socket => new Promise((resolve, reject) => {
      if (socket.connected) return resolve(socket);
      const cleanup = () => { clearTimeout(timer); clearTimeout(wakeHint); socket.off('connect', onConnect); socket.off('connect_error', onError); };
      const wakeHint = setTimeout(() => { if (!socket.connected) setStatus('waking'); }, 2800);
      const fail = () => {
        cleanup();
        const e = new Error('No se pudo conectar con el servidor');
        e.code = 'offline';
        reject(e);
      };
      const onConnect = () => { cleanup(); resolve(socket); };
      const onError = err => {
        const unauthorized = !!(err && (err.message === 'unauthorized' || (err.data && err.data.code === 'unauthorized')));
        if (!unauthorized && !CROSS_ORIGIN) fail();
      };
      const timer = setTimeout(fail, waitMs);
      socket.once('connect', onConnect);
      socket.on('connect_error', onError);
    }));
  };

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
      }, 10000);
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

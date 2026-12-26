/* PIXELVERSE — lightweight Supabase Auth REST client (zero external deps).
   Supports Anonymous Sign-In (guest-first), email/password signup, upgrade
   preserving the same auth.users UUID, login, refresh rotation and logout.
   Active only when PV_CONFIG.SUPABASE_URL and PV_CONFIG.SUPABASE_ANON_KEY are set. */
(function () {
  'use strict';
  const PV = window.PV;
  const cfg = window.PV_CONFIG || {};
  const SUPA_URL = String(cfg.SUPABASE_URL || '').replace(/\/+$/, '');
  const ANON_KEY = String(cfg.SUPABASE_ANON_KEY || '').trim();
  const STORE_KEY = 'pv_supabase_session_v1';

  const auth = (PV.supaAuth = {
    enabled: !!(SUPA_URL && ANON_KEY),
    session: null
  });

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return (s && s.access_token && s.user && s.user.id) ? s : null;
    } catch (e) { return null; }
  }

  function saveSession(s) {
    auth.session = s || null;
    try {
      if (s) localStorage.setItem(STORE_KEY, JSON.stringify(s));
      else localStorage.removeItem(STORE_KEY);
    } catch (e) { /* private mode */ }
  }

  function normalizeSession(data) {
    if (!data || !data.access_token || !data.user) return null;
    const expiresIn = Number(data.expires_in) || 3600;
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token || '',
      expires_at: Number(data.expires_at) || (Math.floor(Date.now() / 1000) + expiresIn),
      user: data.user
    };
  }

  async function req(method, path, body, bearer) {
    const headers = { apikey: ANON_KEY, Accept: 'application/json' };
    if (bearer) headers.Authorization = 'Bearer ' + bearer;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(SUPA_URL + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const err = new Error((data && (data.msg || data.error_description || data.message)) || ('Auth error ' + res.status));
      err.code = (data && (data.error_code || data.error)) || ('http_' + res.status);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  auth.session = auth.enabled ? loadSession() : null;

  let refreshPromise = null;
  auth.refresh = async function () {
    if (!auth.enabled) return null;
    const cur = auth.session || loadSession();
    if (!cur || !cur.refresh_token) { saveSession(null); return null; }
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        const data = await req('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: cur.refresh_token });
        const next = normalizeSession(data);
        saveSession(next);
        return next;
      } catch (err) {
        if (err.status === 400 || err.status === 401) saveSession(null);
        return null;
      } finally { refreshPromise = null; }
    })();
    return refreshPromise;
  };

  auth.getAccessToken = async function () {
    if (!auth.enabled) return null;
    let s = auth.session || loadSession();
    if (!s) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (s.expires_at && s.expires_at - nowSec < 90) {
      s = await auth.refresh();
    }
    return s ? s.access_token : null;
  };

  auth.signInAnonymously = async function (meta) {
    if (!auth.enabled) return null;
    const data = await req('POST', '/auth/v1/signup', { data: meta || {} });
    const s = normalizeSession(data);
    saveSession(s);
    return s;
  };

  auth.signUpEmail = async function (email, password, meta) {
    if (!auth.enabled) return null;
    const data = await req('POST', '/auth/v1/signup', { email, password, data: meta || {} });
    const s = normalizeSession(data);
    if (s) saveSession(s);
    return data;
  };

  auth.upgradeGuestToEmail = async function (email, password) {
    if (!auth.enabled) return null;
    const token = await auth.getAccessToken();
    if (!token) return auth.signUpEmail(email, password);
    const data = await req('PUT', '/auth/v1/user', { email, password }, token);
    if (auth.session) {
      auth.session.user = data.user || data;
      saveSession(auth.session);
    }
    return data;
  };

  auth.signInEmail = async function (email, password) {
    if (!auth.enabled) return null;
    const data = await req('POST', '/auth/v1/token?grant_type=password', { email, password });
    const s = normalizeSession(data);
    saveSession(s);
    return s;
  };

  auth.signOut = async function () {
    if (!auth.enabled) return;
    const token = auth.session && auth.session.access_token;
    saveSession(null);
    if (token) {
      try { await req('POST', '/auth/v1/logout', {}, token); } catch (e) {}
    }
  };
})();

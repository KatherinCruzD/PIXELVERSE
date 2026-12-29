'use strict';
/* /api/auth routes: guest-first session, register (with guest upgrade), login, logout, me. */
const express = require('express');
const { AuthError } = require('../services/auth');
const { setSessionCookie, clearSessionCookie, requireUser } = require('../middleware/auth');

function authRoutes(auth, config) {
  const r = express.Router();

  const fail = (res, err) => {
    if (err instanceof AuthError) return res.status(err.status).json({ error: err.code, message: err.message });
    throw err;
  };

  const legacyDisabled = (req, res, next) => {
    if (!config.allowLegacyCookieAuth) {
      return res.status(410).json({
        error: 'legacy_auth_disabled',
        message: 'La autenticación legada está deshabilitada; usa Supabase Auth'
      });
    }
    return next();
  };

  r.get('/me', (req, res) => {
    res.json({ user: req.user || null });
  });

  r.post('/guest', legacyDisabled, async (req, res, next) => {
    try {
      if (req.user) return res.json({ user: req.user, created: false });
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const out = await auth.createGuest({ name: body.name, avatar: body.avatar });
      setSessionCookie(res, config, out.token, out.expiresAt);
      res.status(201).json({ user: out.user, created: true });
    } catch (err) { if (err instanceof AuthError) return fail(res, err); next(err); }
  });

  r.post('/register', legacyDisabled, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const out = await auth.register(body, req.user);
      if (out.token) {
        const session = await auth.createSession(out.user.id);
        setSessionCookie(res, config, session.token, session.expiresAt);
      }
      res.status(out.upgraded ? 200 : 201).json({ user: out.user, upgraded: !!out.upgraded });
    } catch (err) { if (err instanceof AuthError) return fail(res, err); next(err); }
  });

  r.post('/login', legacyDisabled, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const out = await auth.login(body);
      if (req.sessionToken) await auth.deleteSession(req.sessionToken).catch(() => {});
      setSessionCookie(res, config, out.token, out.expiresAt);
      res.json({ user: out.user });
    } catch (err) { if (err instanceof AuthError) return fail(res, err); next(err); }
  });

  r.post('/logout', async (req, res, next) => {
    try {
      if (req.sessionToken) await auth.deleteSession(req.sessionToken);
      clearSessionCookie(res, config);
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  return r;
}

function profileRoutes(auth, economy, hooks = {}) {
  const r = express.Router();
  r.get('/', requireUser, (req, res) => res.json({ user: req.user }));
  r.patch('/', requireUser, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const user = (req.authType === 'supabase' && economy && economy.isSupabasePg)
        ? await economy.updateEquippedProfile(req.user.id, { name: body.name, avatar: body.avatar, equipped: body.equipped })
        : await auth.updateProfile(req.user.id, { name: body.name, avatar: body.avatar });
      if (req.authClaims && req.authClaims.email && !user.email) user.email = req.authClaims.email;
      if (hooks && typeof hooks.onProfileUpdated === 'function') hooks.onProfileUpdated(user);
      res.json({ user });
    } catch (err) {
      if (err instanceof AuthError || err.name === 'EconomyError') return res.status(err.status || 400).json({ error: err.code, message: err.message });
      next(err);
    }
  });
  r.get('/favorites', requireUser, async (req, res, next) => {
    try {
      if (!economy || typeof economy.getFavorites !== 'function') return res.json({ favorites: [] });
      res.json(await economy.getFavorites(req.user.id));
    } catch (err) {
      if (err && err.name === 'EconomyError') return res.status(err.status || 400).json({ error: err.code, message: err.message });
      next(err);
    }
  });
  r.put('/favorites/:gameId', requireUser, async (req, res, next) => {
    try {
      if (!economy || typeof economy.setFavorite !== 'function') return res.json({ ok: true, gameId: req.params.gameId, active: true });
      res.json(await economy.setFavorite(req.user.id, req.params.gameId, true));
    } catch (err) {
      if (err && err.name === 'EconomyError') return res.status(err.status || 400).json({ error: err.code, message: err.message });
      next(err);
    }
  });
  r.delete('/favorites/:gameId', requireUser, async (req, res, next) => {
    try {
      if (!economy || typeof economy.setFavorite !== 'function') return res.json({ ok: true, gameId: req.params.gameId, active: false });
      res.json(await economy.setFavorite(req.user.id, req.params.gameId, false));
    } catch (err) {
      if (err && err.name === 'EconomyError') return res.status(err.status || 400).json({ error: err.code, message: err.message });
      next(err);
    }
  });
  return r;
}

module.exports = { authRoutes, profileRoutes };

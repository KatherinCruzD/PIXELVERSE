'use strict';
/* /api/economy, /api/inventory, /api/matches & /api/rankings routes. */
const express = require('express');
const { requireUser } = require('../middleware/auth');
const { EconomyError } = require('../services/economy');

function handleErr(res, err, next) {
  if (err instanceof EconomyError) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  return next(err);
}

function economyRoutes(economy) {
  const r = express.Router();

  r.get('/catalog', requireUser, async (req, res, next) => {
    try { res.json(await economy.getCatalog()); }
    catch (err) { handleErr(res, err, next); }
  });

  r.get('/progress', requireUser, async (req, res, next) => {
    try { res.json(await economy.getProgressBoard(req.user.id)); }
    catch (err) { handleErr(res, err, next); }
  });

  r.get('/history', requireUser, async (req, res, next) => {
    try { res.json(await economy.getMatchHistory(req.user.id)); }
    catch (err) { handleErr(res, err, next); }
  });

  r.get('/stats', requireUser, async (req, res, next) => {
    try { res.json(await economy.getPlayerStats(req.user.id)); }
    catch (err) { handleErr(res, err, next); }
  });

  r.get('/wallet', requireUser, async (req, res, next) => {
    try { res.json(await economy.getWallet(req.user.id)); }
    catch (err) { handleErr(res, err, next); }
  });

  r.get('/inventory', requireUser, async (req, res, next) => {
    try { res.json(await economy.getInventory(req.user.id)); }
    catch (err) { handleErr(res, err, next); }
  });

  r.post('/purchase', requireUser, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const out = await economy.purchaseItem(req.user.id, body.itemId, body.idempotencyKey || req.headers['idempotency-key']);
      res.json(out);
    } catch (err) { handleErr(res, err, next); }
  });

  r.get('/leaderboard', async (req, res, next) => {
    try { res.json(await economy.getRankings('global')); }
    catch (err) { handleErr(res, err, next); }
  });

  r.get('/leaderboard/:gameId', async (req, res, next) => {
    try { res.json(await economy.getRankings(req.params.gameId)); }
    catch (err) { handleErr(res, err, next); }
  });

  return r;
}

function matchRoutes(economy) {
  const r = express.Router();

  r.post('/start', requireUser, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      res.status(201).json(await economy.startSoloMatch(req.user.id, body.gameId));
    } catch (err) { handleErr(res, err, next); }
  });

  r.post('/finish', requireUser, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      res.json(await economy.finishSoloMatch(req.user.id, body));
    } catch (err) { handleErr(res, err, next); }
  });

  return r;
}

function rankingRoutes(economy) {
  const r = express.Router();
  r.get('/:gameId', async (req, res, next) => {
    try { res.json(await economy.getRankings(req.params.gameId)); }
    catch (err) { handleErr(res, err, next); }
  });
  return r;
}

module.exports = { economyRoutes, matchRoutes, rankingRoutes };

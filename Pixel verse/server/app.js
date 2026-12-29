'use strict';
/* PIXELVERSE HTTP + realtime server assembly.
   Serves the existing static SPA and mounts the JSON API (/api/*),
   invite landing pages (/r/:code) and Socket.IO on the same HTTP server. */
const http = require('http');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { buildConfig } = require('./config');
const { createDb, migrate } = require('./db');
const { createAuthService } = require('./services/auth');
const { createSupabaseJwtVerifier } = require('./services/supabaseJwt');
const { createEconomyService } = require('./services/economy');
const { attachUser } = require('./middleware/auth');
const { authRoutes, profileRoutes } = require('./routes/auth');
const { economyRoutes, matchRoutes, rankingRoutes } = require('./routes/economy');
const { inviteRoutes } = require('./routes/invite');
const { RoomManager } = require('./realtime/roomManager');
const { attachRealtime } = require('./realtime/io');
const { GameHub } = require('./games/hub');
const games = require('./games');
const pkg = require('../package.json');

const STATIC_ROOTS = ['/css/', '/js/', '/assets/'];
const STATIC_FILES = new Set(['/index.html', '/favicon.ico', '/manifest.webmanifest', '/robots.txt']);

/* Returns the decoded public path when the request targets an allowlisted static
   asset (or '/'), otherwise null (falls through to the 404 handler). */
function publicStaticPath(reqPath) {
  if (reqPath === '/') return '/index.html';
  let p;
  try { p = decodeURIComponent(reqPath); } catch (e) { return null; }
  if (p.includes('\0') || p.includes('\\') || p.includes('..')) return null;
  if (STATIC_FILES.has(p) || STATIC_ROOTS.some(prefix => p.startsWith(prefix))) return p;
  return null;
}

/* Exported for unit tests. */
function staticGuard(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  return publicStaticPath(req.path);
}

function tooManyRequests(req, res) {
  res.status(429).json({ error: 'rate_limited', message: 'Demasiadas peticiones; inténtalo en un minuto' });
}

async function createPixelverseServer(overrides = {}) {
  const config = buildConfig(overrides);
  const logger = overrides.logger || console;

  const db = await createDb(config);
  const useSupabaseSchema = db.driver === 'postgres' && !!config.supabaseUrl;
  if (!useSupabaseSchema) {
    await migrate(db);
  } else {
    try {
      const check = await db.query(
        `SELECT
           to_regclass('public.profiles') IS NOT NULL AS has_profiles,
           EXISTS (
             SELECT 1 FROM pg_catalog.pg_proc p
             JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'pv_grant_reward'
           ) AS has_grant_reward,
           EXISTS (
             SELECT 1 FROM pg_catalog.pg_proc p
             JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'pv_purchase_item'
           ) AS has_purchase_item`
      );
      const row = check.rows[0] || {};
      if (!row.has_profiles || !row.has_grant_reward || !row.has_purchase_item) {
        logger.warn('[db] Supabase schema incomplete: run server/db/supabase_schema.sql in Supabase SQL Editor');
      }
    } catch (err) {
      logger.warn('[db] Could not verify Supabase schema:', err && err.message ? err.message : err);
    }
  }
  const auth = createAuthService(db, config);
  const jwtVerifier = overrides.jwtVerifier || createSupabaseJwtVerifier(config);
  const economy = createEconomyService(db, config, logger);
  const roomManager = new RoomManager({
    graceMs: config.roomGraceMs,
    roomTtlMs: config.roomTtlMs,
    cleanupIntervalMs: config.cleanupIntervalMs,
    maxPlayersHard: config.maxPlayersHard
  });

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  const gameHub = new GameHub({
    roomManager,
    games,
    logger,
    tickIntervalMs: config.gameTickMs
  });
  const pendingTasks = new Set();
  const trackTask = p => {
    const wrapped = Promise.resolve(p).catch(err => {
      logger.error('[server] background task failed:', err && err.message ? err.message : err);
    });
    pendingTasks.add(wrapped);
    wrapped.finally(() => pendingTasks.delete(wrapped));
    return wrapped;
  };
  gameHub.on('match:ended', ev => { trackTask(economy.recordOnlineMatchEnded(ev)); });

  const httpServer = http.createServer(app);
  const realtime = attachRealtime({ httpServer, auth, config, roomManager, gameHub, jwtVerifier, economy, logger });

  const connectSrc = ["'self'", 'ws:', 'wss:'];
  const imgSrc = ["'self'", 'data:', 'blob:'];
  if (config.supabaseUrl) {
    connectSrc.push(config.supabaseUrl);
    imgSrc.push(config.supabaseUrl);
    if (config.supabaseUrl.startsWith('https://')) {
      connectSrc.push('wss://' + config.supabaseUrl.slice('https://'.length));
    }
  }
  const cspDirectives = {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
    imgSrc,
    connectSrc,
    mediaSrc: ["'self'", 'data:', 'blob:'],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
    upgradeInsecureRequests: null
  };

  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: cspDirectives },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
  }));

  if (config.clientOrigins && config.clientOrigins.length) {
    app.use(cors({
      origin: config.clientOrigins,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key']
    }));
  }

  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      name: 'pixelverse',
      version: pkg.version,
      db: db.driver,
      rooms: roomManager.getRoomCount(),
      time: new Date().toISOString()
    });
  });

  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: tooManyRequests
  });
  const strictLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 15,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: tooManyRequests
  });
  const profileLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: tooManyRequests
  });

  app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', attachUser(auth, config, jwtVerifier, economy));

  app.use('/api/auth/register', strictLimiter);
  app.use('/api/auth/login', strictLimiter);
  app.use('/api/auth', authLimiter, authRoutes(auth, config));
  app.use('/api/profile', profileLimiter, profileRoutes(auth, economy, {
    onProfileUpdated: user => {
      if (realtime && typeof realtime.syncUserProfile === 'function') realtime.syncUserProfile(user);
    }
  }));
  app.use('/api/economy', profileLimiter, economyRoutes(economy));
  app.use('/api/matches', profileLimiter, matchRoutes(economy));
  app.use('/api/rankings', profileLimiter, rankingRoutes(economy));

  app.use('/api', (req, res) => res.status(404).json({ error: 'not_found', message: 'Ruta no encontrada' }));

  app.use('/r', inviteRoutes(roomManager, config));

  /* Static SPA: only the allowlisted public files are exposed (never /server, /docs, .env…). */
  const staticOptions = {
    index: 'index.html',
    etag: false,
    lastModified: false,
    dotfiles: 'ignore',
    fallthrough: true,
    setHeaders(res) { res.setHeader('Cache-Control', 'no-cache'); }
  };
  const staticMw = express.static(config.root, staticOptions);
  app.use((req, res, next) => {
    if (!staticGuard(req)) return next();
    return staticMw(req, res, next);
  });

  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(404).json({ error: 'not_found' });
    res.status(404).type('text').send('No encontrado');
  });

  /* Error handler: malformed JSON, oversized payloads, unexpected errors. */
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return res.end();
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'payload_too_large', message: 'El cuerpo de la petición es demasiado grande' });
    }
    if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
      return res.status(400).json({ error: 'invalid_json', message: 'JSON inválido' });
    }
    logger.error('[server] unhandled error:', err && err.stack ? err.stack : err);
    if (req.path.startsWith('/api')) return res.status(500).json({ error: 'internal_error', message: 'Error interno del servidor' });
    res.status(500).type('text').send('Error interno del servidor');
  });

  function listen(port) {
    const p = port === undefined ? config.port : port;
    return new Promise((resolve, reject) => {
      const onError = err => { httpServer.removeListener('listening', onListening); reject(err); };
      const onListening = () => {
        httpServer.removeListener('error', onError);
        const addr = httpServer.address();
        resolve({ port: addr && typeof addr === 'object' ? addr.port : p, host: config.host });
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(p, config.host);
    });
  }

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    try { await realtime.close(); } catch (e) { /* already closed */ }
    gameHub.dispose();
    if (httpServer.listening) await new Promise(resolve => httpServer.close(() => resolve()));
    roomManager.dispose();
    if (pendingTasks.size) {
      await Promise.race([
        Promise.allSettled([...pendingTasks]),
        new Promise(resolve => setTimeout(resolve, 5000))
      ]);
    }
    try { await db.close(); } catch (e) { /* already closed */ }
  }

  return { app, httpServer, io: realtime.io, db, auth, economy, jwtVerifier, roomManager, gameHub, config, listen, close };
}

module.exports = { createPixelverseServer, staticGuard };

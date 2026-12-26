'use strict';
/* PIXELVERSE server configuration (env + optional overrides for tests). */
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

try {
  require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
} catch (e) { /* dotenv is optional at runtime */ }

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function buildConfig(overrides = {}) {
  const env = process.env;
  const merged = { ...overrides };
  const pick = (key, envKey, fallback) => {
    if (merged[key] !== undefined) return merged[key];
    return env[envKey] !== undefined && env[envKey] !== '' ? env[envKey] : fallback;
  };

  const nodeEnv = pick('nodeEnv', 'NODE_ENV', 'development');
  const clientOriginsRaw = pick('clientOrigins', 'CLIENT_ORIGIN', '');
  const clientOrigins = Array.isArray(clientOriginsRaw)
    ? clientOriginsRaw
    : String(clientOriginsRaw).split(',').map(s => s.trim()).filter(Boolean);

  return {
    root: ROOT,
    nodeEnv,
    port: Number(pick('port', 'PORT', 3000)),
    host: pick('host', 'HOST', '0.0.0.0'),
    databaseUrl: pick('databaseUrl', 'DATABASE_URL', ''),
    pgliteDir: pick('pgliteDir', 'PGLITE_DIR', path.join(ROOT, '.data', 'pglite')),
    cookieName: pick('cookieName', 'COOKIE_NAME', 'pv_sid'),
    cookieSecure: merged.cookieSecure !== undefined ? !!merged.cookieSecure : (env.COOKIE_SECURE === '1' || nodeEnv === 'production'),
    trustProxy: merged.trustProxy !== undefined ? !!merged.trustProxy : env.TRUST_PROXY === '1',
    sessionTtlMs: num(pick('sessionTtlMs', 'SESSION_TTL_MS', 30 * 24 * 60 * 60 * 1000), 30 * 24 * 60 * 60 * 1000),
    guestSessionMax: num(pick('guestSessionMax', 'GUEST_MAX', 60), 60),
    clientOrigins,
    roomGraceMs: num(pick('roomGraceMs', 'ROOM_GRACE_MS', 45000), 45000),
    roomTtlMs: num(pick('roomTtlMs', 'ROOM_TTL_MS', 30 * 60 * 1000), 30 * 60 * 1000),
    cleanupIntervalMs: num(pick('cleanupIntervalMs', 'ROOM_CLEANUP_MS', 30000), 30000),
    maxPlayersHard: 12,
    gameTickMs: num(pick('gameTickMs', 'GAME_TICK_MS', 100), 100)
  };
}

module.exports = { ROOT, buildConfig };

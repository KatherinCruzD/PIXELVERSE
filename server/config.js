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

  const supabaseUrl = String(pick('supabaseUrl', 'SUPABASE_URL', '')).replace(/\/+$/, '');
  const allowLegacyCookieAuth = merged.allowLegacyCookieAuth !== undefined
    ? !!merged.allowLegacyCookieAuth
    : (env.ALLOW_LEGACY_COOKIE_AUTH !== undefined ? env.ALLOW_LEGACY_COOKIE_AUTH !== '0' : !supabaseUrl);

  return {
    root: ROOT,
    nodeEnv,
    port: Number(pick('port', 'PORT', 3000)),
    host: pick('host', 'HOST', '0.0.0.0'),
    databaseUrl: pick('databaseUrl', 'DATABASE_URL', ''),
    dbSslCa: pick('dbSslCa', 'DATABASE_SSL_CA', ''),
    dbSslRootCert: pick('dbSslRootCert', 'PGSSLROOTCERT', ''),
    dbSslRejectUnauthorized: merged.dbSslRejectUnauthorized !== undefined
      ? !!merged.dbSslRejectUnauthorized
      : (env.DATABASE_SSL_REJECT_UNAUTHORIZED !== undefined
        ? env.DATABASE_SSL_REJECT_UNAUTHORIZED !== '0'
        : nodeEnv === 'production'),
    pgliteDir: pick('pgliteDir', 'PGLITE_DIR', path.join(ROOT, '.data', 'pglite')),
    supabaseUrl,
    supabaseJwksUrl: pick('supabaseJwksUrl', 'SUPABASE_JWKS_URL', supabaseUrl ? supabaseUrl + '/auth/v1/.well-known/jwks.json' : ''),
    supabaseJwtAud: pick('supabaseJwtAud', 'SUPABASE_JWT_AUD', 'authenticated'),
    allowLegacyCookieAuth,
    cookieName: pick('cookieName', 'COOKIE_NAME', 'pv_sid'),
    cookieSecure: merged.cookieSecure !== undefined ? !!merged.cookieSecure : (env.COOKIE_SECURE === '1' || nodeEnv === 'production'),
    trustProxy: merged.trustProxy !== undefined ? !!merged.trustProxy : env.TRUST_PROXY === '1',
    sessionTtlMs: num(pick('sessionTtlMs', 'SESSION_TTL_MS', 30 * 24 * 60 * 60 * 1000), 30 * 24 * 60 * 60 * 1000),
    guestSessionMax: num(pick('guestSessionMax', 'GUEST_MAX', 60), 60),
    clientOrigins,
    frontendUrl: String(pick('frontendUrl', 'FRONTEND_URL', clientOrigins[0] || '')).replace(/\/+$/, ''),
    roomGraceMs: num(pick('roomGraceMs', 'ROOM_GRACE_MS', 45000), 45000),
    roomTtlMs: num(pick('roomTtlMs', 'ROOM_TTL_MS', 30 * 60 * 1000), 30 * 60 * 1000),
    cleanupIntervalMs: num(pick('cleanupIntervalMs', 'ROOM_CLEANUP_MS', 30000), 30000),
    authExpirySweepMs: num(pick('authExpirySweepMs', 'AUTH_EXPIRY_SWEEP_MS', 15000), 15000),
    maxPlayersHard: 12,
    gameTickMs: num(pick('gameTickMs', 'GAME_TICK_MS', 100), 100)
  };
}

module.exports = { ROOT, buildConfig };

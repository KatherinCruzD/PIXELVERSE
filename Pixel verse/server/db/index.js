'use strict';
/* PIXELVERSE database layer.
   - If DATABASE_URL is set: PostgreSQL through `pg` (Pool, max 5).
   - Otherwise: local PGlite (Postgres in WASM) stored in .data/pglite (or memory:// for tests).
   Both drivers expose the same tiny interface: query(sql, params), exec(sql), close(). */

const fs = require('fs');
const path = require('path');

function stripConflictingSslParams(rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.searchParams.delete('sslmode');
    u.searchParams.delete('uselibpqcompat');
    return u.toString();
  } catch (e) {
    return rawUrl;
  }
}

function buildPgPoolOptions(config) {
  const rawUrl = String((config && config.databaseUrl) || '');
  const needsSsl = /sslmode=(?:require|verify-ca|verify-full)/i.test(rawUrl)
    || /pooler\.supabase\.com/i.test(rawUrl)
    || /\.supabase\.(?:co|com)/i.test(rawUrl);

  const opts = {
    connectionString: needsSsl ? stripConflictingSslParams(rawUrl) : rawUrl,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  };

  if (needsSsl) {
    const ssl = { rejectUnauthorized: config.dbSslRejectUnauthorized !== false };
    if (config.dbSslCa) {
      ssl.ca = String(config.dbSslCa).replace(/\\n/g, '\n');
    } else if (config.dbSslRootCert) {
      ssl.ca = fs.readFileSync(config.dbSslRootCert, 'utf8');
    }
    opts.ssl = ssl;
  }

  return opts;
}

async function createDb(config) {
  if (config.databaseUrl) {
    const { Pool } = require('pg');
    const pool = new Pool(buildPgPoolOptions(config));
    await pool.query('SELECT 1');
    return {
      driver: 'postgres',
      query: (sql, params) => pool.query(sql, params || []),
      exec: sql => pool.query(sql),
      async withTransaction(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const tx = {
            query: (sql, params) => client.query(sql, params || []),
            exec: sql => client.query(sql)
          };
          const out = await fn(tx);
          await client.query('COMMIT');
          return out;
        } catch (err) {
          try { await client.query('ROLLBACK'); } catch (e) { /* ignore rollback error */ }
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end()
    };
  }

  const { PGlite } = require('@electric-sql/pglite');
  const dataDir = config.pgliteDir || 'memory://';
  if (dataDir !== 'memory://') fs.mkdirSync(dataDir, { recursive: true });
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  return {
    driver: 'pglite',
    query: (sql, params) => pg.query(sql, params || []),
    exec: sql => pg.exec(sql),
    async withTransaction(fn) {
      return pg.transaction(tx => fn({
        query: (sql, params) => tx.query(sql, params || []),
        exec: sql => tx.exec(sql)
      }));
    },
    close: () => pg.close()
  };
}

async function migrate(db) {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await db.exec(sql);
}

module.exports = { createDb, migrate, buildPgPoolOptions };

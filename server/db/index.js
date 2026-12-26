'use strict';
/* PIXELVERSE database layer.
   - If DATABASE_URL is set: PostgreSQL through `pg` (Pool, max 5).
   - Otherwise: local PGlite (Postgres in WASM) stored in .data/pglite (or memory:// for tests).
   Both drivers expose the same tiny interface: query(sql, params), exec(sql), close(). */

const fs = require('fs');
const path = require('path');

async function createDb(config) {
  if (config.databaseUrl) {
    const { Pool } = require('pg');
    const needsSsl = /sslmode=require/i.test(config.databaseUrl) || /pooler\.supabase\.com/i.test(config.databaseUrl);
    const pool = new Pool({
      connectionString: config.databaseUrl,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined
    });
    await pool.query('SELECT 1');
    return {
      driver: 'postgres',
      query: (sql, params) => pool.query(sql, params || []),
      exec: sql => pool.query(sql),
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
    close: () => pg.close()
  };
}

async function migrate(db) {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await db.exec(sql);
}

module.exports = { createDb, migrate };

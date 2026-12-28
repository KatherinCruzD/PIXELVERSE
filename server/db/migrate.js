'use strict';
/* Idempotent migration entry point: `npm run migrate` (or `node server/db/migrate.js`).
   - Supabase PostgreSQL (`DATABASE_URL` + `SUPABASE_URL`): applies `supabase_schema.sql`.
   - Local PGlite / legacy mode: applies legacy `schema.sql`. */

const fs = require('fs');
const path = require('path');
const { buildConfig } = require('../config');
const { createDb, migrate } = require('./index');

async function run() {
  const config = buildConfig();
  const db = await createDb(config);
  try {
    const useSupabaseSchema = db.driver === 'postgres' && !!config.supabaseUrl;
    if (useSupabaseSchema) {
      const sql = fs.readFileSync(path.join(__dirname, 'supabase_schema.sql'), 'utf8');
      await db.exec(sql);
      await db.exec(fs.readFileSync(path.join(__dirname, 'wardrobe_seed.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(__dirname, 'events_seed.sql'), 'utf8'));
      console.log('[pixelverse] supabase_schema.sql aplicado correctamente (postgres)');
    } else {
      await migrate(db);
      console.log('[pixelverse] migración legada aplicada correctamente (' + db.driver + ')');
    }
  } finally {
    await db.close();
  }
}

if (require.main === module) {
  run().catch(err => { console.error('[pixelverse] error en migración:', err && err.message ? err.message : err); process.exit(1); });
}

module.exports = { run };

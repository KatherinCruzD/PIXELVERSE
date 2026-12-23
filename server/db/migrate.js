'use strict';
/* Idempotent migration entry point: `npm run migrate` (or `node server/db/migrate.js`). */

const { buildConfig } = require('../config');
const { createDb, migrate } = require('./index');

async function run() {
  const config = buildConfig();
  const db = await createDb(config);
  try {
    await migrate(db);
    console.log('[pixelverse] migración aplicada correctamente (' + db.driver + ')');
  } finally {
    await db.close();
  }
}

if (require.main === module) {
  run().catch(err => { console.error('[pixelverse] error en migración:', err); process.exit(1); });
}

module.exports = { run };

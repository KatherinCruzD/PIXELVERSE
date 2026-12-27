'use strict';
/* Read-only Supabase verification script (never prints secrets or DATABASE_URL).
   Run after filling .env with real SUPABASE_URL & DATABASE_URL:
     node server/db/verifySupabase.js */

const { buildConfig } = require('../config');
const { createDb } = require('./index');

async function main() {
  const config = buildConfig();
  if (!config.databaseUrl) throw new Error('Falta DATABASE_URL en .env');
  if (!config.supabaseUrl) throw new Error('Falta SUPABASE_URL en .env');

  const db = await createDb(config);
  try {
    if (db.driver !== 'postgres') throw new Error('DATABASE_URL no conectó a PostgreSQL');
    await db.query('SELECT 1');

    const rls = await db.query(`
      SELECT c.relname, c.relrowsecurity
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `);
    const missingRls = rls.rows.filter(r => !r.relrowsecurity).map(r => r.relname);

    const view = await db.query(`
      SELECT c.reloptions
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'public_profiles'
    `);
    const viewOpts = (view.rows[0] && view.rows[0].reloptions) || [];

    const funcs = await db.query(`
      SELECT p.proname, p.prosecdef, p.proconfig
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN ('handle_new_auth_user','handle_auth_user_updated','pv_grant_reward','pv_purchase_item')
      ORDER BY p.proname
    `);

    const games = await db.query('SELECT COUNT(*)::int AS c FROM public.games');

    let jwksInfo = { ok: false, status: 0, algs: [] };
    try {
      const res = await fetch(config.supabaseJwksUrl, { signal: AbortSignal.timeout(10000) });
      jwksInfo.status = res.status;
      if (res.ok) {
        const data = await res.json();
        jwksInfo.ok = Array.isArray(data.keys) && data.keys.length > 0;
        jwksInfo.algs = Array.isArray(data.keys) ? data.keys.map(k => k.alg || k.kty || '?') : [];
      }
    } catch (err) {
      jwksInfo.error = err && err.message ? err.message : String(err);
    }

    console.log(JSON.stringify({
      ok: missingRls.length === 0 && viewOpts.includes('security_invoker=true') && funcs.rows.length === 4 && games.rows[0].c === 19,
      driver: db.driver,
      tables: rls.rows.length,
      missingRls,
      publicProfilesSecurityInvoker: viewOpts.includes('security_invoker=true'),
      securityDefinerFunctions: funcs.rows.map(f => ({
        name: f.proname,
        securityDefiner: f.prosecdef,
        emptySearchPath: (f.proconfig || []).includes('search_path=""')
      })),
      gamesSeeded: games.rows[0].c,
      jwks: jwksInfo
    }, null, 2));
  } finally {
    await db.close();
  }
}

main().catch(err => {
  console.error('[verifySupabase] error:', err && err.message ? err.message : err);
  process.exit(1);
});

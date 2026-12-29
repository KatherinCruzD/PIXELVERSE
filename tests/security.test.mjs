import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { generateKeyPair, exportJWK, SignJWT, createLocalJWKSet } from 'jose';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const { createSupabaseJwtVerifier } = require('../server/services/supabaseJwt');
const { createEconomyService } = require('../server/services/economy');
const { buildPgPoolOptions } = require('../server/db');
const { createPixelverseServer } = require('../server/app');

const SUPABASE_SCHEMA_SQL = fs.readFileSync(
  path.join(ROOT, 'server/db/supabase_schema.sql'),
  'utf8'
);

async function createSupabaseTestDb() {
  const pg = new PGlite('memory://');
  await pg.waitReady;

  // Minimal Supabase stubs so the real supabase_schema.sql executes end-to-end in Postgres
  await pg.exec(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $$;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY,
      email TEXT,
      is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
      raw_user_meta_data JSONB NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID
    LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
  `);

  // Simulate Supabase default table-level grants before schema revokes
  await pg.exec(SUPABASE_SCHEMA_SQL);
  // Idempotency check: running the schema twice must succeed
  await pg.exec(SUPABASE_SCHEMA_SQL);

  const db = {
    driver: 'postgres',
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
  return { pg, db };
}

test('buildPgPoolOptions strips conflicting sslmode and enforces TLS verification in prod', () => {
  const opts = buildPgPoolOptions({
    databaseUrl: 'postgresql://postgres.ref:pw@aws-0-us-west-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true',
    dbSslRejectUnauthorized: true,
    dbSslCa: '-----BEGIN CERTIFICATE-----\\nTEST\\n-----END CERTIFICATE-----'
  });
  assert.ok(!opts.connectionString.includes('sslmode='));
  assert.ok(opts.connectionString.includes('pgbouncer=true'));
  assert.equal(opts.max, 5);
  assert.equal(opts.ssl.rejectUnauthorized, true);
  assert.ok(opts.ssl.ca.includes('\nTEST\n'));
});

test('supabase_schema.sql: RLS, public_profiles security_invoker, privileges and SECURITY DEFINER search_path', async () => {
  const { pg, db } = await createSupabaseTestDb();
  try {
    // All 16 public tables must have RLS enabled
    const rls = await pg.query(`
      SELECT c.relname, c.relrowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `);
    assert.ok(rls.rows.length >= 16, `expected >= 16 tables, got ${rls.rows.length}`);
    for (const row of rls.rows) {
      assert.equal(row.relrowsecurity, true, `RLS disabled on public.${row.relname}`);
    }

    // public_profiles view must have security_invoker=true and no anon/authenticated privileges
    const viewInfo = await pg.query(`
      SELECT c.reloptions,
             has_table_privilege('anon', 'public.public_profiles', 'SELECT') AS anon_sel,
             has_table_privilege('authenticated', 'public.public_profiles', 'SELECT') AS auth_sel
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'public_profiles'
    `);
    assert.equal(viewInfo.rows.length, 1);
    assert.ok((viewInfo.rows[0].reloptions || []).includes('security_invoker=true'));
    assert.equal(viewInfo.rows[0].anon_sel, false);
    assert.equal(viewInfo.rows[0].auth_sel, false);

    // No direct client writes on profiles / economy / ledger tables
    for (const tbl of ['profiles', 'wallet_transactions', 'xp_events', 'user_inventory', 'matches', 'match_players', 'personal_bests', 'room_invites']) {
      for (const role of ['anon', 'authenticated']) {
        for (const priv of ['INSERT', 'UPDATE', 'DELETE']) {
          const p = await pg.query(`SELECT has_table_privilege($1, $2, $3) AS ok`, [role, `public.${tbl}`, priv]);
          assert.equal(p.rows[0].ok, false, `${role} should not have ${priv} on ${tbl}`);
        }
      }
    }

    // SECURITY DEFINER functions must pin search_path="" and revoke EXECUTE from anon/authenticated
    const funcs = await pg.query(`
      SELECT p.proname, p.prosecdef, p.proconfig,
             pg_catalog.oidvectortypes(p.proargtypes) AS args,
             has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN ('handle_new_auth_user','handle_auth_user_updated','pv_grant_reward','pv_purchase_item')
    `);
    assert.equal(funcs.rows.length, 4);
    for (const f of funcs.rows) {
      assert.equal(f.prosecdef, true, `${f.proname} should be SECURITY DEFINER`);
      assert.ok((f.proconfig || []).includes('search_path=""'), `${f.proname} search_path should be empty, got ${JSON.stringify(f.proconfig)}`);
      assert.equal(f.anon_exec, false, `anon should not execute ${f.proname}`);
      assert.equal(f.auth_exec, false, `authenticated should not execute ${f.proname}`);
    }

    // Seeds include all 28 games and 16 achievements
    const gamesCount = await pg.query('SELECT COUNT(*)::int AS c FROM public.games');
    assert.equal(gamesCount.rows[0].c, 28);
    const achCount = await pg.query('SELECT COUNT(*)::int AS c FROM public.achievements');
    assert.equal(achCount.rows[0].c, 16);
  } finally {
    await db.close();
  }
});

test('supabase_schema.sql: triggers, atomic rewards, no double XP, purchase unlock_rule and idempotency', async () => {
  const { pg, db } = await createSupabaseTestDb();
  try {
    const uid = '11111111-1111-4111-8111-111111111111';
    const uid2 = '22222222-2222-4222-8222-222222222222';

    // Insert anonymous user -> trigger creates profile preserving requested username when free
    await pg.query(
      `INSERT INTO auth.users (id, is_anonymous, raw_user_meta_data) VALUES ($1, true, '{"username":"PILOTO"}'::jsonb)`,
      [uid]
    );
    let prof = (await pg.query('SELECT id, username, is_guest, coins, xp, level FROM public.profiles WHERE id = $1', [uid])).rows[0];
    assert.equal(prof.id, uid);
    assert.equal(prof.username, 'PILOTO');
    assert.equal(prof.is_guest, true);
    assert.equal(prof.coins, 150);

    // Upgrade anonymous -> permanent -> UUID preserved and is_guest flips to false
    await pg.query(`UPDATE auth.users SET is_anonymous = false, email = 'piloto@test.dev' WHERE id = $1`, [uid]);
    prof = (await pg.query('SELECT id, is_guest FROM public.profiles WHERE id = $1', [uid])).rows[0];
    assert.equal(prof.id, uid);
    assert.equal(prof.is_guest, false);

    // Negative reward rejected
    await assert.rejects(() => pg.query(
      `SELECT * FROM public.pv_grant_reward($1::uuid, -50, 0, 'bad', 'r0', 'k-neg')`, [uid]
    ));

    // Grant reward once
    const g1 = (await pg.query(
      `SELECT * FROM public.pv_grant_reward($1::uuid, 100, 120, 'test', 'r1', 'k1')`, [uid]
    )).rows[0];
    assert.equal(g1.applied, true);
    assert.equal(g1.new_coins, 250);
    assert.equal(g1.new_xp, 120);

    // Replay same idempotency key -> no coins, no XP
    const g2 = (await pg.query(
      `SELECT * FROM public.pv_grant_reward($1::uuid, 100, 120, 'test', 'r1', 'k1')`, [uid]
    )).rows[0];
    assert.equal(g2.applied, false);
    assert.equal(g2.new_coins, 250);
    assert.equal(g2.new_xp, 120);

    // Partial conflict: xp_events key already exists, wallet key is new -> only coins applied, NO double XP
    const g3 = (await pg.query(
      `SELECT * FROM public.pv_grant_reward($1::uuid, 50, 120, 'test', 'r1', 'k1-newcoin-oldxp')`, [uid]
    )).rows[0];
    assert.equal(g3.applied, true);
    assert.equal(g3.new_coins, 300);
    assert.equal(g3.new_xp, 240);
    await pg.query(`INSERT INTO public.xp_events (user_id, amount, source, ref_id, idempotency_key) VALUES ($1, 99, 'seed', 'r9', 'k-partial:xp')`, [uid]);
    const g4 = (await pg.query(
      `SELECT * FROM public.pv_grant_reward($1::uuid, 10, 99, 'test', 'r9', 'k-partial')`, [uid]
    )).rows[0];
    assert.equal(g4.applied, true);
    assert.equal(g4.new_coins, 310);
    assert.equal(g4.new_xp, 240, 'XP must not be double-awarded when xp_events key already exists');

    // unlock_rule enforced: halo requires level 2
    const locked = (await pg.query(
      `SELECT * FROM public.pv_purchase_item($1::uuid, 'halo', 'p-halo-1')`, [uid]
    )).rows[0];
    assert.equal(locked.ok, false);
    assert.equal(locked.code, 'unlock_requirement_not_met');

    // insufficient_funds leaves no ghost item in user_inventory
    const broke = (await pg.query(
      `SELECT * FROM public.pv_purchase_item($1::uuid, 'visor', 'p-visor-broke')`, [uid]
    )).rows[0];
    assert.equal(broke.ok, true, '310 >= 250 so visor succeeds');
    assert.equal(broke.new_coins, 60);

    // True idempotent retry returns ok=true with same key
    const retry = (await pg.query(
      `SELECT * FROM public.pv_purchase_item($1::uuid, 'visor', 'p-visor-broke')`, [uid]
    )).rows[0];
    assert.equal(retry.ok, true);
    assert.equal(retry.code, 'purchased');
    assert.equal(retry.new_coins, 60);

    // Different key for same owned item returns already_owned
    const dupKey = (await pg.query(
      `SELECT * FROM public.pv_purchase_item($1::uuid, 'visor', 'p-visor-second')`, [uid]
    )).rows[0];
    assert.equal(dupKey.ok, false);
    assert.equal(dupKey.code, 'already_owned');

    // Not enough coins for headphones (60 < 100)
    const noFunds = (await pg.query(
      `SELECT * FROM public.pv_purchase_item($1::uuid, 'headphones', 'p-hp-1')`, [uid]
    )).rows[0];
    assert.equal(noFunds.ok, false);
    assert.equal(noFunds.code, 'insufficient_funds');
    const hpOwned = await pg.query(`SELECT 1 FROM public.user_inventory WHERE user_id = $1 AND item_id = 'headphones'`, [uid]);
    assert.equal(hpOwned.rows.length, 0);

    // Username collision in handle_new_auth_user retries cleanly with a suffix
    await pg.query(`INSERT INTO auth.users (id, is_anonymous, raw_user_meta_data) VALUES ($1, true, '{"username":"PILOTO"}'::jsonb)`, [uid2]);
    const p2 = (await pg.query('SELECT username FROM public.profiles WHERE id = $1', [uid2])).rows[0];
    assert.ok(p2.username);
    assert.notEqual(p2.username, 'PILOTO');
    assert.ok(p2.username.startsWith('PILOTO_'));
  } finally {
    await db.close();
  }
});

test('economy service: cosmetic ownership, solo anti-abuse, online match isolation and personal_bests', async () => {
  const { pg, db } = await createSupabaseTestDb();
  const silentLogger = { log() {}, warn() {}, error() {} };
  const economy = createEconomyService(db, { supabaseUrl: 'https://proj.supabase.co' }, silentLogger);
  try {
    const u1 = 'aaaaaaaa-1111-4111-8111-111111111111';
    const u2 = 'bbbbbbbb-2222-4222-8222-222222222222';
    const missingUser = 'cccccccc-3333-4333-8333-333333333333';

    await pg.query(`INSERT INTO auth.users (id, is_anonymous) VALUES ($1, true), ($2, true)`, [u1, u2]);

    // Reject unknown equipped key and locked unowned cosmetic
    await assert.rejects(
      () => economy.updateEquippedProfile(u1, { equipped: { hacked: '1' } }),
      err => err.code === 'invalid_equipped' && err.status === 400
    );
    await assert.rejects(
      () => economy.updateEquippedProfile(u1, { equipped: { accessory: 'crown' } }),
      err => err.code === 'item_not_owned' && err.status === 403
    );
    await assert.rejects(
      () => economy.updateEquippedProfile(u1, { avatar: 'ghost' }),
      err => err.code === 'item_not_owned' && err.status === 403
    );

    // Default cosmetics are allowed
    const updated = await economy.updateEquippedProfile(u1, { equipped: { accessory: 'headphones', palette: 'coral' } });
    assert.equal(updated.equipped.accessory, 'headphones');
    assert.equal(updated.equipped.palette, 'coral');

    // Username update + duplicate rejection
    const renamed = await economy.updateEquippedProfile(u1, { name: 'NOVA_ONE' });
    assert.equal(renamed.name, 'NOVA_ONE');
    await assert.rejects(
      () => economy.updateEquippedProfile(u2, { name: 'nova_one' }),
      err => err.code === 'username_taken' && err.status === 409
    );

    // Hybrid games (stop, trivia, connect4) allow solo match; multiplayer-only games reject it
    const c4Solo = await economy.startSoloMatch(u1, 'connect4');
    assert.ok(c4Solo.matchId && c4Solo.nonce);
    await economy.finishSoloMatch(u1, { matchId: c4Solo.matchId, nonce: c4Solo.nonce, score: 300, win: true });

    // Solo match rejects multiplayer-only games
    await assert.rejects(
      () => economy.startSoloMatch(u1, 'impostor'),
      err => err.code === 'solo_only_game' && err.status === 400
    );

    // Solo match enforces max 3 open matches
    const m1 = await economy.startSoloMatch(u1, 'nova');
    const m2 = await economy.startSoloMatch(u1, 'memory');
    const m3 = await economy.startSoloMatch(u1, 'runner');
    await assert.rejects(
      () => economy.startSoloMatch(u1, 'blocks'),
      err => err.code === 'too_many_open_matches' && err.status === 429
    );

    // Validation rejects malformed UUID and integer overflow
    await assert.rejects(
      () => economy.finishSoloMatch(u1, { matchId: 'not-a-uuid', nonce: 'abc', score: 100 }),
      err => err.code === 'invalid_match' && err.status === 400
    );
    await assert.rejects(
      () => economy.finishSoloMatch(u1, { matchId: m1.matchId, nonce: m1.nonce, score: 99999999999 }),
      err => err.code === 'invalid_score' && err.status === 400
    );

    // Cannot claim another user's solo match
    await assert.rejects(
      () => economy.finishSoloMatch(u2, { matchId: m1.matchId, nonce: m1.nonce, score: 500 }),
      err => err.code === 'invalid_match' && err.status === 404
    );

    // Too fast -> flagged with 0 reward
    const fast = await economy.finishSoloMatch(u1, { matchId: m1.matchId, nonce: m1.nonce, score: 500, win: true });
    assert.equal(fast.flagged, true);
    assert.equal(fast.xpAwarded, 0);
    assert.equal(fast.coinsAwarded, 0);

    // Backdate m2 started_at so elapsedSec > min_duration_sec -> rewarded once
    await pg.query(`UPDATE public.matches SET started_at = now() - interval '60 seconds' WHERE id = $1`, [m2.matchId]);
    const ok = await economy.finishSoloMatch(u1, { matchId: m2.matchId, nonce: m2.nonce, score: 1200, win: true });
    assert.equal(ok.flagged, false);
    assert.ok(ok.xpAwarded > 0 && ok.coinsAwarded > 0);

    // Replay returns 409 match_already_finished
    await assert.rejects(
      () => economy.finishSoloMatch(u1, { matchId: m2.matchId, nonce: m2.nonce, score: 1200, win: true }),
      err => err.code === 'match_already_finished' && err.status === 409
    );

    // Close m3 cleanly (prevents stale state)
    await economy.finishSoloMatch(u1, { matchId: m3.matchId, nonce: m3.nonce, score: 100 });

    // Online match: missingUser FK failure must NOT block u1/u2 rewards; draw distinct from loss; personal_bests populated
    const onlineMatchId = 'dddddddd-4444-4444-8444-444444444444';
    const ev = {
      code: 'ROOM12',
      matchId: onlineMatchId,
      gameId: 'connect4',
      startedAt: Date.now() - 60000,
      results: [
        { userId: missingUser, score: 500, outcome: 'win' },
        { userId: u1, score: 300, outcome: 'draw' },
        { userId: u2, score: 100, outcome: 'loss' }
      ]
    };
    await economy.recordOnlineMatchEnded(ev);
    // Replay same event must not double-count personal_bests or rewards
    await economy.recordOnlineMatchEnded(ev);

    const pb1 = (await pg.query(`SELECT best_score, plays_count, wins_count FROM public.personal_bests WHERE user_id = $1 AND game_id = 'connect4'`, [u1])).rows[0];
    const pb2 = (await pg.query(`SELECT best_score, plays_count, wins_count FROM public.personal_bests WHERE user_id = $1 AND game_id = 'connect4'`, [u2])).rows[0];
    assert.equal(pb1.best_score, 300);
    assert.equal(pb1.plays_count, 1);
    assert.equal(pb2.best_score, 100);
    assert.equal(pb2.plays_count, 1);

    const tx1 = (await pg.query(`SELECT delta FROM public.wallet_transactions WHERE user_id = $1 AND ref_id = $2`, [u1, onlineMatchId])).rows;
    const tx2 = (await pg.query(`SELECT delta FROM public.wallet_transactions WHERE user_id = $1 AND ref_id = $2`, [u2, onlineMatchId])).rows;
    assert.equal(tx1.length, 1);
    assert.equal(tx2.length, 1);
    assert.equal(tx1[0].delta, 40, 'draw pays 40 coins');
    assert.equal(tx2[0].delta, 25, 'loss pays 25 coins');
  } finally {
    await db.close();
  }
});

test('legacy auth routes disabled (410) when ALLOW_LEGACY_COOKIE_AUTH=0 and Socket.IO enforces JWT expiry', async () => {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const pubJwk = await exportJWK(publicKey);
  pubJwk.kid = 'sec-key-1';
  pubJwk.alg = 'ES256';
  const jwtVerifier = createSupabaseJwtVerifier(
    { supabaseUrl: 'https://proj.supabase.co', supabaseJwtAud: 'authenticated' },
    { jwks: createLocalJWKSet({ keys: [pubJwk] }) }
  );

  // Reject HS256 forged token
  const hsTok = await new SignJWT({ sub: '11111111-2222-3333-4444-555555555555' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('https://proj.supabase.co/auth/v1')
    .setAudience('authenticated')
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode('super-secret-symmetric-key-123456'));
  await assert.rejects(() => jwtVerifier.verify(hsTok));

  const server = await createPixelverseServer({
    databaseUrl: '',
    pgliteDir: 'memory://',
    supabaseUrl: 'https://proj.supabase.co',
    allowLegacyCookieAuth: false,
    authExpirySweepMs: 1000,
    jwtVerifier,
    logger: { log() {}, error() {}, warn() {} }
  });
  const { port } = await server.listen(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    for (const pathName of ['/api/auth/guest', '/api/auth/register', '/api/auth/login']) {
      const r = await fetch(`${base}${pathName}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.equal(r.status, 410, `${pathName} should return 410 when legacy auth disabled`);
      const body = await r.json();
      assert.equal(body.error, 'legacy_auth_disabled');
    }

    const me = await fetch(`${base}/api/auth/me`);
    assert.equal(me.status, 200);

    // Connect with a very short-lived JWT (expires in ~2s)
    const uid = '99999999-8888-4777-8666-555555555555';
    const shortTok = await new SignJWT({ is_anonymous: true })
      .setProtectedHeader({ alg: 'ES256', kid: 'sec-key-1' })
      .setSubject(uid)
      .setIssuer('https://proj.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setExpirationTime(Math.floor(Date.now() / 1000) + 2)
      .sign(privateKey);

    const sock = ioClient(base, { auth: { token: shortTok }, reconnection: false, transports: ['websocket'] });
    await new Promise((resolve, reject) => {
      sock.once('connect', resolve);
      sock.once('connect_error', reject);
    });

    const expiredEv = await new Promise(resolve => {
      const t = setTimeout(() => resolve(null), 5000);
      sock.once('auth:expired', payload => { clearTimeout(t); resolve(payload); });
    });
    assert.ok(expiredEv && expiredEv.code === 'token_expired', 'socket should receive auth:expired after JWT exp');
    sock.close();
  } finally {
    await server.close();
  }
});

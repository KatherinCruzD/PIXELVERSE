import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { PGlite } from '@electric-sql/pglite';
import economyModule from '../server/services/economy.js';

const require = createRequire(import.meta.url);
const catalog = require('../js/wardrobe-catalog.js');
const art = await readFile(new URL('../js/art.js', import.meta.url), 'utf8');

test('Las seis categorías tienen 21 diseños y renderizan diferencias reales', () => {
  const sandbox = { PV_DATA: {}, PV_WARDROBE: catalog };
  sandbox.window = sandbox;
  vm.runInNewContext(art, sandbox);
  const slots = { outfits: 'outfit', hats: 'hat', hair: 'hair', styles: 'style', faces: 'face', extras: 'extra' };
  const ids = new Set();
  for (const [category, slot] of Object.entries(slots)) {
    const items = catalog[category];
    assert.equal(items.length, 21);
    const renders = new Set();
    for (const item of items) {
      assert.ok(!ids.has(item.id));
      ids.add(item.id);
      assert.ok(item.price > 0);
      renders.add(sandbox.PV_ART.avatarCharacterSVG({ avatar: 'astro', [slot]: item.id }));
    }
    assert.equal(renders.size, 21, category);
  }
});

test('Los seeds de catálogo y eventos son aditivos y repetibles en PostgreSQL local', async () => {
  const db = new PGlite('memory://');
  try {
    await db.exec(`
      CREATE TABLE catalog_items (id text primary key, kind text, name text, rarity text, price_coins integer, unlock_rule jsonb);
      CREATE TABLE events (id text primary key, kind text, title text, subtitle text, game_id text, starts_at timestamptz, ends_at timestamptz, reward_json jsonb, active boolean default true);
      CREATE TABLE missions (id text primary key, cadence text, title text, description text, rule_json jsonb, target integer, xp_reward integer, coin_reward integer, active boolean default true);
      CREATE TABLE user_missions (mission_id text, user_id text, period_key text, progress integer, completed_at timestamptz, claimed_at timestamptz);
      CREATE TABLE achievements (id text, title text);
      CREATE TABLE user_achievements (achievement_id text, user_id text, unlocked_at timestamptz);
      CREATE TABLE matches (id text, game_id text, mode text, status text, ended_at timestamptz);
      CREATE TABLE match_players (match_id text, user_id text, validated boolean, flagged boolean);
    `);
    const seeds = await Promise.all(['wardrobe_seed.sql', 'events_seed.sql'].map(name =>
      readFile(new URL('../server/db/' + name, import.meta.url), 'utf8')));
    for (const seed of seeds) { await db.exec(seed); await db.exec(seed); }
    assert.equal(Number((await db.query('SELECT count(*) AS n FROM catalog_items')).rows[0].n), 126);
    assert.equal(Number((await db.query('SELECT count(*) AS n FROM events')).rows[0].n), 3);
    assert.equal(Number((await db.query('SELECT count(*) AS n FROM missions')).rows[0].n), 3);
    await db.exec(`INSERT INTO matches VALUES ('m1','drawguess','online','finished',now());
      INSERT INTO match_players VALUES ('m1','player',true,false);`);
    const economy = economyModule.createEconomyService({
      driver: 'postgres', query: (sql, params) => db.query(sql, params)
    }, { supabaseUrl: 'local-fixture' });
    const board = await economy.getProgressBoard('player');
    assert.equal(board.missions.find(m => m.id === 'event_astral_sketch').progress, 1);
    assert.equal(board.events.find(e => e.id === 'astral_sketch').status, 'active');
    assert.equal(board.events.find(e => e.id === 'astral_trivia').status, 'upcoming');
    assert.equal(board.events.find(e => e.id === 'astral_escape').status, 'finished');
  } finally { await db.close(); }
});

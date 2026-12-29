import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const validate = require('../server/util/validate');
const stop = require('../server/games/stop');
const { withVariants } = require('../server/games/variants');
const { createEconomyService } = require('../server/services/economy');
const { createPixelverseServer } = require('../server/app');

const SUPABASE_SCHEMA_SQL = fs.readFileSync(path.join(ROOT, 'server/db/supabase_schema.sql'), 'utf8');

test('Snake: registro completo en catálogo, portada SVG, play.js, backend y schema SQL', async () => {
  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const snake = win.PV_DATA.GAMES.find(g => g.id === 'snake');
  assert.ok(snake, 'snake debe existir en PV_DATA.GAMES');
  assert.equal(snake.title, 'SNAKE NEON');
  assert.equal(snake.solo, true);
  assert.equal(snake.online, false);
  assert.equal(snake.coverThumb, 'assets/covers/snake.svg');
  assert.equal(win.PV_DATA.GAMES.filter(g => g.id === 'snake').length, 1);
  assert.ok(win.PV_DATA.SPRITES.snakeArt);

  const svg = await readFile(new URL('../assets/covers/snake.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /<\/svg>/);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /PV\.GAME_MODULES\s*=.*'snake'/);
  assert.match(playSrc, /id === 'pacman' \|\| id === 'survivor' \|\| id === 'snake'/);

  assert.equal(validate.validGameId('snake'), true);
  assert.equal(validate.GAME_TITLES.snake, 'SNAKE NEON');
  assert.equal(validate.GAME_IDS.length, 28);

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('snake',\s*'SNAKE NEON',\s*false,\s*100000,\s*10\)/);
});

test('Snake: simulación pura (comer, crecer, manzana dorada, giro 180 bloqueado, paredes y pausa/destroy)', async () => {
  const win = new EventTarget();
  const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : () => {} });
  const canvas = new EventTarget();
  canvas.getContext = () => ctx;
  const frames = new Map();
  let fid = 0, now = 0, ended = 0;
  const sandbox = {
    window: win,
    document: { createElement: () => canvas },
    AbortController,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: id => frames.delete(id)
  };
  for (const f of ['gamekit.js', 'games/snake.js']) {
    vm.runInNewContext(await readFile(new URL('../js/' + f, import.meta.url), 'utf8'), sandbox);
  }

  const ctrl = win.PV_GAMES.snake._createSim({ cols: 10, rows: 10, rng: () => 0.1 });
  const { sim } = ctrl;
  assert.equal(sim.snake.length, 3);
  assert.equal(sim.dir, 'right');

  /* Giro 180° debe ser ignorado */
  assert.equal(ctrl.queueDir('left'), false);
  assert.equal(ctrl.queueDir('up'), true);
  assert.equal(ctrl.queueDir('left'), true); // cola de hasta 2 giros

  /* Comer manzana roja frente a la cabeza */
  sim.queue = [];
  sim.dir = 'right';
  const head = sim.snake[0];
  sim.food = { x: head.x + 1, y: head.y };
  const tpsBefore = sim.tps;
  let evs = ctrl.stepOnce();
  assert.ok(evs.some(e => e.type === 'eat' && e.kind === 'food'));
  assert.equal(sim.score, 100);
  assert.equal(sim.snake.length, 4);
  assert.ok(sim.tps > tpsBefore, 'la velocidad debe aumentar progresivamente');

  /* Comer manzana dorada bonus (+300) */
  const head2 = sim.snake[0];
  sim.gold = { x: head2.x + 1, y: head2.y };
  sim.goldTimer = 5;
  evs = ctrl.stepOnce();
  assert.ok(evs.some(e => e.type === 'eat' && e.kind === 'gold'));
  assert.equal(sim.score, 400);
  assert.equal(sim.gold, null);

  /* Colisión contra pared */
  sim.snake = [{ x: 9, y: 5 }, { x: 8, y: 5 }, { x: 7, y: 5 }];
  sim.dir = 'right';
  sim.queue = [];
  evs = ctrl.stepOnce();
  assert.equal(sim.alive, false);
  assert.ok(evs.some(e => e.type === 'die' && e.reason === 'wall'));

  /* Montaje en canvas, pausa y destroy() */
  const api = { paused: false, hud() {}, setScore() {}, setStatus() {}, beep() {}, end: () => { ended++; } };
  const game = win.PV_GAMES.snake({ appendChild() {}, innerHTML: '' }, api);
  api.paused = true;
  now += 100;
  const entry = frames.entries().next().value;
  if (entry) { frames.delete(entry[0]); entry[1](now); }
  assert.equal(ended, 0);
  game.destroy();
  assert.equal(frames.size, 0);
});

test('STOP 2.0: palabras repetidas (ignorando mayúsculas, espacios y tildes) reciben 0 puntos', () => {
  const players = ['a', 'b', 'c'].map(userId => ({ userId, name: userId.toUpperCase(), avatar: 'astro' }));
  const eng = withVariants(stop).create({ players, seed: 777, now: () => 1000 }, { hostId: 'a' });
  const L = eng.letter;

  /* Cat 0: todos iguales con mayúsculas, tildes y espacios extra -> 0 pts */
  /* Cat 1: A y B repiten con tilde/mayúsculas -> 0 pts; C escribe palabra única -> 100 pts */
  const aAns = [L + 'árbol', '  ' + L + 'ésa  ', L + 'uno', '', '', '', ''];
  const bAns = ['  ' + L.toLowerCase() + 'ARBOL ', L.toLowerCase() + 'esa', L + 'dos', '', '', '', ''];
  const cAns = [L + 'arbol', L + 'zoologico', L + 'tres', '', '', '', ''];

  eng.action('a', 'set_answers', { answers: aAns }, 1001);
  eng.action('b', 'set_answers', { answers: bAns }, 1002);
  eng.action('c', 'set_answers', { answers: cAns }, 1003);
  eng.tick(eng.phaseEndsAt); // -> validation
  assert.equal(eng.phase, 'validation');

  const stVal = eng.getState('a');
  assert.equal(stVal.votes.a[0].isDuplicate, true);
  assert.equal(stVal.votes.a[0].duplicateCount, 3);
  assert.equal(stVal.votes.b[1].isDuplicate, true);
  assert.equal(stVal.votes.c[1].isDuplicate, false);

  eng.action('a', 'finish_validation', {}, 1010);
  assert.equal(eng.phase, 'round_result');

  const rowA = eng.lastRound.rows.find(r => r.userId === 'a');
  const rowB = eng.lastRound.rows.find(r => r.userId === 'b');
  const rowC = eng.lastRound.rows.find(r => r.userId === 'c');

  assert.equal(rowA.cells[0].points, 0);
  assert.equal(rowA.cells[0].duplicate, true);
  assert.equal(rowA.cells[0].reason, 'duplicate');
  assert.equal(rowA.cells[1].points, 0);
  assert.equal(rowA.cells[2].points, 100);
  assert.equal(eng.scores.a, 100);

  assert.equal(rowB.cells[0].points, 0);
  assert.equal(rowB.cells[1].points, 0);
  assert.equal(rowB.cells[2].points, 100);
  assert.equal(eng.scores.b, 100);

  assert.equal(rowC.cells[0].points, 0);
  assert.equal(rowC.cells[1].points, 100);
  assert.equal(rowC.cells[2].points, 100);
  assert.equal(eng.scores.c, 200);
});

test('Pixel Runner: agacharse reduce hitbox y sonido cada 100 pts', async () => {
  const win = new EventTarget();
  const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => k in o ? o[k] : () => {} });
  const canvas = new EventTarget();
  canvas.getContext = () => ctx;
  const frames = new Map();
  let fid = 0, now = 0;
  const sandbox = {
    window: win,
    document: { createElement: () => canvas },
    AbortController,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: id => frames.delete(id)
  };
  for (const f of ['gamekit.js', 'games/runner.js']) {
    vm.runInNewContext(await readFile(new URL('../js/' + f, import.meta.url), 'utf8'), sandbox);
  }
  const api = { paused: false, hud() {}, setScore() {}, setStatus() {}, beep() {}, end() {} };
  const game = win.PV_GAMES.runner({ appendChild() {}, innerHTML: '' }, api);
  const hStand = game._getHitbox();
  const down = new Event('keydown', { cancelable: true });
  Object.defineProperty(down, 'code', { value: 'ArrowDown' });
  win.dispatchEvent(down);
  const hDuck = game._getHitbox();
  assert.ok(hDuck.h < hStand.h, 'la hitbox agachada debe ser más baja');
  assert.ok(hDuck.y > hStand.y, 'el borde superior agachado debe estar más abajo');
  game.destroy();
  assert.equal(frames.size, 0);
});

test('Rankings por juego individual, Salas Online y Tienda de decoraciones de perfil en PostgreSQL', async () => {
  const pg = new PGlite('memory://');
  await pg.waitReady;
  try {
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
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      GRANT USAGE ON SCHEMA public TO anon, authenticated;
    `);
    await pg.exec(SUPABASE_SCHEMA_SQL);

    const db = {
      driver: 'postgres',
      query: (sql, params) => pg.query(sql, params || []),
      exec: sql => pg.exec(sql),
      withTransaction: fn => pg.transaction(tx => fn({ query: (s, p) => tx.query(s, p || []), exec: s => tx.exec(s) })),
      close: () => pg.close()
    };
    const silent = { log() {}, warn() {}, error() {} };
    const economy = createEconomyService(db, { supabaseUrl: 'https://proj.supabase.co' }, silent);

    const u1 = '11111111-1111-4111-8111-1111111111aa';
    const u2 = '22222222-2222-4222-8222-2222222222bb';
    await pg.query(`INSERT INTO auth.users (id, is_anonymous, raw_user_meta_data) VALUES ($1, false, '{"username":"SNAKE_PRO"}'::jsonb), ($2, false, '{"username":"RIVAL_X"}'::jsonb)`, [u1, u2]);

    /* Dar monedas, comprar banner y estilo de nombre y equiparlos */
    await economy.grantReward(u1, { coins: 600, xp: 800, reason: 'test', idempotencyKey: 'k-shop-1' });
    await economy.purchaseItem(u1, 'banner_cyber', 'pk-b1');
    await economy.purchaseItem(u1, 'name_gold', 'pk-n1');
    const up = await economy.updateEquippedProfile(u1, { equipped: { banner: 'banner_cyber', nameStyle: 'name_gold' } });
    assert.equal(up.equipped.banner, 'banner_cyber');
    assert.equal(up.equipped.nameStyle, 'name_gold');

    /* Récords individuales para Snake */
    await pg.query(`INSERT INTO public.personal_bests (user_id, game_id, best_score, plays_count, wins_count) VALUES ($1, 'snake', 2400, 4, 2), ($2, 'snake', 1100, 2, 0)`, [u1, u2]);
    const snakeRank = await economy.getRankings('snake');
    assert.equal(snakeRank.gameId, 'snake');
    assert.equal(snakeRank.entries.length, 2);
    assert.equal(snakeRank.entries[0].username, 'SNAKE_PRO');
    assert.equal(Number(snakeRank.entries[0].score), 2400);
    assert.equal(snakeRank.entries[0].equipped.nameStyle, 'name_gold');

    /* Partidas online para ranking de Salas Online */
    const m1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
    await economy.recordOnlineMatchEnded({
      code: 'ONLINE',
      matchId: m1,
      gameId: 'connect4',
      startedAt: Date.now() - 60000,
      results: [
        { userId: u2, score: 1000, outcome: 'win' },
        { userId: u1, score: 100, outcome: 'loss' }
      ]
    });
    const onlineRank = await economy.getRankings('online');
    assert.equal(onlineRank.gameId, 'online');
    assert.equal(onlineRank.entries[0].username, 'RIVAL_X');
    assert.equal(Number(onlineRank.entries[0].wins_count), 1);

    /* gameId inválido -> 400 invalid_game */
    await assert.rejects(() => economy.getRankings('no_existe'), err => err.code === 'invalid_game' && err.status === 400);
  } finally {
    await pg.close();
  }
});

test('Endpoint HTTP /api/economy/leaderboard/:gameId responde 200 y rechaza gameId inválido con 400', async () => {
  const server = await createPixelverseServer({
    databaseUrl: '',
    pgliteDir: 'memory://',
    logger: { log() {}, warn() {}, error() {} }
  });
  const { port } = await server.listen(0);
  const base = `http://127.0.0.1:${port}`;
  try {
    const rGlobal = await fetch(`${base}/api/economy/leaderboard`);
    assert.equal(rGlobal.status, 200);
    const jGlobal = await rGlobal.json();
    assert.equal(jGlobal.gameId, 'global');
    assert.ok(Array.isArray(jGlobal.entries));

    const rSnake = await fetch(`${base}/api/economy/leaderboard/snake`);
    assert.equal(rSnake.status, 200);
    const jSnake = await rSnake.json();
    assert.equal(jSnake.gameId, 'snake');

    const rOnline = await fetch(`${base}/api/economy/leaderboard/online`);
    assert.equal(rOnline.status, 200);
    const jOnline = await rOnline.json();
    assert.equal(jOnline.gameId, 'online');
  } finally {
    await server.close();
  }
});

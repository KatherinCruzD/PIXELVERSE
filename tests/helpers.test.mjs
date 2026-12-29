import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CODE_ALPHABET, randomCode, normalizeCode, isValidCode, randomToken, sha256, uuid, randomSuffix } = require('../server/util/ids');
const v = require('../server/util/validate');
const { createRateLimiter } = require('../server/realtime/rateLimit');
const { parseCookies } = require('../server/middleware/auth');
const { staticGuard } = require('../server/app');

test('room codes: alphabet, length and normalization', () => {
  assert.equal(CODE_ALPHABET, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  assert.ok(!/[IO01]/.test(CODE_ALPHABET), 'ambiguous chars excluded');
  for (let i = 0; i < 200; i++) {
    const code = randomCode(6);
    assert.equal(code.length, 6);
    assert.ok(isValidCode(code), code);
  }
  assert.equal(normalizeCode(' abcde '), 'ABCDE');
  assert.equal(isValidCode(normalizeCode('ab-cd e')), false);
  assert.equal(isValidCode('ABCDE'), false);
  assert.equal(isValidCode('ABCdE2'), false);
  assert.equal(isValidCode('ABCDE2'), true);
  assert.equal(isValidCode(null), false);
  assert.equal(isValidCode('ABCDE0'), false);
});

test('tokens, hashes, uuids and suffixes', () => {
  assert.equal(randomToken(24).length, 32);
  assert.match(randomToken(24), /^[A-Za-z0-9_-]+$/);
  assert.notEqual(randomToken(24), randomToken(24));
  assert.equal(sha256('abc').length, 64);
  assert.equal(sha256('abc'), sha256('abc'));
  assert.notEqual(sha256('abc'), sha256('abd'));
  assert.match(uuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(randomSuffix(5), /^[A-Z0-9]{5}$/);
});

test('validators reject malformed input', () => {
  assert.equal(v.validUsername('JUGADOR_01'), true);
  assert.equal(v.validUsername('ab'), false);
  assert.equal(v.validUsername('a'.repeat(17)), false);
  assert.equal(v.validUsername('NOMBRE RARO'), false);
  assert.equal(v.normalizeUsername('  hola-1 '), 'HOLA-1');
  assert.equal(v.validEmail('A@B.CO'), true);
  assert.equal(v.validEmail('no-es-email'), false);
  assert.equal(v.validPassword('12345678'), true);
  assert.equal(v.validPassword('1234567'), false);
  assert.equal(v.validPassword('x'.repeat(73)), false);
  assert.equal(v.validAvatar('robot'), true);
  assert.equal(v.validAvatar('hacker'), false);
  assert.equal(v.validGameId('nova'), true);
  assert.equal(v.validGameId('not-a-game'), false);
  for (const id of ['nova', 'memory', 'hyperclick', 'runner', 'blocks', 'survivor', 'circuit', 'commander', 'stop', 'trivia', 'connect4', 'drawguess', 'telephone', 'impostor', 'sound', 'forbidden', 'creative', 'escape', 'obstacles', 'pacman', 'superpixel', 'obby', 'hideseek', 'snake', 'mariobros']) {
    assert.equal(v.GAME_IDS.includes(id), true, 'catalog includes ' + id);
  }
  assert.equal(v.GAME_IDS.length, 28);
  assert.equal(v.validGameId('pacman'), true);
  assert.equal(v.validGameId('superpixel'), true);
  assert.equal(v.validGameId('obby'), true);
  assert.equal(v.validGameId('hideseek'), true);
});

test('parseCookies handles encoded values and malformed headers', () => {
  assert.deepEqual(parseCookies('a=1; pv_sid=abc%3D%3D; b="x y"'), { a: '1', pv_sid: 'abc==', b: 'x y' });
  assert.deepEqual(parseCookies(''), {});
  assert.deepEqual(parseCookies(undefined), {});
  assert.deepEqual(parseCookies('solo-clave'), {});
});

test('token bucket limiter refills over time and is per key', () => {
  let t = 0;
  const rl = createRateLimiter({ capacity: 3, refillPerSec: 2, now: () => t });
  assert.equal(rl.take('a').ok, true);
  assert.equal(rl.take('a').ok, true);
  assert.equal(rl.take('a').remaining, 0);
  assert.equal(rl.take('a').ok, false);
  assert.ok(rl.take('a').retryAfterMs > 0);
  assert.equal(rl.take('b').ok, true, 'other keys are independent');
  t = 1000; // +2 tokens
  assert.equal(rl.take('a').ok, true);
  assert.equal(rl.take('a').ok, true);
  assert.equal(rl.take('a').ok, false);
  t = 700000; // long idle: buckets are pruned and capacity is capped
  rl.prune();
  assert.equal(rl.size(), 0);
  assert.equal(rl.take('a').ok, true);
  rl.reset();
  assert.equal(rl.size(), 0);
});

test('staticGuard only exposes public SPA files', () => {
  const get = p => staticGuard({ method: 'GET', path: p });
  assert.equal(get('/'), '/index.html');
  assert.equal(get('/index.html'), '/index.html');
  assert.equal(get('/css/styles.css'), '/css/styles.css');
  assert.equal(get('/js/app.js'), '/js/app.js');
  assert.equal(get('/js/games/nova.js'), '/js/games/nova.js');
  assert.equal(get('/server/config.js'), null);
  assert.equal(get('/package.json'), null);
  assert.equal(get('/.env'), null);
  assert.equal(get('/.data/pglite/PG_VERSION'), null);
  assert.equal(get('/docs/CHANGELOG.md'), null);
  assert.equal(get('/tests/integration.test.mjs'), null);
  assert.equal(get('/js/../server/app.js'), null);
  assert.equal(get('/js/%2e%2e/server/app.js'), null);
  assert.equal(get('/js/%5c..%5cserver/app.js'), null);
  assert.equal(staticGuard({ method: 'POST', path: '/index.html' }), null);
  assert.equal(staticGuard({ method: 'HEAD', path: '/css/views.css' }), '/css/views.css');
});

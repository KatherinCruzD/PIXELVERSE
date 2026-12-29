import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import harness from './support/expansion-room.cjs';
const require = createRequire(import.meta.url);
const stop = require('../server/games/stop');
const { withVariants } = require('../server/games/variants');
const { CLASSIC_CATEGORIES, TRADITIONAL, CHAOS, RANDOM_POOL } = require('../server/games/stop-categories');
const { RoomManager } = require('../server/realtime/roomManager');

function game(opts = {}) {
  const players = ['a', 'b'].map(userId => ({ userId, name: userId, avatar: 'astro' }));
  return withVariants(stop).create({ players, seed: 12345, now: () => 1000 }, { hostId: 'a', ...opts });
}

test('STOP normal admite las diez categorías y puntúa todas con revisión del host', () => {
  const e = game();
  e.action('a', 'select_mode', { mode: 'classic', traditional: TRADITIONAL }, 1000);
  assert.equal(e.categories.length, 10);
  const words = e.categories.map(() => e.letter + 'ATO');
  e.action('a', 'set_answers', { answers: words }, 1001);
  e.tick(e.phaseEndsAt); // -> validation (sin reloj forzado)
  assert.equal(e.phase, 'validation');
  assert.equal(e.phaseEndsAt, null);
  e.action('a', 'finish_validation', {}, 1002);
  assert.equal(e.lastRound.rows.find(r => r.userId === 'a').cells.length, 10);
  assert.equal(e.scores.a, 1000);
});

test('STOP clásico por defecto usa las 7 categorías fijas básicas', () => {
  const e = game();
  assert.equal(e.stopMode, 'classic');
  assert.deepEqual(e.categories, CLASSIC_CATEGORIES);
  assert.deepEqual(e.categories, ['NOMBRE', 'APELLIDO', 'CIUDAD', 'COSA', 'ANIMAL', 'FRUTA', 'COLOR']);
});

test('STOP random comparte ruleta, rota categorías sin repetir y no repite letras', () => {
  const e = game({ gameOptions: { stopMode: 'random' } });
  assert.ok(RANDOM_POOL.length >= 80);
  assert.equal(Object.values(CHAOS).flat().length, RANDOM_POOL.length);
  e.action('a', 'select_mode', { mode: 'random', count: 10, difficulty: 'mixto', rotate: true, mix: true }, 1000);
  const letters = new Set(), categories = new Set();
  for (let round = 0; round < 5; round++) {
    const a = e.getState('a'), b = e.getState('b');
    assert.deepEqual(a.categories, b.categories);
    assert.deepEqual(a.wheel, b.wheel);
    assert.equal(a.wheel.options[a.wheel.selected], a.categories[0]);
    assert.equal(a.categories.length, 10);
    assert.ok(!letters.has(a.letter)); letters.add(a.letter);
    for (const c of a.categories) { assert.ok(!categories.has(c)); categories.add(c); }
    e.tick(e.phaseEndsAt); // writing -> validation
    e.action('a', 'finish_validation', {}, 2000 + round);
    e.action('a', 'next_round', {}, 2001 + round);
  }
  assert.equal(e.finished, true);
});

test('STOP validación no rechaza automáticamente palabras con otra letra y permite votación válida/inválida', () => {
  const e = game();
  const wrongLetter = e.letter === 'A' ? 'ZAPATO' : 'AMIGO';
  e.action('a', 'set_answers', { answers: [wrongLetter, '', '', '', '', '', ''] }, 1001);
  e.tick(e.phaseEndsAt);
  assert.equal(e.phase, 'validation');
  const stB = e.getState('b');
  assert.equal(stB.votes.a[0].letterMismatch, true);
  assert.equal(stB.votes.a[0].rejected, false, 'not auto-rejected before players vote');
  // B votes valid -> approved (100 pts)
  e.action('b', 'vote', { targetId: 'a', cat: 0, vote: 'valid' }, 1002);
  assert.equal(e.getState('b').votes.a[0].rejected, false);
  // B changes vote to invalid -> rejected (0 pts)
  e.action('b', 'vote', { targetId: 'a', cat: 0, vote: 'invalid' }, 1003);
  assert.equal(e.getState('b').votes.a[0].rejected, true);
  e.action('a', 'finish_validation', {}, 1004);
  assert.equal(e.scores.a, 0);
});

test('RoomManager guarda y actualiza gameOptions.stopMode solo por el anfitrión', () => {
  const rm = new RoomManager({ cleanupIntervalMs: 0 });
  try {
    const c = rm.createRoom({ id: 'h', name: 'HOST', avatar: 'astro' }, { gameId: 'stop', gameOptions: { stopMode: 'random' } });
    assert.equal(c.snapshot.gameOptions.stopMode, 'random');
    rm.joinRoom(c.snapshot.code, { id: 'g', name: 'GUEST', avatar: 'fox' });
    assert.throws(() => rm.setGameOptions(c.snapshot.code, 'g', { stopMode: 'classic' }), err => err.code === 'not_host');
    const upd = rm.setGameOptions(c.snapshot.code, 'h', { stopMode: 'classic' });
    assert.equal(upd.gameOptions.stopMode, 'classic');
  } finally {
    rm.dispose();
  }
});

test('Dos clientes Socket.IO reciben la misma ruleta de STOP', async () => {
  const room = await harness.openRoom('stop', 2);
  try {
    assert.equal((await room.action(0, 'select_mode', { mode: 'chaos', count: 7, rotate: true, mix: true })).ok, true);
    await room.waitFor(() => room.states.every(list => list.some(p => p.state?.wheel)));
    const states = room.states.map(list => list.filter(p => p.state?.wheel).at(-1).state);
    assert.deepEqual(states[0].wheel, states[1].wheel);
    assert.deepEqual(states[0].categories, states[1].categories);
    assert.equal(states[0].categories.length, 7);
    assert.equal((await room.action(1, 'set_answers', { answers: states[1].categories.map(() => states[1].letter + 'ATO') })).ok, true);
  } finally { await room.close(); }
});

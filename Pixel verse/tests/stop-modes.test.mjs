import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import harness from './support/expansion-room.cjs';
const require = createRequire(import.meta.url);
const stop = require('../server/games/stop');
const { withVariants } = require('../server/games/variants');
const { TRADITIONAL, CHAOS } = require('../server/games/stop-categories');

function game() {
  const players = ['a','b'].map(userId => ({ userId, name: userId, avatar: 'astro' }));
  return withVariants(stop).create({ players, seed: 12345, now: () => 1000 }, { hostId: 'a' });
}

test('STOP normal admite las diez categorías y puntúa todas', () => {
  const e = game();
  e.action('a', 'select_mode', { mode: 'classic', traditional: TRADITIONAL }, 1000);
  assert.equal(e.categories.length, 10);
  const words = e.categories.map(() => e.letter + 'ATO');
  e.action('a', 'set_answers', { answers: words }, 1001);
  e.tick(e.phaseEndsAt);
  e.tick(e.phaseEndsAt);
  assert.equal(e.lastRound.rows.find(r => r.userId === 'a').cells.length, 10);
  assert.equal(e.scores.a, 1000);
});

test('STOP caos comparte ruleta, rota categorías y no repite letras', () => {
  const e = game();
  assert.equal(Object.values(CHAOS).flat().length, 80);
  e.action('a', 'select_mode', { mode: 'chaos', count: 10, difficulty: 'mixto', rotate: true, mix: true }, 1000);
  const letters = new Set(), categories = new Set();
  for (let round = 0; round < 5; round++) {
    const a = e.getState('a'), b = e.getState('b');
    assert.deepEqual(a.categories, b.categories);
    assert.deepEqual(a.wheel, b.wheel);
    assert.equal(a.wheel.options[a.wheel.selected], a.categories[0]);
    assert.equal(a.categories.length, 10);
    assert.ok(!letters.has(a.letter)); letters.add(a.letter);
    for (const c of a.categories) { assert.ok(!categories.has(c)); categories.add(c); }
    e.tick(e.phaseEndsAt); e.tick(e.phaseEndsAt); e.tick(e.phaseEndsAt);
  }
  assert.equal(e.finished, true);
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

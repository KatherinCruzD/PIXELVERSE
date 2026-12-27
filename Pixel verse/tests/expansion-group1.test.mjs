import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './support/expansion-room.cjs';

test('Sonido completa ocho rondas con dos sesiones y resultados oficiales', async () => {
  const room = await harness.openRoom('sound', 2);
  try {
    await room.waitFor(() => room.states.every(s => s.length));
    for (let i = 0; i < 8; i++) {
      const e = room.engine, correct = e.questions[i].correct;
      assert.equal((await room.action(0, 'answer', { index: i, option: correct })).ok, true);
      assert.equal((await room.action(0, 'answer', { index: i, option: correct })).ok, false);
      assert.equal((await room.action(1, 'answer', { index: i, option: (correct + 1) % 4 })).ok, true);
      assert.equal(e.phase, 'reveal');
      room.server.gameHub.tick(e.endsAt);
    }
    await room.waitFor(() => room.ends.every(a => a.length));
    assert.equal(room.ends[0][0].results[0].outcome, 'win');
    assert.equal(room.ends[0][0].results[1].score, 0);
  } finally { await room.close(); }
});

test('Palabra prohibida oculta la tarjeta, rota equipos y termina con cuatro sesiones', async () => {
  const room = await harness.openRoom('forbidden', 4);
  try {
    await room.waitFor(() => room.states.every(s => s.length));
    assert.ok(room.states[0].at(-1).state.card);
    assert.equal(room.states[2].at(-1).state.card, null);
    assert.equal((await room.action(0, 'clue', { text: room.engine.cards[0][0] })).ok, false);
    for (let i = 0; i < 8; i++) {
      const e = room.engine;
      const speaker = room.users.findIndex(u => u.id === e.speaker);
      const teammate = e.teams[e.team].find(id => id !== e.speaker);
      const guesser = room.users.findIndex(u => u.id === teammate);
      assert.equal((await room.action(speaker, 'clue', { text: 'Una pista útil' })).ok, true);
      assert.equal((await room.action(guesser, 'guess', { text: e.cards[i][0] })).ok, true);
      assert.equal(e.phase, 'reveal');
      room.server.gameHub.tick(e.endsAt);
    }
    await room.waitFor(() => room.ends.every(a => a.length));
    assert.equal(room.ends[0][0].results.length, 4);
    assert.ok(room.ends[0][0].results.every(r => r.score === 400));
  } finally { await room.close(); }
});

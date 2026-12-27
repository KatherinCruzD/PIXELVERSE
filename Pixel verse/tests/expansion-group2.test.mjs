import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './support/expansion-room.cjs';

test('Creatividad: respuestas ocultas, filtro, voto ajeno y cinco rondas reales', async () => {
  const room = await harness.openRoom('creative', 3);
  try {
    await room.waitFor(() => room.states.every(a => a.length));
    assert.equal((await room.action(0, 'write', { text: 'mierda' })).ok, false);
    for (let i = 0; i < 5; i++) {
      const e = room.engine;
      for (let p = 0; p < 3; p++) assert.equal((await room.action(p, 'write', { text: 'Respuesta familiar ' + p })).ok, true);
      assert.equal(e.phase, 'vote');
      await room.waitFor(() => room.states.every(a => a.at(-1).state.phase === 'vote'));
      const view = room.states[0].at(-1).state;
      assert.ok(view.entries.every(x => !('author' in x)));
      assert.equal((await room.action(0, 'vote', { key: view.entries.find(x => x.mine).key })).ok, false);
      for (let p = 0; p < 3; p++) {
        const entry = e.entries.find(x => x.id === room.users[(p + 1) % 3].id);
        assert.equal((await room.action(p, 'vote', { key: entry.key })).ok, true);
      }
      assert.equal(e.phase, 'reveal');
      room.server.gameHub.tick(e.endsAt);
    }
    await room.waitFor(() => room.ends.every(a => a.length));
    assert.ok(room.ends[0][0].results.every(r => r.score === 500));
  } finally { await room.close(); }
});

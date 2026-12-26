import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './support/expansion-room.cjs';

test('Carrera calcula posiciones y resultados de dos rondas desde sesiones reales', async () => {
  const room = await harness.openRoom('obstacles', 3);
  try {
    await room.waitFor(() => room.states.every(a => a.length));
    const e = room.engine;
    assert.equal((await room.action(0, 'move', { dir: -1 })).ok, true);
    assert.equal((await room.action(0, 'move', { dir: -1 })).ok, false);
    assert.equal((await room.action(1, 'jump')).ok, true);
    assert.equal((await room.action(1, 'jump')).ok, false);
    assert.equal((await room.action(2, 'position', { x: 240 })).ok, false);
    for (let round = 0; round < 2; round++) {
      room.server.gameHub.tick(e.endsAt);
      assert.equal(e.phase, 'reveal');
      assert.equal(e.roundOrder.length, 3);
      room.server.gameHub.tick(e.endsAt);
    }
    await room.waitFor(() => room.ends.every(a => a.length));
    assert.equal(room.ends[0][0].results.length, 3);
    assert.ok(room.ends[0][0].results.every(r => r.score >= 100));
  } finally { await room.close(); }
});

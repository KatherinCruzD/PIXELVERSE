import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './support/expansion-room.cjs';

test('Escape Room comparte pistas y códigos entre tres sesiones', async () => {
  const room = await harness.openRoom('escape', 3);
  try {
    await room.waitFor(() => room.states.every(a => a.length));
    assert.equal((await room.action(1, 'configure', { level: 'hard', mode: 'time' })).ok, false);
    assert.equal((await room.action(0, 'configure', { level: 'hard', mode: 'time' })).ok, true);
    const e = room.engine;
    assert.equal((await room.action(1, 'hint')).ok, true);
    assert.equal((await room.action(2, 'hint')).ok, false);
    for (let i = 0; i < 3; i++) {
      assert.equal((await room.action(0, 'code', { code: '000' })).ok, false);
      for (let j = 0; j < 3; j++) assert.equal((await room.action(j, 'inspect', { object: j })).ok, true);
      await room.waitFor(() => room.states.every(a => a.at(-1).state.room.objects.every(o => o.found)));
      assert.equal((await room.action(1, 'code', { code: '000' })).ok, false);
      const codes = ['372', '461', '582'];
      assert.equal((await room.action(2, 'code', { code: codes[i] })).ok, true);
    }
    assert.equal(e.won, true);
    await room.waitFor(() => room.ends.every(a => a.length));
    assert.ok(room.ends[0][0].results.every(r => r.outcome === 'win'));
  } finally { await room.close(); }
});

test('Escape Room termina en derrota al vencer el reloj', async () => {
  const room = await harness.openRoom('escape', 2);
  try {
    const e = room.engine;
    assert.equal((await room.action(0, 'configure', { level: 'easy', mode: 'cooperative' })).ok, true);
    room.server.gameHub.tick(e.endsAt);
    await room.waitFor(() => room.ends.every(a => a.length));
    assert.ok(room.ends[0][0].results.every(r => r.outcome === 'loss'));
  } finally { await room.close(); }
});

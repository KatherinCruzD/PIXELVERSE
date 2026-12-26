import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './support/expansion-room.cjs';

test('Los cinco juegos recuperan una sesión desconectada', async () => {
  for (const [game, count] of [['sound', 2], ['forbidden', 4], ['creative', 3], ['escape', 2], ['obstacles', 2]]) {
    const room = await harness.openRoom(game, count);
    try {
      await room.reconnect(1);
      assert.equal(room.engine.finished, false, game);
      assert.equal(room.engine.activeIds().includes(room.users[1].id), true, game);
    } finally { await room.close(); }
  }
});

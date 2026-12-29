import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const telephone = require('../server/games/telephone');
const { RoomManager } = require('../server/realtime/roomManager');

const TINY_WEBP = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

function createGame(playersCount = 3, gameOptions = {}) {
  const players = Array.from({ length: playersCount }, (_, i) => ({
    userId: `u${i + 1}`, name: `JUG${i + 1}`, avatar: 'astro'
  }));
  return telephone.create(
    { players, seed: 424242, now: () => 1000 },
    { hostId: 'u1', gameOptions }
  );
}

test('Telephone: 9 modos configurables y rotación correcta en Normal', () => {
  assert.equal(telephone.TELEPHONE_MODES.length, 9);
  const e = createGame(3, { telephoneMode: 'normal', telephoneSpeed: 'fast' });
  assert.equal(e.mode, 'normal');
  assert.equal(e.phase, 'writing');
  assert.equal(e.stepKind, 'write_prompt');
  assert.equal(e.phaseEndsAt - e.startedAt, 30000);

  e.order.forEach((uid, i) => e.action(uid, 'submit_text', { text: `FRASE ${i + 1}` }, 1100));
  assert.equal(e.phase, 'drawing');
  assert.equal(e.step, 1);
  assert.equal(e.getState(e.order[1]).you.input.text, 'FRASE 1');

  e.order.forEach(uid => e.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1200));
  assert.equal(e.phase, 'writing');
  assert.equal(e.stepKind, 'guess');
  assert.equal(e.getState(e.order[2]).you.input.image, TINY_WEBP);

  e.order.forEach(uid => e.action(uid, 'submit_text', { text: 'ADIVINANZA' }, 1300));
  assert.equal(e.phase, 'reveal');
  assert.equal(e.phaseEndsAt, null);
});

test('Telephone: modo Animación entrega onionSkin y reproduce fotogramas', () => {
  const e = createGame(2, { telephoneMode: 'animation', telephoneRounds: 4 });
  assert.equal(e.totalSteps, 4);
  assert.equal(e.phase, 'drawing');
  assert.equal(e.getState('u1').stepMeta.onionSkin, false);

  e.order.forEach(uid => e.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1100));
  assert.equal(e.step, 1);
  assert.equal(e.getState('u1').stepMeta.onionSkin, true);
  assert.equal(e.getState('u1').you.input.image, TINY_WEBP);
});

test('Telephone: Imitación reduce tiempo, Obra Maestra sin reloj, Rompehielos, Cadáver Exquisito, Complementar y Falta una parte', () => {
  const im = createGame(3, { telephoneMode: 'imitation', telephoneSpeed: 'normal' });
  const d0 = im.phaseEndsAt - im.startedAt;
  im.order.forEach(uid => im.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1100));
  const d1 = im.phaseEndsAt - 1100;
  im.order.forEach(uid => im.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1200));
  const d2 = im.phaseEndsAt - 1200;
  assert.ok(d2 < d1 && d1 <= d0, 'Imitation time decreases progressively');

  const mp = createGame(2, { telephoneMode: 'masterpiece' });
  assert.equal(mp.phaseEndsAt, null);
  mp.tick(999999999);
  assert.equal(mp.phase, 'writing', 'Masterpiece never times out');

  const ice = createGame(3, { telephoneMode: 'icebreaker' });
  assert.equal(ice.stepKind, 'icebreaker_answer');
  assert.ok(ice.getState('u1').stepMeta.question.includes('?'));

  const exq = createGame(3, { telephoneMode: 'exquisite' });
  assert.equal(exq.getState('u1').stepMeta.section, 'Cabeza');
  exq.order.forEach(uid => exq.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1100));
  assert.equal(exq.getState('u1').stepMeta.section, 'Torso');
  assert.equal(exq.getState('u1').stepMeta.guideEdge, 'bottom');

  const cmp = createGame(2, { telephoneMode: 'complement' });
  cmp.order.forEach(uid => cmp.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1100));
  assert.equal(cmp.getState('u1').stepMeta.preloadedCanvas, true);

  const mis = createGame(2, { telephoneMode: 'missing' });
  mis.order.forEach(uid => mis.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1100));
  assert.ok(['left', 'right', 'top', 'bottom', 'center'].includes(mis.getState('u1').stepMeta.maskZone));
});

test('Telephone: validación de imagen y control del host en presentación (con migración de host)', () => {
  const e = createGame(3, { telephoneMode: 'animation', telephoneRounds: 3 });
  assert.throws(() => e.action('u1', 'submit_drawing', { image: 'javascript:alert(1)' }, 1001), err => err.code === 'invalid_image');
  assert.throws(() => e.action('u1', 'submit_drawing', { image: 'data:image/png;base64,' + 'A'.repeat(telephone.MAX_IMAGE_CHARS + 10) }, 1001), err => err.code === 'image_too_large');

  for (let s = 0; s < 3; s++) {
    e.order.forEach(uid => e.action(uid, 'submit_drawing', { image: TINY_WEBP }, 1100 + s));
  }
  assert.equal(e.phase, 'reveal');
  assert.equal(e.phaseEndsAt, null);
  assert.throws(() => e.action('u2', 'reveal_next', {}, 2000), err => err.code === 'not_host');
  e.action('u1', 'reveal_next', {}, 2001);
  assert.equal(e.revealStep, 1);

  // Host leaves -> next active player inherits control
  e.onLeave('u1', 2002);
  assert.equal(e.finished, false);
  assert.notEqual(e.hostId, 'u1');
  const newHost = e.hostId;
  e.action(newHost, 'finish_reveal', {}, 2003);
  assert.equal(e.finished, true);
  assert.equal(e.endReason, 'chains_complete');
});

test('RoomManager persiste gameOptions de Teléfono Ilustrado', () => {
  const rm = new RoomManager({ cleanupIntervalMs: 0 });
  try {
    const c = rm.createRoom({ id: 'h', name: 'HOST', avatar: 'astro' }, {
      gameId: 'telephone',
      gameOptions: { telephoneMode: 'animation', telephoneSpeed: 'slow', telephoneRounds: 5 }
    });
    assert.equal(c.snapshot.gameOptions.telephoneMode, 'animation');
    assert.equal(c.snapshot.gameOptions.telephoneSpeed, 'slow');
    assert.equal(c.snapshot.gameOptions.telephoneRounds, 5);
    const upd = rm.setGameOptions(c.snapshot.code, 'h', { telephoneMode: 'exquisite', telephoneSpeed: 'unlimited' });
    assert.equal(upd.gameOptions.telephoneMode, 'exquisite');
    assert.equal(upd.gameOptions.telephoneSpeed, 'unlimited');
    assert.equal(upd.gameOptions.telephoneRounds, 5);
  } finally {
    rm.dispose();
  }
});

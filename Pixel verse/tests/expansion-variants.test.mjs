import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './support/expansion-room.cjs';

test('Dibuja y adivina aplica rondas relámpago', async () => {
  const r = await harness.openRoom('drawguess', 2);
  try {
    assert.equal((await r.action(1, 'select_mode', { mode: 'lightning' })).ok, false);
    assert.equal((await r.action(0, 'select_mode', { mode: 'lightning' })).ok, true);
    const e = r.engine;
    e._pickWord(0, Date.now());
    assert.ok(e.phaseEndsAt - Date.now() <= 20000);
    assert.equal(e.getState(r.users[0].id).variant.mode, 'lightning');
  } finally { await r.close(); }
});

test('Dibujo a ciegas y restricciones conservan el lienzo compartido', async () => {
  for (const mode of ['blind', 'limited']) {
    const r = await harness.openRoom('drawguess', 2);
    try {
      assert.equal((await r.action(0, 'select_mode', { mode })).ok, true);
      const e = r.engine;
      const drawer = r.users.findIndex(u => u.id === e.drawerId);
      assert.equal((await r.action(drawer, 'choose_word', { index: 0 })).ok, true);
      assert.equal((await r.action(drawer, 'draw', { lines: [[10, 10, 40, 40, 4, 12]] })).ok, true);
      const state = e.getState(e.drawerId);
      if (mode === 'blind') assert.deepEqual(state.lines, []);
      else {
        assert.equal(state.lines[0][4], 6);
        assert.equal(state.lines[0][5], 4);
      }
      const other = r.users.find(u => u.id !== e.drawerId);
      assert.equal(e.getState(other.id).lines.length, 1);
    } finally { await r.close(); }
  }
});

test('Infiltrado tiene dos rondas de pistas antes de votar', async () => {
  const r = await harness.openRoom('impostor', 3);
  try {
    assert.equal((await r.action(0, 'select_mode', { mode: 'infiltrator' })).ok, true);
    const e = r.engine;
    for (let i = 0; i < 3; i++) e.tick(e.phaseEndsAt);
    assert.equal(e.phase, 'clues');
    assert.equal(e.previousClues.length, 3);
    for (let i = 0; i < 3; i++) e.tick(e.phaseEndsAt);
    assert.equal(e.phase, 'voting');
  } finally { await r.close(); }
});

test('Trivia permite categoría, duelo y preguntas rápidas', async () => {
  for (const mode of ['category', 'duel', 'quick']) {
    const r = await harness.openRoom('trivia', 2);
    try {
      assert.equal((await r.action(0, 'select_mode', { mode, category: 'Videojuegos' })).ok, true);
      const e = r.engine;
      if (mode === 'category') assert.ok(e.questions.every(q => q.cat === 'Videojuegos'));
      else assert.equal(e.totalQuestions, 5);
      if (mode === 'quick') assert.ok(e.phaseEndsAt - Date.now() <= 7000);
    } finally { await r.close(); }
  }
});

test('Teléfono permite modos estilo Gartic Phone (animación, historia, cadáver exquisito)', async () => {
  for (const mode of ['story', 'animation', 'exquisite']) {
    const r = await harness.openRoom('telephone', 3);
    try {
      assert.equal((await r.action(0, 'select_mode', { mode })).ok, true);
      const e = r.engine;
      assert.equal(e.mode, mode);
      if (mode === 'story') {
        assert.equal(e.phase, 'writing');
        e.tick(e.phaseEndsAt);
        assert.equal(e.phase, 'writing');
        assert.equal(e.stepKind, 'story_continue');
      } else {
        assert.equal(e.phase, 'drawing');
        e.tick(e.phaseEndsAt);
        assert.equal(e.phase, 'drawing');
        if (mode === 'animation') assert.equal(e.getState(r.users[0].id).stepMeta.onionSkin, true);
        if (mode === 'exquisite') assert.equal(e.getState(r.users[0].id).stepMeta.guideEdge, 'bottom');
      }
    } finally { await r.close(); }
  }
});

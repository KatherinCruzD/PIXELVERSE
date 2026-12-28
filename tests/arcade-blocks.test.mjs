import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

test('Block Cascade reserva, pausa, cae y termina en un lienzo simulado', async () => {
  const win = new EventTarget();
  const labels = [];
  const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop() {} }),
    fillText: text => labels.push(text)
  }, { get: (o, k) => k in o ? o[k] : () => {} });
  const container = { appendChild() {}, innerHTML: '' };
  let frameId = 0;
  const frames = new Map();
  const sandbox = {
    window: win, document: { createElement: () => ({ getContext: () => ctx }) },
    AbortController, performance: { now: () => 0 },
    requestAnimationFrame: fn => { const id = ++frameId; frames.set(id, fn); return id; },
    cancelAnimationFrame: id => frames.delete(id)
  };
  win.PV_ART = {};
  for (const file of ['gamekit.js', 'games/blocks.js']) {
    vm.runInNewContext(await readFile(new URL('../js/' + file, import.meta.url), 'utf8'), sandbox);
  }
  let score = 0, ended = 0;
  const api = { paused: false, hud() {}, setScore: n => { score = n; }, setStatus() {}, beep() {},
    end: () => { ended++; } };
  const key = code => {
    const e = new Event('keydown', { cancelable: true });
    Object.defineProperty(e, 'code', { value: code });
    win.dispatchEvent(e);
  };
  let game = win.PV_GAMES.blocks(container, api);
  key('KeyC');
  const [id, frame] = frames.entries().next().value;
  frames.delete(id); frame(16);
  assert.ok(labels.includes('RESERVA'));
  assert.ok(labels.includes('EN USO'));
  api.paused = true; key('Space'); assert.equal(score, 0);
  api.paused = false;
  for (let i = 0; i < 100 && !ended; i++) key('Space');
  assert.equal(ended, 1);
  assert.ok(score > 0);
  game.destroy();
  game = win.PV_GAMES.blocks(container, api);
  assert.equal(score, 0);
  game.destroy();
});

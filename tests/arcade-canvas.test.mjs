import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

for (const name of ['nova', 'runner', 'survivor']) {
  test(`${name}: partida, pausa y limpieza en lienzo simulado`, async () => {
    const win = new EventTarget();
    const ctx = new Proxy({
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} })
    }, { get: (o, k) => k in o ? o[k] : () => {} });
    const canvas = new EventTarget();
    canvas.getContext = () => ctx;
    let now = 0, id = 0, ended = 0, score = 0;
    const frames = new Map();
    const sandbox = {
      window: win, document: { createElement: () => canvas }, AbortController,
      performance: { now: () => now },
      requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
      cancelAnimationFrame: key => frames.delete(key)
    };
    win.PV_ART = { drawSprite() {} };
    for (const file of ['gamekit.js', `games/${name}.js`]) {
      vm.runInNewContext(await readFile(new URL('../js/' + file, import.meta.url), 'utf8'), sandbox);
    }
    const api = { paused: false, hud() {}, setScore: n => { score = n; }, setLives() {},
      setTime() {}, setStatus() {}, beep() {}, achievement() {}, end: () => { ended++; } };
    const container = { appendChild() {} };
    let game = win.PV_GAMES[name](container, api);
    function step() {
      now += 16;
      const entry = frames.entries().next().value;
      if (entry) { frames.delete(entry[0]); entry[1](now); }
    }
    api.paused = true;
    for (let i = 0; i < 60; i++) step();
    assert.equal(score, 0);
    api.paused = false;
    for (let i = 0; i < 6000 && !ended; i++) step();
    assert.equal(ended, 1);
    game.destroy();
    assert.equal(frames.size, 0);
    game = win.PV_GAMES[name](container, api);
    assert.equal(score, 0);
    game.destroy();
    assert.equal(frames.size, 0);
  });
}

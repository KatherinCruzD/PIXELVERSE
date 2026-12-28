import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

class Element {
  constructor() {
    this.dataset = {}; this.style = {}; this.handlers = new Map();
    const classes = new Set();
    this.classList = { add: (...xs) => xs.forEach(x => classes.add(x)),
      contains: x => classes.has(x), toggle: (x, on) => on ? classes.add(x) : classes.delete(x) };
  }
  addEventListener(type, fn) { this.handlers.set(type, fn); }
  removeEventListener(type) { this.handlers.delete(type); }
  setAttribute() {}
  appendChild() {}
  remove() {}
  closest() { return this; }
  getBoundingClientRect() { return { left: 0, top: 0 }; }
  click(target = this) { this.handlers.get('click')?.({ target, clientX: 0, clientY: 0, stopPropagation() {} }); }
}

for (const name of ['memory', 'hyperclick', 'circuit', 'commander']) {
  test(`${name}: finalización y reinicio con interfaz simulada`, async () => {
    let now = 0, id = 0, score = 0, ended = 0;
    const timers = new Map(), board = new Element();
    const cells = Array.from({ length: 25 }, (_, i) => { const el = new Element(); el.dataset.i = String(i); return el; });
    const container = { querySelector: () => board, querySelectorAll: () => cells };
    const win = { PV_ART: { icon: () => '' } };
    const sandbox = { window: win, document: { createElement: () => new Element() },
      performance: { now: () => now },
      setInterval: fn => { timers.set(++id, fn); return id; },
      clearInterval: key => timers.delete(key),
      setTimeout: fn => { timers.set(++id, fn); return id; },
      clearTimeout: key => timers.delete(key) };
    for (const file of ['gamekit.js', `games/${name}.js`]) {
      vm.runInNewContext(await readFile(new URL('../js/' + file, import.meta.url), 'utf8'), sandbox);
    }
    const api = { paused: false, hud() {}, setScore: n => { score = n; }, setTime() {},
      setStatus() {}, setCombo() {}, beep() {}, achievement() {}, end: () => { ended++; } };
    function advance(ms) {
      for (let elapsed = 0; elapsed < ms; elapsed += 100) {
        now += 100;
        for (const [key, fn] of [...timers]) if (timers.has(key)) fn();
      }
    }
    let game = win.PV_GAMES[name](container, api);
    if (name === 'commander') {
      for (let i = 0; i < 25 && !ended; i++) { board.click(cells[i]); advance(700); }
    } else advance(151000);
    assert.equal(ended, 1);
    game.destroy();
    assert.equal(timers.size, 0);
    game = win.PV_GAMES[name](container, api);
    assert.equal(score, 0);
    game.destroy();
    assert.equal(timers.size, 0);
  });
}

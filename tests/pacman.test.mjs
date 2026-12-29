import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');

test('pacman: registro en catálogo frontend, play.js, backend y schema SQL', async () => {
  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const pac = win.PV_DATA.GAMES.find(g => g.id === 'pacman');
  assert.ok(pac, 'pacman debe existir en PV_DATA.GAMES');
  assert.equal(pac.solo, true);
  assert.equal(pac.online, false);
  assert.equal(pac.coverThumb, 'assets/covers/pacman.svg');
  assert.ok(pac.categories.includes('arcade'));
  assert.ok(win.PV_DATA.SPRITES.pacmanArt);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /id === 'pacman'/);
  assert.match(playSrc, /touch-dpad/);

  assert.equal(validate.validGameId('pacman'), true);
  assert.equal(validate.GAME_TITLES.pacman, 'PAC-MAN NEON');

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('pacman',\s*'PAC-MAN NEON',\s*false,\s*100000,\s*10\)/);
});

test('pacman: laberinto válido, pausa, consumo de bolitas, input buffering y limpieza', async () => {
  const win = new EventTarget();
  const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} })
  }, { get: (o, k) => (k in o ? o[k] : () => {}) });
  const canvas = new EventTarget();
  canvas.getContext = () => ctx;

  let now = 0, id = 0, score = 0, lives = 0, ended = 0;
  let status = '';
  const frames = new Map();
  const sandbox = {
    window: win,
    document: { createElement: () => canvas },
    AbortController,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: key => frames.delete(key)
  };

  for (const file of ['gamekit.js', 'games/pacman.js']) {
    vm.runInNewContext(await readFile(new URL('../js/' + file, import.meta.url), 'utf8'), sandbox);
  }

  const maze = win.PV_GAMES.pacman._maze;
  assert.equal(maze.length, 21);
  let powerCount = 0;
  for (const row of maze) {
    assert.equal(row.length, 21, 'cada fila debe tener 21 columnas');
    assert.equal(row, row.split('').reverse().join(''), 'laberinto debe ser simétrico');
    powerCount += (row.match(/o/g) || []).length;
  }
  assert.equal(powerCount, 4, 'debe tener exactamente 4 pastillas de poder');
  assert.equal(maze[9][0], 'T');
  assert.equal(maze[9][20], 'T');

  const api = {
    paused: false,
    hud() {},
    setScore: n => { score = n; },
    setLives: n => { lives = n; },
    setTime() {},
    setStatus: s => { status = s; },
    beep() {},
    achievement() {},
    end: () => { ended++; }
  };
  const container = { appendChild() {} };
  const game = win.PV_GAMES.pacman(container, api);
  assert.equal(lives, 3);
  assert.equal(status, 'NIVEL 1');

  function step(ms = 16) {
    now += ms;
    const entry = frames.entries().next().value;
    if (entry) { frames.delete(entry[0]); entry[1](now); }
  }

  /* Pausa: no debe avanzar ni cambiar puntuación */
  api.paused = true;
  for (let i = 0; i < 40; i++) step();
  assert.equal(score, 0);

  /* En juego: avanza y come bolitas */
  api.paused = false;
  for (let i = 0; i < 90; i++) step();
  assert.ok(score > 0, 'debe sumar puntos al comer bolitas, got ' + score);

  /* Input buffering por teclado y swipe no arroja errores */
  win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowRight', preventDefault() {} }));
  canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX: 100, clientY: 100 }));
  canvas.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 100, clientY: 60 }));
  canvas.dispatchEvent(new Event('pointerup'));
  for (let i = 0; i < 20; i++) step();

  assert.equal(ended, 0);
  game.destroy();
  assert.equal(frames.size, 0, 'destroy() debe cancelar el loop de animación');
});

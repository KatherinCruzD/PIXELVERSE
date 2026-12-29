import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');

test('obby: registro en catálogo frontend, carga diferida, portada SVG, backend y schema SQL', async () => {
  const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(indexHtml, /three(\.min)?\.js/i, 'index.html NO debe cargar Three.js en la carga inicial');

  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const obby = win.PV_DATA.GAMES.find(g => g.id === 'obby');
  assert.ok(obby, 'obby debe existir en PV_DATA.GAMES');
  assert.equal(obby.title, 'OBBY: TORRE DEL CAOS');
  assert.equal(obby.solo, true);
  assert.equal(obby.online, false);
  assert.equal(obby.is3d, true);
  assert.equal(obby.coverThumb, 'assets/covers/obby.svg');
  assert.ok(obby.categories.includes('plataformas'));
  assert.ok(win.PV_DATA.SPRITES.obbyArt, 'sprite obbyArt debe existir');

  const svg = await readFile(new URL('../assets/covers/obby.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /<\/svg>/);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /PV\.GAME_MODULES\s*=.*'superpixel',\s*'obby'/);
  assert.match(playSrc, /PV\.loadThree\s*=/);
  assert.match(playSrc, /js\/vendor\/three\.min\.js/);

  assert.equal(validate.validGameId('obby'), true);
  assert.equal(validate.GAME_TITLES.obby, 'OBBY: TORRE DEL CAOS');
  assert.equal(validate.GAME_IDS.length, 28);

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('obby',\s*'OBBY: TORRE DEL CAOS',\s*false,\s*50000,\s*10\)/);
});

test('obby: estructura de Torre del Caos, física, checkpoints, lava, caída y victoria', async () => {
  const win = new EventTarget();
  const sandbox = { window: win, AbortController, performance: { now: () => 0 } };
  vm.runInNewContext(await readFile(new URL('../js/games/obby.js', import.meta.url), 'utf8'), sandbox);

  const course = win.PV_GAMES.obby._course();
  assert.ok(course.platforms.length >= 20, 'debe tener suficientes plataformas en espiral');
  assert.ok(course.platforms.some(p => p.kind === 'moving'), 'debe tener plataformas deslizantes');
  assert.ok(course.platforms.some(p => p.kind === 'moving' && p.moveAxis === 'y'), 'debe tener elevador vertical');
  assert.ok(course.lavaZones.length >= 3, 'debe tener zonas de lava');
  assert.ok(course.beams.length >= 3, 'debe tener vigas giratorias');
  assert.ok(course.pushers.length >= 2, 'debe tener barriles empujadores');
  assert.equal(course.checkpoints.length, 4, 'debe tener 4 checkpoints luminosos');
  assert.ok(course.goal, 'debe tener meta en la cima');

  /* Salto normal, coyote time y jump buffering */
  const ctrl = win.PV_GAMES.obby._createSim(course);
  const { sim, step } = ctrl;
  const startTop = course.platforms[0].y + course.platforms[0].h * 0.5;
  assert.equal(sim.lives, 5);
  assert.equal(sim.grounded, true);
  assert.equal(sim.py, startTop, 'debe aparecer exactamente sobre la superficie inicial');
  for (let i = 0; i < 10; i++) step(0.016, {});
  assert.equal(sim.grounded, true, 'no debe atravesar la plataforma inicial');
  assert.equal(sim.py, startTop, 'altura inicial debe mantenerse estable');

  let evs = step(0.016, { jumpPressed: true });
  assert.ok(evs.some(e => e.type === 'jump'), 'debe saltar al pulsar jump');
  assert.equal(sim.grounded, false);
  assert.ok(sim.vy > 10);

  /* Volver a aterrizar con gravedad */
  let landed = false;
  for (let i = 0; i < 80; i++) {
    const e = step(0.016, {});
    if (e.some(x => x.type === 'land')) { landed = true; break; }
  }
  assert.equal(landed, true, 'debe aterrizar de nuevo por gravedad');

  /* Arrastre sobre plataforma móvil */
  const mov = course.platforms.find(p => p.id === 'mov1');
  sim.px = mov.cx;
  sim.py = mov.cy + mov.h * 0.5;
  sim.pz = mov.cz;
  sim.grounded = true;
  sim.groundPlatId = mov.id;
  const beforeX = sim.px;
  step(0.05, {});
  assert.notEqual(sim.px, beforeX, 'plataforma móvil debe arrastrar al jugador');

  /* Activación de checkpoint */
  const cp1 = course.checkpoints[0];
  sim.px = cp1.cx;
  sim.py = cp1.cy + cp1.h * 0.5 + 0.08;
  sim.pz = cp1.cz;
  sim.vy = -1;
  sim.grounded = false;
  evs = [];
  for (let i = 0; i < 10; i++) {
    const e = step(0.016, {});
    evs.push(...e);
    if (sim.cpIndex === 1) break;
  }
  assert.equal(sim.cpIndex, 1);
  assert.equal(sim.score, 500);
  assert.ok(evs.some(e => e.type === 'checkpoint'));

  /* Daño por lava y respawn en checkpoint */
  const lava = course.lavaZones[0];
  sim.px = lava.x;
  sim.py = lava.y;
  sim.pz = lava.z;
  sim.vy = 0;
  evs = step(0.016, {});
  assert.equal(sim.lives, 4);
  assert.ok(evs.some(e => e.type === 'hurt' && e.reason === 'lava'));
  assert.equal(sim.px, cp1.cx, 'debe reaparecer en el checkpoint 1');

  /* Caída al vacío hasta perder las 5 vidas */
  let lostEv = null;
  for (let i = 0; i < 4; i++) {
    sim.py = sim.spawnY - 20;
    const e = step(0.016, {});
    const found = e.find(x => x.type === 'lose');
    if (found) lostEv = found;
  }
  assert.equal(sim.lives, 0);
  assert.equal(sim.lost, true);
  assert.ok(lostEv, 'debe emitir evento lose al quedarse sin vidas');

  /* Victoria en la cima */
  const winCtrl = win.PV_GAMES.obby._createSim(win.PV_GAMES.obby._course());
  const g = winCtrl.sim.course.goal;
  winCtrl.sim.px = g.cx;
  winCtrl.sim.py = g.cy + g.h * 0.5 + 0.1;
  winCtrl.sim.pz = g.cz;
  winCtrl.sim.vy = -1;
  winCtrl.sim.grounded = false;
  const winEvs = [];
  for (let i = 0; i < 10; i++) {
    winEvs.push(...winCtrl.step(0.016, {}));
    if (winCtrl.sim.won) break;
  }
  assert.equal(winCtrl.sim.won, true);
  assert.ok(winCtrl.sim.score >= 10000);
  assert.ok(winEvs.some(e => e.type === 'win'));

  let finishEv = null;
  for (let i = 0; i < 30; i++) {
    const e = winCtrl.step(0.05, {});
    const found = e.find(x => x.type === 'finish_win');
    if (found) { finishEv = found; break; }
  }
  assert.ok(finishEv, 'debe emitir finish_win tras la celebración');
});

test('obby: montaje con Three.js simulado, pausa y limpieza total (dispose) en destroy()', async () => {
  const stats = { geoDisposed: 0, matDisposed: 0, texDisposed: 0, rendererDisposed: 0, renders: 0 };

  class MockObj {
    constructor() {
      this.children = [];
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0 };
      this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.visible = true;
    }
    add(child) { this.children.push(child); }
    traverse(fn) {
      fn(this);
      for (const ch of this.children) ch.traverse(fn);
    }
    lookAt() {}
  }
  class MockGeo { dispose() { stats.geoDisposed++; } }
  class MockMat {
    constructor() { this.color = { setHex() {} }; this.emissive = { setHex() {} }; this.emissiveIntensity = 0; this.opacity = 1; }
    dispose() { stats.matDisposed++; }
  }
  class MockTex { dispose() { stats.texDisposed++; } }
  class MockMesh extends MockObj {
    constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; }
  }
  class MockLight extends MockObj {
    constructor() { super(); this.shadow = { mapSize: {}, camera: {} }; this.target = new MockObj(); }
  }

  const fakeCanvas = Object.assign(new EventTarget(), { className: '', setPointerCapture() {} });
  const fakeRenderer = {
    domElement: fakeCanvas,
    shadowMap: {},
    setPixelRatio() {},
    setSize() {},
    render() { stats.renders++; },
    dispose() { stats.rendererDisposed++; }
  };

  const fakeTHREE = {
    Scene: class extends MockObj { constructor() { super(); this.background = null; this.fog = null; } },
    Color: class {},
    Fog: class {},
    PerspectiveCamera: class extends MockObj { constructor() { super(); this.aspect = 1; } updateProjectionMatrix() {} },
    WebGLRenderer: function () { return fakeRenderer; },
    HemisphereLight: MockLight,
    DirectionalLight: MockLight,
    Group: MockObj,
    Mesh: MockMesh,
    BoxGeometry: MockGeo,
    CylinderGeometry: MockGeo,
    TorusGeometry: MockGeo,
    PlaneGeometry: MockGeo,
    OctahedronGeometry: MockGeo,
    RingGeometry: MockGeo,
    ConeGeometry: MockGeo,
    SphereGeometry: MockGeo,
    CircleGeometry: MockGeo,
    MeshStandardMaterial: MockMat,
    MeshBasicMaterial: MockMat,
    CanvasTexture: MockTex,
    PCFSoftShadowMap: 2,
    DoubleSide: 2,
    SRGBColorSpace: 'srgb'
  };

  const makeEl = () => {
    const el = new EventTarget();
    el.className = '';
    el.innerHTML = '';
    el.textContent = '';
    el.style = {};
    el.clientWidth = 800;
    el.clientHeight = 500;
    el.firstChild = null;
    el.children = [];
    el.classList = { add() {}, remove() {}, contains: () => false };
    el.appendChild = c => { el.children.push(c); if (!el.firstChild) el.firstChild = c; };
    el.insertBefore = c => { el.children.unshift(c); el.firstChild = c; };
    el.querySelector = () => makeEl();
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 120 });
    el.getContext = () => ({ createLinearGradient: () => ({ addColorStop() {} }), fillRect() {} });
    return el;
  };

  const win = new EventTarget();
  win.THREE = fakeTHREE;
  win.devicePixelRatio = 1;
  let now = 0, id = 0, hudLives = 0;
  const frames = new Map();
  const sandbox = {
    window: win,
    document: { createElement: () => makeEl(), body: { classList: { contains: () => false } } },
    AbortController,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: key => frames.delete(key)
  };

  vm.runInNewContext(await readFile(new URL('../js/games/obby.js', import.meta.url), 'utf8'), sandbox);

  const api = {
    paused: false,
    hud() {},
    setScore() {},
    setLives: n => { hudLives = n; },
    setTime() {},
    setStatus() {},
    beep() {},
    end() {}
  };
  const container = makeEl();
  const game = win.PV_GAMES.obby(container, api);
  assert.equal(hudLives, 5);

  const stepFrame = (ms = 16) => {
    now += ms;
    const entry = frames.entries().next().value;
    if (entry) { frames.delete(entry[0]); entry[1](now); }
  };

  stepFrame();
  api.paused = true;
  stepFrame();
  api.paused = false;
  stepFrame();
  assert.ok(stats.renders >= 3, 'debe renderizar frames');

  game.destroy();
  assert.equal(frames.size, 0, 'destroy() debe cancelar requestAnimationFrame');
  assert.equal(stats.rendererDisposed, 1, 'destroy() debe llamar renderer.dispose()');
  assert.ok(stats.geoDisposed > 0, 'destroy() debe liberar geometrías');
  assert.ok(stats.matDisposed > 0, 'destroy() debe liberar materiales');
  assert.ok(stats.texDisposed > 0, 'destroy() debe liberar texturas');
});

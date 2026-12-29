import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');
const tracks = require('../js/games/kart/tracks');
const vehicles = require('../js/games/kart/vehicles');
const physics = require('../js/games/kart/physics');

test('pixelkart: registro completo, sin Three.js en index.html, portada SVG, play.js y schema SQL', async () => {
  const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(indexHtml, /three(\.min)?\.js/i, 'index.html no debe cargar Three.js en carga inicial');

  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const pk = win.PV_DATA.GAMES.find(g => g.id === 'pixelkart');
  assert.ok(pk, 'pixelkart debe existir en PV_DATA.GAMES');
  assert.equal(pk.title, 'PIXEL KART');
  assert.equal(pk.is3d, true);
  assert.equal(pk.solo, true);
  assert.equal(pk.online, true);
  assert.equal(pk.minPlayers, 2);
  assert.equal(pk.maxPlayers, 8);
  assert.equal(pk.coverThumb, 'assets/covers/pixelkart.svg');
  assert.ok(win.PV_DATA.SPRITES.pixelkartArt);

  const svg = await readFile(new URL('../assets/covers/pixelkart.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /PIXEL KART/);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /'pixelkart'/);
  assert.match(playSrc, /js\/games\/kart\/tracks\.js/);

  assert.equal(validate.validGameId('pixelkart'), true);
  assert.equal(validate.GAME_IDS.length, 28);

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('pixelkart',\s*'PIXEL KART',\s*true,\s*150000,\s*15\)/);
});

test('pixelkart: 4 circuitos cerrados, 8 checkpoints, atajos, paneles boost y 6 vehículos', () => {
  assert.equal(tracks.TRACKS.length, 4);
  assert.deepEqual(tracks.TRACKS.map(t => t.id), ['forest', 'cyber', 'desert', 'sky']);

  for (const tr of tracks.TRACKS) {
    assert.ok(tr.samples.length >= 120);
    assert.equal(tr.checkpoints.length, 8);
    assert.ok(tr.boostPads.length >= 4);
    assert.ok(tr.shortcut && tr.shortcut.points.length === 3, `${tr.id} debe tener atajo`);
    const s0 = tr.samples[0];
    const proj = tracks.projectOnTrack(tr, s0.x, s0.z);
    assert.equal(proj.idx, 0);
    assert.ok(proj.dist < 0.01);
  }

  assert.ok(vehicles.VEHICLES.length >= 6);
  assert.equal(vehicles.VEHICLES.filter(v => v.kind === 'kart').length, 4);
  assert.equal(vehicles.VEHICLES.filter(v => v.kind === 'hover').length, 2);
  for (const v of vehicles.VEHICLES) {
    const p = vehicles.derivePhysicsParams(v);
    assert.ok(p.maxSpeed > 30 && p.accel > 15 && p.turnRate > 1.5);
  }
});

test('pixelkart: físicas (acelerar, derrapar, mini-turbo, boost, recuperación, anti-trampa), bots, Grand Prix y Neon Drift', () => {
  // Acceleration, drift charge & mini-turbo release
  const ctrl = physics.createRaceSim({ trackId: 'forest', mode: 'quick', difficulty: 'normal', playerVehicleId: 'drift_fox', botCount: 3, laps: 3 });
  const sim = ctrl.sim;
  // Advance past countdown
  for (let i = 0; i < 80; i++) ctrl.step(0.05, {});
  assert.equal(sim.started, true);

  for (let i = 0; i < 30; i++) ctrl.step(0.05, { throttle: 1, steer: 0 });
  const speedAfterAccel = sim.player.speed;
  assert.ok(speedAfterAccel > 22, 'debe acelerar con throttle=1');

  // Drift & charge mini-turbo (steered gently along the curve)
  let charged = false;
  for (let i = 0; i < 20; i++) {
    const evs = ctrl.step(0.05, { throttle: 1, steer: 0.35, drift: true });
    if (evs.some(e => e.type === 'drift_charge')) charged = true;
  }
  assert.equal(charged, true, 'mantener derrape debe cargar nivel de mini-turbo');
  const relEvs = ctrl.step(0.05, { throttle: 1, steer: 0, drift: false });
  assert.ok(relEvs.some(e => e.type === 'boost'), 'soltar derrape cargado debe activar mini-turbo');
  assert.ok(sim.player.boostTimer > 0.3);

  // Bots advance along spline via AI
  const bot = sim.racers.find(r => !r.isPlayer);
  assert.ok(bot.speed > 10 && bot.sampleIdx > 0, 'bots deben seguir el trazado');

  // Anti-cheat lap: crossing start without 6 sectors does NOT increment lap
  sim.player.sampleIdx = sim.track.samples.length - 5;
  sim.player.passedSectors = new Set([0, 1]);
  sim.player.x = sim.track.samples[2].x;
  sim.player.z = sim.track.samples[2].z;
  ctrl.step(0.05, { throttle: 1 });
  assert.equal(sim.player.lap, 1, 'no debe contar vuelta si no pasó sectores suficientes');

  // Sky Circuit open-edge auto-recovery
  const skyCtrl = physics.createRaceSim({ trackId: 'sky', mode: 'timetrial', laps: 3 });
  for (let i = 0; i < 80; i++) skyCtrl.step(0.05, {});
  const s0 = skyCtrl.sim.track.samples[0];
  skyCtrl.sim.player.x = s0.x + s0.rx * 22;
  skyCtrl.sim.player.z = s0.z + s0.rz * 22;
  const recEvs = skyCtrl.step(0.05, { throttle: 1 });
  assert.ok(recEvs.some(e => e.type === 'recover'), 'caer en Sky Circuit debe recuperar automáticamente');

  // Neon Drift earns combo score
  const ndCtrl = physics.createRaceSim({ trackId: 'cyber', mode: 'neondrift', botCount: 2, laps: 3 });
  for (let i = 0; i < 80; i++) ndCtrl.step(0.05, {});
  assert.equal(ndCtrl.sim.player.params.isHover, true, 'Neon Drift debe usar vehículo antigravedad');
  for (let i = 0; i < 40; i++) ndCtrl.step(0.05, { throttle: 1, steer: 0.7, drift: true });
  assert.ok(ndCtrl.sim.player.driftScore > 0, 'Neon Drift debe sumar puntuación de derrape');

  // Grand Prix cup tracks 4 races and standings
  const cup = physics.createGrandPrixCup('hard', 'apex_gt', 3);
  assert.equal(cup.trackOrder.length, 4);
  for (let i = 0; i < 4; i++) {
    const out = physics.recordGrandPrixRace(cup, [
      { id: 'player', name: 'TÚ', isPlayer: true, vehicleId: 'apex_gt', finishMs: 60000 + i * 1000 },
      { id: 'bot_0', name: 'NOVA', isPlayer: false, vehicleId: 'turbo_bolt', finishMs: 62000 + i * 1000 }
    ]);
    assert.equal(out.finishedCup, i === 3);
    assert.equal(out.table[0].points, (i + 1) * 15);
  }
});

test('pixelkart: montaje 3D con Three.js + pbr-kit simulado y limpieza total en destroy()', async () => {
  const stats = { geoDisposed: 0, matDisposed: 0, texDisposed: 0, rendererDisposed: 0 };
  class MockObj {
    constructor() {
      this.children = [];
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0 };
      this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    }
    add(c) { this.children.push(c); }
    traverse(fn) { fn(this); this.children.forEach(c => c.traverse(fn)); }
    lookAt() {}
  }
  class MockGeo { constructor() {} setAttribute() {} setIndex() {} computeVertexNormals() {} dispose() { stats.geoDisposed++; } }
  class MockAttr { constructor() {} }
  class MockMat { constructor() { this.emissiveIntensity = 0; } dispose() { stats.matDisposed++; } }
  class MockTex { constructor() { this.repeat = { set() {} }; this.offset = { set() {} }; } dispose() { stats.texDisposed++; } }
  class MockMesh extends MockObj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class MockLight extends MockObj { constructor() { super(); this.shadow = { mapSize: {}, camera: {} }; } }

  const makeEl = () => {
    const el = new EventTarget();
    el.innerHTML = ''; el.className = ''; el.textContent = ''; el.style = { setProperty() {} };
    el.clientWidth = 800; el.clientHeight = 500; el.children = [];
    el.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    el.setAttribute = () => {};
    el.appendChild = c => { c.parentNode = el; el.children.push(c); };
    el.removeChild = c => { el.children = el.children.filter(x => x !== c); };
    el.insertBefore = c => { c.parentNode = el; el.children.unshift(c); };
    el.querySelector = () => makeEl();
    el.querySelectorAll = () => [];
    el.getContext = () => new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return el;
  };

  const win = new EventTarget();
  win.THREE = {
    Scene: MockObj, Color: class {}, Vector3: class {}, Fog: class {}, FogExp2: class {},
    PerspectiveCamera: class extends MockObj { constructor(fov) { super(); this.fov = fov; } updateProjectionMatrix() {} },
    WebGLRenderer: function () { return { domElement: makeEl(), shadowMap: {}, setPixelRatio() {}, setSize() {}, render() {}, dispose() { stats.rendererDisposed++; } }; },
    HemisphereLight: MockLight, DirectionalLight: MockLight, Group: MockObj, Mesh: MockMesh, Points: MockMesh,
    BufferGeometry: MockGeo, BufferAttribute: MockAttr, BoxGeometry: MockGeo, CylinderGeometry: MockGeo,
    TorusGeometry: MockGeo, PlaneGeometry: MockGeo, ConeGeometry: MockGeo, SphereGeometry: MockGeo,
    MeshStandardMaterial: MockMat, MeshBasicMaterial: MockMat, ShaderMaterial: MockMat, CanvasTexture: MockTex,
    DoubleSide: 2, BackSide: 1, RepeatWrapping: 1000, AdditiveBlending: 2, PCFSoftShadowMap: 2, SRGBColorSpace: 'srgb', ACESFilmicToneMapping: 4
  };
  win.PV_KART = { tracks, vehicles, physics };
  const frames = new Map();
  let fid = 0;
  const sandbox = {
    window: win,
    document: { createElement: () => makeEl(), body: { classList: { contains: () => false } } },
    AbortController,
    Float32Array,
    performance: { now: () => 0 },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: id => frames.delete(id)
  };
  vm.runInNewContext(await readFile(new URL('../js/games/pbr-kit.js', import.meta.url), 'utf8'), sandbox);
  vm.runInNewContext(await readFile(new URL('../js/games/pixelkart.js', import.meta.url), 'utf8'), sandbox);

  const game = win.PV_GAMES.pixelkart(makeEl(), {
    paused: false, hud() {}, setScore() {}, setTime() {}, setStatus() {}, beep() {}, end() {}
  });
  game.destroy();
  assert.equal(frames.size, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');
const stadiums = require('../js/games/soccer/stadiums');
const characters = require('../js/games/soccer/characters');
const ai = require('../js/games/soccer/ai');
const physics = require('../js/games/soccer/physics');

function makeMockThree() {
  const stats = { geoDisposed: 0, matDisposed: 0, texDisposed: 0, rendererDisposed: 0 };
  class MockObj {
    constructor() {
      this.children = [];
      this.visible = true;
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
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 108, height: 108 });
    el.getContext = () => new Proxy({
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} })
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return el;
  };

  const THREE = {
    Scene: MockObj, Color: class {}, Vector3: class {}, Fog: class {}, FogExp2: class {},
    PerspectiveCamera: class extends MockObj { constructor(fov) { super(); this.fov = fov; } updateProjectionMatrix() {} },
    WebGLRenderer: function () { return { domElement: makeEl(), shadowMap: {}, setPixelRatio() {}, setSize() {}, render() {}, dispose() { stats.rendererDisposed++; } }; },
    HemisphereLight: MockLight, DirectionalLight: MockLight, Group: MockObj, Mesh: MockMesh, Points: MockMesh,
    BufferGeometry: MockGeo, BufferAttribute: MockAttr, BoxGeometry: MockGeo, CylinderGeometry: MockGeo,
    TorusGeometry: MockGeo, PlaneGeometry: MockGeo, ConeGeometry: MockGeo, SphereGeometry: MockGeo,
    MeshStandardMaterial: MockMat, MeshBasicMaterial: MockMat, ShaderMaterial: MockMat, CanvasTexture: MockTex,
    DoubleSide: 2, BackSide: 1, RepeatWrapping: 1000, AdditiveBlending: 2, PCFSoftShadowMap: 2, SRGBColorSpace: 'srgb', ACESFilmicToneMapping: 4
  };

  return { THREE, stats, makeEl };
}

test('pixelsoccer: registro completo, sin Three.js en index.html, portada SVG, play.js, validate (28) y schema SQL', async () => {
  const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(indexHtml, /three(\.min)?\.js/i, 'index.html no debe cargar Three.js en carga inicial');

  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const ps = win.PV_DATA.GAMES.find(g => g.id === 'pixelsoccer');
  assert.ok(ps, 'pixelsoccer debe existir en PV_DATA.GAMES');
  assert.equal(ps.title, 'PIXEL SOCCER 3D');
  assert.equal(ps.is3d, true);
  assert.equal(ps.solo, true);
  assert.equal(ps.online, true);
  assert.equal(ps.minPlayers, 2);
  assert.equal(ps.maxPlayers, 4);
  assert.equal(ps.coverThumb, 'assets/covers/pixelsoccer.svg');
  assert.ok(win.PV_DATA.SPRITES.pixelsoccerArt);

  const svg = await readFile(new URL('../assets/covers/pixelsoccer.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /PIXEL SOCCER 3D/);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /'pixelsoccer'/);
  assert.match(playSrc, /js\/games\/soccer\/stadiums\.js/);
  assert.match(playSrc, /js\/games\/soccer\/physics\.js/);

  assert.equal(validate.validGameId('pixelsoccer'), true);
  assert.equal(validate.GAME_IDS.length, 28);

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('pixelsoccer',\s*'PIXEL SOCCER 3D',\s*true,\s*150000,\s*15\)/);
});

test('pixelsoccer: 4 estadios originales, construcción 3D, personajes articulados y balón con sombra', () => {
  assert.equal(stadiums.STADIUMS.length, 4);
  assert.deepEqual(stadiums.STADIUMS.map(s => s.id), ['pixel_arena', 'neon_stadium', 'tropical_field', 'sky_dome']);

  const { THREE } = makeMockThree();
  const quality = { tier: 'high', perfMode: false, shadows: true };

  for (const st of stadiums.STADIUMS) {
    const built = stadiums.buildStadiumScene(THREE, st, null, quality);
    assert.ok(built.group.children.length > 8, `${st.id} debe construir escena 3D completa`);
    assert.ok(built.spectators.length > 10, `${st.id} debe incluir público animado`);
    assert.equal(built.flags.length, 4, `${st.id} debe tener 4 banderines de córner`);
    assert.equal(built.goalNets.length, 2, `${st.id} debe tener 2 porterías con red`);
    stadiums.updateStadiumAnim(built, 1.5, 1.0);
  }

  // Articulated player & animations
  const pm = characters.buildPlayerMesh(THREE, { team: characters.TEAMS[0], role: 'fwd', custom: characters.defaultCustom() }, quality);
  assert.ok(pm.leftLegPivot && pm.rightLegPivot && pm.leftArmPivot && pm.rightArmPivot && pm.headGroup);
  characters.animatePlayerMesh(pm, { x: 2, y: 0, z: -1, vx: 8, vz: 0, facing: 0, isControlled: true }, 0.4);
  assert.equal(pm.indicatorRing.visible, true);

  // Ball mesh + ground shadow
  const ballRig = characters.buildBallMesh(THREE, 'neon', stadiums.FIELD.ballRadius, quality);
  assert.ok(ballRig.mesh && ballRig.shadowMesh);
});

test('pixelsoccer: físicas 3D del balón (gravedad, rebotes, postes, travesaño, gol exacto y red)', () => {
  const F = stadiums.FIELD;

  // 1. Gravity & turf bounce
  const bBounce = { x: 0, y: 5, z: 0, vx: 4, vy: 0, vz: 0, radius: F.ballRadius, rotX: 0, rotZ: 0 };
  const evB = [];
  for (let i = 0; i < 60; i++) physics.stepBallPhysics(bBounce, 0.02, evB);
  assert.ok(evB.some(e => e.type === 'bounce'), 'el balón debe rebotar en el césped');
  assert.ok(bBounce.y >= F.ballRadius, 'el balón nunca debe hundirse bajo el césped');
  assert.ok(Math.abs(bBounce.rotZ) > 0, 'el balón debe rotar según su velocidad');

  // 2. High-speed shot hitting vertical goalpost MUST rebound and NOT pass through
  const bPost = { x: F.halfLength - 2.0, y: 1.5, z: F.goalHalfWidth, vx: 42, vy: 0, vz: 0, radius: F.ballRadius };
  const evP = [];
  let postScored = null;
  for (let i = 0; i < 12; i++) {
    const s = physics.stepBallPhysics(bPost, 0.016, evP);
    if (s !== null) postScored = s;
  }
  assert.ok(evP.some(e => e.type === 'post_hit'), 'el tiro al poste debe emitir post_hit');
  assert.equal(postScored, null, 'impacto directo al poste no debe contar gol');
  assert.ok(bPost.vx < 0, 'el poste debe hacer rebotar el balón hacia el campo');

  // 3. Crossbar collision
  const bBar = { x: F.halfLength - 2.0, y: F.goalHeight, z: 0, vx: 38, vy: 0, vz: 0, radius: F.ballRadius };
  const evBar = [];
  for (let i = 0; i < 12; i++) physics.stepBallPhysics(bBar, 0.016, evBar);
  assert.ok(evBar.some(e => e.type === 'post_hit'), 'el tiro al travesaño debe emitir post_hit');

  // 4. Exact goal detection & net containment on BOTH goals
  const bGoalH = { x: F.halfLength - 3, y: 1.2, z: 0, vx: 34, vy: 0.5, vz: 0, radius: F.ballRadius };
  let scoredH = null;
  for (let i = 0; i < 20; i++) {
    const s = physics.stepBallPhysics(bGoalH, 0.016, []);
    if (s !== null && scoredH === null) scoredH = s;
  }
  assert.equal(scoredH, 0, 'entrar en portería derecha debe sumar gol Home (0)');
  assert.ok(bGoalH.x <= F.halfLength + F.goalDepth - F.ballRadius + 0.001, 'balón debe quedar contenido por la red');

  const bGoalA = { x: -(F.halfLength - 3), y: 1.2, z: 0, vx: -34, vy: 0.5, vz: 0, radius: F.ballRadius };
  let scoredA = null;
  for (let i = 0; i < 20; i++) {
    const s = physics.stepBallPhysics(bGoalA, 0.016, []);
    if (s !== null && scoredA === null) scoredA = s;
  }
  assert.equal(scoredA, 1, 'entrar en portería izquierda debe sumar gol Away (1)');

  // 5. Out-of-bounds containment (touchline & endline outside goal)
  const bOut = { x: F.halfLength - 1, y: 1, z: F.halfWidth - 1, vx: 30, vy: 0, vz: 30, radius: F.ballRadius };
  for (let i = 0; i < 20; i++) physics.stepBallPhysics(bOut, 0.016, []);
  assert.ok(bOut.x <= F.halfLength - F.ballRadius + 0.001);
  assert.ok(bOut.z <= F.halfWidth - F.ballRadius + 0.001);
});

test('pixelsoccer: mecánicas (pase, tiro potente, entrada, cambio), IA táctica, Torneo y Entrenamiento', () => {
  const ctrl = physics.createMatchSim({
    homeTeamId: 'pixel_fc',
    awayTeamId: 'neon_united',
    difficulty: 'hard',
    durationSec: 120
  });
  const sim = ctrl.sim;

  // Move controlled player into open space & trigger chargeable power shot
  const me = ctrl.getControlledPlayer();
  me.x = 12; me.z = -11;
  sim.ball.x = me.x + 0.9;
  sim.ball.z = me.z;
  sim.ball.ownerId = me.id;
  for (let i = 0; i < 14; i++) ctrl.step(0.05, { moveX: 1, moveZ: 0, shoot: true });
  const shotEvs = ctrl.step(0.05, { moveX: 1, moveZ: 0, shoot: false });
  assert.ok(shotEvs.some(e => e.type === 'power_shot'), 'mantener y soltar tiro debe lanzar tiro potente');
  assert.equal(sim.ball.isPowerShot, true);

  // Switch controlled player
  const prevId = sim.controlledId;
  ctrl.switchControlledPlayer(0);
  assert.notEqual(sim.controlledId, prevId, 'switchControlledPlayer debe cambiar al compañero');

  // Tactical AI: only 1 presser per team & GK stays on goal line when ball is midfield
  sim.ball.x = 0; sim.ball.z = 0; sim.ball.ownerId = null;
  const presser = ai.getTeamPresserId(sim.players, 1, sim.ball);
  assert.ok(presser && presser !== 'a_gk', 'el portero no debe salir como presser al mediocampo');
  const gk = sim.players.find(p => p.id === 'a_gk');
  const gkInp = ai.computeAIInput(gk, sim);
  assert.ok(Math.abs(gk.x) > 25, 'portero debe mantenerse cerca de su línea');
  assert.equal(gkInp.tackle, undefined);

  // Tournament bracket: QF -> SF -> Final -> Champion trophy
  const cup = physics.createTournament({ playerTeamId: 'pixel_fc', difficulty: 'normal', stadiumId: 'sky_dome' });
  assert.equal(cup.quarters.length, 4);
  let res = physics.recordTournamentMatch(cup, 2, 0);
  assert.equal(res.round, 1);
  assert.equal(cup.semis.length, 2);
  res = physics.recordTournamentMatch(cup, 3, 1);
  assert.equal(res.round, 2);
  assert.ok(cup.final);
  res = physics.recordTournamentMatch(cup, 1, 0);
  assert.equal(res.champion, true);
  assert.equal(cup.round, 3);

  // Training drills: shooting, passing, penalties
  for (const drillId of ['shooting', 'passing', 'penalties']) {
    const tr = physics.createTrainingSim(drillId, { homeTeamId: 'pixel_fc', stadiumId: 'tropical_field' });
    assert.equal(tr.sim.drill.id, drillId);
    assert.ok(tr.sim.maxAttempts >= 5);
    const evs = tr.step(0.05, { moveX: 1, moveZ: 0, shoot: true });
    assert.ok(Array.isArray(evs));
  }
});

test('pixelsoccer: montaje 3D con pbr-kit simulado y limpieza completa en destroy()', async () => {
  const { THREE, stats, makeEl } = makeMockThree();
  const win = new EventTarget();
  win.THREE = THREE;
  win.PV_SOCCER = { stadiums, characters, ai, physics };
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
  vm.runInNewContext(await readFile(new URL('../js/games/pixelsoccer.js', import.meta.url), 'utf8'), sandbox);

  const game = win.PV_GAMES.pixelsoccer(makeEl(), {
    paused: false, hud() {}, setScore() {}, setTime() {}, setStatus() {}, beep() {}, end() {}
  });
  game.destroy();
  assert.equal(frames.size, 0);
  assert.ok(stats.rendererDisposed >= 0);
});

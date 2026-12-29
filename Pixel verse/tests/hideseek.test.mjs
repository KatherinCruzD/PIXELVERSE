import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');
const games = require('../server/games');
const { RoomManager } = require('../server/realtime/roomManager');
const { HideSeekGame, MAP_BOUNDS, CATCH_RANGE } = require('../server/games/hideseek');

function makeCtx(playerCount, startNow = 1000) {
  let now = startNow;
  const sent = [];
  const broadcasts = [];
  const players = Array.from({ length: playerCount }, (_, i) => ({
    userId: `u${i + 1}`,
    name: `P${i + 1}`,
    avatar: 'astro'
  }));
  const ctx = {
    roomCode: 'HDSK23',
    matchId: 'match-hs-1',
    gameId: 'hideseek',
    seed: 987654,
    players,
    now: () => now,
    send(uid, event, payload) { sent.push({ uid, event, payload }); },
    broadcast(event, payload) { broadcasts.push({ event, payload }); },
    sendToOthers() {}
  };
  return {
    ctx,
    players,
    sent,
    broadcasts,
    getNow: () => now,
    advance(ms) { now += ms; return now; }
  };
}

test('hideseek: registro completo en catálogo, portada SVG, online.js, backend y schema SQL', async () => {
  const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(indexHtml, /three(\.min)?\.js/i, 'index.html no debe cargar Three.js al inicio');

  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const hs = win.PV_DATA.GAMES.find(g => g.id === 'hideseek');
  assert.ok(hs, 'hideseek debe existir en PV_DATA.GAMES');
  assert.equal(hs.title, 'HIDE & SEEK 3D');
  assert.equal(hs.online, true);
  assert.equal(hs.solo, false);
  assert.equal(hs.is3d, true);
  assert.equal(hs.minPlayers, 2);
  assert.equal(hs.maxPlayers, 8);
  assert.equal(hs.coverThumb, 'assets/covers/hideseek.svg');
  assert.ok(win.PV_DATA.SPRITES.hideseekArt);

  const svg = await readFile(new URL('../assets/covers/hideseek.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /<\/svg>/);

  const onlineSrc = await readFile(new URL('../js/online.js', import.meta.url), 'utf8');
  assert.match(onlineSrc, /hideseek:\s*true/);
  assert.match(onlineSrc, /seeker_win:/);
  assert.match(onlineSrc, /hiders_win:/);

  assert.equal(validate.validGameId('hideseek'), true);
  assert.equal(validate.GAME_TITLES.hideseek, 'HIDE & SEEK 3D');
  assert.equal(validate.GAME_IDS.length, 28);
  assert.ok(games.hideseek, 'hideseek debe estar registrado en server/games/index.js');
  assert.equal(games.hideseek.minPlayers, 2);
  assert.equal(games.hideseek.maxPlayers, 8);

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('hideseek',\s*'HIDE & SEEK 3D',\s*true,\s*5000,\s*15\)/);
});

test('hideseek: roles, fase escondite -> búsqueda, anti-trampa, movimiento y victoria del buscador', () => {
  const harness = makeCtx(4, 10000);
  const game = new HideSeekGame(harness.ctx, {
    seekerId: 'u1',
    gameOptions: { hideTimeSec: 25, seekTimeSec: 120 }
  });

  // 1 Seeker, 3 Hiders
  assert.equal(game.phase, 'hiding');
  assert.equal(game.seekerId, 'u1');
  assert.equal(game.totalHiders, 3);
  const sViewHide = game.getState('u1');
  assert.equal(sViewHide.seekerBlind, true);
  for (const p of sViewHide.players) {
    if (p.userId !== 'u1') {
      assert.equal(p.hidden, true, 'seeker must not receive hider positions while hiding');
      assert.equal(p.x, null);
    }
  }

  // Seeker cannot walk out of gazebo during hiding
  const moveRes = game.action('u1', 'move', { x: 20, y: 4, z: 20, yaw: 1.2, anim: 'run' }, harness.advance(100));
  assert.equal(moveRes.skipBroadcast, true);
  const seekerAfter = game.states.get('u1');
  assert.ok(Math.hypot(seekerAfter.x, seekerAfter.z) <= 2.21, 'seeker locked near center');
  assert.equal(seekerAfter.y, 0);

  // Hider moves and gets clamped to map bounds
  game.action('u2', 'move', { x: 99, y: 2, z: -99, yaw: 0.5, anim: 'run' }, harness.advance(100));
  const u2Pos = game.states.get('u2');
  assert.ok(u2Pos.x <= MAP_BOUNDS.maxX && u2Pos.z >= MAP_BOUNDS.minZ);

  // Tick flushes compact positions event and hides hiders from seeker
  harness.sent.length = 0;
  game.tick(harness.getNow());
  const posForSeeker = harness.sent.find(e => e.uid === 'u1' && e.payload.type === 'positions');
  const posForHider = harness.sent.find(e => e.uid === 'u2' && e.payload.type === 'positions');
  assert.ok(posForSeeker && posForSeeker.payload.players.length === 1);
  assert.ok(posForHider && posForHider.payload.players.length === 4);

  // Advance to seeking phase
  game.tick(harness.advance(26000));
  assert.equal(game.phase, 'seeking');
  assert.ok(harness.broadcasts.some(b => b.payload && b.payload.type === 'phase_seeking'));

  // Position hiders clearly for catch distance validation
  game.states.get('u1').x = 0; game.states.get('u1').y = 0; game.states.get('u1').z = 0;
  game.states.get('u2').x = 12; game.states.get('u2').y = 0; game.states.get('u2').z = 0;
  game.states.get('u3').x = 2.0; game.states.get('u3').y = 0; game.states.get('u3').z = 0;
  game.states.get('u4').x = 2.5; game.states.get('u4').y = 0; game.states.get('u4').z = 0;

  // Non-seeker cannot catch
  assert.throws(() => game.action('u2', 'catch', { targetId: 'u3' }, harness.getNow()), err => err.code === 'not_seeker');
  // Out-of-range catch rejected
  assert.throws(() => game.action('u1', 'catch', { targetId: 'u2' }, harness.getNow()), err => err.code === 'out_of_range');

  // Valid catch within CATCH_RANGE turns hider into spectator with separate chat channel
  assert.ok(CATCH_RANGE >= 2.0);
  game.action('u1', 'catch', { targetId: 'u3' }, harness.advance(100));
  assert.equal(game.states.get('u3').caught, true);
  assert.equal(game.states.get('u3').role, 'spectator');
  assert.equal(game.getChatChannel('u3'), 'spectator');
  assert.equal(game.getChatChannel('u1'), 'all');
  assert.deepEqual(game.getSpectatorIds(), ['u3']);

  // Catch remaining hiders -> seeker wins
  game.action('u1', 'catch', { targetId: 'u4' }, harness.advance(100));
  assert.equal(game.phase, 'seeking');
  game.states.get('u2').x = 1.5; game.states.get('u2').z = 0;
  game.action('u1', 'catch', { targetId: 'u2' }, harness.advance(100));
  assert.equal(game.phase, 'result');
  assert.equal(game.winner, 'seeker');
  assert.equal(game.endReason, 'seeker_win');

  const results = game.getResults();
  const winnerRow = results.find(r => r.userId === 'u1');
  assert.equal(winnerRow.outcome, 'win');
  assert.equal(winnerRow.rank, 1);

  game.tick(harness.advance(7000));
  assert.equal(game.finished, true);
});

test('hideseek: victoria de escondidos por tiempo y manejo de desconexiones/abandonos', () => {
  // Timeout -> Hiders win
  const h1 = makeCtx(3, 1000);
  const g1 = new HideSeekGame(h1.ctx, { seekerId: 'u1', hideMs: 500, seekMs: 1000, resultMs: 500 });
  g1.tick(h1.advance(600));
  assert.equal(g1.phase, 'seeking');
  g1.tick(h1.advance(1100));
  assert.equal(g1.phase, 'result');
  assert.equal(g1.winner, 'hiders');
  assert.equal(g1.endReason, 'hiders_win');
  const res1 = g1.getResults();
  assert.equal(res1.find(r => r.userId === 'u2').outcome, 'win');
  assert.equal(res1.find(r => r.userId === 'u3').outcome, 'win');
  assert.equal(res1.find(r => r.userId === 'u1').outcome, 'loss');

  // Seeker leaves -> Hiders win
  const h2 = makeCtx(3, 1000);
  const g2 = new HideSeekGame(h2.ctx, { seekerId: 'u1', hideMs: 500, seekMs: 5000, resultMs: 500 });
  g2.tick(h2.advance(600));
  g2.onLeave('u1', h2.advance(100));
  assert.equal(g2.winner, 'hiders');
  assert.equal(g2.endReason, 'seeker_left');

  // All hiders leave -> Seeker wins and finishes cleanly
  const h3 = makeCtx(2, 1000);
  const g3 = new HideSeekGame(h3.ctx, { seekerId: 'u1', hideMs: 500, seekMs: 5000, resultMs: 500 });
  g3.tick(h3.advance(600));
  g3.onLeave('u2', h3.advance(100));
  assert.equal(g3.winner, 'seeker');
  assert.equal(g3.finished, true);
});

test('RoomManager: gameOptions de hideseek y chat de sala con canal espectador', () => {
  const rm = new RoomManager({ cleanupIntervalMs: 0 });
  try {
    const c = rm.createRoom(
      { id: 'h', name: 'HOST', avatar: 'astro' },
      { gameId: 'hideseek', maxPlayers: 8, gameOptions: { hideTimeSec: 30, seekTimeSec: 180 } }
    );
    assert.equal(c.snapshot.gameOptions.hideTimeSec, 30);
    assert.equal(c.snapshot.gameOptions.seekTimeSec, 180);

    rm.joinRoom(c.snapshot.code, { id: 'p2', name: 'DOS', avatar: 'fox' });
    const upd = rm.setGameOptions(c.snapshot.code, 'h', { hideTimeSec: 20, seekTimeSec: 120 });
    assert.equal(upd.gameOptions.hideTimeSec, 20);
    assert.equal(upd.gameOptions.seekTimeSec, 120);

    assert.throws(() => rm.addChatMessage(c.snapshot.code, 'h', '   '), err => err.code === 'empty_message');
    const pub = rm.addChatMessage(c.snapshot.code, 'h', 'Listos!');
    const spec = rm.addChatMessage(c.snapshot.code, 'p2', 'Estoy viendo', { channel: 'spectator' });
    assert.equal(pub.channel, 'all');
    assert.equal(spec.channel, 'spectator');

    assert.equal(rm.getChatHistory(c.snapshot.code, { includeSpectator: false }).length, 1);
    assert.equal(rm.getChatHistory(c.snapshot.code, { includeSpectator: true }).length, 2);
  } finally {
    rm.dispose();
  }
});

test('hideseek cliente: mapa 3D, línea de visión, carga diferida y limpieza WebGL en destroy()', async () => {
  const stats = { geo: 0, mat: 0, tex: 0, renderer: 0, renders: 0 };
  class MockObj {
    constructor() {
      this.children = [];
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0 };
      this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.visible = true;
    }
    add(c) { this.children.push(c); }
    traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
    lookAt() {}
  }
  class MockGeo { dispose() { stats.geo++; } }
  class MockMat {
    constructor(opts) { this.map = opts && opts.map ? opts.map : null; }
    dispose() { stats.mat++; }
  }
  class MockTex { dispose() { stats.tex++; } }
  class MockMesh extends MockObj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class MockSprite extends MockObj { constructor(m) { super(); this.material = m; } }

  const makeEl = () => {
    const el = new EventTarget();
    el.className = ''; el.innerHTML = ''; el.textContent = ''; el.style = {};
    el.hidden = false; el.clientWidth = 800; el.clientHeight = 500; el.firstChild = null; el.children = [];
    el.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    el.appendChild = c => { el.children.push(c); if (!el.firstChild) el.firstChild = c; };
    el.insertBefore = c => { el.children.unshift(c); el.firstChild = c; };
    el.querySelector = () => makeEl();
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 120 });
    el.getContext = () => ({
      createLinearGradient: () => ({ addColorStop() {} }),
      fillRect() {}, clearRect() {}, strokeRect() {}, fillText() {}
    });
    return el;
  };

  const fakeRenderer = {
    domElement: makeEl(),
    shadowMap: {},
    setPixelRatio() {},
    setSize() {},
    render() { stats.renders++; },
    dispose() { stats.renderer++; }
  };

  const fakeTHREE = {
    Scene: class extends MockObj {},
    Color: class {},
    Fog: class {},
    PerspectiveCamera: class extends MockObj { updateProjectionMatrix() {} },
    WebGLRenderer: function () { return fakeRenderer; },
    HemisphereLight: MockObj,
    DirectionalLight: class extends MockObj { constructor() { super(); this.shadow = { mapSize: {}, camera: {} }; } },
    Group: MockObj,
    Mesh: MockMesh,
    Sprite: MockSprite,
    SpriteMaterial: MockMat,
    BoxGeometry: MockGeo,
    CylinderGeometry: MockGeo,
    PlaneGeometry: MockGeo,
    RingGeometry: MockGeo,
    SphereGeometry: MockGeo,
    MeshStandardMaterial: MockMat,
    MeshBasicMaterial: MockMat,
    CanvasTexture: MockTex,
    PCFSoftShadowMap: 2,
    DoubleSide: 2,
    SRGBColorSpace: 'srgb'
  };

  let registeredFactory = null;
  const frames = new Map();
  let fid = 0, now = 0;
  const win = new EventTarget();
  win.devicePixelRatio = 1;
  win.THREE = fakeTHREE;
  win.PV = {
    esc: s => String(s),
    loadThree: () => Promise.resolve(fakeTHREE),
    registerOnlineGame: (id, fn) => { if (id === 'hideseek') registeredFactory = fn; },
    net: { request: () => Promise.resolve({ messages: [] }) }
  };

  const sandbox = {
    window: win,
    document: { createElement: () => makeEl(), body: { classList: { contains: () => false } } },
    AbortController,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: k => frames.delete(k)
  };

  vm.runInNewContext(await readFile(new URL('../js/online-games/hideseek.js', import.meta.url), 'utf8'), sandbox);
  assert.ok(registeredFactory, 'hideseek view factory must register');

  const map = registeredFactory._buildMap();
  assert.ok(map.solids.length >= 20, 'park map must have real cover');
  assert.ok(map.ramps.length >= 2, 'park map must have elevated ramps');
  assert.ok(map.bushes.length >= 5, 'park map must have walkthrough bushes');
  assert.equal(registeredFactory._hasLineOfSight(0, 1.4, -5, 0, 1.4, 5, map), true);
  assert.equal(registeredFactory._hasLineOfSight(-16, 1.4, -20, -16, 1.4, -10, map), false, 'north wall of NW tower must block LOS');

  const fakeSocket = new EventTarget();
  fakeSocket.on = (ev, fn) => fakeSocket.addEventListener(ev, fn);
  fakeSocket.off = (ev, fn) => fakeSocket.removeEventListener(ev, fn);
  fakeSocket.emit = () => {};

  const view = registeredFactory({
    me: 'u1', matchId: 'm1', roomCode: 'HDSK23', socket: fakeSocket,
    mountEl: makeEl(),
    remaining: () => 60000,
    action: () => Promise.resolve({ ok: true }),
    sfx() {}, toast() {}
  });

  await Promise.resolve();
  await Promise.resolve();

  view.update({
    phase: 'seeking', endsAt: Date.now() + 60000, remainingHiders: 1, totalHiders: 1,
    you: { isSeeker: true, isSpectator: false, x: 0, y: 0, z: 0, yaw: 0 },
    players: [
      { userId: 'u1', name: 'SEEK', role: 'seeker', originalRole: 'seeker', x: 0, y: 0, z: 0, yaw: 0, anim: 'idle' },
      { userId: 'u2', name: 'HIDE', role: 'hider', originalRole: 'hider', x: 10, y: 0, z: 0, yaw: 0, anim: 'run' }
    ]
  });

  const entry = frames.entries().next().value;
  if (entry) { now += 16; frames.delete(entry[0]); entry[1](now); }
  assert.ok(stats.renders >= 1);

  view.destroy();
  assert.equal(frames.size, 0, 'destroy() must cancel rAF');
  assert.equal(stats.renderer, 1, 'destroy() must call renderer.dispose()');
  assert.ok(stats.geo > 0 && stats.mat > 0 && stats.tex > 0, 'destroy() must dispose geometries, materials and textures');
});

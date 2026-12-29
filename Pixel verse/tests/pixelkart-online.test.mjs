import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const tracks = require('../js/games/kart/tracks');
const vehicles = require('../js/games/kart/vehicles');
const physics = require('../js/games/kart/physics');
const serverGames = require('../server/games');
const { RoomManager } = require('../server/realtime/roomManager');
const { PixelKartGame } = require('../server/games/pixelkart');
const { createPixelverseServer } = require('../server/app');

const silentLogger = { log() {}, info() {}, warn() {}, error() {} };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function makeCtx(playerCount, startNow = 1000) {
  let now = startNow;
  const sent = [];
  const broadcasts = [];
  const players = Array.from({ length: playerCount }, (_, i) => ({
    userId: `u${i + 1}`,
    name: `PILOT${i + 1}`,
    avatar: 'astro',
    kartVehicle: i % 2 === 0 ? 'turbo_bolt' : 'apex_gt'
  }));
  const ctx = {
    roomCode: 'KART88',
    matchId: 'match-pk-1',
    gameId: 'pixelkart',
    seed: 123456,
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

function driveSamples(game, userId, sampleIndices, advance, extra = {}) {
  const tr = game.track;
  let lastRes;
  for (const idx of sampleIndices) {
    const s = tr.samples[((idx % tr.samples.length) + tr.samples.length) % tr.samples.length];
    lastRes = game.action(userId, 'state', Object.assign({
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: Math.atan2(-s.tx, -s.tz),
      speed: 38,
      steer: 0.1,
      drift: false,
      boost: false
    }, extra), advance(250));
  }
  return lastRes;
}

test('pixelkart online: registro en server/games, economy HYBRID_SOLO_GAMES, online.js y rooms.js', async () => {
  assert.ok(serverGames.pixelkart, 'pixelkart debe estar registrado en server/games');
  assert.equal(serverGames.pixelkart.minPlayers, 2);
  assert.equal(serverGames.pixelkart.maxPlayers, 8);

  const onlineSrc = await readFile(new URL('../js/online.js', import.meta.url), 'utf8');
  assert.match(onlineSrc, /pixelkart:\s*true/);
  assert.match(onlineSrc, /race_complete:/);
  assert.match(onlineSrc, /race_timeout:/);
  assert.match(onlineSrc, /opponents_left:/);

  const ecoSrc = await readFile(new URL('../server/services/economy.js', import.meta.url), 'utf8');
  assert.match(ecoSrc, /const HYBRID_SOLO_GAMES = new Set\(\[[^\]]*'pixelkart'[^\]]*\]\)/);

  const pkSoloSrc = await readFile(new URL('../js/games/pixelkart.js', import.meta.url), 'utf8');
  assert.match(pkSoloSrc, /data-online-game="pixelkart"/);
  assert.doesNotMatch(pkSoloSrc, /pk-soon-btn.*disabled/);
});

test('PixelKartGame unidad: parrilla 8 sin superposición, countdown, anti-trampa, vueltas reales, timeout y abandono', () => {
  // 1. 8-player grid with zero overlap
  const h = makeCtx(8, 10000);
  const g = new PixelKartGame(h.ctx, {
    players: h.players,
    gameOptions: { kartTrack: 'forest', kartMode: 'standard', kartLaps: 2 },
    countdownMs: 3000,
    finishGraceMs: 20000,
    resultMs: 2000
  });
  assert.equal(g.phase, 'countdown');
  const racerList = Array.from(g.racers.values());
  assert.equal(racerList.length, 8);
  for (let i = 0; i < racerList.length; i++) {
    for (let j = i + 1; j < racerList.length; j++) {
      const d = Math.hypot(racerList[i].x - racerList[j].x, racerList[i].z - racerList[j].z);
      assert.ok(d > 3.0, `slots ${i} y ${j} demasiado cerca (${d.toFixed(2)} u)`);
    }
  }

  // Movement during countdown keeps racers locked on grid
  const x0 = g.racers.get('u1').x;
  const cdRes = g.action('u1', 'state', { x: 100, y: 0, z: 100, yaw: 0, speed: 40 }, h.advance(200));
  assert.equal(cdRes.skipBroadcast, true);
  assert.equal(g.racers.get('u1').x, x0);

  // Advance past countdown -> racing
  g.tick(h.advance(3100));
  assert.equal(g.phase, 'racing');
  assert.ok(h.broadcasts.some(b => b.payload && b.payload.type === 'race_go'));

  // Reject fake finish / skip_lap
  assert.throws(() => g.action('u1', 'finish', {}, h.getNow()), err => err.code === 'invalid_action');
  assert.throws(() => g.action('u1', 'skip_lap', {}, h.getNow()), err => err.code === 'invalid_action');

  // Client-supplied lap/checkpoint/finished must be ignored; teleporting to start line does NOT count a lap
  const n = g.track.samples.length;
  g.action('u1', 'state', {
    x: g.track.samples[2].x, y: 0, z: g.track.samples[2].z, yaw: 0,
    speed: 45, lap: 2, checkpoint: 7, finished: true
  }, h.advance(200));
  assert.equal(g.racers.get('u1').lap, 1);
  assert.equal(g.racers.get('u1').finished, false);

  // Drive full valid lap 1 and lap 2 using small forward steps along track samples
  const stepSeq = [];
  for (let i = 4; i <= n; i += 4) stepSeq.push(i % n);
  stepSeq.push(2);
  driveSamples(g, 'u1', stepSeq, h.advance, { drift: true, boost: true });
  assert.equal(g.racers.get('u1').lap, 2, 'vuelta 1 válida debe incrementar a vuelta 2');

  driveSamples(g, 'u1', stepSeq, h.advance);
  assert.equal(g.racers.get('u1').finished, true, 'vuelta 2 válida debe finalizar piloto u1');
  assert.ok(g.finishDeadlineAt !== null, 'debe activarse temporizador límite tras llegar 1º');

  // Other racers do not finish -> grace timeout ends race cleanly
  g.tick(h.advance(21000));
  assert.equal(g.phase, 'result');
  assert.equal(g.endReason, 'race_timeout');
  g.tick(h.advance(2500));
  assert.equal(g.finished, true);
  const res = g.getResults();
  assert.equal(res[0].userId, 'u1');
  assert.equal(res[0].outcome, 'win');

  // 2. All opponents leave -> remaining player wins cleanly
  const h2 = makeCtx(2, 1000);
  const g2 = new PixelKartGame(h2.ctx, { players: h2.players, countdownMs: 0 });
  g2.onLeave('u2', h2.advance(500), 'leave');
  assert.equal(g2.finished, true);
  assert.equal(g2.endReason, 'opponents_left');
  assert.equal(g2.getResults().find(r => r.userId === 'u1').outcome, 'win');
  assert.equal(g2.getResults().find(r => r.userId === 'u2').outcome, 'dnf');
});

test('RoomManager: gameOptions de pixelkart y selección/validación de vehículo por modo', () => {
  const rm = new RoomManager({ cleanupIntervalMs: 0 });
  try {
    const cr = rm.createRoom(
      { id: 'h', name: 'HOST', avatar: 'astro' },
      { gameId: 'pixelkart', maxPlayers: 8, gameOptions: { kartTrack: 'cyber', kartMode: 'standard', kartLaps: 2 } }
    );
    assert.equal(cr.snapshot.gameOptions.kartTrack, 'cyber');
    assert.equal(cr.snapshot.gameOptions.kartMode, 'standard');
    assert.equal(cr.snapshot.gameOptions.kartLaps, 2);
    assert.equal(cr.snapshot.players[0].kartVehicle, 'turbo_bolt');

    rm.joinRoom(cr.snapshot.code, { id: 'p2', name: 'DOS', avatar: 'fox' });
    const vRes = rm.setPlayerVehicle(cr.snapshot.code, 'p2', 'drift_fox');
    assert.equal(vRes.players.find(p => p.userId === 'p2').kartVehicle, 'drift_fox');

    // Hover vehicle rejected in standard mode
    assert.throws(() => rm.setPlayerVehicle(cr.snapshot.code, 'p2', 'hyper_pulse'), e => e.code === 'invalid_vehicle');

    // Switching to neon mode normalizes everyone's vehicle to hover
    const nRes = rm.setGameOptions(cr.snapshot.code, 'h', { kartMode: 'neon' });
    assert.equal(nRes.players.every(p => p.kartVehicle === 'hyper_pulse' || p.kartVehicle === 'void_glider'), true);
    assert.throws(() => rm.setPlayerVehicle(cr.snapshot.code, 'p2', 'apex_gt'), e => e.code === 'invalid_vehicle');
    const hv = rm.setPlayerVehicle(cr.snapshot.code, 'p2', 'void_glider');
    assert.equal(hv.players.find(p => p.userId === 'p2').kartVehicle, 'void_glider');
  } finally {
    rm.dispose();
  }
});

test('PIXEL KART online E2E: 2 clientes Socket.IO (sala, opciones, vehículo, countdown, anti-trampa, reconexión y meta)', async () => {
  const server = await createPixelverseServer({
    databaseUrl: '',
    pgliteDir: 'memory://',
    supabaseUrl: '',
    allowLegacyCookieAuth: true,
    port: 0,
    host: '127.0.0.1',
    cookieSecure: false,
    clientOrigins: '',
    logger: silentLogger,
    gameTickMs: 50,
    roomGraceMs: 5000
  });
  const { port } = await server.listen(0);
  const base = 'http://127.0.0.1:' + port;
  const sockets = [];

  async function api(method, path, body) {
    const headers = {};
    let payload;
    if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + path, { method, headers, body: payload });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    const sc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return { status: res.status, json, cookie: sc.length ? sc[0].split(';')[0] : null };
  }
  async function guest(prefix) {
    const name = (prefix + Math.random().toString(36).slice(2, 6)).toUpperCase().slice(0, 16);
    const r = await api('POST', '/api/auth/guest', { name });
    assert.equal(r.status, 201);
    return { name, cookie: r.cookie, user: r.json.user };
  }
  function connect(cookie) {
    return new Promise((resolve, reject) => {
      const socket = ioClient(base, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        timeout: 3000,
        extraHeaders: { Cookie: cookie }
      });
      const timer = setTimeout(() => { socket.close(); reject(new Error('connect timeout')); }, 4000);
      socket.once('connect', () => { clearTimeout(timer); sockets.push(socket); resolve(socket); });
      socket.once('connect_error', err => { clearTimeout(timer); socket.close(); reject(err); });
    });
  }
  function emitAck(socket, event, payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ack timeout for ' + event)), 3500);
      socket.emit(event, payload, res => { clearTimeout(timer); resolve(res); });
    });
  }
  function waitForEvent(socket, event, predicate = () => true, timeout = 6000, label = event) {
    return new Promise((resolve, reject) => {
      const on = data => {
        let ok = false;
        try { ok = !!predicate(data); } catch (_) { ok = false; }
        if (ok) { clearTimeout(timer); socket.off(event, on); resolve(data); }
      };
      const timer = setTimeout(() => { socket.off(event, on); reject(new Error('timeout waiting for ' + label)); }, timeout);
      socket.on(event, on);
    });
  }

  try {
    const a = await guest('PKA');
    const b = await guest('PKB');
    const sa = await connect(a.cookie);
    const sb = await connect(b.cookie);

    // 1. Create private room, join, set track/mode/laps and per-player vehicles
    const cr = await emitAck(sa, 'room:create', {
      gameId: 'pixelkart', isPublic: false, maxPlayers: 8,
      gameOptions: { kartTrack: 'desert', kartMode: 'standard', kartLaps: 2 }
    });
    assert.equal(cr.ok, true);
    const code = cr.room.code;
    const joinB = await emitAck(sb, 'room:join', { code });
    assert.equal(joinB.ok, true);
    const tokenB = joinB.token;

    const vehA = await emitAck(sa, 'room:setVehicle', { vehicleId: 'apex_gt' });
    assert.equal(vehA.ok, true);
    const vehB = await emitAck(sb, 'room:setVehicle', { vehicleId: 'drift_fox' });
    assert.equal(vehB.ok, true);
    assert.equal(vehB.room.players.find(p => p.userId === b.user.id).kartVehicle, 'drift_fox');

    // Incompatible hovercraft rejected in standard mode
    const badVeh = await emitAck(sb, 'room:setVehicle', { vehicleId: 'hyper_pulse' });
    assert.equal(badVeh.ok, false);
    assert.equal(badVeh.error, 'invalid_vehicle');

    // 2. Start race with synchronized countdown -> racing
    await emitAck(sa, 'room:ready', { ready: true });
    await emitAck(sb, 'room:ready', { ready: true });
    const startAP = waitForEvent(sa, 'game:state', d => d.state && d.state.phase === 'countdown', 4000, 'countdown A');
    const startBP = waitForEvent(sb, 'game:state', d => d.state && d.state.phase === 'countdown', 4000, 'countdown B');
    const stRes = await emitAck(sa, 'room:start', {});
    assert.equal(stRes.ok, true, JSON.stringify(stRes));
    const sA = await startAP;
    await startBP;
    const matchId = sA.matchId;
    assert.equal(sA.state.trackId, 'desert');
    assert.equal(sA.state.totalLaps, 2);

    const goAP = waitForEvent(sa, 'game:event', ev => ev.type === 'race_go', 6000, 'race_go A');
    const goBP = waitForEvent(sb, 'game:event', ev => ev.type === 'race_go', 6000, 'race_go B');
    await Promise.all([goAP, goBP]);

    // 3. Reject fraudulent finish and lap skip, then sync positions/drift & advance real checkpoints
    const fakeFin = await emitAck(sa, 'game:action', { matchId, type: 'finish', payload: {} });
    assert.equal(fakeFin.ok, false);
    assert.equal(fakeFin.error, 'invalid_action');

    const tr = tracks.getTrack('desert');
    const n = tr.samples.length;
    await emitAck(sa, 'game:action', {
      matchId, type: 'state',
      payload: { x: tr.samples[2].x, y: tr.samples[2].y, z: tr.samples[2].z, yaw: 0, speed: 40, lap: 2, checkpoint: 7, drift: true, finished: true }
    });

    const racersEvP = waitForEvent(sb, 'game:event', ev => ev.type === 'racers' && Array.isArray(ev.racers), 3000, 'racers broadcast');
    const racersEv = await racersEvP;
    const aRow = racersEv.racers.find(x => x.id === a.user.id);
    assert.ok(aRow, 'B recibe posición de A');
    assert.equal(aRow.lap, 1, 'salto fraudulento de vuelta debe ser rechazado');
    assert.equal(aRow.fin, false, 'finish fraudulento debe ser rechazado');
    assert.equal(aRow.drift, true, 'estado de derrape sincronizado');

    // Drive A and B smoothly through checkpoints (step 6 samples, well within anti-teleport limit)
    async function driveStep(sock, idx, drift = false) {
      const s = tr.samples[((idx % n) + n) % n];
      const ack = await emitAck(sock, 'game:action', {
        matchId, type: 'state',
        payload: { x: s.x, y: s.y, z: s.z, yaw: Math.atan2(-s.tx, -s.tz), speed: 42, steer: drift ? 0.5 : 0, drift, boost: !drift }
      });
      assert.equal(ack.ok, true, JSON.stringify(ack));
    }

    // Advance B partway through lap 1 (to sample 96, checkpoint 4) before disconnecting
    for (let i = 3; i <= 96; i += 3) {
      await driveStep(sb, i, true);
      await sleep(28);
    }

    // 4. Disconnect B mid-race, verify A sees B disconnected without aborting race, then rejoin B
    const bDiscP = waitForEvent(sa, 'game:state', d => d.state && d.state.players.some(p => p.userId === b.user.id && p.connected === false), 4000, 'B disconnected');
    sb.close();
    await bDiscP;

    // A completes lap 1 while B is offline
    const lap1AP = waitForEvent(sa, 'game:event', ev => ev.type === 'lap' && ev.userId === a.user.id && ev.lap === 2, 8000, 'A lap 2');
    for (let i = 3; i <= n; i += 3) {
      await driveStep(sa, i, false);
      await sleep(28);
    }
    await driveStep(sa, 2, false);
    await lap1AP;

    // Reconnect B via room:rejoin and confirm vehicle, lap & checkpoint preserved
    const sb2 = await connect(b.cookie);
    const syncBP = waitForEvent(sb2, 'game:state', d => d.state && d.state.you && d.state.you.vehicleId === 'drift_fox', 4000, 'B rejoin sync');
    const rej = await emitAck(sb2, 'room:rejoin', { code, token: tokenB });
    assert.equal(rej.ok, true);
    const syncB = await syncBP;
    assert.equal(syncB.state.you.vehicleId, 'drift_fox');
    assert.equal(syncB.state.you.lap, 1);
    assert.ok(syncB.state.you.checkpoint >= 3, `checkpoint de B debe preservarse (${syncB.state.you.checkpoint})`);

    // 5. Complete race with both A (1st) and B (2nd), verify official standings & clean lobby return
    const endAP = waitForEvent(sa, 'game:ended', d => d.reason === 'race_complete', 15000, 'game:ended A');
    const endBP = waitForEvent(sb2, 'game:ended', d => d.reason === 'race_complete', 15000, 'game:ended B');
    const lobbyP = waitForEvent(sa, 'room:state', d => d.state === 'lobby' && d.lastMatch && d.lastMatch.status === 'finished', 15000, 'return to lobby');

    // A finishes lap 2
    for (let i = 5; i <= n; i += 3) {
      await driveStep(sa, i, false);
      await sleep(28);
    }
    await driveStep(sa, 2, false);

    // B finishes lap 1 from 96 -> end -> lap 2
    for (let i = 99; i <= n; i += 3) {
      await driveStep(sb2, i, true);
      await sleep(28);
    }
    await driveStep(sb2, 2, false);
    for (let i = 5; i <= n; i += 3) {
      await driveStep(sb2, i, false);
      await sleep(28);
    }
    await driveStep(sb2, 2, false);

    const [endA, endB, lobbySnap] = await Promise.all([endAP, endBP, lobbyP]);
    assert.equal(endA.aborted, false);
    assert.equal(endA.reason, 'race_complete');
    assert.equal(endB.reason, 'race_complete');
    assert.equal(endA.results[0].userId, a.user.id);
    assert.equal(endA.results[0].outcome, 'win');
    assert.equal(endA.results[0].rank, 1);
    assert.equal(endA.results[1].userId, b.user.id);
    assert.equal(endA.results[1].rank, 2);
    assert.ok(endA.results[0].finishMs > 0 && endA.results[1].finishMs >= endA.results[0].finishMs);
    assert.equal(lobbySnap.state, 'lobby');
    assert.equal(lobbySnap.lastMatch.gameId, 'pixelkart');
  } finally {
    sockets.forEach(s => { try { s.close(); } catch (_) {} });
    await server.close();
  }
});

test('pixelkart cliente online: carga diferida Three.js + pbr-kit, etiquetas rivales, interpolación y limpieza WebGL', async () => {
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
    remove(c) { this.children = this.children.filter(x => x !== c); }
    traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
    lookAt() {}
  }
  class MockGeo { setAttribute() {} setIndex() {} computeVertexNormals() {} dispose() { stats.geo++; } }
  class MockMat {
    constructor(opts) { this.emissiveIntensity = 0; this.map = opts && opts.map ? opts.map : null; }
    dispose() { stats.mat++; }
  }
  class MockTex {
    constructor() { this.repeat = { set() {} }; this.offset = { set() {} }; }
    dispose() { stats.tex++; }
  }
  class MockMesh extends MockObj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class MockSprite extends MockObj { constructor(m) { super(); this.material = m; } }

  const makeEl = () => {
    const el = new EventTarget();
    el.innerHTML = ''; el.className = ''; el.textContent = ''; el.style = { setProperty() {} };
    el.hidden = false; el.clientWidth = 800; el.clientHeight = 500; el.children = []; el.firstChild = null;
    el.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    el.setAttribute = () => {};
    el.appendChild = c => { el.children.push(c); if (!el.firstChild) el.firstChild = c; };
    el.insertBefore = c => { el.children.unshift(c); el.firstChild = c; };
    el.removeChild = c => { el.children = el.children.filter(x => x !== c); };
    el.querySelector = () => makeEl();
    el.querySelectorAll = () => [];
    el.getContext = () => new Proxy({
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} })
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return el;
  };

  const fakeTHREE = {
    Scene: class extends MockObj {}, Color: class {}, Vector3: class {}, Fog: class {}, FogExp2: class {},
    PerspectiveCamera: class extends MockObj { constructor(fov) { super(); this.fov = fov; } updateProjectionMatrix() {} },
    WebGLRenderer: function () { return { domElement: makeEl(), shadowMap: {}, setPixelRatio() {}, setSize() {}, render() { stats.renders++; }, dispose() { stats.renderer++; } }; },
    HemisphereLight: MockObj, DirectionalLight: class extends MockObj { constructor() { super(); this.shadow = { mapSize: {}, camera: {} }; } },
    Group: MockObj, Mesh: MockMesh, Points: MockMesh, Sprite: MockSprite, SpriteMaterial: MockMat,
    BufferGeometry: MockGeo, BufferAttribute: class {}, BoxGeometry: MockGeo, CylinderGeometry: MockGeo,
    TorusGeometry: MockGeo, PlaneGeometry: MockGeo, ConeGeometry: MockGeo, SphereGeometry: MockGeo,
    MeshStandardMaterial: MockMat, MeshBasicMaterial: MockMat, ShaderMaterial: MockMat, CanvasTexture: MockTex,
    DoubleSide: 2, BackSide: 1, RepeatWrapping: 1000, AdditiveBlending: 2, PCFSoftShadowMap: 2, SRGBColorSpace: 'srgb', ACESFilmicToneMapping: 4
  };

  let registeredFactory = null;
  let threeLoaded = false, pbrLoaded = false;
  const frames = new Map();
  let fid = 0, now = 0;

  const win = new EventTarget();
  win.THREE = fakeTHREE;
  win.PV_KART = { tracks, vehicles, physics };
  win.PV = {
    loadThree: () => { threeLoaded = true; return Promise.resolve(fakeTHREE); },
    loadPbrKit: () => { pbrLoaded = true; return Promise.resolve(win.PV_PBR); },
    loadGame: () => Promise.resolve(true),
    registerOnlineGame: (id, fn) => { if (id === 'pixelkart') registeredFactory = fn; }
  };

  const sandbox = {
    window: win,
    document: { createElement: () => makeEl(), body: { classList: { contains: () => false } } },
    AbortController,
    Float32Array,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: id => frames.delete(id)
  };

  vm.runInNewContext(await readFile(new URL('../js/games/pbr-kit.js', import.meta.url), 'utf8'), sandbox);
  vm.runInNewContext(await readFile(new URL('../js/online-games/pixelkart.js', import.meta.url), 'utf8'), sandbox);
  assert.ok(registeredFactory, 'pixelkart online view must register');

  const view = registeredFactory({
    me: 'u1', matchId: 'm1', roomCode: 'KART88',
    socket: { emit() {} },
    mountEl: makeEl(),
    remaining: () => 2500,
    serverNow: () => 1000,
    action: () => Promise.resolve({ ok: true }),
    sfx() {}, toast() {}
  });

  await new Promise(r => setImmediate(r));
  assert.equal(threeLoaded, true);
  assert.equal(pbrLoaded, true);

  view.update({
    phase: 'racing', trackId: 'forest', mode: 'standard', totalLaps: 2,
    countdownEndsAt: 0, raceStartedAt: 500,
    you: { slotIdx: 0, vehicleId: 'apex_gt', x: 0, y: 0, z: 0, yaw: 0, speed: 0, lap: 1, checkpoint: 0, rank: 1, finished: false },
    players: [
      { userId: 'u1', name: 'UNO', vehicleId: 'apex_gt', x: 0, y: 0, z: 0, yaw: 0, speed: 0, lap: 1, rank: 1, connected: true },
      { userId: 'u2', name: 'DOS', vehicleId: 'drift_fox', x: 4, y: 0, z: -2, yaw: 0, speed: 15, lap: 1, rank: 2, connected: true }
    ]
  });

  view.event({
    type: 'racers',
    racers: [
      { id: 'u1', x: 0, y: 0, z: 0, yaw: 0, speed: 10, steer: 0, drift: false, boost: false, lap: 1, cp: 0, rank: 2, conn: true, fin: false },
      { id: 'u2', x: 5, y: 0, z: -10, yaw: 0.2, speed: 24, steer: 0.3, drift: true, boost: true, lap: 1, cp: 1, rank: 1, conn: false, fin: false }
    ]
  });

  const entry = frames.entries().next().value;
  if (entry) { now += 16; frames.delete(entry[0]); entry[1](now); }
  assert.ok(stats.renders >= 1);

  view.destroy();
  assert.equal(frames.size, 0, 'destroy() must cancel rAF');
  assert.equal(stats.renderer, 1, 'destroy() must dispose renderer');
  assert.ok(stats.geo > 0 && stats.mat > 0 && stats.tex > 0, 'destroy() must dispose WebGL resources');
});

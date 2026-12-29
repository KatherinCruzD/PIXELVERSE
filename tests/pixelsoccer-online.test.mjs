import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const stadiums = require('../js/games/soccer/stadiums');
const characters = require('../js/games/soccer/characters');
const ai = require('../js/games/soccer/ai');
const physics = require('../js/games/soccer/physics');
const serverGames = require('../server/games');
const { RoomManager } = require('../server/realtime/roomManager');
const { PixelSoccerGame } = require('../server/games/pixelsoccer');
const { createPixelverseServer } = require('../server/app');

const silentLogger = { log() {}, info() {}, warn() {}, error() {} };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function makeCtx(playerList, startNow = 1000) {
  let now = startNow;
  const sent = [];
  const broadcasts = [];
  const ctx = {
    roomCode: 'SOCR88',
    matchId: 'match-ps-1',
    gameId: 'pixelsoccer',
    seed: 987654,
    players: playerList,
    now: () => now,
    send(uid, event, payload) { sent.push({ uid, event, payload }); },
    broadcast(event, payload) { broadcasts.push({ event, payload }); },
    sendToOthers() {}
  };
  return {
    ctx,
    sent,
    broadcasts,
    getNow: () => now,
    advance(ms) { now += ms; return now; }
  };
}

function makeServerHelper(overrides = {}) {
  return createPixelverseServer(Object.assign({
    databaseUrl: '',
    pgliteDir: 'memory://',
    supabaseUrl: '',
    allowLegacyCookieAuth: true,
    port: 0,
    host: '127.0.0.1',
    cookieSecure: false,
    clientOrigins: '',
    logger: silentLogger,
    gameTickMs: 40,
    roomGraceMs: 5000
  }, overrides));
}

async function createGuestAndSocket(base, sockets, prefix) {
  const name = (prefix + Math.random().toString(36).slice(2, 6)).toUpperCase().slice(0, 16);
  const res = await fetch(base + '/api/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  assert.equal(res.status, 201);
  const json = await res.json();
  const sc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const cookie = sc.length ? sc[0].split(';')[0] : null;
  const socket = await connectSocket(base, cookie, sockets);
  return { name, cookie, user: json.user, socket };
}

function connectSocket(base, cookie, sockets) {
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

test('pixelsoccer online: registro en server/games, HYBRID_SOLO_GAMES, online.js y botón en pixelsoccer.js', async () => {
  assert.ok(serverGames.pixelsoccer, 'pixelsoccer debe estar registrado en server/games');
  assert.equal(serverGames.pixelsoccer.minPlayers, 2);
  assert.equal(serverGames.pixelsoccer.maxPlayers, 4);

  const onlineSrc = await readFile(new URL('../js/online.js', import.meta.url), 'utf8');
  assert.match(onlineSrc, /pixelsoccer:\s*true/);
  assert.match(onlineSrc, /soccer_complete:/);
  assert.match(onlineSrc, /soccer_golden_goal:/);
  assert.match(onlineSrc, /team_abandoned:/);

  const ecoSrc = await readFile(new URL('../server/services/economy.js', import.meta.url), 'utf8');
  assert.match(ecoSrc, /const HYBRID_SOLO_GAMES = new Set\(\[[^\]]*'pixelsoccer'[^\]]*\]\)/);

  const soloSrc = await readFile(new URL('../js/games/pixelsoccer.js', import.meta.url), 'utf8');
  assert.match(soloSrc, /data-online-game="pixelsoccer"/);
  assert.doesNotMatch(soloSrc, /data-ps="online-soon"/);
});

test('RoomManager: gameOptions de pixelsoccer, selección y balanceo de equipos Azul/Rojo', () => {
  const rm = new RoomManager({ cleanupIntervalMs: 0 });
  try {
    const cr = rm.createRoom(
      { id: 'u1', name: 'UNO', avatar: 'astro' },
      { gameId: 'pixelsoccer', maxPlayers: 4, gameOptions: { soccerStadium: 'sky', soccerFormat: '2v2', soccerDuration: 120 } }
    );
    assert.equal(cr.snapshot.gameOptions.soccerStadium, 'sky');
    assert.equal(cr.snapshot.gameOptions.soccerFormat, '2v2');
    assert.equal(cr.snapshot.gameOptions.soccerDuration, 120);
    assert.equal(cr.snapshot.players[0].soccerTeam, 'A');

    rm.joinRoom(cr.snapshot.code, { id: 'u2', name: 'DOS', avatar: 'fox' });
    rm.joinRoom(cr.snapshot.code, { id: 'u3', name: 'TRES', avatar: 'robot' });
    rm.joinRoom(cr.snapshot.code, { id: 'u4', name: 'CUATRO', avatar: 'ninja' });

    const snap = rm.getSnapshot(cr.snapshot.code);
    assert.equal(snap.players.filter(p => p.soccerTeam === 'A').length, 2, 'auto-balanceo debe asignar 2 a Azul');
    assert.equal(snap.players.filter(p => p.soccerTeam === 'B').length, 2, 'auto-balanceo debe asignar 2 a Rojo');

    // Manual team switch + invalid team rejected
    const sw = rm.setPlayerTeam(cr.snapshot.code, 'u3', 'B');
    assert.equal(sw.players.find(p => p.userId === 'u3').soccerTeam, 'B');
    assert.throws(() => rm.setPlayerTeam(cr.snapshot.code, 'u3', 'green'), e => e.code === 'invalid_team');

    // Host balances teams back to 2-2
    const bal = rm.balanceTeams(cr.snapshot.code, 'u1');
    assert.equal(bal.players.filter(p => p.soccerTeam === 'A').length, 2);
    assert.equal(bal.players.filter(p => p.soccerTeam === 'B').length, 2);

    // Non-host cannot balance
    assert.throws(() => rm.balanceTeams(cr.snapshot.code, 'u2'), e => e.code === 'not_host');
  } finally {
    rm.dispose();
  }
});

test('PixelSoccerGame unidad: rechazo de fraude, gol autoritativo, prórroga Gol de Oro y abandono', () => {
  const players = [
    { userId: 'u1', name: 'UNO', avatar: 'astro', soccerTeam: 'A' },
    { userId: 'u2', name: 'DOS', avatar: 'fox', soccerTeam: 'B' }
  ];
  const h = makeCtx(players, 10000);
  const g = new PixelSoccerGame(h.ctx, {
    players,
    gameOptions: { soccerStadium: 'tropical', soccerFormat: '1v1', soccerDuration: 120 },
    countdownMs: 0,
    goalCelebrationSec: 0.2,
    overtimeSec: 30,
    resultMs: 100
  });

  // Fraud attempts must be rejected
  for (const fraud of ['goal', 'score', 'win', 'finish', 'set_score', 'set_ball', 'claim_win']) {
    assert.throws(() => g.action('u1', fraud, {}, h.getNow()), e => e.code === 'invalid_action', `${fraud} debe rechazarse`);
  }

  // Real ball entering away goal triggers authoritative goal for team 0 (Azul)
  g.sim.ball.x = stadiums.FIELD.halfLength - 2.5;
  g.sim.ball.y = 1.1;
  g.sim.ball.z = 3.2;
  g.sim.ball.vx = 36;
  g.sim.ball.vy = 0;
  g.sim.ball.vz = 0;
  g.sim.ball.ownerId = null;
  // Move away GK out of the shot corner so test deterministically checks physics goal detection
  const awayGk = g.sim.players.find(p => p.id === 'a_gk');
  awayGk.z = -3.5;
  g.tick(h.advance(120));
  assert.equal(g.phase, 'goal');
  assert.deepEqual(g.sim.score, [1, 0]);
  assert.ok(h.broadcasts.some(b => b.payload && b.payload.type === 'goal' && b.payload.team === 0));

  // After celebration, kickoff resets ball to center
  g.tick(h.advance(300));
  assert.equal(g.phase, 'playing');
  assert.equal(Math.round(g.sim.ball.x), 0);
  assert.equal(Math.round(g.sim.ball.z), 0);

  // Tie at end of regular time enters golden goal overtime
  g.sim.score = [1, 1];
  g.sim.timeLeft = 0.02;
  g.tick(h.advance(100));
  assert.equal(g.sim.goldenGoal, true);
  assert.ok(h.broadcasts.some(b => b.payload && b.payload.type === 'golden_goal'));

  // Opponent leaves -> team 0 wins cleanly by team_abandoned
  g.onLeave('u2', h.advance(100), 'leave');
  assert.equal(g.finished, true);
  assert.equal(g.endReason, 'team_abandoned');
  assert.equal(g.getResults().find(r => r.userId === 'u1').outcome, 'win');
  assert.equal(g.getResults().find(r => r.userId === 'u2').outcome, 'dnf');
});

test('PIXEL SOCCER online E2E 1v1: 2 clientes Socket.IO (sala, estadio, cuenta regresiva, anti-fraude, gol autoritativo, reconexión y final)', async () => {
  const server = await makeServerHelper();
  const { port } = await server.listen(0);
  const base = 'http://127.0.0.1:' + port;
  const sockets = [];

  try {
    const a = await createGuestAndSocket(base, sockets, 'PSA');
    const b = await createGuestAndSocket(base, sockets, 'PSB');

    const cr = await emitAck(a.socket, 'room:create', {
      gameId: 'pixelsoccer', isPublic: false, maxPlayers: 2,
      gameOptions: { soccerStadium: 'tropical', soccerFormat: '1v1', soccerDuration: 120 }
    });
    assert.equal(cr.ok, true);
    const code = cr.room.code;

    const joinB = await emitAck(b.socket, 'room:join', { code });
    assert.equal(joinB.ok, true);
    const tokenB = joinB.token;

    // Host updates stadium to sky; players pick teams A and B
    const optRes = await emitAck(a.socket, 'room:setGameOptions', { gameOptions: { soccerStadium: 'sky' } });
    assert.equal(optRes.ok, true);
    assert.equal(optRes.room.gameOptions.soccerStadium, 'sky');
    const tA = await emitAck(a.socket, 'room:setTeam', { team: 'A' });
    const tB = await emitAck(b.socket, 'room:setTeam', { team: 'B' });
    assert.equal(tA.ok, true);
    assert.equal(tB.ok, true);

    await emitAck(a.socket, 'room:ready', { ready: true });
    await emitAck(b.socket, 'room:ready', { ready: true });

    const cdAP = waitForEvent(a.socket, 'game:state', d => d.state && d.state.phase === 'countdown', 4000, 'countdown A');
    const cdBP = waitForEvent(b.socket, 'game:state', d => d.state && d.state.phase === 'countdown', 4000, 'countdown B');
    const stRes = await emitAck(a.socket, 'room:start', {});
    assert.equal(stRes.ok, true, JSON.stringify(stRes));
    const [sA, sB] = await Promise.all([cdAP, cdBP]);
    const matchId = sA.matchId;
    assert.equal(sA.state.stadiumId, 'sky_dome');
    assert.equal(sA.state.format, '1v1');
    assert.equal(sA.state.you.team, 0);
    assert.equal(sB.state.you.team, 1);

    // Wait for synchronized kickoff
    await Promise.all([
      waitForEvent(a.socket, 'game:event', ev => ev.type === 'kickoff', 6000, 'kickoff A'),
      waitForEvent(b.socket, 'game:event', ev => ev.type === 'kickoff', 6000, 'kickoff B')
    ]);

    // Reject fraudulent goal / win from client
    const fakeGoal = await emitAck(a.socket, 'game:action', { matchId, type: 'goal', payload: { team: 0 } });
    assert.equal(fakeGoal.ok, false);
    assert.equal(fakeGoal.error, 'invalid_action');
    const fakeWin = await emitAck(b.socket, 'game:action', { matchId, type: 'win', payload: {} });
    assert.equal(fakeWin.ok, false);
    assert.equal(fakeWin.error, 'invalid_action');

    // Synced movement input moves real server entities
    const sess = server.gameHub.getSession(code);
    assert.ok(sess && sess.engine, 'debe existir sesión autoritativa en GameHub');
    const x0 = sess.engine.sim.players.find(p => p.id === sA.state.you.entityId).x;
    const snapP = waitForEvent(b.socket, 'game:event', ev => {
      if (ev.type !== 'snap') return false;
      const ent = ev.entities.find(e => e.id === sA.state.you.entityId);
      return ent && ent.x > x0 + 0.35;
    }, 3500, 'A movement synced to B');
    const inpAck = await emitAck(a.socket, 'game:action', { matchId, type: 'input', payload: { moveX: 1, moveZ: 0, sprint: true } });
    assert.equal(inpAck.ok, true);
    await snapP;

    // Trigger authoritative ball physics goal through server tick()
    const goalAP = waitForEvent(a.socket, 'game:event', ev => ev.type === 'goal' && ev.team === 0, 4000, 'goal A');
    const goalBP = waitForEvent(b.socket, 'game:event', ev => ev.type === 'goal' && ev.team === 0, 4000, 'goal B');
    const eng = sess.engine;
    eng.sim.ball.ownerId = null;
    eng.sim.ball.x = stadiums.FIELD.halfLength - 2.2;
    eng.sim.ball.y = 1.1;
    eng.sim.ball.z = 3.2;
    eng.sim.ball.vx = 36;
    eng.sim.ball.vy = 0;
    eng.sim.ball.vz = 0;
    const aGk = eng.sim.players.find(p => p.id === 'a_gk');
    aGk.z = -3.6;
    const [gA, gB] = await Promise.all([goalAP, goalBP]);
    assert.deepEqual(gA.score, [1, 0]);
    assert.deepEqual(gB.score, [1, 0]);

    // Disconnect B mid-match -> AI takes over B's entity without freezing match
    const bDiscP = waitForEvent(a.socket, 'game:state', d => d.state && d.state.players.some(p => p.userId === b.user.id && p.connected === false), 4000, 'B disconnected');
    const aiTakeP = waitForEvent(a.socket, 'game:event', ev => ev.type === 'snap' && ev.entities.some(e => e.id === sB.state.you.entityId && e.isAI === true), 4000, 'AI takes over B');
    b.socket.close();
    await Promise.all([bDiscP, aiTakeP]);

    // Reconnect B via room:rejoin -> recovers exact team, entityId and score
    const sb2 = await connectSocket(base, b.cookie, sockets);
    const syncBP = waitForEvent(sb2, 'game:state', d => d.state && d.state.you && d.state.you.entityId === sB.state.you.entityId, 4000, 'B rejoin sync');
    const rej = await emitAck(sb2, 'room:rejoin', { code, token: tokenB });
    assert.equal(rej.ok, true);
    const syncB = await syncBP;
    assert.equal(syncB.state.you.team, 1);
    assert.equal(syncB.state.you.entityId, sB.state.you.entityId);
    assert.deepEqual(syncB.state.score, [1, 0]);

    // Complete match cleanly via clock expiry -> ready_result -> return to lobby
    const resAP = waitForEvent(a.socket, 'game:state', d => d.state && d.state.phase === 'result', 6000, 'result A');
    const resBP = waitForEvent(sb2, 'game:state', d => d.state && d.state.phase === 'result', 6000, 'result B');
    eng.phase = 'playing';
    eng.sim.phase = 'playing';
    eng.sim.timeLeft = 0.01;
    await Promise.all([resAP, resBP]);

    const endAP = waitForEvent(a.socket, 'game:ended', d => d.reason === 'soccer_complete', 5000, 'game:ended A');
    const endBP = waitForEvent(sb2, 'game:ended', d => d.reason === 'soccer_complete', 5000, 'game:ended B');
    const lobbyP = waitForEvent(a.socket, 'room:state', d => d.state === 'lobby' && d.lastMatch && d.lastMatch.gameId === 'pixelsoccer', 5000, 'lobby return');
    await emitAck(a.socket, 'game:action', { matchId, type: 'ready_result', payload: {} });
    await emitAck(sb2, 'game:action', { matchId, type: 'ready_result', payload: {} });

    const [endA, endB, lobbySnap] = await Promise.all([endAP, endBP, lobbyP]);
    assert.equal(endA.aborted, false);
    assert.equal(endB.aborted, false);
    assert.equal(endA.results.find(r => r.userId === a.user.id).outcome, 'win');
    assert.equal(endA.results.find(r => r.userId === b.user.id).outcome, 'loss');
    assert.equal(lobbySnap.state, 'lobby');
  } finally {
    sockets.forEach(s => { try { s.close(); } catch (_) {} });
    await server.close();
  }
});

test('PIXEL SOCCER online E2E 2v2: 4 clientes Socket.IO, control independiente, señales rápidas y abandono de equipo', async () => {
  const server = await makeServerHelper();
  const { port } = await server.listen(0);
  const base = 'http://127.0.0.1:' + port;
  const sockets = [];

  try {
    const p1 = await createGuestAndSocket(base, sockets, 'T1A');
    const p2 = await createGuestAndSocket(base, sockets, 'T2A');
    const p3 = await createGuestAndSocket(base, sockets, 'T1B');
    const p4 = await createGuestAndSocket(base, sockets, 'T2B');

    const cr = await emitAck(p1.socket, 'room:create', {
      gameId: 'pixelsoccer', isPublic: false, maxPlayers: 4,
      gameOptions: { soccerStadium: 'neon', soccerFormat: '2v2', soccerDuration: 180 }
    });
    assert.equal(cr.ok, true);
    const code = cr.room.code;

    for (const pl of [p2, p3, p4]) {
      const jr = await emitAck(pl.socket, 'room:join', { code });
      assert.equal(jr.ok, true);
    }

    // Balance 2 Azul / 2 Rojo explicitly
    const bal = await emitAck(p1.socket, 'room:balanceTeams', {});
    assert.equal(bal.ok, true);
    assert.equal(bal.room.players.filter(p => p.soccerTeam === 'A').length, 2);
    assert.equal(bal.room.players.filter(p => p.soccerTeam === 'B').length, 2);

    for (const pl of [p1, p2, p3, p4]) {
      const rr = await emitAck(pl.socket, 'room:ready', { ready: true });
      assert.equal(rr.ok, true);
    }

    const starts = [p1, p2, p3, p4].map(pl => waitForEvent(pl.socket, 'game:state', d => d.state && d.state.phase === 'countdown', 4000, '2v2 countdown'));
    const stRes = await emitAck(p1.socket, 'room:start', {});
    assert.equal(stRes.ok, true);
    const states = await Promise.all(starts);
    const matchId = states[0].matchId;
    assert.equal(states[0].state.format, '2v2');
    assert.equal(states[0].state.stadiumId, 'neon_stadium');

    // Every player controls a distinct entity independently
    const entityIds = states.map(s => s.state.you.entityId);
    assert.equal(new Set(entityIds).size, 4, 'los 4 jugadores deben controlar 4 futbolistas distintos');

    await Promise.all([p1, p2, p3, p4].map(pl => waitForEvent(pl.socket, 'game:event', ev => ev.type === 'kickoff', 6000, '2v2 kickoff')));

    // Independent quick signals broadcast to teammates & opponents
    const sigWaiters = [p1, p2, p3, p4].map(pl => waitForEvent(pl.socket, 'game:event', ev => ev.type === 'signal' && ev.signalId === 'pass' && ev.userId === p1.user.id, 3500, 'signal pass'));
    const sigAck = await emitAck(p1.socket, 'game:action', { matchId, type: 'signal', payload: { signalId: 'pass' } });
    assert.equal(sigAck.ok, true);
    const sigEvs = await Promise.all(sigWaiters);
    assert.equal(sigEvs[0].text, '¡Pásala!');

    // Invalid signal rejected
    const badSig = await emitAck(p2.socket, 'game:action', { matchId, type: 'signal', payload: { signalId: 'cheat' } });
    assert.equal(badSig.ok, false);
    assert.equal(badSig.error, 'invalid_signal');

    // Independent movement inputs from p1 and p3 move different entities
    const ent1 = states[0].state.you.entityId;
    const ent3 = states[2].state.you.entityId;
    const p1Start = states[0].state.entities.find(e => e.id === ent1).z;
    const p3Start = states[2].state.entities.find(e => e.id === ent3).z;
    const indSnapP = waitForEvent(p4.socket, 'game:event', ev => {
      if (ev.type !== 'snap') return false;
      const e1 = ev.entities.find(x => x.id === ent1);
      const e3 = ev.entities.find(x => x.id === ent3);
      return e1 && e3 && e1.z > p1Start + 0.2 && e3.z < p3Start - 0.2;
    }, 3500, 'independent 2v2 movement');
    await emitAck(p1.socket, 'game:action', { matchId, type: 'input', payload: { moveX: 0, moveZ: 1, sprint: true } });
    await emitAck(p3.socket, 'game:action', { matchId, type: 'input', payload: { moveX: 0, moveZ: -1, sprint: true } });
    await indSnapP;

    // One player on team A leaves -> match keeps running (AI takes over); both on team A leave -> team B wins
    const teamA = [p1, p2, p3, p4].filter((_, i) => states[i].state.you.team === 0);
    const teamB = [p1, p2, p3, p4].filter((_, i) => states[i].state.you.team === 1);
    assert.equal(teamA.length, 2);
    assert.equal(teamB.length, 2);

    await emitAck(teamA[0].socket, 'room:leave', {});
    await sleep(120);
    assert.ok(server.gameHub.hasSession(code), 'si solo abandona 1 de 2, la IA mantiene vivo el 2v2');

    const forfeitP = waitForEvent(teamB[0].socket, 'game:ended', d => d.reason === 'team_abandoned', 4000, 'team_abandoned');
    await emitAck(teamA[1].socket, 'room:leave', {});
    const forfeit = await forfeitP;
    assert.equal(forfeit.results.filter(r => r.team === 1).every(r => r.outcome === 'win'), true);
    assert.equal(forfeit.results.filter(r => r.team === 0).every(r => r.outcome === 'dnf'), true);
  } finally {
    sockets.forEach(s => { try { s.close(); } catch (_) {} });
    await server.close();
  }
});

test('pixelsoccer cliente online: carga diferida Three.js + pbr-kit, etiquetas, señales y limpieza WebGL en destroy()', async () => {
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
  win.PV_SOCCER = { stadiums, characters, ai, physics };
  win.PV = {
    loadThree: () => { threeLoaded = true; return Promise.resolve(fakeTHREE); },
    loadPbrKit: () => { pbrLoaded = true; return Promise.resolve(win.PV_PBR); },
    loadGame: () => Promise.resolve(true),
    registerOnlineGame: (id, fn) => { if (id === 'pixelsoccer') registeredFactory = fn; }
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
  vm.runInNewContext(await readFile(new URL('../js/online-games/pixelsoccer.js', import.meta.url), 'utf8'), sandbox);
  assert.ok(registeredFactory, 'pixelsoccer online view must register');

  const view = registeredFactory({
    me: 'u1', matchId: 'm1', roomCode: 'SOCR88',
    socket: { emit() {} },
    mountEl: makeEl(),
    remaining: () => 2000,
    serverNow: () => 1000,
    action: () => Promise.resolve({ ok: true }),
    sfx() {}, toast() {}
  });

  await new Promise(r => setImmediate(r));
  assert.equal(threeLoaded, true);
  assert.equal(pbrLoaded, true);

  view.update({
    phase: 'playing', stadiumId: 'neon_stadium', format: '2v2',
    score: [1, 0], timeLeft: 120, goldenGoal: false,
    ball: { x: 2, y: 0.42, z: -1, vx: 6, vy: 0, vz: 0, rotX: 0, rotZ: 0, isPowerShot: true },
    players: [
      { userId: 'u1', name: 'UNO', team: 0, entityId: 'h_fwd', connected: true },
      { userId: 'u2', name: 'DOS', team: 0, entityId: 'h_mid', connected: true }
    ],
    entities: [
      { id: 'h_gk', team: 0, role: 'gk', x: -29, y: 0, z: 0, vx: 0, vz: 0, facing: 0, ctrlBy: null, isAI: true },
      { id: 'h_fwd', team: 0, role: 'fwd', x: -2, y: 0, z: -2, vx: 5, vz: 0, facing: 0, ctrlBy: 'u1', isAI: false },
      { id: 'h_mid', team: 0, role: 'mid', x: -9, y: 0, z: 4, vx: 0, vz: 0, facing: 0, ctrlBy: 'u2', isAI: false }
    ],
    you: { team: 0, entityId: 'h_fwd' }
  });

  view.event({ type: 'signal', entityId: 'h_mid', team: 0, name: 'DOS', signalId: 'pass', text: '¡Pásala!' });
  view.event({
    type: 'snap',
    score: [1, 0], timeLeft: 119.5, phase: 'playing',
    ball: { x: 3, y: 0.8, z: -1, vx: 8, vy: 2, vz: 0, rotX: 1, rotZ: 2, isPowerShot: false },
    entities: [
      { id: 'h_fwd', team: 0, role: 'fwd', x: -1, y: 0, z: -2, vx: 6, vz: 0, facing: 0, ctrlBy: 'u1', isAI: false, stamina: 90, shootCharge: 0.5 }
    ],
    events: [{ type: 'post_hit', x: 32, y: 2, z: 4.6 }]
  });

  const entry = frames.entries().next().value;
  if (entry) { now += 16; frames.delete(entry[0]); entry[1](now); }
  assert.ok(stats.renders >= 1);

  view.destroy();
  assert.equal(frames.size, 0, 'destroy() must cancel rAF');
  assert.equal(stats.renderer, 1, 'destroy() must dispose renderer');
  assert.ok(stats.geo > 0 && stats.mat > 0 && stats.tex > 0, 'destroy() must dispose WebGL resources');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const { createPixelverseServer } = require('../server/app');

const silentLogger = { log() {}, warn() {}, error() {} };

test('economy.js incluye superpixel en HYBRID_SOLO_GAMES para preservar modo individual', async () => {
  const src = await readFile(new URL('../server/services/economy.js', import.meta.url), 'utf8');
  assert.match(src, /const HYBRID_SOLO_GAMES = new Set\(\[[^\]]*'superpixel'[^\]]*\]\)/);
});

test('LUMINA QUEST cooperativo online: 2 clientes Socket.IO independientes (roles, sync, desconexión/reconexión y cierre)', async () => {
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
    try { json = JSON.parse(text); } catch (e) { /* ignore */ }
    const sc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return { status: res.status, json, cookie: sc.length ? sc[0].split(';')[0] : null };
  }
  async function guest(prefix) {
    const name = (prefix + Math.random().toString(36).slice(2, 6)).toUpperCase().slice(0, 16);
    const r = await api('POST', '/api/auth/guest', { name });
    assert.equal(r.status, 201, JSON.stringify(r.json));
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
      const timer = setTimeout(() => reject(new Error('ack timeout for ' + event)), 3000);
      const done = res => { clearTimeout(timer); resolve(res); };
      if (payload === undefined) socket.emit(event, done);
      else socket.emit(event, payload, done);
    });
  }
  function waitForEvent(socket, event, predicate = () => true, timeout = 3500, label = event) {
    return new Promise((resolve, reject) => {
      const on = data => {
        let ok = false;
        try { ok = !!predicate(data); } catch (e) { ok = false; }
        if (ok) { clearTimeout(timer); socket.off(event, on); resolve(data); }
      };
      const timer = setTimeout(() => { socket.off(event, on); reject(new Error('timeout waiting for ' + label)); }, timeout);
      socket.on(event, on);
    });
  }

  try {
    const a = await guest('LQA');
    const b = await guest('LQB');
    const [sa, sb] = await Promise.all([connect(a.cookie), connect(b.cookie)]);

    /* 1. Create private room with custom starting World 2 Level 1 and join with client 2 */
    const created = await emitAck(sa, 'room:create', {
      isPublic: false,
      gameId: 'superpixel',
      maxPlayers: 2,
      gameOptions: { luminaWorld: 2, luminaLevel: 1 }
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(created.room.maxPlayers, 2);
    assert.equal(created.room.minPlayers, 2);
    assert.equal(created.room.gameOptions.luminaWorld, 2);
    assert.equal(created.room.gameOptions.luminaLevel, 1);

    const code = created.room.code;
    const joined = await emitAck(sb, 'room:join', { code });
    assert.equal(joined.ok, true, JSON.stringify(joined));
    const tokenB = joined.token;
    assert.ok(tokenB, 'client 2 debe recibir token de reconexión');

    assert.equal((await emitAck(sa, 'room:ready', { ready: true })).ok, true);
    assert.equal((await emitAck(sb, 'room:ready', { ready: true })).ok, true);

    /* 2. Start match: host = Astra, guest = Moss on level 2-1 */
    const stateA0 = waitForEvent(sa, 'game:state', s => s.gameId === 'superpixel');
    const stateB0 = waitForEvent(sb, 'game:state', s => s.gameId === 'superpixel');
    const started = await emitAck(sa, 'room:start', {});
    assert.equal(started.ok, true, JSON.stringify(started));
    const [ga, gb] = await Promise.all([stateA0, stateB0]);
    const matchId = ga.matchId;
    assert.equal(matchId, gb.matchId);
    assert.equal(ga.state.myCharacter, 'astra');
    assert.equal(gb.state.myCharacter, 'moss');
    assert.equal(ga.state.levelId, '2-1');
    assert.equal(gb.state.levelId, '2-1');
    assert.equal(ga.state.phase, 'playing');

    /* 3. Sync movement from client A -> client B receives coop_pos event */
    const posPromiseB = waitForEvent(
      sb,
      'game:event',
      ev => ev.type === 'coop_pos' && Array.isArray(ev.players) && ev.players.some(p => p.userId === a.user.id && p.x === 248 && p.animState === 'run'),
      3500,
      'coop_pos Astra'
    );
    const moveAck = await emitAck(sa, 'game:action', {
      matchId,
      type: 'sync_player',
      payload: { x: 248, y: 360, vx: 210, vy: -80, facing: 1, animState: 'run', expression: 'focused', crouching: false, hp: 3 }
    });
    assert.equal(moveAck.ok, true);
    await posPromiseB;

    /* 3b. Sync shared coin, gem, switch, and enemy defeat across BOTH clients */
    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'coin', c: 12, r: 10 } });
    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'gem', gemId: 0 } });
    await emitAck(sb, 'game:action', { matchId, type: 'world_event', payload: { kind: 'switch', state: true } });
    const sharedSyncA = waitForEvent(
      sa,
      'game:state',
      s => s.state.shared.defeatedEnemies.includes(0) && s.state.shared.gems[0] === true && s.state.shared.switchState === true,
      3500,
      'shared sync A'
    );
    const sharedSyncB = waitForEvent(
      sb,
      'game:state',
      s => s.state.shared.defeatedEnemies.includes(0) && s.state.shared.gems[0] === true && s.state.shared.switchState === true,
      3500,
      'shared sync B'
    );
    await emitAck(sb, 'game:action', { matchId, type: 'world_event', payload: { kind: 'enemy_defeat', enemyIndex: 0 } });
    const [saShared, sbShared] = await Promise.all([sharedSyncA, sharedSyncB]);
    assert.ok(saShared.state.shared.collectedCoins.includes('12,10'));
    assert.equal(saShared.state.teamScore, 750); // 50 coin + 500 gem + 200 enemy
    assert.equal(sbShared.state.teamScore, 750);

    /* 4. Real disconnect of client B -> paused_disconnect; real reconnect -> restores Moss & state */
    const pausedPromise = waitForEvent(
      sa,
      'game:state',
      s => s.state.phase === 'paused_disconnect' && s.state.disconnectedUserId === b.user.id,
      3500,
      'paused_disconnect'
    );
    sb.disconnect();
    const pausedState = await pausedPromise;
    assert.equal(pausedState.state.teamScore, 750);
    assert.equal(pausedState.state.shared.gems[0], true);

    const sb2 = await connect(b.cookie);
    const resumedA = waitForEvent(sa, 'game:state', s => s.state.phase === 'playing' && s.state.disconnectedUserId === null, 3500, 'resumed A');
    const resumedB = waitForEvent(sb2, 'game:state', s => s.state.phase === 'playing' && s.state.myCharacter === 'moss', 3500, 'resumed B');
    const rejoinAck = await emitAck(sb2, 'room:rejoin', { code, token: tokenB });
    assert.equal(rejoinAck.ok, true, JSON.stringify(rejoinAck));
    const [ra, rb] = await Promise.all([resumedA, resumedB]);
    assert.equal(ra.state.phase, 'playing');
    assert.equal(rb.state.myCharacter, 'moss');
    assert.equal(rb.state.teamScore, 750);
    assert.equal(rb.state.shared.gems[0], true);
    assert.equal(rb.state.shared.switchState, true);
    assert.ok(rb.state.shared.defeatedEnemies.includes(0));

    /* 5. Complete level 2-1 together -> advance to 2-2 -> complete 2-2 -> finish cleanly */
    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_exit' } });
    const clearA = waitForEvent(sa, 'game:state', s => s.state.phase === 'level_clear' && s.state.levelsCleared === 1, 3500, 'clear 2-1 A');
    const clearB = waitForEvent(sb2, 'game:state', s => s.state.phase === 'level_clear' && s.state.levelsCleared === 1, 3500, 'clear 2-1 B');
    await emitAck(sb2, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_exit' } });
    await Promise.all([clearA, clearB]);

    const nextB = waitForEvent(sb2, 'game:state', s => s.state.phase === 'playing' && s.state.levelId === '2-2', 3500, 'next level 2-2 B');
    const nextAck = await emitAck(sa, 'game:action', { matchId, type: 'next_level', payload: {} });
    assert.equal(nextAck.ok, true);
    const nb = await nextB;
    assert.equal(nb.state.levelId, '2-2');
    assert.deepEqual(nb.state.shared.gems, [false, false, false]);

    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_exit' } });
    const clear2 = waitForEvent(sa, 'game:state', s => s.state.phase === 'level_clear' && s.state.levelsCleared === 2, 3500, 'clear 2-2');
    await emitAck(sb2, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_exit' } });
    await clear2;

    const endA = waitForEvent(sa, 'game:ended', e => e.matchId === matchId, 3500, 'game:ended A');
    const endB = waitForEvent(sb2, 'game:ended', e => e.matchId === matchId, 3500, 'game:ended B');
    const lobbyBack = waitForEvent(sa, 'room:state', r => r.state === 'lobby' && r.matchCount === 1, 3500, 'lobby return');
    const finAck = await emitAck(sa, 'game:action', { matchId, type: 'finish_coop', payload: {} });
    assert.equal(finAck.ok, true);
    const [ea, eb, lobby] = await Promise.all([endA, endB, lobbyBack]);
    assert.equal(ea.aborted, false);
    assert.equal(ea.reason, 'coop_victory');
    assert.equal(ea.results.length, 2);
    assert.ok(ea.results.every(r => r.outcome === 'win' && r.rank === 1));
    assert.equal(eb.reason, 'coop_victory');
    assert.equal(lobby.lastMatch.gameId, 'superpixel');
    assert.equal(server.gameHub.hasSession(code), false);
  } finally {
    for (const s of sockets) { try { s.close(); } catch (e) { /* ignore */ } }
    await server.close();
  }
});

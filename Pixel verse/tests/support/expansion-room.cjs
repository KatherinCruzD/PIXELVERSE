'use strict';
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { createPixelverseServer } = require('../../server/app');

async function openRoom(gameId, count) {
  const server = await createPixelverseServer({
    databaseUrl: '', supabaseUrl: '', allowLegacyCookieAuth: true,
    pgliteDir: 'memory://', port: 0, host: '127.0.0.1', cookieSecure: false,
    cleanupIntervalMs: 0, logger: { log() {}, warn() {}, error() {} }
  });
  const sockets = [];
  try {
    const { port } = await server.listen(0);
    const base = 'http://127.0.0.1:' + port;
    const users = [];
    for (let i = 0; i < count; i++) {
      const response = await fetch(base + '/api/auth/guest', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'QA_' + i + '_' + Math.random().toString(36).slice(2, 7) })
      });
      assert.equal(response.status, 201);
      const cookie = response.headers.getSetCookie()[0].split(';')[0];
      const { user } = await response.json();
      users.push(user);
      const socket = io(base, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { Cookie: cookie } });
      sockets.push(socket);
      await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    }
    function ack(i, event, data = {}) {
      return new Promise((resolve, reject) => {
        sockets[i].timeout(3000).emit(event, data, (err, result) => err ? reject(err) : resolve(result));
      });
    }
    const created = await ack(0, 'room:create', { gameId, maxPlayers: count, isPublic: false });
    assert.equal(created.ok, true, JSON.stringify(created));
    const code = created.room.code;
    const tokens = [created.token];
    for (let i = 1; i < count; i++) {
      const joined = await ack(i, 'room:join', { code });
      assert.equal(joined.ok, true);
      tokens.push(joined.token);
    }
    for (let i = 0; i < count; i++) assert.equal((await ack(i, 'room:ready', { ready: true })).ok, true);
    const states = sockets.map(() => []);
    const ends = sockets.map(() => []);
    sockets.forEach((s, i) => {
      s.on('game:state', p => states[i].push(p));
      s.on('game:ended', p => ends[i].push(p));
    });
    assert.equal((await ack(0, 'room:start')).ok, true);
    const matchId = server.gameHub.getSession(code).matchId;
    async function action(i, type, payload = {}) { return ack(i, 'game:action', { matchId, type, payload }); }
    async function waitFor(predicate) {
      const deadline = Date.now() + 3000;
      while (!predicate()) {
        if (Date.now() > deadline) throw new Error('Timed out waiting for socket event');
        await new Promise(r => setTimeout(r, 10));
      }
    }
    async function close() { sockets.forEach(s => s.close()); await server.close(); }
    async function reconnect(i) {
      sockets[i].disconnect();
      await waitFor(() => server.gameHub.getSession(code)?.engine._connected.get(users[i].id) === false);
      const socket = sockets[i];
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
        socket.connect();
      });
      const result = await ack(i, 'room:rejoin', { code, token: tokens[i] });
      assert.equal(result.ok, true);
      tokens[i] = result.token;
      await waitFor(() => server.gameHub.getSession(code)?.engine._connected.get(users[i].id) === true);
    }
    return { server, sockets, users, code, matchId, states, ends, action, ack, waitFor, close,
      reconnect,
      get engine() { return server.gameHub.getSession(code)?.engine; } };
  } catch (err) {
    sockets.forEach(s => s.close());
    await server.close();
    throw err;
  }
}
module.exports = { openRoom };

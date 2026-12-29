import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const { createPixelverseServer } = require('../server/app');

const sleep = ms => new Promise(r => setTimeout(r, ms));
let seq = 0;
const uname = prefix => (prefix + '_' + (++seq) + '_' + Math.random().toString(36).slice(2, 5)).toUpperCase().slice(0, 16);

let ctx = null;
const sockets = [];

async function api(base, method, path, { body, cookie, rawBody, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
    if (!headers['content-type']) headers['content-type'] = 'application/json';
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (cookie) headers.cookie = cookie;
  const res = await fetch(base + path, { method, headers, body: payload, redirect: 'manual' });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not json */ }
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return { status: res.status, json, text, headers: res.headers, cookie: setCookies.length ? setCookies[0].split(';')[0] : null, setCookies };
}

async function newGuest(prefix = 'G') {
  const name = uname(prefix);
  const r = await api(ctx.base, 'POST', '/api/auth/guest', { body: { name } });
  assert.equal(r.status, 201, r.text);
  assert.ok(r.cookie, 'guest cookie issued');
  return { name, cookie: r.cookie, user: r.json.user, setCookies: r.setCookies };
}

function connect(cookie, opts = {}) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(ctx.base, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      timeout: 3000,
      ...(cookie ? { extraHeaders: { Cookie: cookie } } : {}),
      ...opts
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

function nextEvent(socket, event, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(event, on); reject(new Error('timeout waiting for ' + event)); }, timeout);
    const on = data => { clearTimeout(timer); resolve(data); };
    socket.once(event, on);
  });
}

function waitForEvent(socket, event, predicate = () => true, timeout = 3000, label = event) {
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
function waitForState(socket, predicate, timeout = 3000, label = 'room:state') {
  return waitForEvent(socket, 'room:state', predicate, timeout, label);
}

function waitFor(predicate, timeout = 2500, label = 'condition') {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      let v;
      try { v = predicate(); } catch (e) { v = false; }
      if (v) return resolve(v);
      if (Date.now() - start > timeout) return reject(new Error('timeout waiting for ' + label));
      setTimeout(tick, 15);
    };
    tick();
  });
}

before(async () => {
  const server = await createPixelverseServer({
    databaseUrl: '',
    supabaseUrl: '',
    allowLegacyCookieAuth: true,
    pgliteDir: 'memory://',
    port: 0,
    host: '127.0.0.1',
    cookieSecure: false,
    clientOrigins: '',
    roomGraceMs: 160,
    roomTtlMs: 60000,
    cleanupIntervalMs: 50,
    logger: { log() {}, warn() {}, error() {} }
  });
  const { port } = await server.listen(0);
  ctx = { server, port, base: 'http://127.0.0.1:' + port };
});

after(async () => {
  for (const s of sockets) { try { s.close(); } catch (e) {} }
  await ctx.server.close();
});

test('health, static SPA allowlist, security headers and JSON errors', async () => {
  const h = await api(ctx.base, 'GET', '/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.json.ok, true);
  assert.equal(h.json.db, 'pglite');
  assert.equal(typeof h.json.rooms, 'number');

  const home = await api(ctx.base, 'GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.text, /PIXELVERSE/);
  assert.match(home.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('cache-control'), 'no-cache');

  const js = await api(ctx.base, 'GET', '/js/core.js');
  assert.equal(js.status, 200);
  assert.equal(js.headers.get('cache-control'), 'no-cache');

  /* Server code, config, docs, deps and dotfiles are never exposed. */
  for (const p of ['/server/app.js', '/package.json', '/.env.example', '/.gitignore', '/docs/CHANGELOG.md', '/tests/helpers.test.mjs', '/js/../server/app.js', '/%2e%2e/package.json']) {
    const r = await api(ctx.base, 'GET', p);
    assert.equal(r.status, 404, p + ' should not be public (got ' + r.status + ')');
  }
  const unknownApi = await api(ctx.base, 'GET', '/api/nope');
  assert.equal(unknownApi.status, 404);
  assert.equal(unknownApi.json.error, 'not_found');

  const badJson = await api(ctx.base, 'POST', '/api/auth/guest', { rawBody: '{nope' });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.json.error, 'invalid_json');

  const tooBig = await api(ctx.base, 'POST', '/api/auth/guest', { rawBody: JSON.stringify({ name: 'x'.repeat(20000) }) });
  assert.equal(tooBig.status, 413);
  assert.equal(tooBig.json.error, 'payload_too_large');
});

test('auth: guest cookie session, register upgrade keeps user id, login and logout', async () => {
  const me0 = await api(ctx.base, 'GET', '/api/auth/me');
  assert.equal(me0.json.user, null);

  const g = await newGuest('AUTH');
  assert.equal(g.user.isGuest, true);
  assert.equal(g.user.name, g.name);
  const setCookie = g.setCookies[0];
  assert.match(setCookie, /^pv_sid=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /Path=\//);

  const me1 = await api(ctx.base, 'GET', '/api/auth/me', { cookie: g.cookie });
  assert.equal(me1.json.user.id, g.user.id);

  /* Guest endpoint is idempotent when a session already exists. */
  const again = await api(ctx.base, 'POST', '/api/auth/guest', { cookie: g.cookie, body: { name: 'OTRO' } });
  assert.equal(again.status, 200);
  assert.equal(again.json.created, false);
  assert.equal(again.json.user.id, g.user.id);

  /* Upgrade guest → registered account (same id, same session cookie). */
  const email = uname('MAIL').toLowerCase() + '@example.test';
  const reg = await api(ctx.base, 'POST', '/api/auth/register', { cookie: g.cookie, body: { username: g.name, email, password: 'secreto123' } });
  assert.equal(reg.status, 200, reg.text);
  assert.equal(reg.json.upgraded, true);
  assert.equal(reg.json.user.id, g.user.id);
  assert.equal(reg.json.user.isGuest, false);
  assert.equal(reg.json.user.email, email);
  const me2 = await api(ctx.base, 'GET', '/api/auth/me', { cookie: g.cookie });
  assert.equal(me2.json.user.id, g.user.id);
  assert.equal(me2.json.user.isGuest, false);

  /* Duplicate registration is rejected for another guest. */
  const g2 = await newGuest('DUP');
  const dup = await api(ctx.base, 'POST', '/api/auth/register', { cookie: g2.cookie, body: { username: g.name, email: 'other_' + email, password: 'secreto123' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error, 'username_taken');
  const badPw = await api(ctx.base, 'POST', '/api/auth/register', { cookie: g2.cookie, body: { username: uname('BAD'), email: 'bad_' + email, password: '123' } });
  assert.equal(badPw.status, 400);
  assert.equal(badPw.json.error, 'invalid_password');

  /* Logout invalidates the session server-side and clears the cookie. */
  const out = await api(ctx.base, 'POST', '/api/auth/logout', { cookie: g.cookie });
  assert.equal(out.status, 200);
  assert.match(out.setCookies[0], /Max-Age=0/);
  const me3 = await api(ctx.base, 'GET', '/api/auth/me', { cookie: g.cookie });
  assert.equal(me3.json.user, null);

  /* Login by email or username issues a fresh session. */
  const badLogin = await api(ctx.base, 'POST', '/api/auth/login', { body: { identifier: email, password: 'wrong-pass' } });
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.json.error, 'invalid_credentials');
  const login = await api(ctx.base, 'POST', '/api/auth/login', { body: { identifier: email, password: 'secreto123' } });
  assert.equal(login.status, 200, login.text);
  assert.ok(login.cookie);
  assert.equal(login.json.user.id, g.user.id);
  const login2 = await api(ctx.base, 'POST', '/api/auth/login', { body: { identifier: g.name.toLowerCase(), password: 'secreto123' } });
  assert.equal(login2.status, 200);
  assert.equal(login2.json.user.id, g.user.id);

  /* Profile: auth required, update name/avatar validated. */
  const noAuth = await api(ctx.base, 'PATCH', '/api/profile', { body: { avatar: 'ninja' } });
  assert.equal(noAuth.status, 401);
  const newName = uname('PROF');
  const patched = await api(ctx.base, 'PATCH', '/api/profile', { cookie: login.cookie, body: { name: newName, avatar: 'ninja' } });
  assert.equal(patched.status, 200, patched.text);
  assert.equal(patched.json.user.name, newName);
  assert.equal(patched.json.user.avatar, 'ninja');
  const badAvatar = await api(ctx.base, 'PATCH', '/api/profile', { cookie: login.cookie, body: { avatar: 'hacker' } });
  assert.equal(badAvatar.status, 400);
  assert.equal(badAvatar.json.error, 'invalid_avatar');
});

test('realtime: sockets without a valid session are rejected', async () => {
  await assert.rejects(() => connect(null), err => err.message === 'unauthorized');
  await assert.rejects(() => connect('pv_sid=not-a-real-token-000000000000000000000'), err => err.message === 'unauthorized');
});

test('realtime: create room, join by code, live participant list, ready, start and end', async () => {
  const a = await newGuest('HOST');
  const b = await newGuest('JOIN');
  const c = await newGuest('SPEC');
  const [sa, sb, sc] = await Promise.all([connect(a.cookie), connect(b.cookie), connect(c.cookie)]);

  const created = await emitAck(sa, 'room:create', { isPublic: false, gameId: 'nova', maxPlayers: 4 });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.ok(created.token);
  const code = created.room.code;
  assert.match(code, /^[A-Z2-9]{6}$/);
  assert.equal(created.room.players.length, 1);
  assert.equal(created.room.players[0].isHost, true);
  assert.ok(!JSON.stringify(created.room).includes(created.token), 'no token in room snapshot');

  /* B joins using lowercase code → both A and B see the updated list live. */
  const aSeesJoin = waitForState(sa, s => s.players.length === 2 && s.players.some(p => p.userId === b.user.id));
  const joined = await emitAck(sb, 'room:join', { code: code.toLowerCase() });
  assert.equal(joined.ok, true, JSON.stringify(joined));
  assert.equal(joined.room.players.length, 2);
  assert.ok(joined.token);
  const evA = await aSeesJoin;
  assert.equal(evA.version, joined.room.version);
  assert.deepEqual(evA.players.map(p => p.name), [a.name, b.name]);

  /* Invalid code / not found error shape. */
  const missing = await emitAck(sb, 'room:join', { code: 'ZZZZZZ' });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'room_not_found');

  /* C joins → A and B receive room:state with 3 participants. */
  const bSeesC = waitForState(sb, s => s.players.length === 3);
  const cJoin = await emitAck(sc, 'room:join', { code });
  assert.equal(cJoin.ok, true);
  const evB = await bSeesC;
  assert.deepEqual(evB.players.map(p => p.name), [a.name, b.name, c.name]);
  assert.equal(evB.hostId, a.user.id);
  assert.equal(evB.players.filter(p => p.isHost).length, 1);
  assert.equal(evB.state, 'lobby');

  /* Only host selects game; invalid games rejected. */
  const selBad = await emitAck(sa, 'room:selectGame', { gameId: 'chess' });
  assert.equal(selBad.ok, false);
  assert.equal(selBad.error, 'invalid_game');
  const selNotHost = await emitAck(sb, 'room:selectGame', { gameId: 'memory' });
  assert.equal(selNotHost.error, 'not_host');
  const sel = await emitAck(sa, 'room:selectGame', { gameId: 'memory' });
  assert.equal(sel.ok, true);
  assert.equal(sel.room.gameTitle, 'MEMORY GRID');

  /* Ready toggles broadcast live; start requires everybody ready. */
  const cSeesReady = waitForState(sc, s => s.players.some(p => p.userId === a.user.id && p.ready === true));
  const r1 = await emitAck(sa, 'room:ready', { ready: true });
  assert.equal(r1.ok, true);
  assert.equal((await cSeesReady).players.find(p => p.userId === a.user.id).ready, true);
  await emitAck(sb, 'room:ready', { ready: true });
  const notReady = await emitAck(sa, 'room:start', {});
  assert.equal(notReady.ok, false);
  assert.equal(notReady.error, 'not_all_ready');
  const notHostStart = await emitAck(sb, 'room:start', {});
  assert.equal(notHostStart.error, 'not_host');

  await emitAck(sc, 'room:ready', { ready: true });
  const allReady = waitForState(sb, s => s.state === 'in_game' && !!s.match);
  const started = await emitAck(sa, 'room:start', {});
  assert.equal(started.ok, true, JSON.stringify(started));
  const startedB = await allReady;
  assert.equal(startedB.state, 'in_game');
  assert.equal(startedB.match.status, 'in_progress');
  assert.equal(startedB.match.gameId, 'memory');
  assert.deepEqual(startedB.match.playerIds, [a.user.id, b.user.id, c.user.id]);

  /* New players cannot join mid-match. */
  const d = await newGuest('LATE');
  const sd = await connect(d.cookie);
  const late = await emitAck(sd, 'room:join', { code });
  assert.equal(late.ok, false);
  assert.equal(late.error, 'match_in_progress');

  /* Ready is not allowed during a match. */
  const readyInGame = await emitAck(sb, 'room:ready', { ready: false });
  assert.equal(readyInGame.error, 'invalid_state');

  const aSeesEnd = waitForState(sa, s => s.state === 'lobby' && s.matchCount === 1);
  const ended = await emitAck(sa, 'room:end', {});
  assert.equal(ended.ok, true, JSON.stringify(ended));
  const endEv = await aSeesEnd;
  assert.equal(endEv.state, 'lobby');
  assert.equal(endEv.match, null);
  assert.equal(endEv.matchCount, 1);
  assert.equal(endEv.lastMatch.gameId, 'memory');
  assert.equal(endEv.players.every(p => p.ready === false), true);

  /* Stale expectedVersion is rejected with the fresh snapshot attached. */
  const stale = await emitAck(sa, 'room:selectGame', { gameId: 'runner', expectedVersion: endEv.version - 1 });
  assert.equal(stale.ok, false);
  assert.equal(stale.error, 'stale_state');
  assert.equal(stale.room.version, endEv.version);
  const fresh = await emitAck(sa, 'room:selectGame', { gameId: 'runner', expectedVersion: endEv.version });
  assert.equal(fresh.ok, true);
  assert.equal(fresh.room.gameId, 'runner');

  /* Malformed payloads are coerced to an empty object, never trusted as-is. */
  const weird = await emitAck(sa, 'room:ready', 'not-an-object');
  assert.equal(weird.ok, true, JSON.stringify(weird));
  assert.equal(weird.room.players.every(p => p.ready === false), true);
});

test('realtime: kick, leave, host migration and room closure', async () => {
  const a = await newGuest('KA');
  const b = await newGuest('KB');
  const c = await newGuest('KC');
  const [sa, sb, sc] = await Promise.all([connect(a.cookie), connect(b.cookie), connect(c.cookie)]);
  const created = await emitAck(sa, 'room:create', { gameId: 'blocks', maxPlayers: 3 });
  const code = created.room.code;
  await emitAck(sb, 'room:join', { code });
  await emitAck(sc, 'room:join', { code });

  /* Non-host cannot kick; host cannot kick self; unknown target → not_in_room. */
  assert.equal((await emitAck(sb, 'room:kick', { userId: c.user.id })).error, 'not_host');
  assert.equal((await emitAck(sa, 'room:kick', { userId: a.user.id })).error, 'cannot_kick_self');
  assert.equal((await emitAck(sa, 'room:kick', { userId: 'nobody' })).error, 'not_in_room');

  const bKickedEvt = nextEvent(sb, 'room:kicked');
  const cSeesKick = waitForState(sc, s => s.players.length === 2 && !s.players.some(p => p.userId === b.user.id));
  const kicked = await emitAck(sa, 'room:kick', { userId: b.user.id });
  assert.equal(kicked.ok, true, JSON.stringify(kicked));
  assert.deepEqual((await bKickedEvt), { code });
  const afterKick = await cSeesKick;
  assert.deepEqual(afterKick.players.map(p => p.userId), [a.user.id, c.user.id]);
  assert.equal((await emitAck(sb, 'room:join', { code })).error, 'kicked');
  /* The kicked socket is no longer bound to the room. */
  assert.equal((await emitAck(sb, 'room:ready', { ready: true })).error, 'not_in_room');

  /* Host leaves → host migrates to the connected remaining player. */
  const cSeesHost = waitForState(sc, s => s.hostId === c.user.id && s.players.length === 1);
  const left = await emitAck(sa, 'room:leave', {});
  assert.equal(left.ok, true);
  const migrated = await cSeesHost;
  assert.equal(migrated.hostId, c.user.id);
  assert.deepEqual(migrated.players.map(p => p.userId), [c.user.id]);
  assert.equal(migrated.players[0].isHost, true);

  /* Last player leaves → room is destroyed. */
  const gone = await emitAck(sc, 'room:leave', {});
  assert.equal(gone.ok, true);
  await waitFor(() => !ctx.server.roomManager.hasRoom(code), 1500, 'room removed');
  assert.equal((await emitAck(sc, 'room:leave', {})).ok, true, 'leaving again is idempotent');

  /* Leaving from an unbound socket is harmless. */
  assert.equal((await emitAck(sb, 'room:leave', {})).ok, true);
});

test('realtime: disconnect grace, rejoin with token, grace expiry, and match abort', async () => {
  const a = await newGuest('RA');
  const b = await newGuest('RB');
  const sa = await connect(a.cookie);
  let sb = await connect(b.cookie);
  const created = await emitAck(sa, 'room:create', { gameId: 'circuit', maxPlayers: 2 });
  const code = created.room.code;
  const joined = await emitAck(sb, 'room:join', { code });
  const bToken = joined.token;
  assert.ok(bToken);

  /* B's socket drops → A sees B disconnected (still listed during grace). */
  const aSeesDrop = waitForState(sa, s => { const p = s.players.find(x => x.userId === b.user.id); return !!p && p.connected === false; });
  sb.close();
  const dropped = await aSeesDrop;
  assert.equal(dropped.players.find(p => p.userId === b.user.id).connected, false);
  assert.equal((await emitAck(sa, 'room:start', {})).error, 'players_disconnected');

  /* B reconnects: wrong token rejected, good token restores the seat. */
  sb = await connect(b.cookie);
  const bad = await emitAck(sb, 'room:rejoin', { code, token: 'wrong-token' });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'rejoin_failed');
  const aSeesBack = waitForState(sa, s => { const p = s.players.find(x => x.userId === b.user.id); return !!p && p.connected === true; });
  const back = await emitAck(sb, 'room:rejoin', { code, token: bToken });
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.equal(back.room.players.find(p => p.userId === b.user.id).connected, true);
  await aSeesBack;

  /* Start a match, then B drops and does not return: match aborts to lobby. */
  await emitAck(sa, 'room:ready', { ready: true });
  await emitAck(sb, 'room:ready', { ready: true });
  const started = await emitAck(sa, 'room:start', {});
  assert.equal(started.ok, true, JSON.stringify(started));
  const abortedEvt = nextEvent(sa, 'match:aborted');
  const afterDrop = waitForState(sa, s => s.state === 'lobby' && s.match === null);
  sb.close();
  assert.equal((await abortedEvt).code, code);
  const stateAfterDrop = await afterDrop;
  assert.equal(stateAfterDrop.state, 'lobby');
  assert.equal(stateAfterDrop.match, null);

  /* Grace expires (160ms): B is removed from the room. */
  const afterExpiry = await waitFor(() => {
    const s = ctx.server.roomManager.getSnapshot(code);
    return s && s.players.length === 1 ? s : null;
  }, 2500, 'grace expiry removal');
  assert.deepEqual(afterExpiry.players.map(p => p.userId), [a.user.id]);
  assert.equal(ctx.server.roomManager.isCurrentSocket(code, b.user.id, 'x'), false);
  await emitAck(sa, 'room:leave', {});
  await waitFor(() => !ctx.server.roomManager.hasRoom(code), 1500, 'room closed after last leave');
});

test('realtime: room TTL sweep closes idle rooms', async () => {
  const quick = await createPixelverseServer({
    databaseUrl: '', supabaseUrl: '', allowLegacyCookieAuth: true,
    pgliteDir: 'memory://', port: 0, host: '127.0.0.1', cookieSecure: false,
    roomGraceMs: 2000, roomTtlMs: 120, cleanupIntervalMs: 30,
    logger: { log() {}, warn() {}, error() {} }
  });
  const { port } = await quick.listen(0);
  const base = 'http://127.0.0.1:' + port;
  const r = await api(base, 'POST', '/api/auth/guest', { body: { name: 'TTL' } });
  const sock = await new Promise((resolve, reject) => {
    const s = ioClient(base, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { Cookie: r.cookie } });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
  const created = await emitAck(sock, 'room:create', { gameId: 'nova', isPublic: true });
  assert.equal(created.ok, true, JSON.stringify(created));
  const code = created.room.code;
  const closedEvt = nextEvent(sock, 'room:closed', 2500);
  const closed = await closedEvt;
  assert.equal(closed.code, code);
  assert.equal(closed.reason, 'ttl');
  assert.equal(quick.roomManager.hasRoom(code), false);
  sock.close();
  await quick.close();
});

test('realtime: public lobby list, lobby:update broadcasts and visibility toggle', async () => {
  const a = await newGuest('LA');
  const b = await newGuest('LB');
  const [sa, sb] = await Promise.all([connect(a.cookie), connect(b.cookie)]);
  const empty = await emitAck(sb, 'lobby:list', {});
  assert.equal(empty.ok, true);
  assert.ok(Array.isArray(empty.rooms));
  assert.equal(empty.rooms.some(r => r.code === 'AAAAAA'), false);

  const lobbyEvt = waitForEvent(sb, 'lobby:update', u => u.rooms.some(r => r.gameId === 'survivor' && r.players === 1), 2500, 'lobby:update (create)');
  const created = await emitAck(sa, 'room:create', { isPublic: true, gameId: 'survivor', maxPlayers: 4 });
  assert.equal(created.ok, true);
  const code = created.room.code;
  const upd = await lobbyEvt;
  const listed = upd.rooms.find(r => r.code === code);
  assert.ok(listed, 'new public room appears in lobby:update');
  assert.equal(listed.gameId, 'survivor');
  assert.equal(listed.state, 'lobby');
  assert.equal(listed.players, 1);
  assert.equal(listed.hostName, a.name);

  const listed2 = await emitAck(sb, 'lobby:list', {});
  assert.ok(listed2.rooms.some(r => r.code === code));

  const joinEvt = waitForEvent(sb, 'lobby:update', u => u.rooms.some(r => r.code === code && r.players === 2), 2500, 'lobby:update (join)');
  await emitAck(sb, 'room:join', { code });
  const upd2 = await joinEvt;
  assert.equal(upd2.rooms.find(r => r.code === code).players, 2);

  /* Non-host cannot unpublish; host unpublishing removes it from the lobby. */
  assert.equal((await emitAck(sb, 'room:setPublic', { isPublic: false })).error, 'not_host');
  const hideEvt = waitForEvent(sb, 'lobby:update', u => !u.rooms.some(r => r.code === code), 2500, 'lobby:update (hide)');
  const hidden = await emitAck(sa, 'room:setPublic', { isPublic: false });
  assert.equal(hidden.ok, true);
  const upd3 = await hideEvt;
  assert.equal(upd3.rooms.some(r => r.code === code), false);
});

test('invite landing page /r/:code exposes Open Graph data and redirects to the SPA room', async () => {
  const a = await newGuest('OG');
  const sa = await connect(a.cookie);
  const created = await emitAck(sa, 'room:create', { isPublic: false, gameId: 'commander', maxPlayers: 2 });
  const code = created.room.code;

  const page = await api(ctx.base, 'GET', '/r/' + code);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') || '', /text\/html/);
  assert.match(page.text, /og:title/);
  assert.match(page.text, new RegExp('sala ' + code + ' de GRID COMMANDER'));
  assert.match(page.text, /1\/2 jugadores/);
  assert.match(page.text, new RegExp('url=/#/room/' + code));
  assert.ok(!/<script/i.test(page.text), 'no inline script needed (CSP-safe meta refresh)');

  const invalid = await api(ctx.base, 'GET', '/r/NOEXISTE');
  assert.equal(invalid.status, 200);
  assert.match(invalid.text, /url=\/#\/rooms/);

  await emitAck(sa, 'room:leave', {});
  const after = await api(ctx.base, 'GET', '/r/' + code);
  assert.match(after.text, /Únete a una sala multijugador/);
});

test('realtime: per-socket rate limit rejects bursts with rate_limited', async () => {
  const a = await newGuest('RL');
  const sa = await connect(a.cookie);
  let limited = 0;
  for (let i = 0; i < 80; i++) {
    const r = await emitAck(sa, 'lobby:list', {});
    if (!r.ok && r.error === 'rate_limited') limited++;
  }
  assert.ok(limited > 0, 'burst of 80 events must hit the 60-token bucket');
});

test('realtime: PATCH /api/profile updates active Socket.IO room snapshot immediately', async () => {
  const a = await newGuest('RENAME');
  const b = await newGuest('WATCH');
  const [sa, sb] = await Promise.all([connect(a.cookie), connect(b.cookie)]);
  const created = await emitAck(sa, 'room:create', { isPublic: false, gameId: 'connect4', maxPlayers: 2 });
  assert.equal(created.ok, true);
  const code = created.room.code;
  const joined = await emitAck(sb, 'room:join', { code });
  assert.equal(joined.ok, true);

  const nextName = uname('NUEVO');
  const updPromise = waitForState(sb, s => s.code === code && s.players.some(p => p.userId === a.user.id && p.name === nextName), 3000, 'renamed room:state');
  const patchRes = await api(ctx.base, 'PATCH', '/api/profile', { cookie: a.cookie, body: { name: nextName } });
  assert.equal(patchRes.status, 200, patchRes.text);
  assert.equal(patchRes.json.user.name, nextName);

  const updatedRoom = await updPromise;
  const hostInRoom = updatedRoom.players.find(p => p.userId === a.user.id);
  assert.equal(hostInRoom.name, nextName);
});

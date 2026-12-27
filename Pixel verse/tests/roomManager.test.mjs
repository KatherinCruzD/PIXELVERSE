import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { RoomManager, RoomError } = require('../server/realtime/roomManager');

const sleep = ms => new Promise(r => setTimeout(r, ms));

function alice() { return { id: 'u-alice', name: 'ALICE', avatar: 'robot', isGuest: true }; }
function bob() { return { id: 'u-bob', name: 'BOB', avatar: 'ninja', isGuest: true }; }
function carol() { return { id: 'u-carol', name: 'CAROL', avatar: 'knight', isGuest: true }; }

function makeManager(extra = {}) {
  let codes = ['AAAAAA', 'BBBBBB', 'CCCCCC', 'DDDDDD', 'EEEEEE', 'FFFFFF'];
  let tokens = 0;
  const rm = new RoomManager({
    graceMs: 5000,
    roomTtlMs: 60000,
    cleanupIntervalMs: 0,
    codeFactory: () => codes.shift() || 'ZZZZZZ',
    tokenFactory: () => 'tok_' + (++tokens).toString().padStart(4, '0'),
    ...extra
  });
  return rm;
}

function expectRoomError(fn, code) {
  assert.throws(fn, err => {
    assert.ok(err instanceof RoomError, 'expected RoomError, got ' + err);
    assert.equal(err.code, code);
    return true;
  });
}

test('createRoom: host, snapshot shape, no secrets leaked', () => {
  const rm = makeManager();
  const events = [];
  rm.on('room:update', (code, snap) => events.push({ code, version: snap.version }));
  const { token, snapshot } = rm.createRoom(alice(), { isPublic: true, gameId: 'nova', maxPlayers: 4, socketId: 'sock-a' });
  assert.match(token, /^tok_/);
  assert.equal(snapshot.code, 'AAAAAA');
  assert.equal(snapshot.hostId, 'u-alice');
  assert.equal(snapshot.state, 'lobby');
  assert.equal(snapshot.isPublic, true);
  assert.equal(snapshot.gameId, 'nova');
  assert.equal(snapshot.gameTitle, 'NOVA STRIKE');
  assert.equal(snapshot.maxPlayers, 4);
  assert.equal(snapshot.minPlayers, 2);
  assert.equal(snapshot.players.length, 1);
  assert.equal(snapshot.players[0].isHost, true);
  assert.equal(snapshot.players[0].ready, false);
  assert.equal(snapshot.version, 1);
  const raw = JSON.stringify(snapshot);
  assert.ok(!raw.includes(token), 'rejoin token must never appear in snapshots');
  assert.ok(!raw.includes('sock-a'), 'socket ids must never appear in snapshots');
  assert.ok(!('tokenHash' in snapshot.players[0]));
  assert.equal(rm.getRoomCount(), 1);
  assert.equal(events.length, 0);
});

test('createRoom validates game, maxPlayers and user', () => {
  const rm = makeManager();
  expectRoomError(() => rm.createRoom(alice(), { gameId: 'nope' }), 'invalid_game');
  expectRoomError(() => rm.createRoom(alice(), { gameId: 42 }), 'invalid_game');
  expectRoomError(() => rm.createRoom(alice(), { maxPlayers: 1 }), 'invalid_max_players');
  expectRoomError(() => rm.createRoom(alice(), { maxPlayers: 9 }), 'invalid_max_players');
  expectRoomError(() => rm.createRoom(alice(), { maxPlayers: 3.5 }), 'invalid_max_players');
  expectRoomError(() => rm.createRoom(null), 'invalid_user');
  assert.equal(rm.getRoomCount(), 0);
  const { snapshot } = rm.createRoom(alice());
  assert.equal(snapshot.gameId, null);
  assert.equal(snapshot.isPublic, false);
  assert.equal(snapshot.maxPlayers, 4);
});

test('joinRoom: participants in order, live update events, validation errors', () => {
  const rm = makeManager();
  const updates = [];
  rm.on('room:update', (code, snap) => updates.push(snap));
  const { snapshot: created } = rm.createRoom(alice(), { gameId: 'memory', socketId: 's1' });
  const code = created.code;

  const joined = rm.joinRoom(code.toLowerCase(), bob(), { socketId: 's2' });
  assert.equal(joined.rejoined, false);
  assert.match(joined.token, /^tok_/);
  assert.notEqual(joined.token, '');
  assert.deepEqual(joined.snapshot.players.map(p => p.name), ['ALICE', 'BOB']);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].version, 2);
  assert.equal(updates[0].players.length, 2);

  expectRoomError(() => rm.joinRoom('ZZZZZZ', bob()), 'room_not_found');
  expectRoomError(() => rm.joinRoom('bad', bob()), 'room_not_found');
  expectRoomError(() => rm.joinRoom(undefined, bob()), 'room_not_found');

  /* Room capacity: maxPlayers 2 → third player rejected. */
  rm.createRoom(carol(), { maxPlayers: 2 });
  const full = rm.joinRoom('BBBBBB', alice());
  assert.equal(full.snapshot.players.length, 2);
  expectRoomError(() => rm.joinRoom('BBBBBB', bob()), 'room_full');
});

test('joinRoom by an existing player re-attaches and rotates the token', () => {
  const rm = makeManager();
  const { token: t1 } = rm.createRoom(alice(), { gameId: 'nova' });
  const again = rm.joinRoom('AAAAAA', alice(), { socketId: 's-new' });
  assert.equal(again.rejoined, true);
  assert.notEqual(again.token, t1);
  assert.equal(again.snapshot.players.length, 1);
  assert.equal(rm.getSocketIds('AAAAAA', 'u-alice').length, 1);
  expectRoomError(() => rm.rejoinRoom('AAAAAA', 'u-alice', t1, 's-x'), 'rejoin_failed');
  const ok = rm.rejoinRoom('AAAAAA', 'u-alice', again.token, 's-new2');
  assert.equal(ok.snapshot.code, 'AAAAAA');
});

test('ready, selectGame and startMatch validation flow', () => {
  const rm = makeManager();
  const { snapshot } = rm.createRoom(alice(), { socketId: 's1' });
  const code = snapshot.code;

  expectRoomError(() => rm.startMatch(code, 'u-alice'), 'no_game_selected');
  expectRoomError(() => rm.selectGame(code, 'u-alice', 'tetris'), 'invalid_game');
  rm.selectGame(code, 'u-alice', 'nova');
  expectRoomError(() => rm.startMatch(code, 'u-alice'), 'not_enough_players');

  const b = rm.joinRoom(code, bob(), { socketId: 's2' });
  expectRoomError(() => rm.selectGame(code, 'u-bob', 'runner'), 'not_host');
  expectRoomError(() => rm.startMatch(code, 'u-bob'), 'not_host');
  expectRoomError(() => rm.startMatch(code, 'u-carol'), 'not_in_room');
  expectRoomError(() => rm.startMatch('ZZZZZZ', 'u-alice'), 'room_not_found');

  rm.joinRoom(code, carol(), { socketId: 's3' });
  rm.setReady(code, 'u-alice', true);
  rm.setReady(code, 'u-bob', true);
  expectRoomError(() => rm.startMatch(code, 'u-alice'), 'not_all_ready');
  rm.setReady(code, 'u-carol', true);

  /* Changing the game resets readiness. */
  rm.selectGame(code, 'u-alice', 'runner');
  let snap = rm.getSnapshot(code);
  assert.equal(snap.players.every(p => !p.ready), true);
  rm.setReady(code, 'u-alice', true);
  rm.setReady(code, 'u-bob', true);
  rm.setReady(code, 'u-carol', true);

  snap = rm.startMatch(code, 'u-alice');
  assert.equal(snap.state, 'in_game');
  assert.equal(snap.match.status, 'in_progress');
  assert.equal(snap.match.gameId, 'runner');
  assert.deepEqual(snap.match.playerIds, ['u-alice', 'u-bob', 'u-carol']);

  expectRoomError(() => rm.startMatch(code, 'u-alice'), 'invalid_state');
  expectRoomError(() => rm.setReady(code, 'u-bob', false), 'invalid_state');
  expectRoomError(() => rm.selectGame(code, 'u-alice', 'nova'), 'invalid_state');
  expectRoomError(() => rm.kickPlayer(code, 'u-alice', 'u-bob'), 'invalid_state');
  expectRoomError(() => rm.joinRoom(code, { id: 'u-dave', name: 'DAVE' }), 'match_in_progress');
  assert.ok(b.token.length > 0);
});

test('disconnected players block start; endMatch returns to lobby and resets ready', () => {
  const rm = makeManager({ graceMs: 5000 });
  const { snapshot } = rm.createRoom(alice(), { gameId: 'nova', socketId: 's1' });
  const code = snapshot.code;
  const b = rm.joinRoom(code, bob(), { socketId: 's2' });
  rm.setReady(code, 'u-alice', true);
  rm.setReady(code, 'u-bob', true);

  /* Socket drops and does not come back immediately (grace timer pending). */
  assert.equal(rm.handleDisconnect(code, 'u-bob', 's2'), true);
  const during = rm.getSnapshot(code);
  assert.equal(during.players.find(p => p.userId === 'u-bob').connected, false);
  assert.equal(during.players.find(p => p.userId === 'u-bob').ready, false);
  expectRoomError(() => rm.startMatch(code, 'u-alice'), 'players_disconnected');

  /* Rejoin with the join token within the grace window restores the seat. */
  expectRoomError(() => rm.rejoinRoom(code, 'u-bob', 'wrong', 's2b'), 'rejoin_failed');
  rm.rejoinRoom(code, 'u-bob', b.token, 's2b');
  assert.equal(rm.getSnapshot(code).players.find(p => p.userId === 'u-bob').connected, true);

  rm.setReady(code, 'u-alice', true);
  rm.setReady(code, 'u-bob', true);
  rm.startMatch(code, 'u-alice');
  expectRoomError(() => rm.endMatch(code, 'u-bob'), 'not_host');

  const ended = rm.endMatch(code, 'u-alice');
  assert.equal(ended.state, 'lobby');
  assert.equal(ended.match, null);
  assert.equal(ended.matchCount, 1);
  assert.equal(ended.lastMatch.status, 'finished');
  assert.equal(ended.lastMatch.gameId, 'nova');
  assert.equal(ended.players.every(p => !p.ready), true);
  expectRoomError(() => rm.endMatch(code, 'u-alice'), 'invalid_state');
});

test('kickPlayer: host only, cannot kick self, kicked user blocked and notified', () => {
  const rm = makeManager();
  const events = [];
  rm.on('player:kicked', (code, userId) => events.push({ code, userId }));
  const { snapshot } = rm.createRoom(alice(), { gameId: 'nova', socketId: 's1' });
  const code = snapshot.code;
  rm.joinRoom(code, bob(), { socketId: 's2' });
  rm.joinRoom(code, carol(), { socketId: 's3' });

  expectRoomError(() => rm.kickPlayer(code, 'u-bob', 'u-carol'), 'not_host');
  expectRoomError(() => rm.kickPlayer(code, 'u-alice', 'u-alice'), 'cannot_kick_self');
  expectRoomError(() => rm.kickPlayer(code, 'u-alice', 'u-nobody'), 'not_in_room');

  const snap = rm.kickPlayer(code, 'u-alice', 'u-bob');
  assert.deepEqual(events, [{ code, userId: 'u-bob' }]);
  assert.deepEqual(snap.players.map(p => p.name), ['ALICE', 'CAROL']);
  expectRoomError(() => rm.joinRoom(code, bob(), { socketId: 's9' }), 'kicked');
  assert.deepEqual(rm.getSocketIds(code, 'u-bob'), []);
});

test('host migration on leave and room closure when the last player leaves', () => {
  const rm = makeManager();
  const closed = [];
  rm.on('room:closed', (code, reason) => closed.push({ code, reason }));
  const { snapshot } = rm.createRoom(alice(), { socketId: 's1' });
  const code = snapshot.code;
  rm.joinRoom(code, bob(), { socketId: 's2' });
  rm.joinRoom(code, carol(), { socketId: 's3' });

  let res = rm.leaveRoom(code, 'u-alice');
  assert.equal(res.closed, false);
  let snap = rm.getSnapshot(code);
  assert.equal(snap.hostId, 'u-bob');
  assert.equal(snap.players.find(p => p.userId === 'u-bob').isHost, true);
  assert.deepEqual(rm.getSocketIds(code, 'u-alice'), []);

  rm.leaveRoom(code, 'u-bob');
  snap = rm.getSnapshot(code);
  assert.equal(snap.hostId, 'u-carol');
  res = rm.leaveRoom(code, 'u-carol');
  assert.equal(res.closed, true);
  assert.deepEqual(closed, [{ code, reason: 'empty' }]);
  assert.equal(rm.getSnapshot(code), null);
  assert.equal(rm.getRoomCount(), 0);
  /* Leaving an unknown room is idempotent. */
  assert.deepEqual(rm.leaveRoom(code, 'u-alice'), { ok: true, closed: true });
});

test('disconnect during a match aborts it back to lobby; stale socket disconnects are ignored', () => {
  const rm = makeManager();
  const aborted = [];
  rm.on('match:aborted', (code, reason) => aborted.push({ code, reason }));
  const { snapshot } = rm.createRoom(alice(), { gameId: 'blocks', socketId: 's1' });
  const code = snapshot.code;
  rm.joinRoom(code, bob(), { socketId: 's2' });
  rm.setReady(code, 'u-alice', true);
  rm.setReady(code, 'u-bob', true);
  rm.startMatch(code, 'u-alice');

  /* An old socket disconnecting must not touch the active one. */
  assert.equal(rm.handleDisconnect(code, 'u-alice', 's-old'), false);

  assert.equal(rm.handleDisconnect(code, 'u-bob', 's2'), true);
  assert.equal(rm.handleDisconnect(code, 'u-bob', 's2'), false, 'double disconnect ignored');
  const snap = rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.match, null);
  assert.deepEqual(aborted, [{ code, reason: 'players_disconnected' }]);
  const bp = snap.players.find(p => p.userId === 'u-bob');
  assert.equal(bp.connected, false);
  assert.equal(bp.ready, false);

  /* Leaving in_game with < min connected players also aborts. */
  rm.joinRoom(code, bob(), { socketId: 's2b' });
  rm.setReady(code, 'u-alice', true);
  rm.setReady(code, 'u-bob', true);
  rm.startMatch(code, 'u-alice');
  rm.leaveRoom(code, 'u-bob');
  const after = rm.getSnapshot(code);
  assert.equal(after.state, 'lobby');
  assert.equal(after.match, null);
  assert.equal(after.players.length, 1);
});

test('disconnect grace expiry removes the player, migrates host or closes the room', async () => {
  const rm = new RoomManager({ graceMs: 25, roomTtlMs: 60000, cleanupIntervalMs: 0, codeFactory: () => 'AAAAAA' });
  const closed = [];
  rm.on('room:closed', (code, reason) => closed.push({ code, reason }));
  const { snapshot } = rm.createRoom(alice(), { socketId: 's1' });
  const code = snapshot.code;
  rm.joinRoom(code, bob(), { socketId: 's2' });

  /* Host drops and does not come back: removed after grace, bob becomes host. */
  rm.handleDisconnect(code, 'u-alice', 's1');
  await sleep(70);
  let snap = rm.getSnapshot(code);
  assert.ok(snap, 'room survives while bob is connected');
  assert.deepEqual(snap.players.map(p => p.userId), ['u-bob']);
  assert.equal(snap.hostId, 'u-bob');
  assert.equal(snap.players[0].isHost, true);

  /* Last player drops: room closes after grace. */
  rm.handleDisconnect(code, 'u-bob', 's2');
  await sleep(70);
  assert.equal(rm.getSnapshot(code), null);
  assert.deepEqual(closed, [{ code, reason: 'empty' }]);
  assert.equal(rm.getRoomCount(), 0);
});

test('rejoin within grace keeps the seat and restores ready=false', async () => {
  const rm = new RoomManager({ graceMs: 120, roomTtlMs: 60000, cleanupIntervalMs: 0, codeFactory: () => 'AAAAAA' });
  const { token } = rm.createRoom(alice(), { socketId: 's1' });
  const code = 'AAAAAA';
  rm.setReady(code, 'u-alice', true);
  rm.handleDisconnect(code, 'u-alice', 's1');
  expectRoomError(() => rm.rejoinRoom(code, 'u-alice', 'wrong-token', 's1b'), 'rejoin_failed');
  expectRoomError(() => rm.rejoinRoom('ZZZZZZ', 'u-alice', token, 's1b'), 'room_not_found');

  const out = rm.rejoinRoom(code, 'u-alice', token, 's1b');
  assert.equal(out.snapshot.players[0].connected, true);
  assert.equal(out.snapshot.version > 1, true);
  await sleep(160);
  const still = rm.getSnapshot(code);
  assert.ok(still, 'room is still alive after rejoin');
  assert.equal(still.players[0].connected, true);
  assert.equal(rm.isCurrentSocket(code, 'u-alice', 's1b'), true);
  assert.equal(rm.isCurrentSocket(code, 'u-alice', 's1'), false);
});

test('public lobby listing, setPublic and lobby:changed events', () => {
  const rm = makeManager();
  let lobbyEvents = 0;
  rm.on('lobby:changed', () => lobbyEvents++);
  const a = rm.createRoom(alice(), { isPublic: true, gameId: 'nova' }).snapshot;
  const b = rm.createRoom(bob(), { isPublic: false, gameId: 'memory' }).snapshot;
  const c = rm.createRoom(carol(), { isPublic: true, gameId: 'memory' }).snapshot;
  assert.equal(lobbyEvents, 2);

  let list = rm.listPublicRooms();
  assert.deepEqual(list.map(r => r.code).sort(), [a.code, c.code].sort());
  assert.equal(list.find(r => r.code === a.code).players, 1);
  assert.equal(list.find(r => r.code === a.code).hostName, 'ALICE');

  list = rm.listPublicRooms({ gameId: 'memory' });
  assert.deepEqual(list.map(r => r.code), [c.code]);
  list = rm.listPublicRooms({ gameId: 'invalid' });
  assert.equal(list.length, 2);

  /* Only the host can toggle visibility; private rooms can be published. */
  rm.joinRoom(b.code, alice(), { socketId: 'sa' });
  expectRoomError(() => rm.setPublic(b.code, 'u-alice', true), 'not_host');
  const pub = rm.setPublic(b.code, 'u-bob', true);
  assert.equal(pub.isPublic, true);
  assert.equal(rm.listPublicRooms().some(r => r.code === b.code), true);
  assert.equal(lobbyEvents, 3);
  /* Setting the same value again is a no-op (no extra event). */
  rm.setPublic(b.code, 'u-bob', true);
  assert.equal(lobbyEvents, 3);
  rm.setPublic(b.code, 'u-bob', false);
  assert.equal(lobbyEvents, 4);
  assert.equal(rm.listPublicRooms().some(r => r.code === b.code), false);
});

test('sweep closes idle rooms after roomTtlMs and dispose releases timers', () => {
  let now = 10000;
  const rm = makeManager({ now: () => now, roomTtlMs: 1000 });
  const closed = [];
  rm.on('room:closed', (code, reason) => closed.push({ code, reason }));
  rm.createRoom(alice(), { isPublic: true });
  rm.createRoom(bob(), { isPublic: false });
  now += 500;
  rm.setPublic('AAAAAA', 'u-alice', false); // activity refreshes ttl for room A
  now += 600;
  assert.equal(rm.sweep(), 1);
  assert.deepEqual(closed.map(c => c.code), ['BBBBBB']);
  assert.ok(rm.getSnapshot('AAAAAA'));
  now += 1500;
  assert.equal(rm.sweep(), 1);
  assert.deepEqual(closed.map(c => c.code), ['BBBBBB', 'AAAAAA']);
  assert.equal(rm.getRoomCount(), 0);
  rm.dispose();
  assert.equal(rm.sweep(), 0);
});

test('room code collisions are retried with the code factory', () => {
  const seq = ['AAAAAA', 'AAAAAA', 'invalid', 'BBBBBB'];
  const rm = new RoomManager({ cleanupIntervalMs: 0, codeFactory: () => seq.shift() || 'CCCCCC' });
  const a = rm.createRoom(alice()).snapshot;
  const b = rm.createRoom(bob()).snapshot;
  assert.equal(a.code, 'AAAAAA');
  assert.equal(b.code, 'BBBBBB');
  assert.equal(new Set(rm.listPublicRooms().map(r => r.code)).size, 0, 'private rooms are not listed');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');
const puzzlesCat = require('../js/games/puzzles-catalog');
const puzzlesMod = require('../js/games/puzzles');
const serverGames = require('../server/games');
const { createPixelverseServer } = require('../server/app');

const silentLogger = { log() {}, info() {}, warn() {}, error() {} };
const TINY_WEBP_DATAURL = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

test('puzzles: registro completo en frontend, portada SVG, online.js, rooms.js, backend y schema SQL', async () => {
  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const pz = win.PV_DATA.GAMES.find(g => g.id === 'puzzles');
  assert.ok(pz, 'puzzles debe existir en PV_DATA.GAMES');
  assert.equal(pz.title, 'PIXEL PUZZLES');
  assert.equal(pz.solo, true);
  assert.equal(pz.online, true);
  assert.equal(pz.minPlayers, 2);
  assert.equal(pz.maxPlayers, 8);
  assert.equal(pz.coverThumb, 'assets/covers/puzzles.svg');
  assert.ok(win.PV_DATA.SPRITES.puzzlesArt);

  const svg = await readFile(new URL('../assets/covers/puzzles.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /PIXEL PUZZLES/);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /'puzzles'/);
  assert.match(playSrc, /puzzles-catalog\.js/);

  const onlineSrc = await readFile(new URL('../js/online.js', import.meta.url), 'utf8');
  assert.match(onlineSrc, /puzzles:\s*true/);
  assert.match(onlineSrc, /puzzle_complete/);
  assert.match(onlineSrc, /puzzle_race_win/);

  const ecoSrc = await readFile(new URL('../server/services/economy.js', import.meta.url), 'utf8');
  assert.match(ecoSrc, /HYBRID_SOLO_GAMES[\s\S]*'puzzles'/);

  assert.ok(serverGames.puzzles, 'server/games debe registrar puzzles');
  assert.equal(validate.validGameId('puzzles'), true);
  assert.equal(validate.GAME_IDS.length, 28);

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('puzzles',\s*'PIXEL PUZZLES',\s*true,\s*100000,\s*10\)/);
});

test('puzzles: geometría Bézier (12–500), bordes rectos/complementarios, catálogo 12 categorías y cronómetro', () => {
  // 12 categories, 24 items, search & filter
  assert.equal(puzzlesCat.CATEGORIES.length, 12);
  assert.equal(puzzlesCat.ITEMS.length, 24);
  for (const cat of puzzlesCat.CATEGORIES) {
    assert.equal(puzzlesCat.filter({ category: cat.id }).length, 2, `categoría ${cat.id} debe tener 2 imágenes`);
  }
  assert.ok(puzzlesCat.filter({ query: 'zorro' }).length >= 1);

  // All 7 piece counts
  assert.deepEqual(puzzlesMod.PIECE_COUNTS, [12, 24, 48, 100, 200, 300, 500]);
  for (const count of puzzlesMod.PIECE_COUNTS) {
    const spec = puzzlesMod.generatePuzzleSpec(count, 4242);
    assert.equal(spec.pieceCount, count);
    assert.equal(spec.pieces.length, count);
    const byRC = new Map(spec.pieces.map(p => [`${p.row},${p.col}`, p]));
    let edgeCount = 0;
    for (const p of spec.pieces) {
      if (p.row === 0) assert.equal(p.top, 0);
      if (p.row === spec.rows - 1) assert.equal(p.bottom, 0);
      if (p.col === 0) assert.equal(p.left, 0);
      if (p.col === spec.cols - 1) assert.equal(p.right, 0);
      if (p.isEdge) edgeCount++;
      // Exact complementary interior edges
      if (p.col < spec.cols - 1) {
        const right = byRC.get(`${p.row},${p.col + 1}`);
        assert.equal(p.right + right.left, 0, `par horizontal ${p.row},${p.col} debe encajar exacto`);
        assert.notEqual(p.right, 0);
      }
      if (p.row < spec.rows - 1) {
        const below = byRC.get(`${p.row + 1},${p.col}`);
        assert.equal(p.bottom + below.top, 0, `par vertical ${p.row},${p.col} debe encajar exacto`);
        assert.notEqual(p.bottom, 0);
      }
    }
    const expectedEdges = 2 * spec.cols + 2 * spec.rows - 4;
    assert.equal(edgeCount, expectedEdges);
  }

  // Ascending stopwatch formatting (no limit)
  assert.equal(puzzlesMod.formatElapsed(0), '00:00');
  assert.equal(puzzlesMod.formatElapsed(65000), '01:05');
  assert.equal(puzzlesMod.formatElapsed(3723000), '1:02:03');
});

test('PIXEL PUZZLES online: 2 clientes Socket.IO (imagen propia privada, bloqueo, anti-regresión, reconexión y finalización)', async () => {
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
      const timer = setTimeout(() => reject(new Error('ack timeout for ' + event)), 3000);
      socket.emit(event, payload, res => { clearTimeout(timer); resolve(res); });
    });
  }
  function waitForEvent(socket, event, predicate = () => true, timeout = 4000, label = event) {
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
    const a = await guest('PZA');
    const b = await guest('PZB');
    const sa = await connect(a.cookie);
    const sb = await connect(b.cookie);

    // 1. Public room MUST strip custom image
    const pub = await emitAck(sa, 'room:create', {
      gameId: 'puzzles', isPublic: true, maxPlayers: 4,
      gameOptions: { puzzleMode: 'coop', puzzlePieces: 12, puzzleCustomImage: TINY_WEBP_DATAURL }
    });
    assert.equal(pub.ok, true);
    assert.equal(pub.room.gameOptions.puzzleCustomImage, null, 'sala pública debe limpiar imagen personalizada');
    await emitAck(sa, 'room:leave', {});

    // 2. Private room preserves compressed custom image in memory
    const cr = await emitAck(sa, 'room:create', {
      gameId: 'puzzles', isPublic: false, maxPlayers: 4,
      gameOptions: { puzzleMode: 'coop', puzzlePieces: 12, puzzleCustomImage: TINY_WEBP_DATAURL }
    });
    assert.equal(cr.ok, true);
    const code = cr.room.code;
    const tokenB = (await emitAck(sb, 'room:join', { code })).token;
    assert.equal(cr.room.gameOptions.puzzleCustomImage, TINY_WEBP_DATAURL);

    await emitAck(sa, 'room:ready', { ready: true });
    await emitAck(sb, 'room:ready', { ready: true });
    const sAStartP = waitForEvent(sa, 'game:state', d => d.state && d.state.gameId === 'puzzles', 4000, 'start A');
    const sBStartP = waitForEvent(sb, 'game:state', d => d.state && d.state.gameId === 'puzzles', 4000, 'start B');
    const stRes = await emitAck(sa, 'room:start', {});
    assert.equal(stRes.ok, true, JSON.stringify(stRes));
    const sA = await sAStartP;
    const sB = await sBStartP;
    const matchId = sA.matchId;
    assert.equal(sB.state.customImage, TINY_WEBP_DATAURL, 'invitado en sala privada recibe imagen personalizada');

    // 3. Temporary lock prevents player B from grabbing piece 0 held by player A
    const grabA = await emitAck(sa, 'game:action', { matchId, type: 'grab_piece', payload: { pieceId: 0 } });
    assert.equal(grabA.ok, true);
    const grabB = await emitAck(sb, 'game:action', { matchId, type: 'grab_piece', payload: { pieceId: 0 } });
    assert.equal(grabB.ok, false);
    assert.equal(grabB.error, 'piece_locked');

    // 4. Synchronized move event relayed to partner
    const moveEvP = waitForEvent(sb, 'game:event', ev => ev.type === 'puzzle_move' && ev.pieceId === 0, 3500, 'puzzle_move');
    await emitAck(sa, 'game:action', { matchId, type: 'move_piece', payload: { pieceId: 0, x: 120, y: 140 } });
    const moveEv = await moveEvP;
    assert.equal(moveEv.x, 120);
    assert.equal(moveEv.userId, a.user.id);

    // 5. Place piece 0 authoritatively at (0, 0) -> late move_piece MUST NOT undo it
    const placedP = waitForEvent(sb, 'game:state', d => d.state.pieces[0].placed === true, 3500, 'piece 0 placed');
    await emitAck(sa, 'game:action', { matchId, type: 'place_piece', payload: { pieceId: 0, x: 4, y: 4, snapped: true } });
    await placedP;

    await emitAck(sb, 'game:action', { matchId, type: 'move_piece', payload: { pieceId: 0, x: 500, y: 500 } });
    const afterLate = await emitAck(sa, 'game:action', { matchId, type: 'grab_piece', payload: { pieceId: 1 } });
    assert.equal(afterLate.ok, true);
    // Verify via reconnect that piece 0 stayed placed at (0, 0)
    sb.close();
    await new Promise(r => setTimeout(r, 120));
    const sb2 = await connect(b.cookie);
    const stateSyncP = waitForEvent(sb2, 'game:state', d => d.state && d.state.gameId === 'puzzles', 3500, 'rejoin sync');
    const rejoined = await emitAck(sb2, 'room:rejoin', { code, token: tokenB });
    assert.equal(rejoined.ok, true);
    const stateSync = await stateSyncP;
    assert.equal(stateSync.state.pieces[0].placed, true, 'pieza 0 debe seguir encajada tras move tardío y reconexión');
    assert.equal(stateSync.state.pieces[0].x, 0);
    assert.equal(stateSync.state.pieces[0].y, 0);
    assert.equal(stateSync.state.customImage, TINY_WEBP_DATAURL, 'imagen propia debe recuperarse tras reconexión');

    // 6. Complete remaining 11 pieces cooperatively -> game:ended (puzzle_complete)
    const endedP = waitForEvent(sa, 'game:ended', d => d.reason === 'puzzle_complete', 5000, 'coop game:ended');
    const pw = 900 / 4, ph = 600 / 3;
    for (let id = 1; id < 12; id++) {
      const r = Math.floor(id / 4), c = id % 4;
      await emitAck(sa, 'game:action', { matchId, type: 'place_piece', payload: { pieceId: id, x: c * pw, y: r * ph, snapped: true } });
    }
    const ended = await endedP;
    assert.equal(ended.reason, 'puzzle_complete');
    assert.ok(ended.results.every(r => r.outcome === 'win'));

    // 7. Competitive race mode -> first player to finish wins (puzzle_race_win)
    await emitAck(sa, 'room:setGameOptions', { gameOptions: { puzzleMode: 'competitive', puzzlePieces: 12, puzzleCustomImage: null } });
    await emitAck(sa, 'room:ready', { ready: true });
    await emitAck(sb2, 'room:ready', { ready: true });
    const raceStartP = waitForEvent(sa, 'game:state', d => d.state && d.state.mode === 'competitive', 3500, 'race start');
    const raceStartAck = await emitAck(sa, 'room:start', {});
    assert.equal(raceStartAck.ok, true, JSON.stringify(raceStartAck));
    const raceState = await raceStartP;
    const raceEndP = waitForEvent(sb2, 'game:ended', d => d.reason === 'puzzle_race_win', 5000, 'race end');
    for (let id = 0; id < 12; id++) {
      await emitAck(sb2, 'game:action', { matchId: raceState.matchId, type: 'place_piece', payload: { pieceId: id } });
    }
    const raceEnd = await raceEndP;
    assert.equal(raceEnd.reason, 'puzzle_race_win');
    assert.equal(raceEnd.results.find(r => r.userId === b.user.id).outcome, 'win');
  } finally {
    sockets.forEach(s => { try { s.close(); } catch (_) {} });
    await server.close();
  }
});

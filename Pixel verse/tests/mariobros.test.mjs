import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');
const serverGames = require('../server/games');
const { createPixelverseServer } = require('../server/app');

const silentLogger = { log() {}, warn() {}, error() {} };

test('mariobros: registro completo en frontend, portada SVG, online.js, backend y schema SQL', async () => {
  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const mb = win.PV_DATA.GAMES.find(g => g.id === 'mariobros');
  assert.ok(mb, 'mariobros debe existir en PV_DATA.GAMES');
  assert.equal(mb.title, 'SUPER MARIO BROS');
  assert.equal(mb.solo, true);
  assert.equal(mb.online, true);
  assert.equal(mb.minPlayers, 2);
  assert.equal(mb.maxPlayers, 2);
  assert.equal(mb.coverThumb, 'assets/covers/mariobros.svg');
  assert.ok(win.PV_DATA.SPRITES.mariobrosArt);

  // superpixel permanece intacto
  assert.ok(win.PV_DATA.GAMES.find(g => g.id === 'superpixel'));

  const svg = await readFile(new URL('../assets/covers/mariobros.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /<\/svg>/);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /PV\.GAME_MODULES\s*=.*'mariobros'/);
  assert.match(playSrc, /touch-mariobros/);

  const onlineSrc = await readFile(new URL('../js/online.js', import.meta.url), 'utf8');
  assert.match(onlineSrc, /mariobros:\s*true/);

  const econSrc = await readFile(new URL('../server/services/economy.js', import.meta.url), 'utf8');
  assert.match(econSrc, /const HYBRID_SOLO_GAMES = new Set\(\[[^\]]*'mariobros'[^\]]*\]\)/);

  assert.ok(serverGames.mariobros, 'server/games/index.js debe registrar mariobros');
  assert.equal(validate.validGameId('mariobros'), true);
  assert.equal(validate.GAME_TITLES.mariobros, 'SUPER MARIO BROS');
  assert.equal(validate.GAME_IDS.length, 28);

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('mariobros',\s*'SUPER MARIO BROS',\s*true,\s*150000,\s*10\)/);
});

test('mariobros: física Mario vs Luigi, 4 niveles, champiñón/ladrillo, flor de fuego, Koopa, 100 monedas y destroy()', async () => {
  const win = new EventTarget();
  const makeEl = () => ({
    innerHTML: '',
    hidden: false,
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {},
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
    getContext: () => new Proxy({
      createLinearGradient: () => ({ addColorStop() {} })
    }, { get: (o, k) => k in o ? o[k] : () => {} })
  });
  const frames = new Map();
  let fid = 0, now = 0;
  const sandbox = {
    window: win,
    document: { createElement: () => makeEl() },
    AbortController,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: id => frames.delete(id)
  };
  vm.runInNewContext(await readFile(new URL('../js/games/mariobros.js', import.meta.url), 'utf8'), sandbox);

  const LEVELS = win.PV_MARIOBROS.LEVELS;
  const createSim = win.PV_MARIOBROS.createSim;
  const TILE = win.PV_MARIOBROS.TILE;
  assert.equal(LEVELS.length, 4);
  assert.deepEqual(Array.from(LEVELS, l => l.id), ['1-1', '1-2', '1-3', '1-4']);

  // Mario vs Luigi differentiation (Luigi taller & higher jump velocity)
  const m = createSim(LEVELS[0], { characterId: 'mario' });
  const l = createSim(LEVELS[0], { characterId: 'luigi' });
  assert.ok(l.sim.player.h > m.sim.player.h, 'Luigi debe ser ligeramente más alto');
  const jm = m.step(1 / 60, { jumpPressed: true, jumpHeld: true });
  const jl = l.step(1 / 60, { jumpPressed: true, jumpHeld: true });
  assert.ok(jm.some(e => e.type === 'jump') && jl.some(e => e.type === 'jump'));
  assert.ok(l.sim.player.vy < m.sim.player.vy, 'Luigi debe saltar más alto');

  // Hit M block -> Mushroom -> grow to Big Mario -> break brick
  const ctrl = createSim(LEVELS[0], { characterId: 'mario' });
  const sim = ctrl.sim;
  sim.player.x = 17 * TILE + 4;
  sim.player.y = 11 * TILE + 2;
  sim.player.vy = -300;
  sim.player.onGround = false;
  let evs = ctrl.step(1 / 60, { jumpHeld: true });
  assert.equal(sim.grid[10][17], 'U', 'bloque M golpeado se vuelve U');
  assert.equal(sim.items.length, 1);
  assert.equal(sim.items[0].kind, 'mushroom');

  // Pick up mushroom -> big
  sim.player.x = sim.items[0].x;
  sim.player.y = sim.items[0].y;
  evs = ctrl.step(1 / 60, {});
  assert.equal(sim.player.power, 'big');
  assert.ok(evs.some(e => e.type === 'powerup' && e.power === 'big'));

  // Big Mario breaks brick at (16, 10)
  sim.player.x = 16 * TILE + 4;
  sim.player.y = 11 * TILE + 2;
  sim.player.vy = -300;
  evs = ctrl.step(1 / 60, { jumpHeld: true });
  assert.equal(sim.grid[10][16], ' ', 'Super Mario rompe ladrillo');
  assert.ok(evs.some(e => e.type === 'break'));

  // Fire Flower -> fireball defeats Goomba
  ctrl.setPower('fire');
  const goomba = sim.enemies.find(e => e.kind === 'goomba');
  sim.player.x = goomba.x - 42;
  sim.player.y = goomba.y - 10;
  sim.player.facing = 1;
  sim.player.fireCd = 0;
  const fired = ctrl.shootFireball([]);
  assert.equal(fired, true);
  let defeated = false;
  for (let i = 0; i < 40; i++) {
    const e = ctrl.step(1 / 60, {});
    if (e.some(x => x.type === 'stomp' && x.byFire)) { defeated = true; break; }
  }
  assert.equal(defeated, true, 'bola de fuego debe derrotar enemigo');

  // Koopa: 1st stomp -> shell; 2nd touch -> kicked shell sweeps goomba
  const kCtrl = createSim(LEVELS[0], { characterId: 'mario' });
  const koopa = kCtrl.sim.enemies.find(e => e.kind === 'koopa');
  const g2 = kCtrl.sim.enemies.find(e => e.kind === 'goomba');
  kCtrl.sim.player.x = koopa.x;
  kCtrl.sim.player.y = koopa.y - kCtrl.sim.player.h + 2;
  kCtrl.sim.player.vy = 200;
  kCtrl.step(1 / 60, {});
  assert.equal(koopa.state, 'shell', '1er pisotón convierte a Koopa en caparazón');

  // Place goomba directly ahead of shell and kick it right
  g2.alive = true;
  g2.x = koopa.x + 60;
  g2.y = koopa.y - 2;
  kCtrl.sim.player.x = koopa.x - kCtrl.sim.player.w + 4;
  kCtrl.sim.player.y = koopa.y;
  kCtrl.sim.player.vy = 0;
  kCtrl.sim.player.invuln = 0;
  kCtrl.step(1 / 60, {});
  assert.equal(koopa.state, 'shell_moving', '2do toque patea el caparazón');
  let swept = false;
  for (let i = 0; i < 30; i++) {
    const e = kCtrl.step(1 / 60, {});
    if (e.some(x => x.type === 'stomp' && x.byShell)) { swept = true; break; }
  }
  assert.equal(swept, true, 'caparazón pateado debe barrer enemigos');

  // 100 coins = +1 life (1-UP)
  const cCtrl = createSim(LEVELS[0], { characterId: 'mario', coins: 99, lives: 3 });
  cCtrl.sim.grid[12][5] = 'o';
  cCtrl.sim.player.x = 5 * TILE;
  cCtrl.sim.player.y = 12 * TILE;
  const coinEvs = cCtrl.step(1 / 60, {});
  assert.equal(cCtrl.sim.coins, 0);
  assert.equal(cCtrl.sim.lives, 4);
  assert.ok(coinEvs.some(e => e.type === '1up'));

  // Flagpole completion with height bonus
  const fCtrl = createSim(LEVELS[0], { characterId: 'mario' });
  fCtrl.sim.player.x = LEVELS[0].flagCol * TILE + 8;
  fCtrl.sim.player.y = 4 * TILE;
  const flagEvs = fCtrl.step(1 / 60, {});
  assert.equal(fCtrl.sim.flagReached, true);
  assert.ok(fCtrl.sim.flagBonus >= 1000, 'bandera otorga bonificación por altura');
  assert.ok(flagEvs.some(e => e.type === 'flag'));

  // Mount & destroy cleanly
  const api = { paused: false, hud() {}, setScore() {}, setLives() {}, setStatus() {}, beep() {}, end() {} };
  const game = win.PV_GAMES.mariobros(makeEl(), api);
  game.destroy();
  assert.equal(frames.size, 0);
});

test('SUPER MARIO BROS cooperativo online: 2 clientes Socket.IO (Mario y Luigi, sync, reconexión y cierre)', async () => {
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
  function waitForEvent(socket, event, predicate = () => true, timeout = 3500, label = event) {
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
    const a = await guest('MAR');
    const b = await guest('LUI');
    const [sa, sb] = await Promise.all([connect(a.cookie), connect(b.cookie)]);

    // 1. Create private room starting at level 1-2
    const created = await emitAck(sa, 'room:create', {
      isPublic: false,
      gameId: 'mariobros',
      maxPlayers: 2,
      gameOptions: { marioLevel: 2 }
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(created.room.gameOptions.marioLevel, 2);

    const code = created.room.code;
    const joined = await emitAck(sb, 'room:join', { code });
    assert.equal(joined.ok, true);
    const tokenB = joined.token;

    await emitAck(sa, 'room:ready', { ready: true });
    await emitAck(sb, 'room:ready', { ready: true });

    // 2. Start match -> Host = mario, Guest = luigi on level 1-2
    const stA0 = waitForEvent(sa, 'game:state', s => s.gameId === 'mariobros');
    const stB0 = waitForEvent(sb, 'game:state', s => s.gameId === 'mariobros');
    assert.equal((await emitAck(sa, 'room:start', {})).ok, true);
    const [ga, gb] = await Promise.all([stA0, stB0]);
    const matchId = ga.matchId;
    assert.equal(ga.state.myCharacter, 'mario');
    assert.equal(gb.state.myCharacter, 'luigi');
    assert.equal(ga.state.levelId, '1-2');
    assert.equal(gb.state.levelId, '1-2');

    // 3. Sync position + fireball + coin + enemy_defeat
    const posB = waitForEvent(sb, 'game:event', ev => ev.type === 'coop_pos' && ev.players.some(p => p.userId === a.user.id && p.x === 310), 3500, 'coop_pos');
    await emitAck(sa, 'game:action', { matchId, type: 'sync_player', payload: { x: 310, y: 380, vx: 180, vy: 0, facing: 1, animState: 'run', power: 'fire' } });
    await posB;

    const fbB = waitForEvent(sb, 'game:event', ev => ev.type === 'coop_event' && ev.kind === 'fireball' && ev.by === a.user.id, 3500, 'fireball relay');
    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'fireball', x: 325, y: 394, dir: 1 } });
    await fbB;

    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'coin', c: 15, r: 8 } });
    await emitAck(sb, 'game:action', { matchId, type: 'world_event', payload: { kind: 'enemy_defeat', enemyIndex: 0, bonus: 200 } });

    const syncedA = waitForEvent(sa, 'game:state', s => s.state.shared.defeatedEnemies.includes(0) && s.state.teamCoins === 1);
    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'block_use', c: 11, r: 10, itemKind: 'mushroom' } });
    const saNow = await syncedA;
    assert.equal(saNow.state.teamScore, 500); // 100 coin + 200 enemy + 200 block

    // 4. Disconnect client B -> paused_disconnect; rejoin -> playing with state preserved
    const pausedP = waitForEvent(sa, 'game:state', s => s.state.phase === 'paused_disconnect' && s.state.disconnectedUserId === b.user.id);
    sb.disconnect();
    const pausedSt = await pausedP;
    assert.equal(pausedSt.state.teamScore, 500);

    const sb2 = await connect(b.cookie);
    const resA = waitForEvent(sa, 'game:state', s => s.state.phase === 'playing' && s.state.disconnectedUserId === null);
    const resB = waitForEvent(sb2, 'game:state', s => s.state.phase === 'playing' && s.state.myCharacter === 'luigi');
    assert.equal((await emitAck(sb2, 'room:rejoin', { code, token: tokenB })).ok, true);
    const [, rb] = await Promise.all([resA, resB]);
    assert.equal(rb.state.teamScore, 500);
    assert.equal(rb.state.levelId, '1-2');
    assert.ok(rb.state.shared.defeatedEnemies.includes(0));

    // 5. Both reach flagpole -> level_clear -> next_level (1-3) -> reach flag -> finish_coop
    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_flag', heightBonus: 2000 } });
    const clrA = waitForEvent(sa, 'game:state', s => s.state.phase === 'level_clear' && s.state.levelsCleared === 1);
    await emitAck(sb2, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_flag', heightBonus: 400 } });
    await clrA;

    const lvl3B = waitForEvent(sb2, 'game:state', s => s.state.phase === 'playing' && s.state.levelId === '1-3');
    assert.equal((await emitAck(sa, 'game:action', { matchId, type: 'next_level', payload: {} })).ok, true);
    assert.equal((await lvl3B).state.levelId, '1-3');

    await emitAck(sa, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_flag', heightBonus: 1000 } });
    const clr2 = waitForEvent(sa, 'game:state', s => s.state.phase === 'level_clear' && s.state.levelsCleared === 2);
    await emitAck(sb2, 'game:action', { matchId, type: 'world_event', payload: { kind: 'reach_flag', heightBonus: 1000 } });
    await clr2;

    const endA = waitForEvent(sa, 'game:ended', e => e.matchId === matchId);
    const lobbyBack = waitForEvent(sa, 'room:state', r => r.state === 'lobby' && r.matchCount === 1);
    assert.equal((await emitAck(sa, 'game:action', { matchId, type: 'finish_coop', payload: {} })).ok, true);
    const [ea, lobby] = await Promise.all([endA, lobbyBack]);
    assert.equal(ea.aborted, false);
    assert.equal(ea.reason, 'coop_victory');
    assert.equal(ea.results.length, 2);
    assert.ok(ea.results.every(r => r.outcome === 'win' && r.rank === 1));
    assert.equal(lobby.lastMatch.gameId, 'mariobros');
    assert.equal(server.gameHub.hasSession(code), false);
  } finally {
    for (const s of sockets) { try { s.close(); } catch (_) {} }
    await server.close();
  }
});

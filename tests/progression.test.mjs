import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import economyModule from '../server/services/economy.js';
import roomModule from '../server/realtime/roomManager.js';

const source = await readFile(new URL('../js/progression.js', import.meta.url), 'utf8');

test('La vista aplica perfil, saldo e inventario devueltos por la API', async () => {
  const state = { cosmetics: {} };
  const calls = [];
  const api = async (method, path, body) => {
    calls.push({ method, path, body });
    if (path === '/api/profile') return { user: { name: 'LUNA', avatar: 'astro', equipped: { frame: 'cyan' } } };
    if (path === '/api/economy/wallet') return { coins: 125, xp: 520, level: 2, transactions: [] };
    if (path === '/api/economy/inventory') return { items: [{ item_id: 'cyan' }] };
    throw new Error('Ruta inesperada');
  };
  const window = { PV: { state, net: { api, ensureGuest: async () => ({ id: 'player' }) }, refreshChrome() {} }, dispatchEvent() {} };
  vm.runInNewContext(source, { window, CustomEvent: class {} });
  await window.PV.progression.refresh();
  assert.equal(state.name, 'LUNA');
  assert.equal(state.xp, 520);
  assert.equal(state.coins, 125);
  assert.equal(state.cosmetics.frame, 'cyan');
  assert.equal(window.PV.progression.inventory[0].item_id, 'cyan');
  assert.ok(calls.some(c => c.path === '/api/economy/wallet'));
});

test('El tablero y el historial devuelven registros del almacén', async () => {
  const db = { driver: 'postgres', async query(sql) {
    if (sql.includes('COUNT(*) FILTER')) return { rows: [{ daily: 2, daily_online: 1, weekly: 4 }] };
    if (sql.includes('public.user_missions')) return { rows: [{ id: 'daily', progress: 2 }] };
    if (sql.includes('public.user_achievements')) return { rows: [{ id: 'first' }] };
    if (sql.includes('public.events')) return { rows: [{ id: 'event' }] };
    if (sql.includes('public.match_players')) return { rows: [{ id: 'match', score: 10 }] };
    if (sql.includes('public.personal_bests')) return { rows: [{ game_id: 'nova', plays_count: 2 }] };
    if (sql.includes('public.catalog_items')) return { rows: [{ id: 'frame', price_coins: 50 }] };
    throw new Error('Consulta inesperada');
  } };
  const economy = economyModule.createEconomyService(db, { supabaseUrl: 'configured' });
  assert.equal((await economy.getProgressBoard('player')).missions[0].progress, 2);
  assert.equal((await economy.getMatchHistory('player')).matches[0].score, 10);
  assert.equal((await economy.getPlayerStats('player')).records[0].plays_count, 2);
  assert.equal((await economy.getCatalog()).items[0].price_coins, 50);
});

test('Las misiones diarias y semanales reflejan partidas del periodo', async () => {
  const db = { driver: 'postgres', async query(sql) {
    if (sql.includes('COUNT(*) FILTER')) return { rows: [{ daily: '2', daily_online: '1', weekly: '4' }] };
    if (sql.includes('public.user_missions')) return { rows: [
      { id: 'daily_play_1', target: 1 }, { id: 'daily_online_1', target: 1 }, { id: 'weekly_games_5', target: 5 }
    ] };
    return { rows: [] };
  } };
  const economy = economyModule.createEconomyService(db, { supabaseUrl: 'configured' });
  const board = await economy.getProgressBoard('player');
  assert.deepEqual(board.missions.map(m => m.progress), [1, 1, 4]);
  assert.ok(board.missions.every(m => /^\d{4}-\d{2}-\d{2}$/.test(m.period_key)));
});

test('La sala comparte la apariencia equipada del jugador', () => {
  const rooms = new roomModule.RoomManager({ cleanupIntervalMs: 0 });
  try {
    const { snapshot } = rooms.createRoom({ id: 'player', name: 'LUNA', avatar: 'astro',
      equipped: { palette: 'coral', accessory: 'visor', frame: 'cyan' } }, { gameId: 'nova', maxPlayers: 4 });
    assert.equal(snapshot.players[0].equipped.palette, 'coral');
    assert.equal(snapshot.players[0].equipped.accessory, 'visor');
  } finally { rooms.dispose(); }
});

test('RoomManager.updatePlayerProfile actualiza nombre y avatar y emite room:update', () => {
  const rooms = new roomModule.RoomManager({ cleanupIntervalMs: 0 });
  try {
    const updates = [];
    rooms.on('room:update', (code, snap) => updates.push({ code, snap }));
    const { snapshot } = rooms.createRoom({ id: 'player-1', name: 'OLD_NAME', avatar: 'astro' }, { gameId: 'connect4', maxPlayers: 2 });
    const count = rooms.updatePlayerProfile({ id: 'player-1', name: 'NEW_NAME', avatar: 'ninja', equipped: { frame: 'cyan' } });
    assert.equal(count, 1);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].code, snapshot.code);
    assert.equal(updates[0].snap.players[0].name, 'NEW_NAME');
    assert.equal(updates[0].snap.players[0].avatar, 'ninja');
    assert.equal(updates[0].snap.players[0].equipped.frame, 'cyan');
  } finally { rooms.dispose(); }
});

test('progression.refresh hidrata victorias y no auto-crea invitado si no hay sesión', async () => {
  const state = { best: { nova: 0, connect4: 0 }, playCounts: { nova: 0, connect4: 0 }, winsByGame: { nova: 0, connect4: 0 }, favorites: [], cosmetics: {} };
  let guestCalls = 0;
  const api = async (method, path) => {
    if (path === '/api/profile') return { user: { id: 'u1', name: 'SOL', avatar: 'fox', equipped: {} } };
    if (path === '/api/economy/wallet') return { coins: 200, xp: 500, level: 2, transactions: [] };
    if (path === '/api/economy/inventory') return { items: [] };
    if (path === '/api/economy/catalog') return { items: [] };
    if (path === '/api/economy/stats') return { records: [
      { game_id: 'nova', best_score: 900, plays_count: 3, wins_count: 2 },
      { game_id: 'connect4', best_score: 400, plays_count: 4, wins_count: 3 }
    ] };
    if (path === '/api/economy/progress') return { achievements: [], missions: [], events: [] };
    if (path === '/api/profile/favorites') return { favorites: ['nova'] };
    throw new Error('Ruta inesperada: ' + path);
  };
  const window = {
    PV: {
      state,
      net: { api, me: async () => null, ensureGuest: async () => { guestCalls++; return null; } },
      refreshChrome() {}
    },
    dispatchEvent() {}
  };
  vm.runInNewContext(source, { window, CustomEvent: class {} });
  const noSession = await window.PV.progression.refresh();
  assert.equal(noSession, null);
  assert.equal(guestCalls, 0);

  window.PV.net.me = async () => ({ id: 'u1', name: 'SOL' });
  await window.PV.progression.refresh();
  assert.equal(state.gamesPlayed, 7);
  assert.equal(state.wins, 5);
  assert.equal(state.winsByGame.connect4, 3);
  assert.deepEqual(state.favorites, ['nova']);
});

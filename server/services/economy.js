'use strict';
/* PIXELVERSE — server-authoritative economy, profiles (Supabase), inventory,
   solo match nonce validation, online match rewards & rankings.
   Works seamlessly with Supabase PostgreSQL (`profiles`, `wallet_transactions`,
   `pv_grant_reward`, `pv_purchase_item`) and degrades safely in local PGlite mode. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { validGameId, validUsername, normalizeUsername, validAvatar } = require('../util/validate');

class EconomyError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'EconomyError';
    this.code = code;
    this.status = status;
  }
}

const EQUIPPED_MAP = Object.freeze({
  palette: 'palettes',
  expression: 'expressions',
  accessory: 'accessories',
  frame: 'frames',
  banner: 'banners',
  title: 'titles',
  nameStyle: 'nameStyles',
  outfit: 'outfits', hat: 'hats', hair: 'hair', style: 'styles', face: 'faces', extra: 'extras'
});

let cachedCosmetics = null;
function getCosmetics() {
  if (cachedCosmetics) return cachedCosmetics;
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../../assets/data/cosmetics.json'), 'utf8'));
  for (const [category, items] of Object.entries(require('../../js/wardrobe-catalog'))) {
    raw[category] = [{ id: 'none', name: 'Sin selección', unlock: { type: 'default' } }, ...items];
  }
  const byCategory = {};
  for (const [key, list] of Object.entries(raw)) {
    byCategory[key] = new Map((Array.isArray(list) ? list : []).map(item => [item.id, item]));
  }
  cachedCosmetics = byCategory;
  return cachedCosmetics;
}

function defaultUsername(userId, meta) {
  const raw = meta && (meta.username || meta.name || meta.full_name);
  const cleaned = normalizeUsername(String(raw || 'JUGADOR').replace(/[^A-Za-z0-9_-]/g, '')).slice(0, 11);
  const base = cleaned.length >= 3 ? cleaned : 'JUGADOR';
  const suffix = String(userId || '0000').replace(/-/g, '').slice(0, 4).toUpperCase();
  return `${base}_${suffix}`;
}

function isUniqueViolation(err) {
  return !!(err && (err.code === '23505' || /unique|duplicate/i.test(String(err.message || ''))));
}

function isUuid(v) {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function createEconomyService(db, config, logger = console) {
  const isSupabasePg = db.driver === 'postgres' && !!config.supabaseUrl;

  async function ensureProfileFromClaims(claims) {
    if (!claims || !claims.userId) return null;
    const email = claims.email ? String(claims.email) : null;
    if (!isSupabasePg) {
      return {
        id: claims.userId,
        name: defaultUsername(claims.userId, claims.userMeta),
        username: defaultUsername(claims.userId, claims.userMeta),
        email,
        avatar: 'astro',
        isGuest: !!claims.isAnonymous,
        xp: 0,
        level: 1,
        coins: 150,
        equipped: { palette: 'astral', expression: 'happy', accessory: 'none', frame: 'default', banner: 'obsidian', title: 'viajero', nameStyle: 'default' }
      };
    }

    const existing = await db.query(
      'SELECT id, username, avatar, is_guest, xp, level, coins, equipped_json FROM public.profiles WHERE id = $1',
      [claims.userId]
    );
    if (existing.rows.length) {
      const r = existing.rows[0];
      let isGuest = !!r.is_guest;
      // Sync upgrade anonymous -> permanent if JWT already reflects non-anonymous
      if (isGuest && !claims.isAnonymous) {
        await db.query(
          'UPDATE public.profiles SET is_guest = FALSE, last_seen_at = now() WHERE id = $1',
          [claims.userId]
        );
        isGuest = false;
      }
      return {
        id: r.id,
        name: r.username,
        username: r.username,
        email,
        avatar: r.avatar || 'astro',
        isGuest,
        xp: r.xp || 0,
        level: r.level || 1,
        coins: r.coins || 0,
        equipped: r.equipped_json || {}
      };
    }

    const requestedRaw = claims.userMeta && (claims.userMeta.username || claims.userMeta.name || claims.userMeta.full_name);
    const requestedClean = normalizeUsername(String(requestedRaw || '').replace(/[^A-Za-z0-9_-]/g, '')).slice(0, 16);
    const hasValidRequested = validUsername(requestedClean);
    let uname = hasValidRequested ? requestedClean : defaultUsername(claims.userId, claims.userMeta);
    let inserted = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        inserted = await db.query(
          `INSERT INTO public.profiles (id, username, avatar, is_guest)
           VALUES ($1, $2, 'astro', $3)
           ON CONFLICT (id) DO UPDATE SET last_seen_at = now()
           RETURNING id, username, avatar, is_guest, xp, level, coins, equipped_json`,
          [claims.userId, uname, !!claims.isAnonymous]
        );
        break;
      } catch (err) {
        if (!isUniqueViolation(err) || attempt === 5) throw err;
        uname = attempt === 0 && hasValidRequested
          ? defaultUsername(claims.userId, claims.userMeta)
          : 'JUG_' + crypto.randomBytes(4).toString('hex').toUpperCase();
      }
    }
    const r = inserted.rows[0];
    return {
      id: r.id,
      name: r.username,
      username: r.username,
      email,
      avatar: r.avatar || 'astro',
      isGuest: !!r.is_guest,
      xp: r.xp || 0,
      level: r.level || 1,
      coins: r.coins || 0,
      equipped: r.equipped_json || {}
    };
  }

  async function canUseCosmetic(userId, item, statsCache) {
    const rule = item && item.unlock;
    if (!rule || rule.type === 'default') return true;
    const inv = await db.query(
      'SELECT 1 FROM public.user_inventory WHERE user_id = $1 AND item_id = $2 LIMIT 1',
      [userId, item.id]
    );
    if (inv.rows.length) return true;
    if (!statsCache.loaded) {
      const p = await db.query('SELECT level FROM public.profiles WHERE id = $1', [userId]);
      const a = await db.query('SELECT COUNT(*)::int AS c FROM public.user_achievements WHERE user_id = $1', [userId]);
      const g = await db.query('SELECT COUNT(DISTINCT game_id)::int AS c FROM public.personal_bests WHERE user_id = $1', [userId]);
      statsCache.level = (p.rows[0] && p.rows[0].level) || 1;
      statsCache.achievements = (a.rows[0] && a.rows[0].c) || 0;
      statsCache.games = (g.rows[0] && g.rows[0].c) || 0;
      statsCache.loaded = true;
    }
    if (rule.type === 'level') return statsCache.level >= Number(rule.level || 1);
    if (rule.type === 'achievements') return statsCache.achievements >= Number(rule.count || 1);
    if (rule.type === 'games') return statsCache.games >= Number(rule.count || 1);
    return false;
  }

  async function updateEquippedProfile(userId, patch = {}) {
    if (!isSupabasePg) throw new EconomyError('not_supported', 'Requiere conexión a Supabase PostgreSQL', 501);
    const cosmetics = getCosmetics();
    const statsCache = { loaded: false, level: 1, achievements: 0, games: 0 };
    const sets = [];
    const params = [];
    let i = 1;
    if (patch.name !== undefined) {
      const name = normalizeUsername(patch.name);
      if (!validUsername(name)) throw new EconomyError('invalid_username', 'Usa 3–16 caracteres: A–Z, 0–9, _ o -', 400);
      sets.push(`username = $${i++}`);
      params.push(name);
    }
    if (patch.avatar !== undefined) {
      if (!validAvatar(patch.avatar)) throw new EconomyError('invalid_avatar', 'Avatar no válido', 400);
      const avItem = cosmetics.avatars && cosmetics.avatars.get(patch.avatar);
      if (avItem && !(await canUseCosmetic(userId, avItem, statsCache))) {
        throw new EconomyError('item_not_owned', 'No has desbloqueado este avatar', 403);
      }
      sets.push(`avatar = $${i++}`);
      params.push(patch.avatar);
    }
    if (patch.equipped !== undefined) {
      if (!patch.equipped || typeof patch.equipped !== 'object' || Array.isArray(patch.equipped)) {
        throw new EconomyError('invalid_equipped', 'Formato de equipamiento inválido', 400);
      }
      const cleanEquipped = {};
      for (const [k, v] of Object.entries(patch.equipped)) {
        const cat = EQUIPPED_MAP[k];
        if (!cat) throw new EconomyError('invalid_equipped', `Clave no permitida: ${k}`, 400);
        if (typeof v !== 'string' || !v || v.length > 40) {
          throw new EconomyError('invalid_equipped', `Valor inválido para ${k}`, 400);
        }
        const item = cosmetics[cat] && cosmetics[cat].get(v);
        if (!item) throw new EconomyError('invalid_equipped', `Cosmético desconocido: ${v}`, 400);
        if (!(await canUseCosmetic(userId, item, statsCache))) {
          throw new EconomyError('item_not_owned', `No posees ni has desbloqueado: ${item.name}`, 403);
        }
        cleanEquipped[k] = v;
      }
      if (Object.keys(cleanEquipped).length) {
        sets.push(`equipped_json = equipped_json || $${i++}::jsonb`);
        params.push(JSON.stringify(cleanEquipped));
      }
    }
    if (!sets.length) throw new EconomyError('empty_patch', 'Nada para actualizar', 400);
    params.push(userId);
    let res;
    try {
      res = await db.query(
        `UPDATE public.profiles SET ${sets.join(', ')}, last_seen_at = now() WHERE id = $${i}
         RETURNING id, username, avatar, is_guest, xp, level, coins, equipped_json`,
        params
      );
    } catch (err) {
      if (isUniqueViolation(err)) throw new EconomyError('username_taken', 'Ese nombre de usuario ya está en uso', 409);
      throw err;
    }
    if (!res.rows.length) throw new EconomyError('not_found', 'Perfil no encontrado', 404);
    const r = res.rows[0];
    return { id: r.id, name: r.username, username: r.username, avatar: r.avatar, isGuest: r.is_guest, xp: r.xp, level: r.level, coins: r.coins, equipped: r.equipped_json };
  }

  async function getWallet(userId) {
    if (!isSupabasePg) return { coins: 0, xp: 0, level: 1, transactions: [] };
    const p = await db.query('SELECT coins, xp, level FROM public.profiles WHERE id = $1', [userId]);
    if (!p.rows.length) throw new EconomyError('not_found', 'Perfil no encontrado', 404);
    const tx = await db.query(
      'SELECT id, delta, balance_after, reason, ref_id, created_at FROM public.wallet_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25',
      [userId]
    );
    return { ...p.rows[0], transactions: tx.rows };
  }

  async function getInventory(userId) {
    if (!isSupabasePg) return { items: [] };
    const res = await db.query(
      `SELECT ui.item_id, ui.source, ui.acquired_at, ci.kind, ci.name, ci.rarity
       FROM public.user_inventory ui
       JOIN public.catalog_items ci ON ci.id = ui.item_id
       WHERE ui.user_id = $1
       ORDER BY ui.acquired_at DESC`,
      [userId]
    );
    return { items: res.rows };
  }

  async function purchaseItem(userId, itemId, idempotencyKey) {
    if (!isSupabasePg) throw new EconomyError('not_supported', 'Tienda requiere Supabase PostgreSQL', 501);
    const cleanId = String(itemId || '').trim();
    if (!cleanId) throw new EconomyError('invalid_item', 'Ítem inválido', 400);
    const key = String(idempotencyKey || crypto.randomUUID()).trim().slice(0, 64);
    const res = await db.query(
      'SELECT ok, code, new_coins FROM public.pv_purchase_item($1::uuid, $2::text, $3::text)',
      [userId, cleanId, `purchase:${userId}:${cleanId}:${key}`]
    );
    const row = res.rows[0];
    if (!row || !row.ok) {
      const code = row ? row.code : 'purchase_failed';
      const status = code === 'item_not_found' || code === 'profile_not_found'
        ? 404
        : code === 'unlock_requirement_not_met' ? 403 : 409;
      const msg = code === 'already_owned'
        ? 'Ya posees este objeto'
        : code === 'insufficient_funds'
          ? 'Monedas insuficientes'
          : code === 'unlock_requirement_not_met'
            ? 'Aún no cumples el requisito de desbloqueo'
            : code === 'item_not_found'
              ? 'Objeto no encontrado'
              : 'No se pudo completar la compra';
      throw new EconomyError(code, msg, status);
    }
    return { ok: true, itemId: cleanId, coins: row.new_coins };
  }

  async function grantReward(userId, { coins = 0, xp = 0, reason = 'match_reward', refId = null, idempotencyKey }) {
    if (!isSupabasePg) return { applied: false, coins: 0, xp: 0, level: 1 };
    const safeCoins = Math.max(0, Math.min(2000, Math.floor(Number(coins) || 0)));
    const safeXp = Math.max(0, Math.min(2000, Math.floor(Number(xp) || 0)));
    if (!safeCoins && !safeXp) return { applied: false };
    const key = String(idempotencyKey || `${reason}:${userId}:${refId || crypto.randomUUID()}`).slice(0, 128);
    const res = await db.query(
      'SELECT applied, new_coins, new_xp, new_level FROM public.pv_grant_reward($1::uuid, $2::int, $3::int, $4::text, $5::text, $6::text)',
      [userId, safeCoins, safeXp, String(reason), refId ? String(refId) : null, key]
    );
    const row = res.rows[0] || {};
    return { applied: !!row.applied, coins: row.new_coins, xp: row.new_xp, level: row.new_level };
  }

  const MAX_INT32 = 2147483647;
  const MAX_OPEN_SOLO_MATCHES = 3;
  const DAILY_SOLO_COIN_CAP = 1200;
  const DAILY_SOLO_XP_CAP = 2400;
  const HYBRID_SOLO_GAMES = new Set(['stop', 'trivia', 'connect4', 'superpixel', 'mariobros', 'puzzles', 'pixelkart', 'pixelsoccer']);

  async function startSoloMatch(userId, gameId) {
    if (!isSupabasePg) throw new EconomyError('not_supported', 'Requiere Supabase PostgreSQL', 501);
    if (!validGameId(gameId)) throw new EconomyError('invalid_game', 'Minijuego inválido', 400);
    const g = await db.query(
      'SELECT id, is_multiplayer, active FROM public.games WHERE id = $1',
      [gameId]
    );
    if (!g.rows.length || !g.rows[0].active) {
      throw new EconomyError('invalid_game', 'Minijuego no disponible', 400);
    }
    if (g.rows[0].is_multiplayer && !HYBRID_SOLO_GAMES.has(gameId)) {
      throw new EconomyError('solo_only_game', 'Este minijuego solo admite salas multijugador', 400);
    }

    // Expire stale solo matches older than 2 hours before enforcing concurrency limit
    await db.query(
      `UPDATE public.matches m
       SET status = 'aborted', ended_at = now()
       FROM public.match_players mp
       WHERE mp.match_id = m.id
         AND mp.user_id = $1
         AND m.mode = 'solo'
         AND m.status = 'running'
         AND m.started_at < now() - interval '2 hours'`,
      [userId]
    );

    const open = await db.query(
      `SELECT COUNT(*)::int AS c
       FROM public.matches m
       JOIN public.match_players mp ON mp.match_id = m.id
       WHERE mp.user_id = $1 AND m.mode = 'solo' AND m.status = 'running'`,
      [userId]
    );
    if (((open.rows[0] && open.rows[0].c) || 0) >= MAX_OPEN_SOLO_MATCHES) {
      throw new EconomyError('too_many_open_matches', 'Tienes demasiadas partidas en curso; finaliza una primero', 429);
    }

    const matchId = crypto.randomUUID();
    const nonce = crypto.randomBytes(16).toString('hex');
    await db.withTransaction(async tx => {
      await tx.query(
        `INSERT INTO public.matches (id, game_id, mode, nonce, status) VALUES ($1, $2, 'solo', $3, 'running')`,
        [matchId, gameId, nonce]
      );
      await tx.query(
        `INSERT INTO public.match_players (match_id, user_id, score) VALUES ($1, $2, 0)`,
        [matchId, userId]
      );
    });
    return { matchId, nonce };
  }

  async function finishSoloMatch(userId, { matchId, nonce, score, win = false } = {}) {
    if (!isSupabasePg) throw new EconomyError('not_supported', 'Requiere Supabase PostgreSQL', 501);
    if (!isUuid(matchId)) throw new EconomyError('invalid_match', 'Identificador de partida inválido', 400);
    const cleanNonce = typeof nonce === 'string' ? nonce.trim() : '';
    if (!cleanNonce || cleanNonce.length > 128) {
      throw new EconomyError('invalid_match', 'Nonce inválido', 400);
    }
    const rawScore = Number(score);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > MAX_INT32) {
      throw new EconomyError('invalid_score', 'Puntaje fuera de rango permitido', 400);
    }
    const safeScore = Math.floor(rawScore);
    const isWin = win === true;

    return db.withTransaction(async tx => {
      const q = await tx.query(
        `SELECT m.id, m.game_id, m.started_at, m.status, g.score_cap, g.min_duration_sec, g.is_multiplayer
         FROM public.matches m
         JOIN public.match_players mp ON mp.match_id = m.id AND mp.user_id = $2
         JOIN public.games g ON g.id = m.game_id
         WHERE m.id = $1 AND m.nonce = $3 AND m.mode = 'solo'`,
        [matchId, userId, cleanNonce]
      );
      if (!q.rows.length) throw new EconomyError('invalid_match', 'Partida o nonce inválido', 404);
      const m = q.rows[0];
      if (m.is_multiplayer && !HYBRID_SOLO_GAMES.has(m.game_id)) {
        throw new EconomyError('solo_only_game', 'Partida inválida para modo individual', 400);
      }
      if (m.status !== 'running') throw new EconomyError('match_already_finished', 'Esta partida ya fue registrada', 409);

      // Atomic status transition prevents concurrent double-finish races
      const upd = await tx.query(
        `UPDATE public.matches SET status = 'finished', ended_at = now()
         WHERE id = $1 AND status = 'running'
         RETURNING id`,
        [m.id]
      );
      if (!upd.rows.length) throw new EconomyError('match_already_finished', 'Esta partida ya fue registrada', 409);

      const elapsedSec = (Date.now() - new Date(m.started_at).getTime()) / 1000;
      const minSec = Number(m.min_duration_sec) || 10;
      const cap = Number(m.score_cap) || 100000;
      const flagged = safeScore > cap || elapsedSec < minSec;

      let xpAwarded = flagged ? 0 : Math.min(240, 25 + Math.floor(safeScore / 20) + (isWin ? 40 : 0));
      let coinsAwarded = flagged ? 0 : Math.min(120, 15 + Math.floor(safeScore / 100) + (isWin ? 25 : 0));
      let rewardCapped = false;

      if (!flagged) {
        const dailyCoins = await tx.query(
          `SELECT COALESCE(SUM(delta), 0)::int AS total
           FROM public.wallet_transactions
           WHERE user_id = $1 AND reason = 'solo_match' AND created_at >= date_trunc('day', now())`,
          [userId]
        );
        const dailyXp = await tx.query(
          `SELECT COALESCE(SUM(amount), 0)::int AS total
           FROM public.xp_events
           WHERE user_id = $1 AND source = 'solo_match' AND created_at >= date_trunc('day', now())`,
          [userId]
        );
        const remCoins = Math.max(0, DAILY_SOLO_COIN_CAP - ((dailyCoins.rows[0] && dailyCoins.rows[0].total) || 0));
        const remXp = Math.max(0, DAILY_SOLO_XP_CAP - ((dailyXp.rows[0] && dailyXp.rows[0].total) || 0));
        if (coinsAwarded > remCoins) { coinsAwarded = remCoins; rewardCapped = true; }
        if (xpAwarded > remXp) { xpAwarded = remXp; rewardCapped = true; }
      }

      await tx.query(
        `UPDATE public.match_players
         SET score = $3, outcome = $4, xp_awarded = $5, coins_awarded = $6, validated = $7, flagged = $8
         WHERE match_id = $1 AND user_id = $2`,
        [m.id, userId, safeScore, isWin ? 'win' : 'loss', xpAwarded, coinsAwarded, !flagged, flagged]
      );

      if (!flagged) {
        await tx.query(
          `INSERT INTO public.personal_bests (user_id, game_id, best_score, plays_count, wins_count, updated_at)
           VALUES ($1, $2, $3, 1, $4, now())
           ON CONFLICT (user_id, game_id) DO UPDATE SET
             best_score = GREATEST(public.personal_bests.best_score, EXCLUDED.best_score),
             plays_count = public.personal_bests.plays_count + 1,
             wins_count = public.personal_bests.wins_count + EXCLUDED.wins_count,
             updated_at = now()`,
          [userId, m.game_id, safeScore, isWin ? 1 : 0]
        );
        if (coinsAwarded > 0 || xpAwarded > 0) {
          await tx.query(
            'SELECT applied, new_coins, new_xp, new_level FROM public.pv_grant_reward($1::uuid, $2::int, $3::int, $4::text, $5::text, $6::text)',
            [userId, coinsAwarded, xpAwarded, 'solo_match', m.id, `match:${m.id}:${userId}`]
          );
        }
      }

      return { ok: true, flagged, rewardCapped, xpAwarded, coinsAwarded };
    });
  }

  /* Hook for GameHub 'match:ended' (authoritative online games) */
  async function recordOnlineMatchEnded(ev) {
    if (!isSupabasePg || !ev || !isUuid(ev.matchId) || !Array.isArray(ev.results)) return;
    try {
      const gameId = validGameId(ev.gameId) ? ev.gameId : null;
      let minSec = 0;
      if (gameId) {
        const g = await db.query('SELECT min_duration_sec FROM public.games WHERE id = $1', [gameId]);
        if (g.rows.length) minSec = Math.max(0, Number(g.rows[0].min_duration_sec) || 0);
      }
      const startedAtDate = ev.startedAt ? new Date(ev.startedAt) : null;
      const validStarted = startedAtDate && !Number.isNaN(startedAtDate.getTime());
      const elapsedSec = validStarted ? Math.max(0, (Date.now() - startedAtDate.getTime()) / 1000) : null;
      const tooShort = elapsedSec !== null && minSec > 0 && elapsedSec < minSec;

      await db.query(
        `INSERT INTO public.matches (id, game_id, mode, room_code, status, started_at, ended_at)
         VALUES ($1, $2, 'online', $3, 'finished', COALESCE($4::timestamptz, now()), now())
         ON CONFLICT (id) DO UPDATE SET status = 'finished', ended_at = now()`,
        [ev.matchId, gameId, ev.code || null, validStarted ? startedAtDate.toISOString() : null]
      );

      for (const r of ev.results) {
        if (!r || !isUuid(r.userId)) continue;
        try {
          const outcome = r.outcome || 'loss';
          const win = outcome === 'win';
          const draw = outcome === 'draw';
          const dnf = outcome === 'dnf' || outcome === 'aborted';
          const safeScore = Math.max(0, Math.min(MAX_INT32, Math.floor(Number(r.score) || 0)));
          const flagged = !dnf && tooShort;
          const xpAwarded = (dnf || flagged) ? 0 : (win ? 110 : draw ? 75 : 55);
          const coinsAwarded = (dnf || flagged) ? 0 : (win ? 65 : draw ? 40 : 25);

          const mp = await db.query(
            `INSERT INTO public.match_players (match_id, user_id, score, outcome, xp_awarded, coins_awarded, validated, flagged)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (match_id, user_id) DO NOTHING
             RETURNING user_id`,
            [ev.matchId, r.userId, safeScore, outcome, xpAwarded, coinsAwarded, !flagged, flagged]
          );

          if (mp.rows.length && !dnf && !flagged && gameId) {
            await db.query(
              `INSERT INTO public.personal_bests (user_id, game_id, best_score, plays_count, wins_count, updated_at)
               VALUES ($1, $2, $3, 1, $4, now())
               ON CONFLICT (user_id, game_id) DO UPDATE SET
                 best_score = GREATEST(public.personal_bests.best_score, EXCLUDED.best_score),
                 plays_count = public.personal_bests.plays_count + 1,
                 wins_count = public.personal_bests.wins_count + EXCLUDED.wins_count,
                 updated_at = now()`,
              [r.userId, gameId, safeScore, win ? 1 : 0]
            );
          }

          if (!dnf && !flagged && (coinsAwarded > 0 || xpAwarded > 0)) {
            await grantReward(r.userId, {
              coins: coinsAwarded, xp: xpAwarded, reason: 'online_match', refId: ev.matchId,
              idempotencyKey: `match:${ev.matchId}:${r.userId}`
            });
          }
        } catch (playerErr) {
          logger.error('[economy] failed to persist online player reward:', r.userId, playerErr && playerErr.message ? playerErr.message : playerErr);
        }
      }
    } catch (err) {
      logger.error('[economy] failed to persist online match:', err && err.message ? err.message : err);
    }
  }

  async function getRankings(gameId) {
    if (!isSupabasePg) return { mode: 'local', gameId: gameId || 'global', entries: [] };
    if (!gameId || gameId === 'global') {
      const res = await db.query(
        `SELECT id, username, avatar, level, xp AS score, equipped_json AS equipped
         FROM public.public_profiles ORDER BY xp DESC LIMIT 50`
      );
      return { mode: 'online', gameId: 'global', entries: res.rows };
    }
    if (gameId === 'online') {
      const res = await db.query(
        `SELECT pp.id, pp.username, pp.avatar, pp.level, pp.equipped_json AS equipped,
                COUNT(*) FILTER (WHERE mp.outcome = 'win')::int AS wins_count,
                COUNT(*)::int AS plays_count,
                COALESCE(SUM(mp.score), 0)::bigint AS score
         FROM public.match_players mp
         JOIN public.matches m ON m.id = mp.match_id
         JOIN public.public_profiles pp ON pp.id = mp.user_id
         WHERE m.mode = 'online'
           AND m.status = 'finished'
           AND mp.flagged = FALSE
           AND COALESCE(mp.outcome, '') NOT IN ('dnf', 'aborted')
         GROUP BY pp.id, pp.username, pp.avatar, pp.level, pp.equipped_json
         ORDER BY wins_count DESC, score DESC, plays_count DESC
         LIMIT 50`
      );
      return { mode: 'online', gameId: 'online', entries: res.rows };
    }
    if (!validGameId(gameId)) throw new EconomyError('invalid_game', 'Minijuego inválido', 400);
    const res = await db.query(
      `SELECT pp.id, pp.username, pp.avatar, pp.level, pb.best_score AS score, pb.wins_count, pb.plays_count, pp.equipped_json AS equipped
       FROM public.personal_bests pb
       JOIN public.public_profiles pp ON pp.id = pb.user_id
       WHERE pb.game_id = $1
       ORDER BY pb.best_score DESC, pb.wins_count DESC, pb.updated_at ASC LIMIT 50`,
      [gameId]
    );
    return { mode: 'online', gameId, entries: res.rows };
  }

  async function getCatalog() {
    if (!isSupabasePg) return { items: [] };
    const result = await db.query('SELECT id, kind, name, rarity, price_coins, unlock_rule FROM public.catalog_items WHERE active = TRUE ORDER BY kind, price_coins, name');
    return { items: result.rows };
  }

  async function getMatchHistory(userId) {
    if (!isSupabasePg) return { matches: [] };
    const result = await db.query(`SELECT m.id, m.game_id, m.mode, m.ended_at, p.score, p.outcome, p.xp_awarded, p.coins_awarded
      FROM public.match_players p JOIN public.matches m ON m.id = p.match_id
      WHERE p.user_id = $1 AND m.status = 'finished' ORDER BY m.ended_at DESC LIMIT 30`, [userId]);
    return { matches: result.rows };
  }

  async function getPlayerStats(userId) {
    if (!isSupabasePg) return { records: [], summary: { totalPlays: 0, totalWins: 0 } };
    const result = await db.query('SELECT game_id, best_score, plays_count, wins_count FROM public.personal_bests WHERE user_id = $1', [userId]);
    const records = result.rows || [];
    let totalPlays = 0;
    let totalWins = 0;
    for (const r of records) {
      totalPlays += Number(r.plays_count) || 0;
      totalWins += Number(r.wins_count) || 0;
    }
    return { records, summary: { totalPlays, totalWins } };
  }

  async function getFavorites(userId) {
    if (!isSupabasePg) return { favorites: [] };
    const result = await db.query(
      'SELECT game_id FROM public.user_favorites WHERE user_id = $1 ORDER BY created_at ASC',
      [userId]
    );
    return { favorites: (result.rows || []).map(r => r.game_id) };
  }

  async function setFavorite(userId, gameId, active) {
    if (!validGameId(gameId)) throw new EconomyError('invalid_game', 'Minijuego inválido', 400);
    if (!isSupabasePg) return { ok: true, gameId, active: !!active };
    if (active) {
      await db.query(
        'INSERT INTO public.user_favorites (user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [userId, gameId]
      );
    } else {
      await db.query(
        'DELETE FROM public.user_favorites WHERE user_id = $1 AND game_id = $2',
        [userId, gameId]
      );
    }
    return { ok: true, gameId, active: !!active };
  }

  async function getProgressBoard(userId) {
    if (!isSupabasePg) return { missions: [], achievements: [], events: [] };
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const week = new Date(day);
    week.setUTCDate(week.getUTCDate() - (week.getUTCDay() + 6) % 7);
    const [missions, achievements, events, activity, eventActivity] = await Promise.all([
      db.query(`SELECT m.*, um.period_key, um.progress, um.completed_at, um.claimed_at
        FROM public.missions m LEFT JOIN LATERAL (SELECT * FROM public.user_missions u
          WHERE u.mission_id = m.id AND u.user_id = $1 ORDER BY u.period_key DESC LIMIT 1) um ON TRUE
        WHERE m.active = TRUE ORDER BY m.cadence, m.title`, [userId]),
      db.query(`SELECT a.*, ua.unlocked_at FROM public.achievements a
        LEFT JOIN public.user_achievements ua ON ua.achievement_id = a.id AND ua.user_id = $1 ORDER BY a.title`, [userId]),
      db.query(`SELECT id, kind, title, subtitle, game_id, starts_at, ends_at, reward_json,
        CASE WHEN starts_at > now() THEN 'upcoming' WHEN ends_at IS NOT NULL AND ends_at <= now() THEN 'finished' ELSE 'active' END AS status
        FROM public.events WHERE active = TRUE ORDER BY starts_at DESC`),
      db.query(`SELECT COUNT(*) FILTER (WHERE m.ended_at >= $2) AS daily,
        COUNT(*) FILTER (WHERE m.ended_at >= $2 AND m.mode = 'online') AS daily_online,
        COUNT(*) AS weekly FROM public.matches m JOIN public.match_players p ON p.match_id = m.id
        WHERE p.user_id = $1 AND p.validated = TRUE AND p.flagged = FALSE
          AND m.status = 'finished' AND m.ended_at >= $3 AND m.ended_at <= now()`, [userId, day.toISOString(), week.toISOString()]),
      db.query(`SELECT mi.id, (SELECT COUNT(*) FROM public.matches m
        JOIN public.match_players p ON p.match_id = m.id
        WHERE p.user_id = $1 AND p.validated = TRUE AND p.flagged = FALSE AND m.status = 'finished'
          AND (e.game_id IS NULL OR m.game_id = e.game_id)
          AND m.ended_at >= e.starts_at AND (e.ends_at IS NULL OR m.ended_at < e.ends_at)
          AND m.ended_at <= now()) AS progress
        FROM public.missions mi JOIN public.events e ON e.id = mi.rule_json->>'event_id'
        WHERE mi.cadence = 'event' AND mi.active = TRUE`, [userId])
    ]);
    const counts = activity.rows[0] || {};
    const eventCounts = new Map(eventActivity.rows.map(r => [r.id, Number(r.progress) || 0]));
    const known = { daily_play_1: ['daily', day], daily_online_1: ['daily_online', day], weekly_games_5: ['weekly', week] };
    const projected = missions.rows.map(m => {
      if (eventCounts.has(m.id)) return { ...m, progress: Math.min(Number(m.target) || 1, eventCounts.get(m.id)) };
      const rule = known[m.id];
      if (!rule) return m;
      const period = rule[1].toISOString().slice(0, 10);
      return { ...m, period_key: period, progress: Math.min(Number(m.target) || 1, Number(counts[rule[0]]) || 0) };
    });
    return { missions: projected, achievements: achievements.rows, events: events.rows };
  }

  return {
    isSupabasePg,
    ensureProfileFromClaims,
    updateEquippedProfile,
    getWallet,
    getInventory,
    getCatalog,
    getMatchHistory,
    getPlayerStats,
    getFavorites,
    setFavorite,
    getProgressBoard,
    purchaseItem,
    grantReward,
    startSoloMatch,
    finishSoloMatch,
    recordOnlineMatchEnded,
    getRankings
  };
}

module.exports = { createEconomyService, EconomyError };

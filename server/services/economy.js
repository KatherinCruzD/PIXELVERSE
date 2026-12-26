'use strict';
/* PIXELVERSE — server-authoritative economy, profiles (Supabase), inventory,
   solo match nonce validation, online match rewards & rankings.
   Works seamlessly with Supabase PostgreSQL (`profiles`, `wallet_transactions`,
   `pv_grant_reward`, `pv_purchase_item`) and degrades safely in local PGlite mode. */
const crypto = require('crypto');
const { validGameId, validUsername, normalizeUsername, validAvatar } = require('../util/validate');

class EconomyError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'EconomyError';
    this.code = code;
    this.status = status;
  }
}

function defaultUsername(userId, meta) {
  const raw = meta && (meta.username || meta.name || meta.full_name);
  const cleaned = normalizeUsername(String(raw || 'JUGADOR').replace(/[^A-Za-z0-9_-]/g, '')).slice(0, 11);
  const base = cleaned.length >= 3 ? cleaned : 'JUGADOR';
  const suffix = String(userId || '0000').replace(/-/g, '').slice(0, 4).toUpperCase();
  return `${base}_${suffix}`;
}

function createEconomyService(db, config, logger = console) {
  const isSupabasePg = db.driver === 'postgres' && !!config.supabaseUrl;

  async function ensureProfileFromClaims(claims) {
    if (!claims || !claims.userId) return null;
    if (!isSupabasePg) {
      return {
        id: claims.userId,
        name: defaultUsername(claims.userId, claims.userMeta),
        username: defaultUsername(claims.userId, claims.userMeta),
        avatar: 'astro',
        isGuest: !!claims.isAnonymous,
        xp: 0,
        level: 1,
        coins: 150,
        equipped: { palette: 'astral', expression: 'happy', accessory: 'none', frame: 'default', banner: 'obsidian', title: 'viajero' }
      };
    }

    const existing = await db.query(
      'SELECT id, username, avatar, is_guest, xp, level, coins, equipped_json FROM public.profiles WHERE id = $1',
      [claims.userId]
    );
    if (existing.rows.length) {
      const r = existing.rows[0];
      return {
        id: r.id,
        name: r.username,
        username: r.username,
        avatar: r.avatar || 'astro',
        isGuest: !!r.is_guest,
        xp: r.xp || 0,
        level: r.level || 1,
        coins: r.coins || 0,
        equipped: r.equipped_json || {}
      };
    }

    const uname = defaultUsername(claims.userId, claims.userMeta);
    const inserted = await db.query(
      `INSERT INTO public.profiles (id, username, avatar, is_guest)
       VALUES ($1, $2, 'astro', $3)
       ON CONFLICT (id) DO UPDATE SET last_seen_at = now()
       RETURNING id, username, avatar, is_guest, xp, level, coins, equipped_json`,
      [claims.userId, uname, !!claims.isAnonymous]
    );
    const r = inserted.rows[0];
    return {
      id: r.id,
      name: r.username,
      username: r.username,
      avatar: r.avatar || 'astro',
      isGuest: !!r.is_guest,
      xp: r.xp || 0,
      level: r.level || 1,
      coins: r.coins || 0,
      equipped: r.equipped_json || {}
    };
  }

  async function updateEquippedProfile(userId, patch = {}) {
    if (!isSupabasePg) throw new EconomyError('not_supported', 'Requiere conexión a Supabase PostgreSQL', 501);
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
      sets.push(`avatar = $${i++}`);
      params.push(patch.avatar);
    }
    if (patch.equipped !== undefined && patch.equipped && typeof patch.equipped === 'object' && !Array.isArray(patch.equipped)) {
      sets.push(`equipped_json = equipped_json || $${i++}::jsonb`);
      params.push(JSON.stringify(patch.equipped));
    }
    if (!sets.length) throw new EconomyError('empty_patch', 'Nada para actualizar', 400);
    params.push(userId);
    const res = await db.query(
      `UPDATE public.profiles SET ${sets.join(', ')}, last_seen_at = now() WHERE id = $${i}
       RETURNING id, username, avatar, is_guest, xp, level, coins, equipped_json`,
      params
    );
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
    const key = String(idempotencyKey || crypto.randomUUID()).slice(0, 128);
    const res = await db.query(
      'SELECT ok, code, new_coins FROM public.pv_purchase_item($1::uuid, $2::text, $3::text)',
      [userId, cleanId, `purchase:${userId}:${cleanId}:${key}`]
    );
    const row = res.rows[0];
    if (!row || !row.ok) {
      const code = row ? row.code : 'purchase_failed';
      const status = code === 'item_not_found' ? 404 : 409;
      throw new EconomyError(code, code === 'already_owned' ? 'Ya posees este objeto' : code === 'insufficient_funds' ? 'Monedas insuficientes' : 'No se pudo completar la compra', status);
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

  async function startSoloMatch(userId, gameId) {
    if (!isSupabasePg) throw new EconomyError('not_supported', 'Requiere Supabase PostgreSQL', 501);
    if (!validGameId(gameId)) throw new EconomyError('invalid_game', 'Minijuego inválido', 400);
    const matchId = crypto.randomUUID();
    const nonce = crypto.randomBytes(16).toString('hex');
    await db.query(
      `INSERT INTO public.matches (id, game_id, mode, nonce, status) VALUES ($1, $2, 'solo', $3, 'running')`,
      [matchId, gameId, nonce]
    );
    await db.query(
      `INSERT INTO public.match_players (match_id, user_id, score) VALUES ($1, $2, 0)`,
      [matchId, userId]
    );
    return { matchId, nonce };
  }

  async function finishSoloMatch(userId, { matchId, nonce, score, win = false }) {
    if (!isSupabasePg) throw new EconomyError('not_supported', 'Requiere Supabase PostgreSQL', 501);
    const safeScore = Math.max(0, Math.floor(Number(score) || 0));
    const q = await db.query(
      `SELECT m.id, m.game_id, m.started_at, m.status, g.score_cap, g.min_duration_sec
       FROM public.matches m
       JOIN public.match_players mp ON mp.match_id = m.id AND mp.user_id = $2
       LEFT JOIN public.games g ON g.id = m.game_id
       WHERE m.id = $1 AND m.nonce = $3 AND m.mode = 'solo'`,
      [matchId, userId, nonce]
    );
    if (!q.rows.length) throw new EconomyError('invalid_match', 'Partida o nonce inválido', 404);
    const m = q.rows[0];
    if (m.status !== 'running') throw new EconomyError('match_already_finished', 'Esta partida ya fue registrada', 409);

    const elapsedSec = (Date.now() - new Date(m.started_at).getTime()) / 1000;
    const minSec = Number(m.min_duration_sec) || 5;
    const cap = Number(m.score_cap) || 100000;
    const flagged = safeScore > cap || elapsedSec < minSec;
    const xpAwarded = flagged ? 0 : Math.min(240, 25 + Math.floor(safeScore / 20) + (win ? 40 : 0));
    const coinsAwarded = flagged ? 0 : Math.min(120, 15 + Math.floor(safeScore / 100) + (win ? 25 : 0));

    await db.query(`UPDATE public.matches SET status = 'finished', ended_at = now() WHERE id = $1`, [m.id]);
    await db.query(
      `UPDATE public.match_players
       SET score = $3, outcome = $4, xp_awarded = $5, coins_awarded = $6, validated = $7, flagged = $8
       WHERE match_id = $1 AND user_id = $2`,
      [m.id, userId, safeScore, win ? 'win' : 'loss', xpAwarded, coinsAwarded, !flagged, flagged]
    );

    if (!flagged) {
      await db.query(
        `INSERT INTO public.personal_bests (user_id, game_id, best_score, plays_count, wins_count, updated_at)
         VALUES ($1, $2, $3, 1, $4, now())
         ON CONFLICT (user_id, game_id) DO UPDATE SET
           best_score = GREATEST(public.personal_bests.best_score, EXCLUDED.best_score),
           plays_count = public.personal_bests.plays_count + 1,
           wins_count = public.personal_bests.wins_count + EXCLUDED.wins_count,
           updated_at = now()`,
        [userId, m.game_id, safeScore, win ? 1 : 0]
      );
      await grantReward(userId, {
        coins: coinsAwarded, xp: xpAwarded, reason: 'solo_match', refId: m.id,
        idempotencyKey: `match:${m.id}:${userId}`
      });
    }

    return { ok: true, flagged, xpAwarded, coinsAwarded };
  }

  /* Hook for GameHub 'match:ended' (authoritative online games) */
  async function recordOnlineMatchEnded(ev) {
    if (!isSupabasePg || !ev || !ev.matchId || !Array.isArray(ev.results)) return;
    try {
      await db.query(
        `INSERT INTO public.matches (id, game_id, mode, room_code, status, ended_at)
         VALUES ($1, $2, 'online', $3, 'finished', now())
         ON CONFLICT (id) DO UPDATE SET status = 'finished', ended_at = now()`,
        [ev.matchId, validGameId(ev.gameId) ? ev.gameId : null, ev.code || null]
      );

      for (const r of ev.results) {
        if (!r || !r.userId) continue;
        const win = r.outcome === 'win';
        const dnf = r.outcome === 'dnf';
        const xpAwarded = dnf ? 0 : (win ? 110 : 55);
        const coinsAwarded = dnf ? 0 : (win ? 65 : 25);
        await db.query(
          `INSERT INTO public.match_players (match_id, user_id, score, outcome, xp_awarded, coins_awarded, validated, flagged)
           VALUES ($1, $2, $3, $4, $5, $6, true, false)
           ON CONFLICT (match_id, user_id) DO NOTHING`,
          [ev.matchId, r.userId, Math.max(0, Math.floor(Number(r.score) || 0)), r.outcome || 'loss', xpAwarded, coinsAwarded]
        );
        if (!dnf) {
          await grantReward(r.userId, {
            coins: coinsAwarded, xp: xpAwarded, reason: 'online_match', refId: ev.matchId,
            idempotencyKey: `match:${ev.matchId}:${r.userId}`
          });
        }
      }
    } catch (err) {
      logger.error('[economy] failed to persist online match:', err && err.message ? err.message : err);
    }
  }

  async function getRankings(gameId) {
    if (!isSupabasePg) return { mode: 'local', entries: [] };
    if (!gameId || gameId === 'global') {
      const res = await db.query(
        `SELECT id, username, avatar, level, xp AS score
         FROM public.public_profiles ORDER BY xp DESC LIMIT 50`
      );
      return { mode: 'online', gameId: 'global', entries: res.rows };
    }
    if (!validGameId(gameId)) throw new EconomyError('invalid_game', 'Minijuego inválido', 400);
    const res = await db.query(
      `SELECT pp.id, pp.username, pp.avatar, pp.level, pb.best_score AS score, pb.wins_count, pb.plays_count
       FROM public.personal_bests pb
       JOIN public.public_profiles pp ON pp.id = pb.user_id
       WHERE pb.game_id = $1
       ORDER BY pb.best_score DESC LIMIT 50`,
      [gameId]
    );
    return { mode: 'online', gameId, entries: res.rows };
  }

  return {
    isSupabasePg,
    ensureProfileFromClaims,
    updateEquippedProfile,
    getWallet,
    getInventory,
    purchaseItem,
    grantReward,
    startSoloMatch,
    finishSoloMatch,
    recordOnlineMatchEnded,
    getRankings
  };
}

module.exports = { createEconomyService, EconomyError };

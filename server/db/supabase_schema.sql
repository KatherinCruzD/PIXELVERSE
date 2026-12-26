-- =========================================================
-- PIXELVERSE — Esquema de producción para Supabase PostgreSQL (Free)
-- Ejecutar en Supabase SQL Editor (idempotente, seguro de re-ejecutar).
-- Compatible con Supabase Auth (auth.users) + RLS + operaciones atómicas.
-- =========================================================

-- 1. Perfil público/privado vinculado a auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'astro',
  is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  coins INTEGER NOT NULL DEFAULT 150 CHECK (coins >= 0),
  equipped_json JSONB NOT NULL DEFAULT '{"palette":"astral","expression":"happy","accessory":"none","frame":"default","banner":"obsidian","title":"viajero"}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower ON public.profiles (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_profiles_xp_desc ON public.profiles (xp DESC);

-- Vista pública segura para rankings y salas
CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT id, username, avatar, level, xp, equipped_json, created_at
  FROM public.profiles;

-- 2. Catálogo de juegos (19 títulos)
CREATE TABLE IF NOT EXISTS public.games (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  is_multiplayer BOOLEAN NOT NULL DEFAULT FALSE,
  score_cap INTEGER,
  min_duration_sec INTEGER NOT NULL DEFAULT 10,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 3. Catálogo de cosméticos / tienda
CREATE TABLE IF NOT EXISTS public.catalog_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('avatar','accessory','frame','banner','title')),
  name TEXT NOT NULL,
  rarity TEXT NOT NULL DEFAULT 'comun' CHECK (rarity IN ('comun','raro','epico','holo')),
  price_coins INTEGER NOT NULL DEFAULT 0 CHECK (price_coins >= 0),
  unlock_rule JSONB NOT NULL DEFAULT '{"type":"default"}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 4. Inventario del usuario
CREATE TABLE IF NOT EXISTS public.user_inventory (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.catalog_items(id) ON DELETE RESTRICT,
  source TEXT NOT NULL DEFAULT 'default' CHECK (source IN ('default','reward','purchase','event')),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_id)
);

-- 5. Libro contable auditable e idempotente de monedas
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reason TEXT NOT NULL,
  ref_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_created ON public.wallet_transactions (user_id, created_at DESC);

-- 6. Historial idempotente de XP
CREATE TABLE IF NOT EXISTS public.xp_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  source TEXT NOT NULL,
  ref_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_xp_events_user_created ON public.xp_events (user_id, created_at DESC);

-- 7. Historial de partidas
CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY,
  game_id TEXT REFERENCES public.games(id),
  mode TEXT NOT NULL DEFAULT 'solo' CHECK (mode IN ('solo','online')),
  room_code TEXT,
  seed TEXT,
  nonce TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','finished','aborted')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_matches_game_ended ON public.matches (game_id, ended_at DESC);

CREATE TABLE IF NOT EXISTS public.match_players (
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score INTEGER NOT NULL DEFAULT 0,
  outcome TEXT,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  coins_awarded INTEGER NOT NULL DEFAULT 0,
  validated BOOLEAN NOT NULL DEFAULT FALSE,
  flagged BOOLEAN NOT NULL DEFAULT FALSE,
  meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_match_players_user ON public.match_players (user_id);

-- 8. Récords personales
CREATE TABLE IF NOT EXISTS public.personal_bests (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES public.games(id),
  best_score INTEGER NOT NULL DEFAULT 0,
  plays_count INTEGER NOT NULL DEFAULT 0,
  wins_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_id)
);
CREATE INDEX IF NOT EXISTS idx_personal_bests_game_score ON public.personal_bests (game_id, best_score DESC);

-- 9. Logros
CREATE TABLE IF NOT EXISTS public.achievements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  xp_reward INTEGER NOT NULL DEFAULT 0,
  coin_reward INTEGER NOT NULL DEFAULT 0,
  rarity TEXT NOT NULL DEFAULT 'comun',
  rule_key TEXT
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES public.achievements(id),
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, achievement_id)
);

-- 10. Favoritos
CREATE TABLE IF NOT EXISTS public.user_favorites (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES public.games(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_id)
);

-- 11. Misiones y Eventos
CREATE TABLE IF NOT EXISTS public.missions (
  id TEXT PRIMARY KEY,
  cadence TEXT NOT NULL CHECK (cadence IN ('daily','weekly','event')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  rule_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  target INTEGER NOT NULL DEFAULT 1 CHECK (target >= 1),
  xp_reward INTEGER NOT NULL DEFAULT 0,
  coin_reward INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.user_missions (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mission_id TEXT NOT NULL REFERENCES public.missions(id),
  period_key TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, mission_id, period_key)
);

CREATE TABLE IF NOT EXISTS public.events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  game_id TEXT REFERENCES public.games(id),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  reward_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 12. Metadatos ligeros de invitaciones compartidas
CREATE TABLE IF NOT EXISTS public.room_invites (
  code TEXT PRIMARY KEY,
  game_id TEXT,
  host_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ
);

-- =========================================================
-- ROW LEVEL SECURITY (RLS)
-- =========================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_bests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_invites ENABLE ROW LEVEL SECURITY;

-- Catálogos públicos solo lectura
DROP POLICY IF EXISTS games_read_public ON public.games;
CREATE POLICY games_read_public ON public.games FOR SELECT USING (active = true);

DROP POLICY IF EXISTS catalog_read_public ON public.catalog_items;
CREATE POLICY catalog_read_public ON public.catalog_items FOR SELECT USING (active = true);

DROP POLICY IF EXISTS achievements_read_public ON public.achievements;
CREATE POLICY achievements_read_public ON public.achievements FOR SELECT USING (true);

DROP POLICY IF EXISTS missions_read_public ON public.missions;
CREATE POLICY missions_read_public ON public.missions FOR SELECT USING (active = true);

DROP POLICY IF EXISTS events_read_public ON public.events;
CREATE POLICY events_read_public ON public.events FOR SELECT USING (active = true);

-- Perfil: lectura propia; bloqueo de edición directa de coins/xp/level desde cliente
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles FOR SELECT USING (auth.uid() = id);

REVOKE UPDATE (xp, level, coins, is_guest) ON public.profiles FROM anon, authenticated;
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Tablas privadas: solo SELECT propio (escritura únicamente desde el backend)
DROP POLICY IF EXISTS inv_select_own ON public.user_inventory;
CREATE POLICY inv_select_own ON public.user_inventory FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS wallet_select_own ON public.wallet_transactions;
CREATE POLICY wallet_select_own ON public.wallet_transactions FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS xp_select_own ON public.xp_events;
CREATE POLICY xp_select_own ON public.xp_events FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS mp_select_own ON public.match_players;
CREATE POLICY mp_select_own ON public.match_players FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS pb_select_public ON public.personal_bests;
CREATE POLICY pb_select_public ON public.personal_bests FOR SELECT USING (true);

DROP POLICY IF EXISTS ua_select_own ON public.user_achievements;
CREATE POLICY ua_select_own ON public.user_achievements FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS um_select_own ON public.user_missions;
CREATE POLICY um_select_own ON public.user_missions FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS fav_all_own ON public.user_favorites;
CREATE POLICY fav_all_own ON public.user_favorites
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- =========================================================
-- TRIGGER: auto-crear perfil al registrarse en Supabase Auth
-- =========================================================
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_name TEXT;
  final_name TEXT;
BEGIN
  base_name := UPPER(REGEXP_REPLACE(COALESCE(NEW.raw_user_meta_data->>'username', 'JUGADOR'), '[^A-Z0-9_-]', '', 'g'));
  IF LENGTH(base_name) < 3 THEN
    base_name := 'JUGADOR';
  END IF;
  base_name := LEFT(base_name, 11);
  final_name := base_name || '_' || UPPER(SUBSTRING(REPLACE(NEW.id::text, '-', ''), 1, 4));

  INSERT INTO public.profiles (id, username, avatar, is_guest)
  VALUES (NEW.id, final_name, 'astro', COALESCE(NEW.is_anonymous, FALSE))
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- =========================================================
-- FUNCIONES ECONÓMICAS ATÓMICAS (solo backend)
-- =========================================================
CREATE OR REPLACE FUNCTION public.pv_grant_reward(
  p_user_id UUID,
  p_coins INTEGER,
  p_xp INTEGER,
  p_reason TEXT,
  p_ref_id TEXT,
  p_idempotency_key TEXT
)
RETURNS TABLE(applied BOOLEAN, new_coins INTEGER, new_xp INTEGER, new_level INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cur_coins INTEGER;
  v_cur_xp INTEGER;
  v_level INTEGER;
  v_inserted INTEGER := 0;
BEGIN
  IF p_coins > 0 THEN
    INSERT INTO public.wallet_transactions (user_id, delta, balance_after, reason, ref_id, idempotency_key)
    SELECT p.id, p_coins, p.coins + p_coins, p_reason, p_ref_id, p_idempotency_key
    FROM public.profiles p WHERE p.id = p_user_id
    ON CONFLICT (idempotency_key) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    IF v_inserted = 0 THEN
      SELECT coins, xp, level INTO v_cur_coins, v_cur_xp, v_level FROM public.profiles WHERE id = p_user_id;
      RETURN QUERY SELECT FALSE, v_cur_coins, v_cur_xp, v_level;
      RETURN;
    END IF;
  END IF;

  IF p_xp > 0 THEN
    INSERT INTO public.xp_events (user_id, amount, source, ref_id, idempotency_key)
    VALUES (p_user_id, p_xp, p_reason, p_ref_id, p_idempotency_key || ':xp')
    ON CONFLICT (idempotency_key) DO NOTHING;
    IF v_inserted = 0 THEN
      GET DIAGNOSTICS v_inserted = ROW_COUNT;
    END IF;
  END IF;

  UPDATE public.profiles
  SET coins = coins + GREATEST(p_coins, 0),
      xp = xp + GREATEST(p_xp, 0),
      level = FLOOR((xp + GREATEST(p_xp, 0)) / 500.0)::INTEGER + 1,
      last_seen_at = now()
  WHERE id = p_user_id
  RETURNING coins, xp, level INTO v_cur_coins, v_cur_xp, v_level;

  RETURN QUERY SELECT (v_inserted > 0), v_cur_coins, v_cur_xp, v_level;
END;
$$;

CREATE OR REPLACE FUNCTION public.pv_purchase_item(
  p_user_id UUID,
  p_item_id TEXT,
  p_idempotency_key TEXT
)
RETURNS TABLE(ok BOOLEAN, code TEXT, new_coins INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_price INTEGER;
  v_balance INTEGER;
  v_added INTEGER;
BEGIN
  SELECT price_coins INTO v_price FROM public.catalog_items WHERE id = p_item_id AND active = true;
  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'item_not_found'::TEXT, 0;
    RETURN;
  END IF;

  INSERT INTO public.user_inventory (user_id, item_id, source)
  VALUES (p_user_id, p_item_id, 'purchase')
  ON CONFLICT (user_id, item_id) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;
  IF v_added = 0 THEN
    SELECT coins INTO v_balance FROM public.profiles WHERE id = p_user_id;
    RETURN QUERY SELECT FALSE, 'already_owned'::TEXT, COALESCE(v_balance, 0);
    RETURN;
  END IF;

  UPDATE public.profiles
  SET coins = coins - v_price, last_seen_at = now()
  WHERE id = p_user_id AND coins >= v_price
  RETURNING coins INTO v_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'insufficient_funds';
  END IF;

  INSERT INTO public.wallet_transactions (user_id, delta, balance_after, reason, ref_id, idempotency_key)
  VALUES (p_user_id, -v_price, v_balance, 'purchase', p_item_id, p_idempotency_key);

  RETURN QUERY SELECT TRUE, 'purchased'::TEXT, v_balance;
EXCEPTION
  WHEN OTHERS THEN
    IF SQLERRM = 'insufficient_funds' THEN
      SELECT coins INTO v_balance FROM public.profiles WHERE id = p_user_id;
      RETURN QUERY SELECT FALSE, 'insufficient_funds'::TEXT, COALESCE(v_balance, 0);
      RETURN;
    END IF;
    RAISE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pv_grant_reward(UUID, INTEGER, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pv_purchase_item(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- =========================================================
-- SEEDS INICIALES: 19 juegos + logros base + misiones
-- =========================================================
INSERT INTO public.games (id, title, is_multiplayer, score_cap, min_duration_sec) VALUES
  ('nova', 'NOVA STRIKE', false, 25000, 10),
  ('memory', 'MEMORY GRID', false, 10000, 10),
  ('hyperclick', 'HYPER CLICK', false, 15000, 15),
  ('runner', 'PIXEL RUNNER', false, 30000, 10),
  ('blocks', 'BLOCK CASCADE', false, 50000, 15),
  ('survivor', 'VOID SURVIVOR', false, 30000, 15),
  ('circuit', 'CIRCUIT LOGIC', false, 15000, 10),
  ('commander', 'GRID COMMANDER', false, 5000, 10),
  ('stop', 'STOP / BASTA', true, 3000, 20),
  ('trivia', 'TRIVIA ARENA', true, 20000, 20),
  ('connect4', 'CONECTA 4', true, 1500, 10),
  ('drawguess', 'DIBUJA Y ADIVINA', true, 10000, 20),
  ('telephone', 'TELÉFONO ILUSTRADO', true, 10000, 20),
  ('impostor', 'IMPOSTOR', true, 3000, 20),
  ('sound', '¿QUÉ SONIDO ES?', true, 15000, 15),
  ('forbidden', 'PALABRA PROHIBIDA', true, 10000, 15),
  ('creative', 'RESPUESTA MÁS INGENIOSA', true, 10000, 15),
  ('escape', 'ESCAPE ROOM', true, 15000, 20),
  ('obstacles', 'CARRERA DE OBSTÁCULOS', true, 15000, 15)
ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, is_multiplayer = EXCLUDED.is_multiplayer;

INSERT INTO public.catalog_items (id, kind, name, rarity, price_coins, unlock_rule) VALUES
  ('headphones', 'accessory', 'Auriculares Pulse', 'comun', 100, '{"type":"default"}'),
  ('visor', 'accessory', 'Visor Órbita', 'raro', 250, '{"type":"default"}'),
  ('beret', 'accessory', 'Boina de Taller', 'raro', 220, '{"type":"default"}'),
  ('halo', 'accessory', 'Aro Estelar', 'epico', 450, '{"type":"level","level":2}'),
  ('crown', 'accessory', 'Corona Astral', 'holo', 900, '{"type":"level","level":3}'),
  ('cyan', 'frame', 'Pulso Cian', 'raro', 200, '{"type":"default"}'),
  ('coral', 'frame', 'Brisa Coral', 'raro', 200, '{"type":"default"}'),
  ('violet', 'frame', 'Nebulosa', 'epico', 400, '{"type":"level","level":2}'),
  ('gold', 'frame', 'Trofeo Oro', 'epico', 500, '{"type":"achievements","count":2}'),
  ('holo', 'frame', 'Lámina Holo', 'holo', 1000, '{"type":"achievements","count":4}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.missions (id, cadence, title, description, target, xp_reward, coin_reward) VALUES
  ('daily_play_1', 'daily', 'Primera partida del día', 'Juega una partida solo u online.', 1, 60, 40),
  ('daily_online_1', 'daily', 'Salón en vivo', 'Completa una partida en sala online.', 1, 100, 70),
  ('weekly_games_5', 'weekly', 'Maratón semanal', 'Completa 5 partidas esta semana.', 5, 250, 180)
ON CONFLICT (id) DO NOTHING;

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
  equipped_json JSONB NOT NULL DEFAULT '{"palette":"astral","expression":"happy","accessory":"none","frame":"default","banner":"obsidian","title":"viajero","nameStyle":"default"}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower ON public.profiles (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_profiles_xp_desc ON public.profiles (xp DESC);

-- Vista pública segura para rankings y salas (solo backend; respeta RLS del invocador)
CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = true) AS
  SELECT id, username, avatar, level, xp, equipped_json, created_at
  FROM public.profiles;

-- 2. Catálogo de juegos (25 títulos)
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
  kind TEXT NOT NULL CHECK (kind IN ('avatar','accessory','frame','banner','title','name_style')),
  name TEXT NOT NULL,
  rarity TEXT NOT NULL DEFAULT 'comun' CHECK (rarity IN ('comun','raro','epico','holo')),
  price_coins INTEGER NOT NULL DEFAULT 0 CHECK (price_coins >= 0),
  unlock_rule JSONB NOT NULL DEFAULT '{"type":"default"}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE
);
ALTER TABLE public.catalog_items DROP CONSTRAINT IF EXISTS catalog_items_kind_check;
ALTER TABLE public.catalog_items ADD CONSTRAINT catalog_items_kind_check CHECK (kind IN ('avatar','accessory','frame','banner','title','name_style'));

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
CREATE POLICY games_read_public ON public.games FOR SELECT TO anon, authenticated USING (active = true);

DROP POLICY IF EXISTS catalog_read_public ON public.catalog_items;
CREATE POLICY catalog_read_public ON public.catalog_items FOR SELECT TO anon, authenticated USING (active = true);

DROP POLICY IF EXISTS achievements_read_public ON public.achievements;
CREATE POLICY achievements_read_public ON public.achievements FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS missions_read_public ON public.missions;
CREATE POLICY missions_read_public ON public.missions FOR SELECT TO anon, authenticated USING (active = true);

DROP POLICY IF EXISTS events_read_public ON public.events;
CREATE POLICY events_read_public ON public.events FOR SELECT TO anon, authenticated USING (active = true);

-- Privilegios explícitos: ningún rol cliente puede escribir directo en perfiles, saldos, inventario o ledger
REVOKE ALL ON public.public_profiles FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.games FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.catalog_items FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_inventory FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.wallet_transactions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.xp_events FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.matches FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.match_players FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.personal_bests FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.achievements FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_achievements FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.missions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_missions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_invites FROM PUBLIC, anon, authenticated;

-- Perfil: solo lectura propia; toda edición (username, avatar, equipped_json) pasa por el backend validado
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;

-- Tablas privadas: solo SELECT propio (escritura únicamente desde el backend)
DROP POLICY IF EXISTS inv_select_own ON public.user_inventory;
CREATE POLICY inv_select_own ON public.user_inventory FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS wallet_select_own ON public.wallet_transactions;
CREATE POLICY wallet_select_own ON public.wallet_transactions FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS xp_select_own ON public.xp_events;
CREATE POLICY xp_select_own ON public.xp_events FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS mp_select_own ON public.match_players;
CREATE POLICY mp_select_own ON public.match_players FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS pb_select_public ON public.personal_bests;
CREATE POLICY pb_select_public ON public.personal_bests FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS ua_select_own ON public.user_achievements;
CREATE POLICY ua_select_own ON public.user_achievements FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS um_select_own ON public.user_missions;
CREATE POLICY um_select_own ON public.user_missions FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS fav_all_own ON public.user_favorites;
CREATE POLICY fav_all_own ON public.user_favorites
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- =========================================================
-- TRIGGERS: auto-crear perfil y sincronizar conversión anónimo -> permanente
-- =========================================================
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  raw_name TEXT;
  base_name TEXT;
  suffix4 TEXT;
  final_name TEXT;
  attempt INTEGER := 0;
BEGIN
  raw_name := pg_catalog.upper(
    pg_catalog.regexp_replace(
      COALESCE(NEW.raw_user_meta_data->>'username', ''),
      '[^A-Za-z0-9_-]', '', 'g'
    )
  );
  suffix4 := pg_catalog.upper(pg_catalog.substring(pg_catalog.replace(NEW.id::text, '-', ''), 1, 4));

  IF pg_catalog.length(raw_name) >= 3 THEN
    base_name := pg_catalog.left(raw_name, 11);
  ELSE
    base_name := 'JUGADOR';
  END IF;

  LOOP
    attempt := attempt + 1;
    IF attempt = 1 AND pg_catalog.length(raw_name) >= 3 THEN
      final_name := pg_catalog.left(raw_name, 16);
    ELSIF attempt = 1 OR (attempt = 2 AND pg_catalog.length(raw_name) >= 3) THEN
      final_name := base_name || '_' || suffix4;
    ELSE
      final_name := 'JUG_' || pg_catalog.upper(pg_catalog.substring(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));
    END IF;

    BEGIN
      INSERT INTO public.profiles (id, username, avatar, is_guest)
      VALUES (NEW.id, final_name, 'astro', COALESCE(NEW.is_anonymous, FALSE))
      ON CONFLICT (id) DO NOTHING;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF attempt >= 6 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.profiles
  SET is_guest = COALESCE(NEW.is_anonymous, FALSE),
      last_seen_at = pg_catalog.now()
  WHERE id = NEW.id
    AND is_guest IS DISTINCT FROM COALESCE(NEW.is_anonymous, FALSE);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF is_anonymous ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_updated();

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
SET search_path = ''
AS $$
DECLARE
  v_cur_coins INTEGER;
  v_cur_xp INTEGER;
  v_level INTEGER;
  v_coins_ins INTEGER := 0;
  v_xp_ins INTEGER := 0;
  v_delta_coins INTEGER := 0;
  v_delta_xp INTEGER := 0;
BEGIN
  IF p_coins < 0 OR p_xp < 0 THEN
    RAISE EXCEPTION 'reward_values_must_be_non_negative' USING ERRCODE = '22023';
  END IF;

  -- Bloqueo pesimista de la fila para evitar carreras en balance_after y nivel
  SELECT p.coins, p.xp, p.level
  INTO v_cur_coins, v_cur_xp, v_level
  FROM public.profiles p
  WHERE p.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 0, 0, 1;
    RETURN;
  END IF;

  IF p_coins > 0 THEN
    INSERT INTO public.wallet_transactions (user_id, delta, balance_after, reason, ref_id, idempotency_key)
    VALUES (p_user_id, p_coins, v_cur_coins + p_coins, p_reason, p_ref_id, p_idempotency_key)
    ON CONFLICT (idempotency_key) DO NOTHING;
    GET DIAGNOSTICS v_coins_ins = ROW_COUNT;
    IF v_coins_ins > 0 THEN
      v_delta_coins := p_coins;
    END IF;
  END IF;

  IF p_xp > 0 THEN
    INSERT INTO public.xp_events (user_id, amount, source, ref_id, idempotency_key)
    VALUES (p_user_id, p_xp, p_reason, p_ref_id, p_idempotency_key || ':xp')
    ON CONFLICT (idempotency_key) DO NOTHING;
    GET DIAGNOSTICS v_xp_ins = ROW_COUNT;
    IF v_xp_ins > 0 THEN
      v_delta_xp := p_xp;
    END IF;
  END IF;

  IF v_delta_coins = 0 AND v_delta_xp = 0 THEN
    RETURN QUERY SELECT FALSE, v_cur_coins, v_cur_xp, v_level;
    RETURN;
  END IF;

  UPDATE public.profiles
  SET coins = coins + v_delta_coins,
      xp = xp + v_delta_xp,
      level = pg_catalog.floor((xp + v_delta_xp) / 500.0)::INTEGER + 1,
      last_seen_at = pg_catalog.now()
  WHERE id = p_user_id
  RETURNING coins, xp, level INTO v_cur_coins, v_cur_xp, v_level;

  RETURN QUERY SELECT TRUE, v_cur_coins, v_cur_xp, v_level;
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
SET search_path = ''
AS $$
DECLARE
  v_price INTEGER;
  v_rule JSONB;
  v_rule_type TEXT;
  v_req_count INTEGER;
  v_have_count INTEGER;
  v_balance INTEGER;
  v_level INTEGER;
  v_prev_tx UUID;
BEGIN
  -- Bloquear fila del perfil para serializar compras concurrentes
  SELECT p.coins, p.level
  INTO v_balance, v_level
  FROM public.profiles p
  WHERE p.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'profile_not_found'::TEXT, 0;
    RETURN;
  END IF;

  -- Idempotencia real ante reintentos de red
  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT wt.id INTO v_prev_tx
    FROM public.wallet_transactions wt
    WHERE wt.idempotency_key = p_idempotency_key
      AND wt.user_id = p_user_id
      AND wt.reason = 'purchase'
      AND wt.ref_id = p_item_id
    LIMIT 1;
    IF FOUND THEN
      RETURN QUERY SELECT TRUE, 'purchased'::TEXT, v_balance;
      RETURN;
    END IF;
  END IF;

  SELECT ci.price_coins, ci.unlock_rule
  INTO v_price, v_rule
  FROM public.catalog_items ci
  WHERE ci.id = p_item_id AND ci.active = true;
  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'item_not_found'::TEXT, v_balance;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_inventory ui
    WHERE ui.user_id = p_user_id AND ui.item_id = p_item_id
  ) THEN
    RETURN QUERY SELECT FALSE, 'already_owned'::TEXT, v_balance;
    RETURN;
  END IF;

  -- Validar unlock_rule (nivel / logros / juegos)
  v_rule_type := COALESCE(v_rule->>'type', 'default');
  IF v_rule_type = 'level' THEN
    v_req_count := COALESCE((v_rule->>'level')::INTEGER, 1);
    IF v_level < v_req_count THEN
      RETURN QUERY SELECT FALSE, 'unlock_requirement_not_met'::TEXT, v_balance;
      RETURN;
    END IF;
  ELSIF v_rule_type = 'achievements' THEN
    v_req_count := COALESCE((v_rule->>'count')::INTEGER, 1);
    SELECT pg_catalog.count(*)::INTEGER INTO v_have_count
    FROM public.user_achievements ua
    WHERE ua.user_id = p_user_id;
    IF v_have_count < v_req_count THEN
      RETURN QUERY SELECT FALSE, 'unlock_requirement_not_met'::TEXT, v_balance;
      RETURN;
    END IF;
  ELSIF v_rule_type = 'games' THEN
    v_req_count := COALESCE((v_rule->>'count')::INTEGER, 1);
    SELECT pg_catalog.count(DISTINCT pb.game_id)::INTEGER INTO v_have_count
    FROM public.personal_bests pb
    WHERE pb.user_id = p_user_id;
    IF v_have_count < v_req_count THEN
      RETURN QUERY SELECT FALSE, 'unlock_requirement_not_met'::TEXT, v_balance;
      RETURN;
    END IF;
  END IF;

  IF v_balance < v_price THEN
    RETURN QUERY SELECT FALSE, 'insufficient_funds'::TEXT, v_balance;
    RETURN;
  END IF;

  INSERT INTO public.user_inventory (user_id, item_id, source)
  VALUES (p_user_id, p_item_id, 'purchase');

  UPDATE public.profiles
  SET coins = coins - v_price, last_seen_at = pg_catalog.now()
  WHERE id = p_user_id AND coins >= v_price
  RETURNING coins INTO v_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'insufficient_funds' USING ERRCODE = 'PV001';
  END IF;

  INSERT INTO public.wallet_transactions (user_id, delta, balance_after, reason, ref_id, idempotency_key)
  VALUES (p_user_id, -v_price, v_balance, 'purchase', p_item_id, p_idempotency_key);

  RETURN QUERY SELECT TRUE, 'purchased'::TEXT, v_balance;
EXCEPTION
  WHEN SQLSTATE 'PV001' THEN
    RETURN QUERY SELECT FALSE, 'insufficient_funds'::TEXT, v_balance;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_auth_user_updated() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pv_grant_reward(UUID, INTEGER, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pv_purchase_item(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- =========================================================
-- SEEDS INICIALES: 28 juegos + logros base + misiones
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
  ('obstacles', 'CARRERA DE OBSTÁCULOS', true, 15000, 15),
  ('pacman', 'PAC-MAN NEON', false, 100000, 10),
  ('superpixel', 'LUMINA QUEST', true, 150000, 10),
  ('obby', 'OBBY: TORRE DEL CAOS', false, 50000, 10),
  ('hideseek', 'HIDE & SEEK 3D', true, 5000, 15),
  ('snake', 'SNAKE NEON', false, 100000, 10),
  ('mariobros', 'SUPER MARIO BROS', true, 150000, 10),
  ('puzzles', 'PIXEL PUZZLES', true, 100000, 10),
  ('pixelkart', 'PIXEL KART', true, 150000, 15),
  ('pixelsoccer', 'PIXEL SOCCER 3D', true, 150000, 15)
ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, is_multiplayer = EXCLUDED.is_multiplayer, score_cap = EXCLUDED.score_cap, min_duration_sec = EXCLUDED.min_duration_sec;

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
  ('holo', 'frame', 'Lámina Holo', 'holo', 1000, '{"type":"achievements","count":4}'),
  ('frame_emerald', 'frame', 'Pulso Esmeralda', 'raro', 180, '{"type":"purchase"}'),
  ('frame_plasma', 'frame', 'Arco Plasma', 'epico', 360, '{"type":"purchase"}'),
  ('banner_cyber', 'banner', 'Red Cibernética', 'raro', 180, '{"type":"purchase"}'),
  ('banner_aurora', 'banner', 'Aurora Boreal', 'epico', 320, '{"type":"purchase"}'),
  ('banner_crimson', 'banner', 'Forja Carmesí', 'epico', 340, '{"type":"purchase"}'),
  ('banner_galaxy', 'banner', 'Galaxia Prismática', 'holo', 600, '{"type":"purchase"}'),
  ('name_cyan', 'name_style', 'Pulso Cian', 'comun', 120, '{"type":"purchase"}'),
  ('name_coral', 'name_style', 'Llama Coral', 'raro', 160, '{"type":"purchase"}'),
  ('name_emerald', 'name_style', 'Neón Esmeralda', 'raro', 160, '{"type":"purchase"}'),
  ('name_gold', 'name_style', 'Oro Real', 'epico', 280, '{"type":"purchase"}'),
  ('name_violet', 'name_style', 'Galaxia Violeta', 'epico', 320, '{"type":"purchase"}'),
  ('name_holo', 'name_style', 'Prisma Holográfico', 'holo', 550, '{"type":"purchase"}'),
  ('title_arcade', 'title', 'Maestro Arcade', 'raro', 150, '{"type":"purchase"}'),
  ('title_viper', 'title', 'Rey de la Serpiente', 'epico', 260, '{"type":"purchase"}'),
  ('title_champion', 'title', 'Campeón Online', 'holo', 480, '{"type":"purchase"}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.missions (id, cadence, title, description, target, xp_reward, coin_reward) VALUES
  ('daily_play_1', 'daily', 'Primera partida del día', 'Juega una partida solo u online.', 1, 60, 40),
  ('daily_online_1', 'daily', 'Salón en vivo', 'Completa una partida en sala online.', 1, 100, 70),
  ('weekly_games_5', 'weekly', 'Maratón semanal', 'Completa 5 partidas esta semana.', 5, 250, 180)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.achievements (id, title, xp_reward, coin_reward, rarity, rule_key) VALUES
  ('first', 'PRIMER SALTO', 60, 0, 'comun', 'Juega tu primer minijuego.'),
  ('explorer', 'EXPLORADOR', 90, 0, 'comun', 'Descubre 5 juegos distintos.'),
  ('score1000', 'PUNTUACIÓN MAESTRA', 120, 0, 'raro', 'Consigue 1.000 puntos en un juego.'),
  ('score5000', 'LEYENDA', 250, 0, 'holo', 'Consigue 5.000 puntos en un juego.'),
  ('collector', 'COLECCIONISTA', 80, 0, 'comun', 'Guarda 3 juegos en favoritos.'),
  ('survivor', 'SUPERVIVIENTE', 180, 0, 'epico', 'Completa una partida de Void Survivor.'),
  ('circuit', 'INGENIERO', 180, 0, 'epico', 'Resuelve Circuit Logic.'),
  ('memory', 'MEMORIA DE ACERO', 150, 0, 'raro', 'Completa Memory Grid.'),
  ('combo10', 'COMBO x10', 140, 0, 'raro', 'Alcanza un combo x10 en Hyper Click.'),
  ('level5', 'NIVEL 5', 200, 0, 'epico', 'Alcanza el nivel 5 de jugador.'),
  ('marathon', 'MARATONISTA', 160, 0, 'raro', 'Juega 10 partidas en total.'),
  ('perfectionist', 'PERFECCIONISTA', 300, 0, 'holo', 'Supera 3.000 puntos en 3 juegos.'),
  ('stop_win', '¡BASTA! A TIEMPO', 160, 0, 'raro', 'Completa y gana una partida de Stop / Basta.'),
  ('trivia_win', 'MENTE VELOZ', 160, 0, 'raro', 'Gana una partida de Trivia Arena.'),
  ('connect4_win', 'CUATRO EN LÍNEA', 160, 0, 'raro', 'Consigue una victoria en Conecta 4.'),
  ('stylist', 'ESTILO PROPIO', 90, 0, 'comun', 'Personaliza tu avatar en el Taller.')
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  xp_reward = EXCLUDED.xp_reward,
  rarity = EXCLUDED.rarity,
  rule_key = EXCLUDED.rule_key;

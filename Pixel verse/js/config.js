/* PIXELVERSE — public runtime configuration (safe to expose in Cloudflare Pages).
   Leave values empty in local dev to auto-use same-origin Node + PGlite.
   For production: fill API_URL (Render Free), SUPABASE_URL & SUPABASE_ANON_KEY.
   NEVER put SUPABASE_SERVICE_ROLE_KEY or DATABASE_URL here. */
(function () {
  'use strict';
  const existing = window.PV_CONFIG || {};
  window.PV_CONFIG = Object.assign({
    API_URL: '',
    SUPABASE_URL: 'https://eknigrbapanogftmhvhp.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_wu5zCJ8ubea8EeYewflfHA__86Jwym0',
    INVITE_MODE: 'frontend' // 'frontend' (#/room/CODE instant) or 'backend' (/r/CODE Open Graph)
  }, existing);
})();

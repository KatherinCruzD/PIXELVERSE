'use strict';
/* PIXELVERSE — Supabase Auth JWT verifier (ES256/RS256 via cached JWKS).
   Uses `jose` dynamically so the server can also start cleanly in offline/local
   PGlite mode without external network calls. Supports injecting a custom
   key resolver/JWKS in unit tests. */

function createSupabaseJwtVerifier(config, opts = {}) {
  const supabaseUrl = String((config && config.supabaseUrl) || '').replace(/\/+$/, '');
  const jwksUrl = (config && config.supabaseJwksUrl) || (supabaseUrl ? supabaseUrl + '/auth/v1/.well-known/jwks.json' : '');
  const issuer = opts.issuer || (supabaseUrl ? supabaseUrl + '/auth/v1' : '');
  const audience = opts.audience || (config && config.supabaseJwtAud) || 'authenticated';
  const enabled = !!(opts.jwks || (supabaseUrl && jwksUrl));

  let josePromise = null;
  let remoteJwks = opts.jwks || null;

  async function loadJose() {
    if (!josePromise) josePromise = import('jose');
    return josePromise;
  }

  async function getJwks() {
    if (remoteJwks) return remoteJwks;
    const { createRemoteJWKSet } = await loadJose();
    remoteJwks = createRemoteJWKSet(new URL(jwksUrl));
    return remoteJwks;
  }

  async function verify(token) {
    if (!enabled) return null;
    if (!token || typeof token !== 'string' || token.length > 4096) {
      throw new Error('invalid_token');
    }
    const { jwtVerify } = await loadJose();
    const keySet = await getJwks();
    const verifyOpts = { algorithms: ['ES256', 'RS256'] };
    if (issuer) verifyOpts.issuer = issuer;
    if (audience) verifyOpts.audience = audience;
    const { payload } = await jwtVerify(token, keySet, verifyOpts);
    if (!payload || !payload.sub) throw new Error('missing_sub');
    return {
      userId: String(payload.sub),
      email: payload.email ? String(payload.email) : null,
      isAnonymous: !!payload.is_anonymous,
      role: payload.role ? String(payload.role) : 'authenticated',
      userMeta: payload.user_metadata && typeof payload.user_metadata === 'object' ? payload.user_metadata : {},
      exp: payload.exp || 0
    };
  }

  return { enabled, issuer, audience, jwksUrl, verify };
}

module.exports = { createSupabaseJwtVerifier };

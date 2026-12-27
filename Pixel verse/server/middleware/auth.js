'use strict';
/* Cookie parsing, Bearer JWT extraction (Supabase Auth), session resolution and cookie helpers. */

function parseCookies(header) {
  const out = {};
  if (!header || typeof header !== 'string') return out;
  header.split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    if (!k) return;
    let v = part.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; }
  });
  return out;
}

function bearerTokenFromHeader(header) {
  if (!header || typeof header !== 'string') return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m && m[1] ? m[1].trim() : null;
}

function sessionTokenFromRequest(req, config) {
  return parseCookies(req.headers && req.headers.cookie)[config.cookieName] || null;
}

function setSessionCookie(res, config, token, expiresAt) {
  const maxAge = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const parts = [
    config.cookieName + '=' + encodeURIComponent(token),
    'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=' + maxAge
  ];
  if (config.cookieSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, config) {
  const parts = [config.cookieName + '=', 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (config.cookieSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function attachUser(auth, config, jwtVerifier, economy) {
  return async function (req, res, next) {
    try {
      req.user = null;
      req.sessionToken = null;
      req.authType = null;

      /* 1. Preferred: Supabase Auth Bearer JWT */
      const bearer = bearerTokenFromHeader(req.headers && req.headers.authorization);
      if (bearer && jwtVerifier && jwtVerifier.enabled) {
        try {
          const claims = await jwtVerifier.verify(bearer);
          if (claims) {
            req.authClaims = claims;
            req.authType = 'supabase';
            req.user = economy ? await economy.ensureProfileFromClaims(claims) : { id: claims.userId, name: 'JUGADOR', avatar: 'astro', isGuest: claims.isAnonymous };
            return next();
          }
        } catch (err) {
          req.authError = err && err.message ? err.message : 'invalid_token';
          return next();
        }
      }

      /* 2. Legacy cookie fallback (enabled in local dev/tests; disable with ALLOW_LEGACY_COOKIE_AUTH=0) */
      if (config.allowLegacyCookieAuth) {
        const token = sessionTokenFromRequest(req, config);
        req.sessionToken = token;
        if (token) {
          req.user = await auth.userByToken(token);
          if (req.user) req.authType = 'cookie';
        }
      }
      next();
    } catch (err) { next(err); }
  };
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthorized', message: 'Inicia sesión para continuar' });
  next();
}

module.exports = { parseCookies, bearerTokenFromHeader, sessionTokenFromRequest, setSessionCookie, clearSessionCookie, attachUser, requireUser };

'use strict';
/* Cookie parsing, session resolution and cookie helpers. */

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

function attachUser(auth, config) {
  return async function (req, res, next) {
    try {
      const token = sessionTokenFromRequest(req, config);
      req.sessionToken = token;
      req.user = token ? await auth.userByToken(token) : null;
      next();
    } catch (err) { next(err); }
  };
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthorized', message: 'Inicia sesión para continuar' });
  next();
}

module.exports = { parseCookies, sessionTokenFromRequest, setSessionCookie, clearSessionCookie, attachUser, requireUser };

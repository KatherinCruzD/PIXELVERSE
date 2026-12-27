'use strict';
/* Authentication service: guest-first accounts, optional registered accounts,
   opaque server-side sessions (hashed tokens stored in PostgreSQL/PGlite). */
const bcrypt = require('bcryptjs');
const { randomToken, sha256, uuid, randomSuffix } = require('../util/ids');
const { normalizeUsername, validUsername, normalizeEmail, validEmail, validPassword, validAvatar } = require('../util/validate');

class AuthError extends Error {
  constructor(code, status = 400, message) {
    super(message || code);
    this.name = 'AuthError';
    this.code = code;
    this.status = status;
  }
}

const BCRYPT_ROUNDS = 10;

function publicUser(row) {
  return {
    id: row.id,
    name: row.username,
    username: row.username,
    email: row.email || null,
    avatar: row.avatar,
    isGuest: !!row.is_guest,
    xp: Number(row.xp) || 0,
    level: Number(row.level) || 1,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at
  };
}

function createAuthService(db, config) {
  async function usernameTaken(name, exceptId) {
    const r = await db.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [name]);
    return r.rows.some(row => row.id !== exceptId);
  }

  async function emailTaken(email, exceptId) {
    const r = await db.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    return r.rows.some(row => row.id !== exceptId);
  }

  async function createSession(userId) {
    const token = randomToken(32);
    const id = uuid();
    const expiresAt = new Date(Date.now() + config.sessionTtlMs);
    await db.query(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
      [id, userId, sha256(token), expiresAt.toISOString()]
    );
    return { token, expiresAt };
  }

  async function createGuest({ name, avatar } = {}) {
    let base = normalizeUsername(name);
    if (!validUsername(base)) base = 'INV_' + randomSuffix(5);
    let candidate = base;
    for (let i = 0; i < 10 && await usernameTaken(candidate); i++) {
      const suffix = '_' + randomSuffix(3);
      candidate = base.slice(0, 16 - suffix.length) + suffix;
    }
    if (await usernameTaken(candidate)) candidate = 'INV_' + randomSuffix(6);

    const id = uuid();
    const av = validAvatar(avatar) ? avatar : 'robot';
    try {
      await db.query(
        'INSERT INTO users (id, username, avatar, is_guest) VALUES ($1, $2, $3, TRUE) RETURNING *',
        [id, candidate, av]
      );
    } catch (err) {
      /* Unique collision under race: fall back to a guaranteed-random guest name. */
      const fallback = 'INV_' + randomSuffix(6);
      await db.query('INSERT INTO users (id, username, avatar, is_guest) VALUES ($1, $2, $3, TRUE) RETURNING *', [id, fallback, av]);
    }
    const row = (await db.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
    const session = await createSession(id);
    return { user: publicUser(row), token: session.token, expiresAt: session.expiresAt, created: true };
  }

  async function register({ username, email, password } = {}, currentUser) {
    const name = normalizeUsername(username);
    if (!validUsername(name)) throw new AuthError('invalid_username', 400, 'Usuario inválido (3–16: A-Z, 0-9, _ o -)');
    const mail = normalizeEmail(email);
    if (!validEmail(mail)) throw new AuthError('invalid_email', 400, 'Email inválido');
    if (!validPassword(password)) throw new AuthError('invalid_password', 400, 'La contraseña debe tener entre 8 y 72 caracteres');

    if (currentUser && !currentUser.isGuest) throw new AuthError('already_registered', 409, 'Ya tienes una cuenta iniciada');
    if (await usernameTaken(name, currentUser && currentUser.id)) throw new AuthError('username_taken', 409, 'Ese nombre de usuario ya existe');
    if (await emailTaken(mail, currentUser && currentUser.id)) throw new AuthError('email_taken', 409, 'Ese email ya está registrado');

    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const now = new Date().toISOString();

    if (currentUser && currentUser.isGuest) {
      /* Upgrade guest → registered account keeping the same user id (and session/history). */
      try {
        const r = await db.query(
          'UPDATE users SET username = $1, email = $2, password_hash = $3, is_guest = FALSE, last_seen_at = $4 WHERE id = $5 RETURNING *',
          [name, mail, hash, now, currentUser.id]
        );
        return { user: publicUser(r.rows[0]), upgraded: true, token: null };
      } catch (err) {
        if (/unique|duplicate/i.test(String(err.message))) throw new AuthError('username_taken', 409, 'Ese usuario o email ya existe');
        throw err;
      }
    }

    const id = uuid();
    try {
      const r = await db.query(
        'INSERT INTO users (id, username, email, password_hash, avatar, is_guest, last_seen_at) VALUES ($1, $2, $3, $4, $5, FALSE, $6) RETURNING *',
        [id, name, mail, hash, 'robot', now]
      );
      const session = await createSession(id);
      return { user: publicUser(r.rows[0]), upgraded: false, token: session.token };
    } catch (err) {
      if (/unique|duplicate/i.test(String(err.message))) throw new AuthError('username_taken', 409, 'Ese usuario o email ya existe');
      throw err;
    }
  }

  async function login({ identifier, password } = {}) {
    const ident = String(identifier == null ? '' : identifier).trim();
    if (!ident || typeof password !== 'string' || !password) throw new AuthError('invalid_credentials', 401, 'Credenciales incorrectas');
    const r = await db.query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1) LIMIT 1',
      [ident]
    );
    const row = r.rows[0];
    if (!row || !row.password_hash) {
      /* Constant-ish time even for unknown users. */
      await bcrypt.compare(password, '$2a$10$CwTycUXWue0Thq9StjUM0uJ8I2qK0o0fVJ0yq0yQ0H7c5bT1h5f5u').catch(() => {});
      throw new AuthError('invalid_credentials', 401, 'Credenciales incorrectas');
    }
    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) throw new AuthError('invalid_credentials', 401, 'Credenciales incorrectas');
    await db.query('UPDATE users SET last_seen_at = $1 WHERE id = $2', [new Date().toISOString(), row.id]);
    const session = await createSession(row.id);
    return { user: publicUser(row), token: session.token, expiresAt: session.expiresAt };
  }

  async function userByToken(token) {
    if (!token || typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    const r = await db.query(
      'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now() LIMIT 1',
      [sha256(token)]
    );
    return r.rows[0] ? publicUser(r.rows[0]) : null;
  }

  async function deleteSession(token) {
    if (!token) return;
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  }

  async function updateProfile(userId, { name, avatar } = {}) {
    const sets = [];
    const params = [];
    if (name !== undefined) {
      const n = normalizeUsername(name);
      if (!validUsername(n)) throw new AuthError('invalid_username', 400, 'Usuario inválido');
      if (await usernameTaken(n, userId)) throw new AuthError('username_taken', 409, 'Ese nombre ya está en uso');
      params.push(n); sets.push('username = $' + params.length);
    }
    if (avatar !== undefined) {
      if (!validAvatar(avatar)) throw new AuthError('invalid_avatar', 400, 'Avatar inválido');
      params.push(avatar); sets.push('avatar = $' + params.length);
    }
    if (!sets.length) throw new AuthError('nothing_to_update', 400, 'Nada que actualizar');
    params.push(userId);
    try {
      const r = await db.query('UPDATE users SET ' + sets.join(', ') + ' WHERE id = $' + params.length + ' RETURNING *', params);
      if (!r.rows[0]) throw new AuthError('not_found', 404, 'Usuario no encontrado');
      return publicUser(r.rows[0]);
    } catch (err) {
      if (err instanceof AuthError) throw err;
      if (/unique|duplicate/i.test(String(err.message))) throw new AuthError('username_taken', 409, 'Ese nombre ya está en uso');
      throw err;
    }
  }

  return { createGuest, register, login, userByToken, deleteSession, updateProfile, createSession, publicUser };
}

module.exports = { createAuthService, AuthError, publicUser };

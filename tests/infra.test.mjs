import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportJWK, SignJWT, createLocalJWKSet } from 'jose';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const { createSupabaseJwtVerifier } = require('../server/services/supabaseJwt');
const { bearerTokenFromHeader } = require('../server/middleware/auth');
const { validAvatar, AVATARS } = require('../server/util/validate');
const { buildConfig } = require('../server/config');
const { createPixelverseServer } = require('../server/app');

test('bearerTokenFromHeader parses Bearer tokens strictly', () => {
  assert.equal(bearerTokenFromHeader('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(bearerTokenFromHeader('bearer   tok_123 '), 'tok_123');
  assert.equal(bearerTokenFromHeader('Basic xyz'), null);
  assert.equal(bearerTokenFromHeader(''), null);
  assert.equal(bearerTokenFromHeader(null), null);
});

test('validAvatar includes all Arcade Astral archetypes', () => {
  for (const id of ['astro', 'robot', 'ninja', 'knight', 'fox', 'ghost', 'alienArt']) {
    assert.equal(validAvatar(id), true, `expected ${id} valid`);
  }
  assert.equal(validAvatar('invalid_avatar'), false);
  assert.equal(AVATARS.length, 7);
});

test('buildConfig normalizes Supabase & cross-origin URLs cleanly', () => {
  const cfg = buildConfig({
    supabaseUrl: 'https://demo.supabase.co///',
    clientOrigins: 'https://pixelverse.pages.dev, https://custom.example.com',
    allowLegacyCookieAuth: false
  });
  assert.equal(cfg.supabaseUrl, 'https://demo.supabase.co');
  assert.equal(cfg.supabaseJwksUrl, 'https://demo.supabase.co/auth/v1/.well-known/jwks.json');
  assert.equal(cfg.frontendUrl, 'https://pixelverse.pages.dev');
  assert.equal(cfg.allowLegacyCookieAuth, false);
});

test('Supabase JWT verifier validates ES256 signature, issuer, audience & expiry', async () => {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const pubJwk = await exportJWK(publicKey);
  pubJwk.kid = 'test-key-1';
  pubJwk.alg = 'ES256';
  pubJwk.use = 'sig';

  const jwks = createLocalJWKSet({ keys: [pubJwk] });
  const verifier = createSupabaseJwtVerifier(
    { supabaseUrl: 'https://proj.supabase.co', supabaseJwtAud: 'authenticated' },
    { jwks }
  );

  const validTok = await new SignJWT({ email: 'p@test.dev', is_anonymous: true, role: 'authenticated', user_metadata: { username: 'NOVA' } })
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
    .setSubject('11111111-2222-3333-4444-555555555555')
    .setIssuer('https://proj.supabase.co/auth/v1')
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey);

  const claims = await verifier.verify(validTok);
  assert.equal(claims.userId, '11111111-2222-3333-4444-555555555555');
  assert.equal(claims.isAnonymous, true);
  assert.equal(claims.email, 'p@test.dev');

  // Expired token
  const expiredTok = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
    .setSubject('11111111-2222-3333-4444-555555555555')
    .setIssuer('https://proj.supabase.co/auth/v1')
    .setAudience('authenticated')
    .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    .sign(privateKey);
  await assert.rejects(() => verifier.verify(expiredTok));

  // Wrong issuer
  const badIss = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
    .setSubject('11111111-2222-3333-4444-555555555555')
    .setIssuer('https://evil.example.com/auth/v1')
    .setAudience('authenticated')
    .setExpirationTime('10m')
    .sign(privateKey);
  await assert.rejects(() => verifier.verify(badIss));

  // Wrong audience
  const badAud = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
    .setSubject('11111111-2222-3333-4444-555555555555')
    .setIssuer('https://proj.supabase.co/auth/v1')
    .setAudience('other')
    .setExpirationTime('10m')
    .sign(privateKey);
  await assert.rejects(() => verifier.verify(badAud));
});

test('Express + Socket.IO accept Supabase Bearer JWT and redirect /r/:code to FRONTEND_URL', async () => {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const pubJwk = await exportJWK(publicKey);
  pubJwk.kid = 'k-live';
  pubJwk.alg = 'ES256';
  const jwtVerifier = createSupabaseJwtVerifier(
    { supabaseUrl: 'https://proj.supabase.co', supabaseJwtAud: 'authenticated' },
    { jwks: createLocalJWKSet({ keys: [pubJwk] }) }
  );

  const server = await createPixelverseServer({
    databaseUrl: '',
    pgliteDir: 'memory://',
    supabaseUrl: 'https://proj.supabase.co',
    allowLegacyCookieAuth: false,
    frontendUrl: 'https://pixelverse.pages.dev',
    jwtVerifier,
    logger: { log() {}, error() {}, warn() {} }
  });
  const { port } = await server.listen(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    const token = await new SignJWT({ is_anonymous: true, user_metadata: { username: 'ASTRAL' } })
      .setProtectedHeader({ alg: 'ES256', kid: 'k-live' })
      .setSubject('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
      .setIssuer('https://proj.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setExpirationTime('10m')
      .sign(privateKey);

    // Unauthenticated rejected when legacy cookie auth disabled
    const noAuth = await fetch(`${base}/api/profile`);
    assert.equal(noAuth.status, 401);

    // Valid Bearer JWT accepted
    const okRes = await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.user.id, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');

    // Invite redirect targets FRONTEND_URL
    const invRes = await fetch(`${base}/r/ABCDEF`);
    const invHtml = await invRes.text();
    assert.ok(invHtml.includes('https://pixelverse.pages.dev/#/room/ABCDEF'));

    // Socket.IO rejects missing token
    const badSock = ioClient(base, { reconnection: false, transports: ['websocket'] });
    const badErr = await new Promise(resolve => {
      badSock.on('connect_error', err => resolve(err));
      badSock.on('connect', () => resolve(null));
    });
    badSock.close();
    assert.ok(badErr);

    // Socket.IO accepts valid JWT via handshake auth
    const goodSock = ioClient(base, { auth: { token }, reconnection: false, transports: ['websocket'] });
    const connected = await new Promise(resolve => {
      goodSock.on('connect', () => resolve(true));
      goodSock.on('connect_error', () => resolve(false));
    });
    assert.equal(connected, true);

    const lobbyAck = await new Promise(resolve => goodSock.emit('lobby:list', {}, resolve));
    assert.equal(lobbyAck.ok, true);
    goodSock.close();
  } finally {
    await server.close();
  }
});

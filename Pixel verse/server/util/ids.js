'use strict';
/* PIXELVERSE server utilities: ids, room codes and tokens. */
const crypto = require('crypto');

/* Unambiguous alphabet: no 0/O, no 1/I. 32 symbols → 32^6 = 1.073.741.824 codes. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

function randomInt(max) {
  return crypto.randomInt(0, max);
}

function randomCode(length = CODE_LENGTH, rand = randomInt) {
  let out = '';
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return out;
}

function normalizeCode(code) {
  return String(code == null ? '' : code).trim().toUpperCase();
}

function isValidCode(code) {
  if (typeof code !== 'string' || code.length !== CODE_LENGTH) return false;
  for (const ch of code) if (CODE_ALPHABET.indexOf(ch) < 0) return false;
  return true;
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function uuid() {
  return crypto.randomUUID();
}

function randomSuffix(length = 4) {
  return randomCode(length);
}

module.exports = { CODE_ALPHABET, CODE_LENGTH, randomCode, normalizeCode, isValidCode, randomToken, sha256, uuid, randomSuffix };

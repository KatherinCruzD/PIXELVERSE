'use strict';
/* PIXELVERSE server-side validation helpers. */

/* Keep in sync with js/data.js (playable minigames). */
const GAME_IDS = [
  'nova', 'memory', 'hyperclick', 'runner', 'blocks', 'survivor', 'circuit', 'commander',
  'stop', 'trivia', 'connect4', 'drawguess', 'telephone', 'impostor', 'sound', 'forbidden', 'creative', 'escape', 'obstacles', 'pacman', 'superpixel', 'obby', 'hideseek', 'snake', 'mariobros', 'puzzles', 'pixelkart', 'pixelsoccer'
];
const GAME_TITLES = {
  nova: 'NOVA STRIKE', memory: 'MEMORY GRID', hyperclick: 'HYPER CLICK', runner: 'PIXEL RUNNER',
  blocks: 'BLOCK CASCADE', survivor: 'VOID SURVIVOR', circuit: 'CIRCUIT LOGIC', commander: 'GRID COMMANDER',
  stop: 'STOP / BASTA', trivia: 'TRIVIA ARENA', connect4: 'CONECTA 4',
  drawguess: 'DIBUJA Y ADIVINA', telephone: 'TELÉFONO ILUSTRADO', impostor: 'IMPOSTOR',
  sound: '¿QUÉ SONIDO ES?', forbidden: 'PALABRA PROHIBIDA', creative: 'RESPUESTA MÁS INGENIOSA', escape: 'ESCAPE ROOM', obstacles: 'CARRERA DE OBSTÁCULOS', pacman: 'PAC-MAN NEON', superpixel: 'LUMINA QUEST', obby: 'OBBY: TORRE DEL CAOS', hideseek: 'HIDE & SEEK 3D', snake: 'SNAKE NEON', mariobros: 'SUPER MARIO BROS', puzzles: 'PIXEL PUZZLES', pixelkart: 'PIXEL KART', pixelsoccer: 'PIXEL SOCCER 3D'
};
const AVATARS = ['astro', 'robot', 'ninja', 'knight', 'fox', 'ghost', 'alienArt'];
const USERNAME_RE = /^[A-Z0-9_-]{3,16}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeUsername(name) {
  return String(name == null ? '' : name).trim().toUpperCase();
}

function validUsername(name) {
  return typeof name === 'string' && USERNAME_RE.test(name);
}

function normalizeEmail(email) {
  return String(email == null ? '' : email).trim().toLowerCase();
}

function validEmail(email) {
  return typeof email === 'string' && email.length <= 254 && EMAIL_RE.test(email);
}

function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 72;
}

function validAvatar(avatar) {
  return AVATARS.indexOf(avatar) >= 0;
}

function validGameId(gameId) {
  return GAME_IDS.indexOf(gameId) >= 0;
}

module.exports = { GAME_IDS, GAME_TITLES, AVATARS, USERNAME_RE, normalizeUsername, validUsername, normalizeEmail, validEmail, validPassword, validAvatar, validGameId };

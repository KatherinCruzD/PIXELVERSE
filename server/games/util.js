'use strict';
/* PIXELVERSE — shared helpers for authoritative game engines (pure, testable). */

class GameError extends Error {
  constructor(code, message, extra) {
    super(message || code);
    this.name = 'GameError';
    this.code = code;
    this.extra = extra || null;
  }
}

function hashSeed(input) {
  const str = String(input == null ? '' : input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* Deterministic PRNG (mulberry32) so every player of a match gets the same sequence. */
function makeRng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  return function rng() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, n) {
  return Math.floor(rng() * n);
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffle(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function normalizeText(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeWord(s) {
  return normalizeText(s).replace(/ /g, '');
}

function cleanText(s, maxLen) {
  const limit = maxLen || 120;
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function levenshtein(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function rankResults(players, scoreOf, opts = {}) {
  const rows = players.map(p => ({
    userId: p.userId,
    name: p.name,
    avatar: p.avatar,
    score: Math.max(0, Math.round(Number(scoreOf(p)) || 0)),
    outcome: p.left ? 'dnf' : 'loss'
  }));
  rows.sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)));
  const active = rows.filter(r => r.outcome !== 'dnf' || opts.winnerIds);
  const pool = active.length ? active : rows;
  const top = pool.length ? pool[0].score : 0;
  const tiedTop = pool.filter(r => r.score === top).length > 1;
  let rank = 0, prev = null;
  rows.forEach((r, i) => {
    if (prev === null || r.score !== prev) rank = i + 1;
    prev = r.score;
    r.rank = rank;
    if (opts.winnerIds) {
      if (opts.winnerIds.includes(r.userId)) r.outcome = opts.draw ? 'draw' : 'win';
      else if (opts.draw) r.outcome = 'draw';
    } else if (r.outcome !== 'dnf') {
      if (opts.draw || (pool.length > 1 && r.score === top && tiedTop)) r.outcome = 'draw';
      else if (r.score === top) r.outcome = 'win';
    }
    if (opts.scores && opts.scores[r.userId] != null) r.score = Math.max(0, Math.round(Number(opts.scores[r.userId]) || 0));
  });
  return rows;
}

const MAX_LINES = 320;
const MAX_LINE_BATCH = 40;
const MAX_LINE_WIDTH = 24;

/* Normalizes a client segment [x1,y1,x2,y2,color,width] (0–1000 coords, 0–7 color,
   1–24 width). Returns null when the segment is malformed. */
function normalizeLine(raw) {
  if (!Array.isArray(raw) || raw.length !== 6) return null;
  const nums = raw.map(Number);
  if (!nums.every(Number.isFinite)) return null;
  const [x1, y1, x2, y2, color, width] = nums;
  const c = Math.round(color);
  const w = Math.round(width);
  if (c < 0 || c > 7 || w < 1 || w > MAX_LINE_WIDTH) return null;
  const coord = v => Math.max(0, Math.min(1000, Math.round(v)));
  return [coord(x1), coord(y1), coord(x2), coord(y2), c, w];
}

/* Server-side stroke canvas shared by drawing games. Each draw() call is a stroke
   batch (up to 40 segments); append=true extends the last stroke so clients can
   split long strokes across requests while undo still removes the whole stroke. */
class LineCanvas {
  constructor() {
    this.strokes = [];
    this.count = 0;
  }

  draw(rawLines, append) {
    if (!Array.isArray(rawLines) || rawLines.length === 0) {
      throw new GameError('invalid_lines', 'Trazos no válidos');
    }
    if (rawLines.length > MAX_LINE_BATCH) {
      throw new GameError('invalid_lines', 'Demasiados trazos en una sola petición');
    }
    const lines = rawLines.map(normalizeLine);
    if (lines.some(l => !l)) throw new GameError('invalid_lines', 'Trazos no válidos');
    if (this.count + lines.length > MAX_LINES) {
      throw new GameError('drawing_full', 'El lienzo está lleno');
    }
    if (append && this.strokes.length) this.strokes[this.strokes.length - 1].push(...lines);
    else this.strokes.push(lines);
    this.count += lines.length;
    return lines;
  }

  undo() {
    const stroke = this.strokes.pop();
    if (!stroke) return 0;
    this.count -= stroke.length;
    return stroke.length;
  }

  clear() {
    this.strokes = [];
    this.count = 0;
  }

  flat() {
    const out = [];
    for (const stroke of this.strokes) for (const line of stroke) out.push(line.slice());
    return out;
  }

  snapshot() {
    return this.strokes.map(s => s.map(l => l.slice()));
  }
}

module.exports = {
  GameError, hashSeed, makeRng, randInt, pick, shuffle, normalizeText, normalizeWord,
  cleanText, levenshtein, clamp, rankResults,
  MAX_LINES, MAX_LINE_BATCH, MAX_LINE_WIDTH, normalizeLine, LineCanvas
};

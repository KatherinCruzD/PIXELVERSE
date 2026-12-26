'use strict';
/* PIXELVERSE — TELÉFONO ILUSTRADO (online engine, 2–8 players).
   Every player starts a private chain with a random prompt drawing (step 0).
   Chains rotate every step: at step s the player at order position j works on
   chain (j - s) mod N, so after N steps every chain passed through all players
   and returns to its origin at reveal. Phases alternate drawing (60 s) and
   guessing (40 s). Actions: draft_drawing, submit_drawing, draft_guess, guess,
   ready_reveal. Scoring: +100 per non-empty drawing; guess +100 base, total 600
   for an exact match with the chain's prompt, total 300 when close (Levenshtein).
   Only the immediate previous item of the player's current chain is sent before
   the reveal; the full chains are revealed for 10 s (or when everyone is ready). */
const { BaseGame } = require('./base');
const {
  GameError, makeRng, shuffle, cleanText, normalizeWord, levenshtein, rankResults, LineCanvas,
  MAX_LINES, MAX_LINE_BATCH
} = require('./util');

const DRAWING_MS = 60000;
const GUESSING_MS = 40000;
const REVEAL_MS = 10000;
const DRAWING_POINTS = 100;
const GUESS_BASE = 100;
const GUESS_EXACT = 600;
const GUESS_CLOSE = 300;
const MAX_GUESS_LEN = 60;

const PROMPTS = [
  'UN GATO', 'UNA CASA', 'UN COHETE', 'UNA PIZZA', 'UN DRAGÓN', 'UN CASTILLO',
  'UNA PLAYA', 'UN ROBOT', 'UN ÁRBOL', 'UNA ESTRELLA', 'UN BARCO', 'UNA BICICLETA',
  'UN HELADO', 'UNA MONTAÑA', 'UN PUENTE', 'UNA CORONA', 'UN PARAGUAS', 'UN RELOJ',
  'UNA LUNA', 'UN SOL', 'UNA FLOR', 'UN PEZ', 'UN PÁJARO', 'UNA MARIPOSA',
  'UN CORAZÓN', 'UNA NUBE', 'UN RAYO', 'UN TESORO', 'UNA BRÚJULA', 'UN FARO',
  'UNA TORRE', 'UN VOLCÁN', 'UNA SIRENA', 'UN FANTASMA', 'UN PASTEL', 'UNA MANZANA'
];

/* Pure guess scoring against the chain's original prompt. */
function guessScore(rawGuess, prompt) {
  const text = cleanText(rawGuess, MAX_GUESS_LEN);
  const guessNorm = normalizeWord(text);
  const answerNorm = normalizeWord(prompt);
  if (!guessNorm) return { points: 0, exact: false, close: false, blank: true };
  if (guessNorm === answerNorm) return { points: GUESS_EXACT, exact: true, close: false, blank: false };
  const dist = levenshtein(guessNorm, answerNorm);
  const limit = Math.max(1, Math.floor(answerNorm.length / 4));
  if (answerNorm.length >= 3 && dist <= limit) {
    return { points: GUESS_CLOSE, exact: false, close: true, blank: false };
  }
  return { points: GUESS_BASE, exact: false, close: false, blank: false };
}

class TelephoneGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.rng = makeRng((ctx.seed ^ 0x5a17e1c3) >>> 0);
    this.order = shuffle(this.rng, this.playerIds);
    this.totalSteps = this.order.length;
    const deck = shuffle(this.rng, PROMPTS);
    this.prompts = {};
    this.chains = this.order.map((origin, c) => {
      const text = deck[c % deck.length];
      this.prompts[origin] = text;
      return { origin, items: [{ type: 'prompt', text, points: 0 }] };
    });
    this.scores = {};
    this.exactCount = {};
    this.closeCount = {};
    for (const id of this.playerIds) {
      this.scores[id] = 0;
      this.exactCount[id] = 0;
      this.closeCount[id] = 0;
    }
    this.step = 0;
    this.phase = 'drawing';
    this.phaseEndsAt = this.startedAt;
    this.readyReveal = new Set();
    this._startStep(0, this.startedAt);
  }

  /* ---------------- step setup / transitions ---------------- */

  _startStep(step, now) {
    this.step = step;
    this.phase = step % 2 === 0 ? 'drawing' : 'guessing';
    this.phaseEndsAt = now + (this.phase === 'drawing' ? DRAWING_MS : GUESSING_MS);
    const n = this.order.length;
    this.assign = new Map();
    for (let j = 0; j < n; j++) {
      const uid = this.order[j];
      this.assign.set(uid, ((j - step) % n + n) % n);
    }
    this.works = new Map();
    this.draftsGuess = new Map();
    this.submissions = new Map();
    this.readyReveal = new Set();
    this.touch();
  }

  _chainFor(userId) {
    const c = this.assign.get(userId);
    return this.chains[c == null ? 0 : c];
  }

  _allConnectedSubmitted() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.submissions.has(id));
  }

  _allConnectedReady() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.readyReveal.has(id));
  }

  _finishStep(now) {
    if (this.phase !== 'drawing' && this.phase !== 'guessing') return;
    const drawing = this.phase === 'drawing';
    const step = this.step;
    for (const uid of this.activeIds()) {
      const chain = this._chainFor(uid);
      const actor = this.player(uid);
      if (drawing) {
        const sub = this.submissions.get(uid);
        let lines;
        if (sub && sub.type === 'drawing') lines = sub.lines;
        else {
          const work = this.works.get(uid);
          lines = work ? work.flat() : [];
        }
        const blank = lines.length === 0;
        const points = blank ? 0 : DRAWING_POINTS;
        if (points) this.scores[uid] = (this.scores[uid] || 0) + points;
        chain.items.push({
          type: 'drawing', step, userId: uid, name: actor.name, avatar: actor.avatar,
          lines, blank, points
        });
      } else {
        const sub = this.submissions.get(uid);
        let text = '';
        if (sub && sub.type === 'guess') text = sub.text;
        else text = cleanText(this.draftsGuess.get(uid) || '', MAX_GUESS_LEN);
        const scored = guessScore(text, chain.items[0].text);
        if (scored.points) this.scores[uid] = (this.scores[uid] || 0) + scored.points;
        if (scored.exact) this.exactCount[uid] = (this.exactCount[uid] || 0) + 1;
        if (scored.close) this.closeCount[uid] = (this.closeCount[uid] || 0) + 1;
        chain.items.push({
          type: 'guess', step, userId: uid, name: actor.name, avatar: actor.avatar,
          text: scored.blank ? '' : cleanText(text, MAX_GUESS_LEN), blank: scored.blank,
          points: scored.points, exact: scored.exact, close: scored.close
        });
      }
    }
    if (step + 1 >= this.totalSteps) this._enterReveal(now);
    else this._startStep(step + 1, now);
  }

  _enterReveal(now) {
    this.phase = 'reveal';
    this.phaseEndsAt = now + REVEAL_MS;
    this.readyReveal = new Set();
    this.touch();
  }

  /* ---------------- actions ---------------- */

  _workFor(userId) {
    let work = this.works.get(userId);
    if (!work) {
      work = new LineCanvas();
      this.works.set(userId, work);
    }
    return work;
  }

  /* Client draft sync: replaces the player's draft canvas with a validated snapshot
     (flat segment list, split into <=40-segment batches). Atomic: on any error the
     previous draft stays untouched. Used by the online canvas so undo/clear and
     final submits stay exact; drafts never change the public state. */
  _replaceWork(userId, rawLines) {
    if (!Array.isArray(rawLines)) throw new GameError('invalid_lines', 'Trazos no válidos');
    if (rawLines.length > MAX_LINES) throw new GameError('drawing_full', 'El lienzo está lleno');
    const next = new LineCanvas();
    for (let i = 0; i < rawLines.length; i += MAX_LINE_BATCH) {
      next.draw(rawLines.slice(i, i + MAX_LINE_BATCH), false);
    }
    this.works.set(userId, next);
  }

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    if (this._left.has(userId)) throw new GameError('left_match', 'Has abandonado esta partida');
    const p = payload && typeof payload === 'object' ? payload : {};

    if (type === 'draft_drawing') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'Ahora no se está dibujando');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu dibujo');
      if (p.replace === true) this._replaceWork(userId, p.lines);
      else this._workFor(userId).draw(p.lines, !!p.append);
      return;
    }

    if (type === 'submit_drawing') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'Ahora no se está dibujando');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu dibujo');
      if (p.replace === true) this._replaceWork(userId, p.lines);
      else if (Array.isArray(p.lines) && p.lines.length > 0) this._workFor(userId).draw(p.lines, !!p.append);
      const lines = this._workFor(userId).flat();
      this.submissions.set(userId, { type: 'drawing', lines, blank: lines.length === 0 });
      if (this._allConnectedSubmitted()) this._finishStep(now);
      else this.touch();
      return;
    }

    if (type === 'draft_guess') {
      if (this.phase !== 'guessing') throw new GameError('wrong_phase', 'Ahora no se está adivinando');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu respuesta');
      const text = cleanText(p.text, MAX_GUESS_LEN);
      if (text) this.draftsGuess.set(userId, text);
      else this.draftsGuess.delete(userId);
      return;
    }

    if (type === 'guess') {
      if (this.phase !== 'guessing') throw new GameError('wrong_phase', 'Ahora no se está adivinando');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu respuesta');
      const text = cleanText(p.text, MAX_GUESS_LEN);
      if (!text || !normalizeWord(text)) throw new GameError('invalid_guess', 'Escribe una respuesta válida');
      this.submissions.set(userId, { type: 'guess', text });
      if (this._allConnectedSubmitted()) this._finishStep(now);
      else this.touch();
      return;
    }

    if (type === 'ready_reveal') {
      if (this.phase !== 'reveal') throw new GameError('wrong_phase', 'La revelación no está activa');
      this.readyReveal.add(userId);
      if (this._allConnectedReady()) this.finish('chains_complete');
      else this.touch();
      return;
    }

    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'drawing' || this.phase === 'guessing') {
      if (this._allConnectedSubmitted()) { this._finishStep(now); return; }
      if (now >= this.phaseEndsAt) this._finishStep(now);
      return;
    }
    if (this.phase === 'reveal') {
      if (this._allConnectedReady()) { this.finish('chains_complete'); return; }
      if (now >= this.phaseEndsAt) this.finish('chains_complete');
    }
  }

  onLeave(userId, now) {
    super.onLeave(userId, now);
    if (this.finished) return;
    this.finish('player_left');
  }

  /* ---------------- views / results ---------------- */

  _playersView() {
    return this.players.map(p => {
      const id = p.userId;
      return {
        userId: id, name: p.name, avatar: p.avatar,
        connected: !this._left.has(id) && this._connected.get(id) !== false,
        left: this._left.has(id),
        score: this.scores[id] || 0,
        scoreLabel: 'pts',
        submitted: this.submissions.has(id),
        ready: this.readyReveal.has(id)
      };
    });
  }

  _chainsView() {
    return this.chains.map((chain, c) => {
      const origin = this.player(chain.origin);
      return {
        index: c,
        originId: chain.origin,
        originName: origin.name,
        originAvatar: origin.avatar,
        items: chain.items.map((it, i) => ({
          index: i,
          type: it.type,
          text: it.text || '',
          lines: it.lines ? it.lines.map(l => l.slice()) : null,
          blank: !!it.blank,
          points: it.points || 0,
          exact: !!it.exact,
          close: !!it.close,
          userId: it.userId || null,
          name: it.name || null,
          avatar: it.avatar || null
        }))
      };
    });
  }

  getState(userId) {
    const players = this._playersView();
    const state = {
      phase: this.phase,
      step: this.step,
      totalSteps: this.totalSteps,
      displayStep: this.phase === 'reveal' ? this.totalSteps : this.step + 1,
      endsAt: this.phaseEndsAt,
      players,
      you: {
        submitted: this.submissions.has(userId),
        ready: this.readyReveal.has(userId),
        step: this.step
      }
    };
    if (this.phase !== 'reveal') {
      const chain = this._chainFor(userId);
      const prev = chain.items[chain.items.length - 1];
      const input = { type: prev.type, blank: !!prev.blank };
      if (prev.type === 'drawing') input.lines = prev.lines.map(l => l.slice());
      else input.text = prev.text;
      state.you.input = input;
      if (this.phase === 'drawing') {
        const sub = this.submissions.get(userId);
        const work = this.works.get(userId);
        state.you.workLines = sub && sub.type === 'drawing'
          ? sub.lines.map(l => l.slice())
          : (work ? work.flat() : []);
      } else {
        const sub = this.submissions.get(userId);
        state.you.draftText = sub && sub.type === 'guess'
          ? sub.text
          : (this.draftsGuess.get(userId) || '');
      }
    } else {
      state.chains = this._chainsView();
    }
    if (this.finished) state.results = this.getResults();
    return state;
  }

  getResults() {
    const rows = rankResults(
      this.players.map(p => ({ ...p, left: this._left.has(p.userId) })),
      p => this.scores[p.userId] || 0
    );
    return rows.map(r => ({
      ...r,
      scoreLabel: 'pts',
      detail: r.outcome === 'dnf'
        ? 'Abandonó la partida'
        : `Exactos: ${this.exactCount[r.userId] || 0} · Cercanos: ${this.closeCount[r.userId] || 0}`
    }));
  }
}

module.exports = {
  id: 'telephone', title: 'TELÉFONO ILUSTRADO', minPlayers: 2, maxPlayers: 8,
  create(ctx, opts) { return new TelephoneGame(ctx, opts); },
  TelephoneGame, PROMPTS, guessScore,
  DRAWING_MS, GUESSING_MS, REVEAL_MS, DRAWING_POINTS, GUESS_BASE, GUESS_EXACT, GUESS_CLOSE
};

'use strict';
/* PIXELVERSE — TRIVIA ARENA (online engine, 2–12 players).
   10 multiple-choice questions. Phases: question (15 s) → reveal (5 s).
   Scoring: 500 base + up to 500 speed bonus (linear over the 15 s) multiplied by
   the streak multiplier of the new streak (≥2 ×1.1, ≥3 ×1.25, ≥5 ×1.5).
   The correct answer is never sent until the reveal phase. */
const { BaseGame } = require('./base');
const { GameError, makeRng, shuffle, rankResults } = require('./util');
const BANK = require('../../assets/data/trivia.json');

const TOTAL_QUESTIONS = 10;
const QUESTION_MS = 15000;
const REVEAL_MS = 5000;

function streakMultiplier(streak) {
  if (streak >= 5) return 1.5;
  if (streak >= 3) return 1.25;
  if (streak >= 2) return 1.1;
  return 1;
}

/* Deterministic, category-balanced question selection. */
function selectQuestions(rng, count) {
  const bank = Array.isArray(BANK.questions) ? BANK.questions : [];
  const byCat = new Map();
  for (const q of bank) {
    if (!q || typeof q.q !== 'string' || !Array.isArray(q.options) || q.options.length < 2) continue;
    const cat = String(q.cat || 'General');
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat).push(q);
  }
  const cats = shuffle(rng, Array.from(byCat.keys()));
  const pools = new Map(cats.map(c => [c, shuffle(rng, byCat.get(c))]));
  const picked = [];
  let round = 0;
  while (picked.length < count && round < 12) {
    for (const c of cats) {
      if (picked.length >= count) break;
      const pool = pools.get(c);
      if (pool.length) picked.push(pool.pop());
    }
    round++;
  }
  return picked.map(q => {
    const correctText = q.options[q.correct];
    const order = shuffle(rng, q.options.map((_, i) => i));
    const options = order.map(i => String(q.options[i]));
    return {
      cat: String(q.cat || 'General'),
      q: String(q.q),
      options,
      correctIndex: order.indexOf(q.correct),
      correctText: String(correctText)
    };
  });
}

class TriviaGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.rng = makeRng((ctx.seed ^ 0x7a1b3c5d) >>> 0);
    this.questions = selectQuestions(this.rng, TOTAL_QUESTIONS);
    if (!this.questions.length) throw new Error('trivia bank is empty');
    this.totalQuestions = this.questions.length;
    this.scores = {};
    this.streaks = {};
    this.correctCounts = {};
    this.answers = new Map(); // userId -> { option, at }
    this.lastResults = new Map(); // userId -> { correct, gain, option, streak }
    for (const id of this.playerIds) { this.scores[id] = 0; this.streaks[id] = 0; this.correctCounts[id] = 0; }
    this.reveal = null;
    this.index = 0;
    this.phase = 'question';
    this.phaseEndsAt = ctx.now() + QUESTION_MS;
    this._currentCorrect = -1;
    this._startQuestion(0, this.startedAt);
  }

  _startQuestion(index, now) {
    this.index = index;
    this.phase = 'question';
    this.phaseEndsAt = now + QUESTION_MS;
    this.answers = new Map();
    this.lastResults = new Map();
    this.reveal = null;
    this._currentCorrect = this.questions[index].correctIndex;
    this.touch();
  }

  _allConnectedAnswered() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.answers.has(id));
  }

  _reveal(now) {
    if (this.phase !== 'question') return;
    const q = this.questions[this.index];
    const distribution = q.options.map(() => 0);
    const results = new Map();
    for (const id of this.activeIds()) {
      const a = this.answers.get(id);
      if (!a) {
        this.streaks[id] = 0;
        results.set(id, { correct: false, gain: 0, option: null, streak: 0 });
        continue;
      }
      distribution[a.option] = (distribution[a.option] || 0) + 1;
      if (a.option === q.correctIndex) {
        const newStreak = (this.streaks[id] || 0) + 1;
        this.streaks[id] = newStreak;
        const remaining = Math.max(0, Math.min(QUESTION_MS, this.phaseEndsAt - a.at));
        const speed = Math.round((remaining / QUESTION_MS) * 500);
        const gain = Math.round((500 + speed) * streakMultiplier(newStreak));
        this.scores[id] = (this.scores[id] || 0) + gain;
        this.correctCounts[id] = (this.correctCounts[id] || 0) + 1;
        results.set(id, { correct: true, gain, option: a.option, streak: newStreak });
      } else {
        this.streaks[id] = 0;
        results.set(id, { correct: false, gain: 0, option: a.option, streak: 0 });
      }
    }
    for (const id of this.playerIds) {
      if (!results.has(id)) results.set(id, { correct: false, gain: 0, option: null, streak: 0 });
    }
    this.lastResults = results;
    this.reveal = {
      index: this.index,
      correctIndex: q.correctIndex,
      correctText: q.correctText,
      distribution
    };
    this.phase = 'reveal';
    this.phaseEndsAt = now + REVEAL_MS;
    this.touch();
  }

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    if (this._left.has(userId)) throw new GameError('left_match', 'Has abandonado esta partida');
    const p = payload && typeof payload === 'object' ? payload : {};
    if (type === 'answer') {
      if (this.phase !== 'question') throw new GameError('wrong_phase', 'Las respuestas están cerradas');
      if (Number(p.qIndex) !== this.index) throw new GameError('stale_question', 'Esa pregunta ya no está activa');
      const q = this.questions[this.index];
      const option = Number(p.option);
      if (!Number.isInteger(option) || option < 0 || option >= q.options.length) {
        throw new GameError('invalid_option', 'Opción no válida');
      }
      if (this.answers.has(userId)) throw new GameError('already_answered', 'Ya respondiste esta pregunta');
      this.answers.set(userId, { option, at: now });
      if (this._allConnectedAnswered()) this._reveal(now);
      else this.touch();
      return;
    }
    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'question') {
      if (this._allConnectedAnswered()) { this._reveal(now); return; }
      if (now >= this.phaseEndsAt) this._reveal(now);
      return;
    }
    if (this.phase === 'reveal' && now >= this.phaseEndsAt) {
      if (this.index + 1 >= this.totalQuestions) this.finish('questions_complete');
      else this._startQuestion(this.index + 1, now);
    }
  }

  _playersView() {
    const active = this.activeIds();
    const last = this.lastResults;
    return this.players.map(p => {
      const id = p.userId;
      const lr = last.get(id);
      return {
        userId: id, name: p.name, avatar: p.avatar,
        connected: !this._left.has(id) && this._connected.get(id) !== false,
        left: this._left.has(id),
        score: this.scores[id] || 0,
        scoreLabel: 'pts',
        streak: this.streaks[id] || 0,
        answered: this.answers.has(id),
        lastGain: lr ? lr.gain : null,
        lastCorrect: lr ? lr.correct : null,
        active: active.includes(id)
      };
    });
  }

  getState(userId) {
    const q = this.questions[this.index];
    const players = this._playersView();
    const lr = this.lastResults.get(userId) || null;
    const state = {
      phase: this.phase,
      index: this.index,
      totalQuestions: this.totalQuestions,
      endsAt: this.phaseEndsAt,
      question: {
        cat: q.cat,
        q: q.q,
        options: q.options.slice()
      },
      players,
      you: {
        score: this.scores[userId] || 0,
        streak: this.streaks[userId] || 0,
        answered: this.answers.has(userId),
        selected: this.answers.has(userId) ? this.answers.get(userId).option : null,
        lastGain: lr ? lr.gain : null,
        lastCorrect: lr ? lr.correct : null
      }
    };
    if (this.phase === 'reveal' && this.reveal) {
      state.correctIndex = this.reveal.correctIndex;
      state.correctText = this.reveal.correctText;
      state.distribution = this.reveal.distribution.slice();
      state.results = this.players.map(p => {
        const r = this.lastResults.get(p.userId) || { correct: false, gain: 0, option: null, streak: 0 };
        return { userId: p.userId, name: p.name, option: r.option, correct: r.correct, gain: r.gain, streak: r.streak };
      });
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
      correct: this.correctCounts[r.userId] || 0,
      detail: 'Aciertos: ' + (this.correctCounts[r.userId] || 0) + '/' + this.totalQuestions + (r.outcome === 'dnf' ? ' · abandonó' : '')
    }));
  }
}

module.exports = {
  id: 'trivia', title: 'TRIVIA ARENA', minPlayers: 2, maxPlayers: 12,
  create(ctx, opts) { return new TriviaGame(ctx, opts); },
  TriviaGame, selectQuestions, streakMultiplier,
  TOTAL_QUESTIONS, QUESTION_MS, REVEAL_MS
};

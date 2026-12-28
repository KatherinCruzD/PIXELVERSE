'use strict';
/* PIXELVERSE — STOP / BASTA (online engine, 2–12 players).
   Phases: writing (60 s) → closing (10 s after first ¡BASTA!) → validation (15 s,
   players flag doubtful rival answers) → round_result (6 s) → next round / finish.
   Scoring per category: valid & unique 100, valid & repeated 50, invalid/empty 0,
   +20 bonus for the ¡BASTA! caller if all five answers are valid. */
const { BaseGame } = require('./base');
const { GameError, makeRng, shuffle, normalizeWord, rankResults } = require('./util');
const { TRADITIONAL, CHAOS } = require('./stop-categories');

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'V'];
const CATEGORIES = ['NOMBRE', 'ANIMAL', 'CIUDAD O PAÍS', 'COMIDA', 'OBJETO'];
const ROUNDS = 5;
const WRITING_MS = 60000;
const CLOSING_MS = 10000;
const VALIDATION_MS = 15000;
const RESULT_MS = 6000;
const MAX_ANSWER_LEN = 32;

function cleanAnswer(raw) {
  return String(raw == null ? '' : raw)
    .normalize('NFC')
    .replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s'.-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ANSWER_LEN);
}

function answersArray(input, categories) {
  const arr = Array.isArray(input) ? input : [];
  return categories.map((_, i) => cleanAnswer(arr[i]));
}

class StopGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.rng = makeRng((ctx.seed ^ 0x51ed270b) >>> 0);
    this.categories = CATEGORIES.slice();
    this.stopConfig = null;
    this.usedCategories = new Set();
    this.combinations = new Set();
    this.wheel = null;
    this.totalRounds = ROUNDS;
    this.letters = shuffle(this.rng, LETTERS).slice(0, ROUNDS);
    this.scores = {};
    for (const id of this.playerIds) this.scores[id] = 0;
    this.answers = new Map();
    this._startRound(0, this.startedAt);
  }

  /* ---------------- round setup / transitions ---------------- */

  _startRound(index, now) {
    if (this.stopConfig?.mode === 'chaos') this._selectCategories();
    this.round = index + 1;
    this.letter = this.letters[index];
    this.phase = 'writing';
    this.phaseEndsAt = now + WRITING_MS;
    this.bastaBy = null;
    this.bastaAt = null;
    this.bastaBonus = null;
    this.readyValidation = new Set();
    this.flags = [];
    this.submissions = null;
    this._baseReason = new Map();
    this.lastRound = null;
    this.answers = new Map();
    for (const id of this.playerIds) this.answers.set(id, this.categories.map(() => ''));
    this.touch();
  }

  configureStop(mode, options = {}, now) {
    const count = Math.max(3, Math.min(10, Math.floor(Number(options.count) || 5)));
    const traditional = Array.isArray(options.traditional)
      ? TRADITIONAL.filter(c => options.traditional.includes(c)).slice(0, 10) : TRADITIONAL.slice(0, count);
    if (mode === 'classic' && traditional.length < 3) throw new GameError('categories', 'Elige al menos tres categorías');
    this.stopConfig = { mode, count, traditional, mix: !!options.mix, rotate: options.rotate !== false,
      difficulty: Object.hasOwn(CHAOS, options.difficulty) ? options.difficulty : 'mixto' };
    this.usedCategories.clear();
    this.combinations.clear();
    this.categories = mode === 'classic' ? traditional : [];
    this.wheel = null;
    this._startRound(0, now);
  }

  _selectCategories() {
    const cfg = this.stopConfig;
    if (!cfg.rotate && this.categories.length) return;
    const pool = cfg.difficulty === 'mixto' ? Object.values(CHAOS).flat() : CHAOS[cfg.difficulty];
    const candidates = cfg.mix ? pool.concat(TRADITIONAL) : pool;
    let fresh = shuffle(this.rng, candidates.filter(c => !this.usedCategories.has(c)));
    if (fresh.length < cfg.count) {
      this.usedCategories.clear();
      fresh = shuffle(this.rng, candidates.filter(c => !this.categories.includes(c)));
    }
    let selected = fresh.slice(0, cfg.count);
    if (cfg.mix && !selected.some(c => TRADITIONAL.includes(c))) {
      const traditional = fresh.find(c => TRADITIONAL.includes(c)) || TRADITIONAL[0];
      selected[selected.length - 1] = traditional;
    }
    let signature = selected.slice().sort().join('|');
    if (this.combinations.has(signature) && fresh.length > cfg.count) {
      selected[selected.length - 1] = fresh[cfg.count];
      signature = selected.slice().sort().join('|');
    }
    this.categories = selected;
    selected.forEach(c => this.usedCategories.add(c));
    this.combinations.add(signature);
    const winner = selected[0];
    const wheel = shuffle(this.rng, [winner, ...candidates.filter(c => c !== winner)]).slice(0, 6);
    if (!wheel.includes(winner)) wheel[0] = winner;
    this.wheel = { options: wheel, selected: wheel.indexOf(winner) };
  }

  _enterValidation(now) {
    this.phase = 'validation';
    this.phaseEndsAt = now + VALIDATION_MS;
    this.readyValidation = new Set();
    this.flags = [];
    this.submissions = new Map();
    this._baseReason = new Map();
    for (const id of this.playerIds) {
      const subs = (this.answers.get(id) || this.categories.map(() => '')).map(cleanAnswer);
      this.submissions.set(id, subs);
      this._baseReason.set(id, subs.map(a => this._baseCheck(a)));
    }
    this.touch();
  }

  _baseCheck(answer) {
    const nw = normalizeWord(answer);
    if (!answer || !nw.length) return 'empty';
    if (nw.length < 2) return 'short';
    if (nw[0] !== this.letter) return 'letter';
    return 'ok';
  }

  /* Majority of the other active players must flag an answer to reject it. */
  _isRejected(targetId, cat) {
    const others = this.activeIds().filter(id => id !== targetId);
    if (!others.length) return false;
    const needed = Math.floor(others.length / 2) + 1;
    let n = 0;
    for (const f of this.flags) {
      if (f.targetId === targetId && f.cat === cat && others.includes(f.from)) n++;
    }
    return n >= needed;
  }

  _finishValidation(now) {
    if (this.phase !== 'validation') return;
    const active = this.activeIds();
    const rows = [];
    const roundPoints = {};
    const validCells = []; // per active player: [{answer, word, valid, reason, count}]
    for (const id of active) {
      const subs = this.submissions.get(id) || this.categories.map(() => '');
      const reasons = this._baseReason.get(id) || [];
      validCells.push(subs.map((answer, cat) => {
        const base = reasons[cat] || 'empty';
        const rejected = base === 'ok' && this._isRejected(id, cat);
        return {
          answer,
          word: normalizeWord(answer),
          valid: base === 'ok' && !rejected,
          reason: base === 'ok' ? (rejected ? 'flagged' : 'ok') : base
        };
      }));
    }
    // Uniqueness per category among valid answers of active players.
    for (let cat = 0; cat < this.categories.length; cat++) {
      const counts = new Map();
      for (const cells of validCells) {
        const c = cells[cat];
        if (c.valid && c.word) counts.set(c.word, (counts.get(c.word) || 0) + 1);
      }
      for (const cells of validCells) {
        const c = cells[cat];
        c.count = c.valid ? counts.get(c.word) || 1 : 0;
        c.points = !c.valid ? 0 : (c.count === 1 ? 100 : 50);
      }
    }
    active.forEach((id, idx) => {
      const cells = validCells[idx];
      const cellOut = cells.map(c => ({ answer: c.answer, valid: c.valid, reason: c.reason, count: c.count, points: c.points }));
      let pts = cellOut.reduce((a, c) => a + c.points, 0);
      let bonus = 0;
      if (this.bastaBy === id && cellOut.every(c => c.valid) && active.includes(id)) bonus = 20;
      pts += bonus;
      roundPoints[id] = pts;
      this.scores[id] = (this.scores[id] || 0) + pts;
      const p = this.player(id);
      rows.push({ userId: id, name: p.name, avatar: p.avatar, roundScore: pts, bastaBonus: bonus, left: false, cells: cellOut });
    });
    for (const id of this.playerIds) {
      if (active.includes(id)) continue;
      const p = this.player(id);
      rows.push({ userId: id, name: p.name, avatar: p.avatar, roundScore: 0, bastaBonus: 0, left: true, cells: [] });
    }
    this.bastaBonus = null;
    const bonusRow = rows.find(r => r.bastaBonus > 0);
    if (bonusRow) this.bastaBonus = { userId: bonusRow.userId, name: bonusRow.name, points: bonusRow.bastaBonus };
    rows.sort((a, b) => Number(a.left) - Number(b.left) || b.roundScore - a.roundScore || String(a.name).localeCompare(String(b.name)));
    this.lastRound = {
      round: this.round,
      letter: this.letter,
      categories: this.categories.slice(),
      bastaBy: this.bastaBy,
      rows
    };
    this.phase = 'round_result';
    this.phaseEndsAt = now + RESULT_MS;
    this.touch();
  }

  _allReadyForValidation() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.readyValidation.has(id));
  }

  /* ---------------- actions ---------------- */

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    if (this._left.has(userId)) throw new GameError('left_match', 'Has abandonado esta partida');
    const p = payload && typeof payload === 'object' ? payload : {};
    if (type === 'set_answers') {
      if (this.phase !== 'writing' && this.phase !== 'closing') {
        throw new GameError('wrong_phase', 'Las respuestas ya están bloqueadas');
      }
      this.answers.set(userId, answersArray(p.answers, this.categories));
      this.touch();
      return;
    }
    if (type === 'basta') {
      if (this.phase === 'closing') throw new GameError('basta_called', 'Alguien ya pulsó ¡BASTA!');
      if (this.phase !== 'writing') throw new GameError('wrong_phase', 'Ahora no se puede pulsar ¡BASTA!');
      this.bastaBy = userId;
      this.bastaAt = now;
      this.phase = 'closing';
      this.phaseEndsAt = now + CLOSING_MS;
      this.touch();
      return;
    }
    if (type === 'flag') {
      if (this.phase !== 'validation') throw new GameError('wrong_phase', 'Solo se puede impugnar durante la validación');
      const targetId = String(p.targetId == null ? '' : p.targetId);
      const cat = Number(p.cat);
      if (!this.player(targetId) || targetId === userId) throw new GameError('invalid_flag', 'Jugador no válido para impugnar');
      if (!Number.isInteger(cat) || cat < 0 || cat >= this.categories.length) throw new GameError('invalid_flag', 'Categoría no válida');
      const subs = this.submissions.get(targetId) || [];
      const reason = (this._baseReason.get(targetId) || [])[cat];
      if (!subs[cat]) throw new GameError('empty_answer', 'Esa respuesta está vacía');
      if (reason !== 'ok') throw new GameError('already_invalid', 'Esa respuesta ya es inválida');
      if (this.flags.some(f => f.from === userId && f.targetId === targetId && f.cat === cat)) return; // idempotent
      this.flags.push({ from: userId, targetId, cat });
      this.touch();
      return;
    }
    if (type === 'ready_validation') {
      if (this.phase !== 'validation') throw new GameError('wrong_phase', 'La validación no está activa');
      this.readyValidation.add(userId);
      if (this._allReadyForValidation()) this._finishValidation(now);
      else this.touch();
      return;
    }
    throw new GameError('invalid_action', 'Acción no válida');
  }

  /* ---------------- timers ---------------- */

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'validation' && this._allReadyForValidation()) { this._finishValidation(now); return; }
    if (now < this.phaseEndsAt) return;
    if (this.phase === 'writing' || this.phase === 'closing') {
      this._enterValidation(now);
    } else if (this.phase === 'validation') {
      this._finishValidation(now);
    } else if (this.phase === 'round_result') {
      if (this.round >= this.totalRounds) {
        this.finish('rounds_complete');
      } else {
        this._startRound(this.round, now);
      }
    }
  }

  /* ---------------- presence ---------------- */

  onLeave(userId, now) {
    super.onLeave(userId, now);
    if (this.finished) return;
    if (this.activeIds().length < 2) {
      this.finish('not_enough_players');
      return;
    }
    if (this.phase === 'validation' && this._allReadyForValidation()) this._finishValidation(now);
  }

  /* ---------------- views / results ---------------- */

  _playersView() {
    return this.players.map(p => {
      const id = p.userId;
      const connected = !this._left.has(id) && this._connected.get(id) !== false;
      const live = this.phase === 'writing' || this.phase === 'closing';
      const submitted = live
        ? (this.answers.get(id) || []).some(a => a.trim().length > 0)
        : !!(this.submissions && (this.submissions.get(id) || []).some(a => a.trim().length > 0));
      return {
        userId: id, name: p.name, avatar: p.avatar,
        connected, left: this._left.has(id),
        score: this.scores[id] || 0,
        submitted,
        ready: this.readyValidation.has(id),
        bastaPressed: this.bastaBy === id,
        scoreLabel: 'pts'
      };
    });
  }

  getState(userId) {
    const nameOf = id => { const p = this.player(id); return p ? p.name : null; };
    const players = this._playersView();
    const state = {
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      letter: this.letter,
      categories: this.categories.slice(),
      wheel: this.wheel,
      endsAt: this.phaseEndsAt,
      bastaBy: this.bastaBy,
      bastaName: nameOf(this.bastaBy),
      players,
      you: {
        answers: (this.answers.get(userId) || this.categories.map(() => '')).slice(),
        submitted: (this.answers.get(userId) || []).some(a => a.trim().length > 0),
        bastaPressed: this.bastaBy === userId,
        ready: this.readyValidation.has(userId),
        flags: this.flags.filter(f => f.from === userId).map(f => ({ targetId: f.targetId, cat: f.cat }))
      }
    };
    if (this.phase === 'validation' || this.phase === 'round_result') {
      state.submissions = this.players.map(p => ({
        userId: p.userId, name: p.name, avatar: p.avatar,
        connected: !this._left.has(p.userId) && this._connected.get(p.userId) !== false,
        left: this._left.has(p.userId),
        ready: this.readyValidation.has(p.userId),
        answers: (this.submissions && this.submissions.get(p.userId) || this.categories.map(() => '')).slice()
      }));
      if (this.phase === 'validation') {
        const flagCounts = {};
        for (const p of this.players) {
          flagCounts[p.userId] = this.categories.map((_, cat) => {
            const others = this.activeIds().filter(id => id !== p.userId);
            return this.flags.filter(f => f.targetId === p.userId && f.cat === cat && others.includes(f.from)).length;
          });
        }
        state.flagCounts = flagCounts;
        const others = this.activeIds().filter(id => id !== userId).length;
        state.flagThreshold = others ? Math.floor(others / 2) + 1 : 1;
      }
    }
    if (this.phase === 'round_result') {
      state.lastRound = this.lastRound;
      state.bastaBonus = this.bastaBonus;
    }
    if (this.finished) state.results = this.getResults();
    return state;
  }

  getResults() {
    const rows = rankResults(this.players.map(p => ({ ...p, left: this._left.has(p.userId) })), p => this.scores[p.userId] || 0);
    return rows.map(r => ({ ...r, scoreLabel: 'pts' }));
  }
}

module.exports = {
  id: 'stop', title: 'STOP / BASTA', minPlayers: 2, maxPlayers: 12,
  create(ctx, opts) { return new StopGame(ctx, opts); },
  StopGame, CATEGORIES, LETTERS
};

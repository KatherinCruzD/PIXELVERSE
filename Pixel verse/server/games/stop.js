'use strict';
/* PIXELVERSE — STOP / BASTA (online engine, 2–12 players).
   Modalities:
   - classic: fixed 7 basic categories (Nombre, Apellido, Ciudad, Cosa, Animal, Fruta, Color).
   - random (alias: chaos): rotates categories from a broad creative pool without repeats.
   Phases:
   - writing (60 s) → closing (10 s after first ¡BASTA!)
   - validation (player voting: Válida / Inválida — NO automatic timeout; host advances)
   - round_result (round scores — NO automatic timeout; host advances or finishes)
   Scoring per category: valid & unique 100, repeated (exact same word ignoring case/accents/extra spaces) 0,
   invalidated/empty 0, +20 bonus for the ¡BASTA! caller if all round answers are valid. */
const { BaseGame } = require('./base');
const { GameError, makeRng, shuffle, normalizeText, normalizeWord, rankResults } = require('./util');
const { CLASSIC_CATEGORIES, TRADITIONAL, CHAOS, RANDOM_POOL } = require('./stop-categories');

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'V'];
const ROUNDS = 5;
const WRITING_MS = 60000;
const CLOSING_MS = 10000;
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

function duplicateKey(raw) {
  return normalizeText(cleanAnswer(raw));
}

function normalizeStopMode(raw) {
  return (raw === 'random' || raw === 'chaos') ? 'random' : 'classic';
}

class StopGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.rng = makeRng((ctx.seed ^ 0x51ed270b) >>> 0);
    this.hostId = (opts && opts.hostId) || this.playerIds[0];
    this.totalRounds = ROUNDS;
    this.letters = shuffle(this.rng, LETTERS).slice(0, ROUNDS);
    this.scores = {};
    for (const id of this.playerIds) this.scores[id] = 0;

    this.usedCategories = new Set();
    this.combinations = new Set();
    this.wheel = null;
    this.votes = new Map(); // key `${targetId}:${cat}` -> Map(voterId -> 'valid'|'invalid')
    this.reviewCategory = 0;

    const initialMode = normalizeStopMode(opts && opts.gameOptions && opts.gameOptions.stopMode);
    this.stopMode = initialMode;
    this.stopConfig = {
      mode: initialMode,
      count: CLASSIC_CATEGORIES.length,
      traditional: CLASSIC_CATEGORIES.slice(),
      mix: false,
      rotate: true,
      difficulty: 'mixto'
    };
    this.categories = initialMode === 'classic' ? CLASSIC_CATEGORIES.slice() : [];
    this.answers = new Map();
    this._startRound(0, this.startedAt);
  }

  /* ---------------- round setup / transitions ---------------- */

  _startRound(index, now) {
    if (this.stopMode === 'random') this._selectCategories();
    else if (!this.categories.length) this.categories = this.stopConfig.traditional.slice();

    this.round = index + 1;
    this.letter = this.letters[index];
    this.phase = 'writing';
    this.phaseEndsAt = now + WRITING_MS;
    this.bastaBy = null;
    this.bastaAt = null;
    this.bastaBonus = null;
    this.readyValidation = new Set();
    this.votes = new Map();
    this.reviewCategory = 0;
    this.submissions = null;
    this.lastRound = null;
    this.answers = new Map();
    for (const id of this.playerIds) this.answers.set(id, this.categories.map(() => ''));
    this.touch();
  }

  configureStop(mode, options = {}, now) {
    const normalized = normalizeStopMode(mode);
    const count = Math.max(3, Math.min(10, Math.floor(Number(options.count) || CLASSIC_CATEGORIES.length)));
    const hasExplicitTraditional = Array.isArray(options.traditional) && options.traditional.length > 0;
    const traditional = hasExplicitTraditional
      ? TRADITIONAL.filter(c => options.traditional.includes(c)).slice(0, 10)
      : CLASSIC_CATEGORIES.slice();
    if (normalized === 'classic' && traditional.length < 3) {
      throw new GameError('categories', 'Elige al menos tres categorías');
    }
    this.stopMode = normalized;
    this.stopConfig = {
      mode: normalized,
      count,
      traditional,
      mix: !!options.mix,
      rotate: options.rotate !== false,
      difficulty: Object.hasOwn(CHAOS, options.difficulty) ? options.difficulty : 'mixto'
    };
    this.usedCategories.clear();
    this.combinations.clear();
    this.categories = normalized === 'classic' ? traditional.slice() : [];
    this.wheel = null;
    this._startRound(0, now);
  }

  _selectCategories() {
    const cfg = this.stopConfig;
    if (!cfg.rotate && this.categories.length) return;
    const pool = cfg.difficulty === 'mixto' ? RANDOM_POOL : (CHAOS[cfg.difficulty] || RANDOM_POOL);
    const candidates = cfg.mix ? pool.concat(TRADITIONAL) : pool;
    let fresh = shuffle(this.rng, candidates.filter(c => !this.usedCategories.has(c)));
    if (fresh.length < cfg.count) {
      this.usedCategories.clear();
      fresh = shuffle(this.rng, candidates.filter(c => !this.categories.includes(c)));
    }
    const selected = fresh.slice(0, cfg.count);
    if (cfg.mix && !selected.some(c => TRADITIONAL.includes(c))) {
      const trad = fresh.find(c => TRADITIONAL.includes(c)) || TRADITIONAL[0];
      selected[selected.length - 1] = trad;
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

  _enterValidation() {
    this.phase = 'validation';
    this.phaseEndsAt = null; // Host controls review progression (no forced timer)
    this.reviewCategory = 0;
    this.readyValidation = new Set();
    this.votes = new Map();
    this.submissions = new Map();
    for (const id of this.playerIds) {
      const subs = (this.answers.get(id) || this.categories.map(() => '')).map(cleanAnswer);
      this.submissions.set(id, subs);
    }
    this.touch();
  }

  _voteKey(targetId, cat) {
    return `${targetId}:${cat}`;
  }

  _getVoteMap(targetId, cat) {
    return this.votes.get(this._voteKey(targetId, cat)) || null;
  }

  _setVote(voterId, targetId, cat, value) {
    const key = this._voteKey(targetId, cat);
    let m = this.votes.get(key);
    if (value === null) {
      if (m) {
        m.delete(voterId);
        if (!m.size) this.votes.delete(key);
      }
      return;
    }
    if (!m) {
      m = new Map();
      this.votes.set(key, m);
    }
    m.set(voterId, value);
  }

  _voteCounts(targetId, cat) {
    const others = this.activeIds().filter(id => id !== targetId);
    const m = this._getVoteMap(targetId, cat);
    let valid = 0;
    let invalid = 0;
    if (m) {
      for (const [voterId, val] of m.entries()) {
        if (!others.includes(voterId)) continue;
        if (val === 'valid') valid += 1;
        else if (val === 'invalid') invalid += 1;
      }
    }
    return { valid, invalid, totalVoters: others.length, rejected: invalid > valid };
  }

  _letterMismatch(answer) {
    const nw = normalizeWord(answer);
    if (!answer || !nw.length) return false;
    return nw[0] !== this.letter;
  }

  _finishValidation() {
    if (this.phase !== 'validation') return;
    const active = this.activeIds();
    const rows = [];
    const validCells = [];

    for (const id of active) {
      const subs = this.submissions.get(id) || this.categories.map(() => '');
      validCells.push(subs.map((answer, cat) => {
        const clean = cleanAnswer(answer);
        if (!clean) {
          return { answer: '', word: '', valid: false, reason: 'empty', votesValid: 0, votesInvalid: 0 };
        }
        const vc = this._voteCounts(id, cat);
        const valid = !vc.rejected;
        return {
          answer: clean,
          word: normalizeWord(clean),
          dupKey: duplicateKey(clean),
          valid,
          duplicate: false,
          reason: valid ? 'ok' : 'rejected',
          votesValid: vc.valid,
          votesInvalid: vc.invalid
        };
      }));
    }

    // STOP 2.0: repeated answers (ignoring case, extra spaces and accents) are automatically invalidated with 0 pts.
    for (let cat = 0; cat < this.categories.length; cat++) {
      const counts = new Map();
      for (const cells of validCells) {
        const c = cells[cat];
        if (c.valid && c.dupKey) counts.set(c.dupKey, (counts.get(c.dupKey) || 0) + 1);
      }
      for (const cells of validCells) {
        const c = cells[cat];
        if (!c.valid) {
          c.count = 0;
          c.points = 0;
        } else {
          c.count = counts.get(c.dupKey) || 1;
          if (c.count > 1) {
            c.valid = false;
            c.duplicate = true;
            c.reason = 'duplicate';
            c.points = 0;
          } else {
            c.points = 100;
          }
        }
      }
    }

    active.forEach((id, idx) => {
      const cells = validCells[idx];
      const cellOut = cells.map(c => ({
        answer: c.answer,
        valid: c.valid,
        duplicate: !!c.duplicate,
        reason: c.reason,
        count: c.count,
        points: c.points,
        votesValid: c.votesValid,
        votesInvalid: c.votesInvalid
      }));
      let pts = cellOut.reduce((a, c) => a + c.points, 0);
      let bonus = 0;
      if (this.bastaBy === id && cellOut.every(c => c.valid)) bonus = 20;
      pts += bonus;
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
    this.phaseEndsAt = null; // Host controls advancing to next round / finishing
    this.touch();
  }

  _requireHost(userId) {
    if (userId !== this.hostId) {
      throw new GameError('not_host', 'Solo el anfitrión puede avanzar la revisión o la ronda');
    }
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

    if (type === 'vote' || type === 'flag') {
      if (this.phase !== 'validation') {
        throw new GameError('wrong_phase', 'Solo se puede votar durante la revisión');
      }
      const targetId = String(p.targetId == null ? '' : p.targetId);
      const cat = Number(p.cat);
      if (!this.player(targetId) || targetId === userId) {
        throw new GameError('invalid_flag', 'Jugador no válido para votar');
      }
      if (!Number.isInteger(cat) || cat < 0 || cat >= this.categories.length) {
        throw new GameError('invalid_flag', 'Categoría no válida');
      }
      const subs = this.submissions.get(targetId) || [];
      if (!cleanAnswer(subs[cat])) {
        throw new GameError('empty_answer', 'Esa respuesta está vacía');
      }
      const voteVal = type === 'flag'
        ? 'invalid'
        : (p.vote === 'valid' || p.vote === 'invalid' ? p.vote : (p.vote === null ? null : undefined));
      if (voteVal === undefined) {
        throw new GameError('invalid_action', 'Voto inválido (usa valid o invalid)');
      }
      this._setVote(userId, targetId, cat, voteVal);
      this.touch();
      return;
    }

    if (type === 'ready_validation') {
      if (this.phase !== 'validation') throw new GameError('wrong_phase', 'La revisión no está activa');
      this.readyValidation.add(userId);
      this.touch();
      return;
    }

    if (type === 'set_category') {
      if (this.phase !== 'validation') throw new GameError('wrong_phase', 'La revisión no está activa');
      this._requireHost(userId);
      const cat = Number(p.cat);
      if (!Number.isInteger(cat) || cat < 0 || cat >= this.categories.length) {
        throw new GameError('invalid_action', 'Categoría fuera de rango');
      }
      this.reviewCategory = cat;
      this.touch();
      return;
    }

    if (type === 'prev_category') {
      if (this.phase !== 'validation') throw new GameError('wrong_phase', 'La revisión no está activa');
      this._requireHost(userId);
      if (this.reviewCategory > 0) this.reviewCategory -= 1;
      this.touch();
      return;
    }

    if (type === 'next_category') {
      if (this.phase !== 'validation') throw new GameError('wrong_phase', 'La revisión no está activa');
      this._requireHost(userId);
      if (this.reviewCategory < this.categories.length - 1) {
        this.reviewCategory += 1;
        this.touch();
      } else {
        this._finishValidation();
      }
      return;
    }

    if (type === 'finish_validation') {
      if (this.phase !== 'validation') throw new GameError('wrong_phase', 'La revisión no está activa');
      this._requireHost(userId);
      this._finishValidation();
      return;
    }

    if (type === 'next_round') {
      if (this.phase !== 'round_result') throw new GameError('wrong_phase', 'Aún no hay resultados de ronda');
      this._requireHost(userId);
      if (this.round >= this.totalRounds) this.finish('rounds_complete');
      else this._startRound(this.round, now);
      return;
    }

    if (type === 'end_match') {
      if (this.phase !== 'round_result' && this.phase !== 'validation') {
        throw new GameError('wrong_phase', 'No se puede finalizar en esta fase');
      }
      this._requireHost(userId);
      if (this.phase === 'validation') this._finishValidation();
      this.finish('host_finished');
      return;
    }

    throw new GameError('invalid_action', 'Acción no válida');
  }

  /* ---------------- timers ---------------- */

  tick(now) {
    if (this.finished) return;
    // Only writing and closing advance automatically by timer.
    // validation and round_result are controlled explicitly by the host.
    if (this.phase !== 'writing' && this.phase !== 'closing') return;
    if (this.phaseEndsAt == null || now < this.phaseEndsAt) return;
    this._enterValidation();
  }

  /* ---------------- presence ---------------- */

  onLeave(userId, now) {
    super.onLeave(userId, now);
    if (this.finished) return;
    if (this.activeIds().length < 2) {
      this.finish('not_enough_players');
      return;
    }
    if (this.hostId === userId) {
      const next = this.connectedIds()[0] || this.activeIds()[0];
      if (next) this.hostId = next;
    }
    this.touch();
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
        userId: id,
        name: p.name,
        avatar: p.avatar,
        connected,
        left: this._left.has(id),
        isHost: id === this.hostId,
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
      stopMode: this.stopMode,
      round: this.round,
      totalRounds: this.totalRounds,
      letter: this.letter,
      categories: this.categories.slice(),
      wheel: this.wheel,
      hostId: this.hostId,
      hostName: nameOf(this.hostId),
      isHost: userId === this.hostId,
      endsAt: this.phaseEndsAt,
      bastaBy: this.bastaBy,
      bastaName: nameOf(this.bastaBy),
      reviewCategory: this.reviewCategory,
      players,
      you: {
        answers: (this.answers.get(userId) || this.categories.map(() => '')).slice(),
        submitted: (this.answers.get(userId) || []).some(a => a.trim().length > 0),
        bastaPressed: this.bastaBy === userId,
        ready: this.readyValidation.has(userId),
        isHost: userId === this.hostId
      }
    };
    if (this.phase === 'validation' || this.phase === 'round_result') {
      state.submissions = this.players.map(p => ({
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        connected: !this._left.has(p.userId) && this._connected.get(p.userId) !== false,
        left: this._left.has(p.userId),
        ready: this.readyValidation.has(p.userId),
        answers: (this.submissions && this.submissions.get(p.userId) || this.categories.map(() => '')).slice()
      }));
      if (this.phase === 'validation') {
        const active = this.activeIds();
        const dupCounts = this.categories.map((_, cat) => {
          const m = new Map();
          for (const id of active) {
            const subs = this.submissions.get(id) || [];
            const k = duplicateKey(subs[cat]);
            if (k) m.set(k, (m.get(k) || 0) + 1);
          }
          return m;
        });
        const votesOut = {};
        for (const p of this.players) {
          const subs = this.submissions.get(p.userId) || [];
          votesOut[p.userId] = this.categories.map((_, cat) => {
            const ans = cleanAnswer(subs[cat]);
            const dk = duplicateKey(ans);
            const dupCount = dk ? (dupCounts[cat].get(dk) || 0) : 0;
            const isDuplicate = dupCount > 1;
            const vc = this._voteCounts(p.userId, cat);
            const vm = this._getVoteMap(p.userId, cat);
            return {
              valid: vc.valid,
              invalid: vc.invalid,
              totalVoters: vc.totalVoters,
              rejected: ans ? vc.rejected : false,
              isDuplicate,
              duplicateCount: dupCount,
              myVote: vm ? (vm.get(userId) || null) : null,
              letterMismatch: this._letterMismatch(ans)
            };
          });
        }
        state.votes = votesOut;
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
  id: 'stop',
  title: 'STOP / BASTA',
  minPlayers: 2,
  maxPlayers: 12,
  create(ctx, opts) { return new StopGame(ctx, opts); },
  StopGame,
  CLASSIC_CATEGORIES,
  CATEGORIES: CLASSIC_CATEGORIES,
  LETTERS
};

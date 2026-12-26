'use strict';
/* PIXELVERSE — IMPOSTOR (online engine, 3–8 players, one round).
   One random impostor. Crew members see the secret word; the impostor only sees
   the category and their role. Sequential clue turns (25 s each, shuffled order;
   clues containing the secret word are rejected). Then a 30 s secret vote (no
   self-vote): a unique top vote ejects that player, while a tie or no votes lets
   the impostor survive. Result phase 6 s or everyone ready; the full breakdown
   (roles, word, votes, scores) is only sent once the result phase starts.
   Scoring: crew win +500 each (+100 if they voted for the impostor); impostor
   win +1000. If the impostor leaves, the crew wins. If crew leave and fewer than
   3 players remain, the game ends (impostor survives). */
const { BaseGame } = require('./base');
const { GameError, makeRng, shuffle, pick, cleanText, normalizeWord, rankResults } = require('./util');

const TURN_MS = 25000;
const VOTING_MS = 30000;
const RESULT_MS = 6000;
const MAX_CLUE_LEN = 60;
const CREW_WIN_POINTS = 500;
const CREW_VOTE_BONUS = 100;
const IMPOSTOR_WIN_POINTS = 1000;

const WORDS = [
  { word: 'ELEFANTE', cat: 'Animales' }, { word: 'JIRAFA', cat: 'Animales' }, { word: 'TIBURÓN', cat: 'Animales' },
  { word: 'MARIPOSA', cat: 'Animales' }, { word: 'PINGÜINO', cat: 'Animales' }, { word: 'TORTUGA', cat: 'Animales' },
  { word: 'ARDILLA', cat: 'Animales' }, { word: 'CAMELLO', cat: 'Animales' }, { word: 'DELFÍN', cat: 'Animales' },
  { word: 'PANTERA', cat: 'Animales' }, { word: 'HAMBURGUESA', cat: 'Comida' }, { word: 'PIZZA', cat: 'Comida' },
  { word: 'SPAGHETTI', cat: 'Comida' }, { word: 'AGUACATE', cat: 'Comida' }, { word: 'CHOCOLATE', cat: 'Comida' },
  { word: 'TORTILLA', cat: 'Comida' }, { word: 'CROISSANT', cat: 'Comida' }, { word: 'MANZANA', cat: 'Comida' },
  { word: 'SANDÍA', cat: 'Comida' }, { word: 'HELADO', cat: 'Comida' }, { word: 'PARAGUAS', cat: 'Objetos' },
  { word: 'BICICLETA', cat: 'Objetos' }, { word: 'GUITARRA', cat: 'Objetos' }, { word: 'TELEVISOR', cat: 'Objetos' },
  { word: 'TELESCOPIO', cat: 'Objetos' }, { word: 'ALMOHADA', cat: 'Objetos' }, { word: 'CANDADO', cat: 'Objetos' },
  { word: 'MALETA', cat: 'Objetos' }, { word: 'CALCETÍN', cat: 'Objetos' }, { word: 'RELOJ', cat: 'Objetos' },
  { word: 'CASTILLO', cat: 'Lugares' }, { word: 'VOLCÁN', cat: 'Lugares' }, { word: 'PIRÁMIDE', cat: 'Lugares' },
  { word: 'DESIERTO', cat: 'Lugares' }, { word: 'AEROPUERTO', cat: 'Lugares' }, { word: 'BIBLIOTECA', cat: 'Lugares' },
  { word: 'PLAYA', cat: 'Lugares' }, { word: 'MONTAÑA', cat: 'Lugares' }, { word: 'CIUDAD', cat: 'Lugares' },
  { word: 'FARO', cat: 'Lugares' }, { word: 'FÚTBOL', cat: 'Deportes' }, { word: 'BALONCESTO', cat: 'Deportes' },
  { word: 'NATACIÓN', cat: 'Deportes' }, { word: 'CICLISMO', cat: 'Deportes' }, { word: 'TENIS', cat: 'Deportes' },
  { word: 'VOLEIBOL', cat: 'Deportes' }, { word: 'ESQUÍ', cat: 'Deportes' }, { word: 'BOXEO', cat: 'Deportes' },
  { word: 'GIMNASIA', cat: 'Deportes' }, { word: 'ATLETISMO', cat: 'Deportes' }, { word: 'BOMBERO', cat: 'Profesiones' },
  { word: 'ASTRONAUTA', cat: 'Profesiones' }, { word: 'DETECTIVE', cat: 'Profesiones' }, { word: 'PROFESOR', cat: 'Profesiones' },
  { word: 'CARTERO', cat: 'Profesiones' }, { word: 'MÚSICO', cat: 'Profesiones' }, { word: 'COCINERO', cat: 'Profesiones' },
  { word: 'PINTOR', cat: 'Profesiones' }, { word: 'MÉDICO', cat: 'Profesiones' }, { word: 'FARMACÉUTICO', cat: 'Profesiones' }
];

function clueLeaksWord(text, word) {
  const target = normalizeWord(word);
  if (!target) return false;
  return normalizeWord(text).includes(target);
}

class ImpostorGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.rng = makeRng((ctx.seed ^ 0x1f0a2b3c) >>> 0);
    this.clueOrder = shuffle(this.rng, this.playerIds);
    this.impostorId = pick(this.rng, this.playerIds);
    const entry = pick(this.rng, WORDS);
    this.secret = { word: entry.word, category: entry.cat };
    this.scores = {};
    for (const id of this.playerIds) this.scores[id] = 0;
    this.clues = [];
    this.clueDone = new Set();
    this.cluePos = -1;
    this.turnId = null;
    this.votes = new Map();
    this.voteResult = null;
    this.readyResult = new Set();
    this.winner = null;
    this.impostorLeft = false;
    this.endReason = null;
    this._startClues(this.startedAt);
  }

  /* ---------------- phases ---------------- */

  _startClues(now) {
    this.phase = 'clues';
    this.clues = [];
    this.clueDone = new Set();
    this.cluePos = -1;
    this._advanceClue(now);
  }

  /* Moves the turn to the next active player who has not given a clue yet.
     When nobody is left it starts the voting phase. */
  _advanceClue(now) {
    const n = this.clueOrder.length;
    for (let k = 1; k <= n; k++) {
      const pos = ((this.cluePos + k) % n + n) % n;
      const id = this.clueOrder[pos];
      if (!this._left.has(id) && !this.clueDone.has(id)) {
        this.cluePos = pos;
        this.turnId = id;
        this.phaseEndsAt = now + TURN_MS;
        this.touch();
        return true;
      }
    }
    this.turnId = null;
    this._startVoting(now);
    return false;
  }

  _startVoting(now) {
    this.phase = 'voting';
    this.votes = new Map();
    this.voteResult = null;
    this.phaseEndsAt = now + VOTING_MS;
    this.touch();
  }

  _allConnectedVoted() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.votes.has(id));
  }

  _allConnectedReadyResult() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.readyResult.has(id));
  }

  _finishVoting(now) {
    if (this.phase !== 'voting') return;
    const active = this.activeIds();
    const counts = new Map();
    for (const uid of active) {
      const target = this.votes.get(uid);
      if (target && active.includes(target)) counts.set(target, (counts.get(target) || 0) + 1);
    }
    let max = 0;
    for (const n of counts.values()) if (n > max) max = n;
    const leaders = active.filter(id => max > 0 && (counts.get(id) || 0) === max);
    const ejectedId = max > 0 && leaders.length === 1 ? leaders[0] : null;
    const found = ejectedId === this.impostorId;
    this.voteResult = {
      counts: this.players
        .filter(p => active.includes(p.userId))
        .map(p => ({ targetId: p.userId, name: p.name, avatar: p.avatar, count: counts.get(p.userId) || 0 }))
        .sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name))),
      leaders: leaders.slice(),
      ejectedId,
      tie: max > 0 && leaders.length > 1,
      noVotes: max === 0,
      impostorFound: found
    };
    if (found) this._awardCrewWin(now, 'crew_win');
    else this._awardImpostorWin(now, 'impostor_win');
  }

  _awardCrewWin(now, reason) {
    this.winner = 'crew';
    for (const uid of this.activeIds()) {
      if (uid === this.impostorId) { this.scores[uid] = 0; continue; }
      let pts = CREW_WIN_POINTS;
      if (this.votes.get(uid) === this.impostorId) pts += CREW_VOTE_BONUS;
      this.scores[uid] = pts;
    }
    this._enterResult(now, reason);
  }

  _awardImpostorWin(now, reason) {
    this.winner = 'impostor';
    for (const uid of this.activeIds()) {
      this.scores[uid] = uid === this.impostorId ? IMPOSTOR_WIN_POINTS : 0;
    }
    this._enterResult(now, reason);
  }

  _enterResult(now, reason) {
    this.phase = 'result';
    this.phaseEndsAt = now + RESULT_MS;
    this.readyResult = new Set();
    this.endReason = reason;
    this.touch();
  }

  _endNotEnough() {
    this.winner = 'impostor';
    for (const uid of this.activeIds()) {
      this.scores[uid] = uid === this.impostorId ? IMPOSTOR_WIN_POINTS : 0;
    }
    this.finish('not_enough_players');
  }

  /* ---------------- actions ---------------- */

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    if (this._left.has(userId)) throw new GameError('left_match', 'Has abandonado esta partida');
    const p = payload && typeof payload === 'object' ? payload : {};

    if (type === 'clue') {
      if (this.phase !== 'clues') throw new GameError('wrong_phase', 'La ronda de pistas ya terminó');
      if (this.turnId !== userId) throw new GameError('not_your_turn', 'No es tu turno para dar la pista');
      const text = cleanText(p.text, MAX_CLUE_LEN);
      if (!text || !normalizeWord(text)) throw new GameError('invalid_clue', 'Escribe una pista válida');
      if (clueLeaksWord(text, this.secret.word)) {
        throw new GameError('clue_leak', 'La pista no puede contener la palabra secreta');
      }
      const actor = this.player(userId);
      this.clues.push({ userId, name: actor.name, avatar: actor.avatar, text, auto: false });
      this.clueDone.add(userId);
      this.turnId = null;
      this._advanceClue(now);
      return;
    }

    if (type === 'vote') {
      if (this.phase !== 'voting') throw new GameError('wrong_phase', 'Ahora no se está votando');
      const targetId = String(p.targetId == null ? '' : p.targetId);
      if (targetId === userId) throw new GameError('self_vote', 'No puedes votarte a ti mismo');
      const target = this.player(targetId);
      if (!target || this._left.has(targetId)) throw new GameError('invalid_target', 'Voto no válido');
      this.votes.set(userId, targetId);
      if (this._allConnectedVoted()) this._finishVoting(now);
      else this.touch();
      return;
    }

    if (type === 'ready_result') {
      if (this.phase !== 'result') throw new GameError('wrong_phase', 'El resultado no está activo');
      this.readyResult.add(userId);
      if (this._allConnectedReadyResult()) this.finish(this.endReason);
      else this.touch();
      return;
    }

    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'clues') {
      if (now < this.phaseEndsAt) return;
      const uid = this.turnId;
      if (uid && !this._left.has(uid) && !this.clueDone.has(uid)) {
        const actor = this.player(uid);
        this.clues.push({ userId: uid, name: actor.name, avatar: actor.avatar, text: 'SIN PISTA', auto: true });
        this.clueDone.add(uid);
        this.turnId = null;
      }
      this._advanceClue(now);
      return;
    }
    if (this.phase === 'voting') {
      if (this._allConnectedVoted()) { this._finishVoting(now); return; }
      if (now >= this.phaseEndsAt) this._finishVoting(now);
      return;
    }
    if (this.phase === 'result') {
      if (this._allConnectedReadyResult()) { this.finish(this.endReason); return; }
      if (now >= this.phaseEndsAt) this.finish(this.endReason);
    }
  }

  onLeave(userId, now) {
    super.onLeave(userId, now);
    if (this.finished) return;
    if (this.phase === 'result') {
      if (this._allConnectedReadyResult()) this.finish(this.endReason);
      else this.touch();
      return;
    }
    if (userId === this.impostorId) {
      this.impostorLeft = true;
      this._awardCrewWin(now, 'impostor_left');
      return;
    }
    if (this.activeIds().length < 3) {
      this._endNotEnough();
      return;
    }
    if (this.phase === 'clues') {
      if (this.turnId === userId) this._advanceClue(now);
      else this.touch();
      return;
    }
    if (this.phase === 'voting') {
      if (this._allConnectedVoted()) this._finishVoting(now);
      else this.touch();
    }
  }

  /* ---------------- views / results ---------------- */

  _playersView() {
    return this.players.map(p => {
      const id = p.userId;
      let submitted = false;
      if (this.phase === 'clues') submitted = this.clueDone.has(id);
      else if (this.phase === 'voting' || this.phase === 'result') submitted = this.votes.has(id);
      return {
        userId: id, name: p.name, avatar: p.avatar,
        connected: !this._left.has(id) && this._connected.get(id) !== false,
        left: this._left.has(id),
        score: this.scores[id] || 0,
        scoreLabel: 'pts',
        isTurn: this.phase === 'clues' && this.turnId === id,
        submitted,
        ready: this.readyResult.has(id)
      };
    });
  }

  _votesList() {
    const out = [];
    for (const p of this.players) {
      const targetId = this.votes.get(p.userId);
      if (!targetId) continue;
      const target = this.player(targetId);
      out.push({
        userId: p.userId, name: p.name, avatar: p.avatar,
        targetId, targetName: target ? target.name : null
      });
    }
    return out;
  }

  _revealView(userId) {
    const vr = this.voteResult;
    const counts = vr
      ? vr.counts
      : this.players.map(p => ({
          targetId: p.userId, name: p.name, avatar: p.avatar,
          count: this._votesList().filter(v => v.targetId === p.userId).length
        }));
    const ejectedId = vr ? vr.ejectedId : null;
    const ejected = ejectedId ? this.player(ejectedId) : null;
    return {
      winner: this.winner,
      impostorId: this.impostorId,
      impostorName: this.player(this.impostorId).name,
      secretWord: this.secret.word,
      category: this.secret.category,
      votes: this._votesList(),
      counts,
      ejectedId,
      ejectedName: ejected ? ejected.name : null,
      tie: vr ? vr.tie : false,
      noVotes: vr ? vr.noVotes : false,
      impostorLeft: this.impostorLeft,
      ready: this.readyResult.has(userId)
    };
  }

  getState(userId) {
    const isImpostor = userId === this.impostorId;
    const phase = this.phase;
    const turn = phase === 'clues' && this.turnId ? this.player(this.turnId) : null;
    const done = phase === 'result' || this.finished;
    const state = {
      phase,
      endsAt: this.phaseEndsAt,
      turnId: phase === 'clues' ? this.turnId : null,
      turnName: turn ? turn.name : null,
      order: this.clueOrder.slice(),
      players: this._playersView(),
      clues: this.clues.map(c => ({ userId: c.userId, name: c.name, avatar: c.avatar, text: c.text, auto: !!c.auto })),
      you: {
        role: isImpostor ? 'impostor' : 'crew',
        isImpostor,
        word: !done && isImpostor ? null : this.secret.word,
        category: this.secret.category,
        isTurn: phase === 'clues' && this.turnId === userId,
        submitted: phase === 'clues' ? this.clueDone.has(userId) : this.votes.has(userId),
        vote: this.votes.get(userId) || null,
        ready: this.readyResult.has(userId),
        gain: done ? (this.scores[userId] || 0) : 0,
        win: done && this.winner ? (this.winner === 'crew' ? !isImpostor : isImpostor) : null
      }
    };
    if (phase === 'result') state.reveal = this._revealView(userId);
    if (this.finished) state.results = this.getResults();
    return state;
  }

  getResults() {
    const active = this.activeIds();
    let winnerIds = [];
    if (this.winner === 'crew') winnerIds = active.filter(id => id !== this.impostorId);
    else if (this.winner === 'impostor') winnerIds = active.includes(this.impostorId) ? [this.impostorId] : [];
    const rows = rankResults(
      this.players.map(p => ({ ...p, left: this._left.has(p.userId) })),
      p => this.scores[p.userId] || 0,
      { winnerIds }
    );
    return rows.map(r => ({
      ...r,
      scoreLabel: 'pts',
      detail: (r.userId === this.impostorId ? 'Era el impostor' : 'Tripulación') + (r.outcome === 'dnf' ? ' · abandonó' : '')
    }));
  }
}

module.exports = {
  id: 'impostor', title: 'IMPOSTOR', minPlayers: 3, maxPlayers: 8,
  create(ctx, opts) { return new ImpostorGame(ctx, opts); },
  ImpostorGame, WORDS, clueLeaksWord,
  TURN_MS, VOTING_MS, RESULT_MS, CREW_WIN_POINTS, CREW_VOTE_BONUS, IMPOSTOR_WIN_POINTS
};

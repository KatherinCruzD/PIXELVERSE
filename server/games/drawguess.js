'use strict';
/* PIXELVERSE — DIBUJA Y ADIVINA (online engine, 2–8 players).
   Rounds: min(players, 4). Each round a shuffled drawer picks one of 3 secret words
   (15 s; auto-picks the first on timeout), then draws for 60 s while the rest guess.
   Scoring: correct guesser +300 plus up to +200 speed bonus; drawer +150 per correct
   guesser. The round ends early when every active guesser has hit, then a 5 s reveal
   shows the word, drawing and gains. The secret word/choices only reach the drawer. */
const { BaseGame } = require('./base');
const {
  GameError, makeRng, shuffle, clamp, normalizeWord, cleanText, rankResults, LineCanvas
} = require('./util');

const CHOOSING_MS = 15000;
const DRAWING_MS = 60000;
const REVEAL_MS = 5000;
const CHOICE_COUNT = 3;
const MAX_GUESS_LEN = 40;
const MAX_ROUNDS = 4;
const GUESS_BASE = 300;
const GUESS_SPEED_MAX = 200;
const DRAWER_HIT_BONUS = 150;

const WORDS = [
  { word: 'GATO', cat: 'Animal' }, { word: 'PERRO', cat: 'Animal' }, { word: 'ELEFANTE', cat: 'Animal' },
  { word: 'JIRAFA', cat: 'Animal' }, { word: 'TIBURÓN', cat: 'Animal' }, { word: 'MARIPOSA', cat: 'Animal' },
  { word: 'PINGÜINO', cat: 'Animal' }, { word: 'TORTUGA', cat: 'Animal' }, { word: 'ARAÑA', cat: 'Animal' },
  { word: 'CABALLO', cat: 'Animal' }, { word: 'PIZZA', cat: 'Comida' }, { word: 'HAMBURGUESA', cat: 'Comida' },
  { word: 'HELADO', cat: 'Comida' }, { word: 'PLÁTANO', cat: 'Comida' }, { word: 'MANZANA', cat: 'Comida' },
  { word: 'SANDÍA', cat: 'Comida' }, { word: 'PASTEL', cat: 'Comida' }, { word: 'SPAGHETTI', cat: 'Comida' },
  { word: 'AGUACATE', cat: 'Comida' }, { word: 'CROISSANT', cat: 'Comida' }, { word: 'PARAGUAS', cat: 'Objeto' },
  { word: 'BICICLETA', cat: 'Objeto' }, { word: 'GUITARRA', cat: 'Objeto' }, { word: 'TELEVISOR', cat: 'Objeto' },
  { word: 'RELOJ', cat: 'Objeto' }, { word: 'MALETA', cat: 'Objeto' }, { word: 'TELESCOPIO', cat: 'Objeto' },
  { word: 'CALCETÍN', cat: 'Objeto' }, { word: 'CANDADO', cat: 'Objeto' }, { word: 'ALMOHADA', cat: 'Objeto' },
  { word: 'VOLCÁN', cat: 'Lugar' }, { word: 'CASTILLO', cat: 'Lugar' }, { word: 'FARO', cat: 'Lugar' },
  { word: 'PUENTE', cat: 'Lugar' }, { word: 'DESIERTO', cat: 'Lugar' }, { word: 'PIRÁMIDE', cat: 'Lugar' },
  { word: 'IGLESIA', cat: 'Lugar' }, { word: 'PLANETA', cat: 'Lugar' }, { word: 'BOMBERO', cat: 'Profesión' },
  { word: 'ASTRONAUTA', cat: 'Profesión' }, { word: 'PIRATA', cat: 'Profesión' }, { word: 'MÉDICO', cat: 'Profesión' },
  { word: 'PAYASO', cat: 'Profesión' }, { word: 'DETECTIVE', cat: 'Profesión' }, { word: 'PROFESOR', cat: 'Profesión' },
  { word: 'FUTBOLISTA', cat: 'Profesión' }, { word: 'DRAGÓN', cat: 'Fantasía' }, { word: 'UNICORNIO', cat: 'Fantasía' },
  { word: 'FANTASMA', cat: 'Fantasía' }, { word: 'ROBOT', cat: 'Fantasía' }, { word: 'SIRENA', cat: 'Fantasía' },
  { word: 'VAMPIRO', cat: 'Fantasía' }, { word: 'HADA', cat: 'Fantasía' }, { word: 'MONSTRUO', cat: 'Fantasía' },
  { word: 'ARCOÍRIS', cat: 'Naturaleza' }, { word: 'TORMENTA', cat: 'Naturaleza' }, { word: 'CACTUS', cat: 'Naturaleza' },
  { word: 'LUNA', cat: 'Naturaleza' }, { word: 'ESTRELLA', cat: 'Naturaleza' }, { word: 'MONTAÑA', cat: 'Naturaleza' },
  { word: 'ÁRBOL', cat: 'Naturaleza' }, { word: 'FLOR', cat: 'Naturaleza' }
];

class DrawGuessGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.rng = makeRng((ctx.seed ^ 0x2d6a4f1b) >>> 0);
    this.order = shuffle(this.rng, this.playerIds);
    this.totalRounds = Math.max(1, Math.min(this.playerIds.length, MAX_ROUNDS));
    this.deck = shuffle(this.rng, WORDS);
    this.deckPos = 0;
    this.scores = {};
    this.hitsMade = {};
    this.roundsDrawn = {};
    for (const id of this.playerIds) {
      this.scores[id] = 0;
      this.hitsMade[id] = 0;
      this.roundsDrawn[id] = 0;
    }
    this.drawn = new Set();
    this.round = 0;
    this.lastRound = null;
    this._startRound(1, this.startedAt);
  }

  _pickChoices() {
    const out = [];
    for (let i = 0; i < CHOICE_COUNT; i++) {
      if (this.deckPos >= this.deck.length) {
        this.deck = shuffle(this.rng, WORDS);
        this.deckPos = 0;
      }
      const w = this.deck[this.deckPos++];
      out.push({ word: w.word, cat: w.cat });
    }
    return out;
  }

  _pickDrawer() {
    const active = this.activeIds();
    for (const id of this.order) {
      if (active.includes(id) && !this.drawn.has(id)) return id;
    }
    for (const id of this.order) {
      if (active.includes(id) && id !== this.drawerId) return id;
    }
    return active[0] || null;
  }

  _activeGuessers() {
    return this.activeIds().filter(id => id !== this.drawerId);
  }

  _allGuessersHit() {
    const guessers = this._activeGuessers();
    return guessers.length > 0 && guessers.every(id => this.hits.has(id));
  }

  _startRound(round, now) {
    const drawerId = this._pickDrawer();
    if (!drawerId || this.activeIds().length < 2) {
      this.finish('not_enough_players');
      return;
    }
    this.round = round;
    this.drawerId = drawerId;
    this.drawn.add(drawerId);
    this.roundsDrawn[drawerId] = (this.roundsDrawn[drawerId] || 0) + 1;
    this.choices = this._pickChoices();
    this.word = null;
    this.category = null;
    this.canvas = new LineCanvas();
    this.hits = new Map();
    this.guesses = new Map();
    this.roundGains = new Map(this.playerIds.map(id => [id, 0]));
    this.lastRound = null;
    this.phase = 'choosing';
    this.phaseEndsAt = now + CHOOSING_MS;
    this.touch();
  }

  _pickWord(index, now) {
    const chosen = this.choices[index] || this.choices[0];
    this.word = chosen.word;
    this.category = chosen.cat;
    this.phase = 'drawing';
    this.phaseEndsAt = now + DRAWING_MS;
    this.touch();
  }

  _endRound(now) {
    if (this.phase !== 'choosing' && this.phase !== 'drawing') return;
    const drawer = this.player(this.drawerId);
    const hits = [];
    for (const p of this.players) {
      const h = this.hits.get(p.userId);
      if (h) hits.push({ userId: p.userId, name: p.name, avatar: p.avatar, gain: h.gain, bonus: h.bonus, at: h.at });
    }
    const gains = this.players.map(p => ({
      userId: p.userId, name: p.name, avatar: p.avatar, gain: this.roundGains.get(p.userId) || 0
    }));
    this.lastRound = {
      round: this.round,
      word: this.word,
      category: this.category,
      drawerId: this.drawerId,
      drawerName: drawer ? drawer.name : null,
      drawerLeft: this._left.has(this.drawerId),
      hits,
      gains,
      lines: this.canvas.flat(),
      endedEarly: !this._left.has(this.drawerId) && this._allGuessersHit()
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

    if (type === 'choose_word') {
      if (this.phase !== 'choosing') throw new GameError('wrong_phase', 'Ya no hay palabra por elegir');
      if (userId !== this.drawerId) throw new GameError('not_drawer', 'Solo el dibujante elige la palabra');
      const index = Number(p.index);
      if (!Number.isInteger(index) || index < 0 || index >= this.choices.length) {
        throw new GameError('invalid_choice', 'Palabra no válida');
      }
      this._pickWord(index, now);
      return;
    }

    if (type === 'draw') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'El lienzo no está activo');
      if (userId !== this.drawerId) throw new GameError('not_drawer', 'Solo el dibujante puede dibujar');
      this.canvas.draw(p.lines, !!p.append);
      this.touch();
      return;
    }

    if (type === 'undo') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'El lienzo no está activo');
      if (userId !== this.drawerId) throw new GameError('not_drawer', 'Solo el dibujante puede dibujar');
      if (this.canvas.undo() > 0) this.touch();
      return;
    }

    if (type === 'clear') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'El lienzo no está activo');
      if (userId !== this.drawerId) throw new GameError('not_drawer', 'Solo el dibujante puede dibujar');
      if (this.canvas.count > 0) {
        this.canvas.clear();
        this.touch();
      }
      return;
    }

    if (type === 'guess') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'Ahora no se puede adivinar');
      if (userId === this.drawerId) {
        throw new GameError('drawer_cannot_guess', 'El dibujante no puede adivinar su propia palabra');
      }
      if (this.hits.has(userId)) throw new GameError('already_guessed', 'Ya has acertado esta ronda');
      const text = cleanText(p.text, MAX_GUESS_LEN);
      const norm = normalizeWord(text);
      if (!text || !norm) throw new GameError('invalid_guess', 'Escribe una respuesta válida');
      if (norm === normalizeWord(this.word)) {
        const remaining = clamp(this.phaseEndsAt - now, 0, DRAWING_MS);
        const bonus = Math.round(GUESS_SPEED_MAX * remaining / DRAWING_MS);
        const gain = GUESS_BASE + bonus;
        this.hits.set(userId, { at: now, bonus, gain });
        this.guesses.set(userId, { text, correct: true });
        this.scores[userId] = (this.scores[userId] || 0) + gain;
        this.scores[this.drawerId] = (this.scores[this.drawerId] || 0) + DRAWER_HIT_BONUS;
        this.hitsMade[userId] = (this.hitsMade[userId] || 0) + 1;
        this.roundGains.set(userId, (this.roundGains.get(userId) || 0) + gain);
        this.roundGains.set(this.drawerId, (this.roundGains.get(this.drawerId) || 0) + DRAWER_HIT_BONUS);
        if (this._allGuessersHit()) this._endRound(now);
        else this.touch();
      } else {
        this.guesses.set(userId, { text, correct: false });
        this.touch();
      }
      return;
    }

    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'choosing') {
      if (now >= this.phaseEndsAt) this._pickWord(0, now);
      return;
    }
    if (this.phase === 'drawing') {
      if (now >= this.phaseEndsAt) this._endRound(now);
      else if (this._allGuessersHit()) this._endRound(now);
      return;
    }
    if (this.phase === 'reveal' && now >= this.phaseEndsAt) {
      if (this.round >= this.totalRounds) this.finish('rounds_complete');
      else this._startRound(this.round + 1, now);
    }
  }

  onLeave(userId, now) {
    super.onLeave(userId, now);
    if (this.finished) return;
    if (this.activeIds().length < 2) {
      this.finish('not_enough_players');
      return;
    }
    if (this.phase === 'choosing' || this.phase === 'drawing') {
      if (userId === this.drawerId) { this._endRound(now); return; }
      if (this.phase === 'drawing' && this._allGuessersHit()) { this._endRound(now); return; }
    }
    this.touch();
  }

  _playersView() {
    const inRound = this.phase === 'choosing' || this.phase === 'drawing';
    return this.players.map(p => {
      const id = p.userId;
      const hit = this.phase === 'reveal'
        ? !!(this.lastRound && this.lastRound.hits.some(h => h.userId === id))
        : this.hits.has(id);
      return {
        userId: id, name: p.name, avatar: p.avatar,
        connected: !this._left.has(id) && this._connected.get(id) !== false,
        left: this._left.has(id),
        score: this.scores[id] || 0,
        scoreLabel: 'pts',
        isTurn: inRound && id === this.drawerId,
        hit
      };
    });
  }

  getState(userId) {
    const drawer = this.player(this.drawerId);
    const isDrawer = userId === this.drawerId;
    const phase = this.phase;
    const state = {
      phase,
      round: this.round,
      totalRounds: this.totalRounds,
      drawerId: this.drawerId,
      drawerName: drawer ? drawer.name : null,
      endsAt: this.phaseEndsAt,
      players: this._playersView(),
      you: {
        isDrawer,
        hit: this.hits.has(userId),
        lastGuess: this.guesses.get(userId) || null,
        gain: this.roundGains.get(userId) || 0
      }
    };
    if (phase === 'choosing') {
      if (isDrawer) state.you.choices = this.choices.map(c => ({ word: c.word, cat: c.cat }));
      state.lines = [];
    } else if (phase === 'drawing') {
      if (isDrawer) {
        state.word = this.word;
        state.category = this.category;
        state.you.choices = this.choices.map(c => ({ word: c.word, cat: c.cat }));
      }
      state.lines = this.canvas.flat();
    } else if (phase === 'reveal') {
      state.word = this.lastRound ? this.lastRound.word : null;
      state.category = this.lastRound ? this.lastRound.category : null;
      state.lines = this.lastRound ? this.lastRound.lines : [];
      state.lastRound = this.lastRound;
    }
    if (this.finished) state.results = this.getResults();
    return state;
  }

  getResults() {
    const base = rankResults(
      this.players.map(p => ({ ...p, left: this._left.has(p.userId) })),
      p => this.scores[p.userId] || 0
    );
    return base.map(r => ({
      ...r,
      scoreLabel: 'pts',
      detail: r.outcome === 'dnf'
        ? 'Abandonó la partida'
        : `Aciertos: ${this.hitsMade[r.userId] || 0} · Rondas dibujadas: ${this.roundsDrawn[r.userId] || 0}`
    }));
  }
}

module.exports = {
  id: 'drawguess', title: 'DIBUJA Y ADIVINA', minPlayers: 2, maxPlayers: 8,
  create(ctx, opts) { return new DrawGuessGame(ctx, opts); },
  DrawGuessGame, WORDS,
  CHOOSING_MS, DRAWING_MS, REVEAL_MS, GUESS_BASE, GUESS_SPEED_MAX, DRAWER_HIT_BONUS
};

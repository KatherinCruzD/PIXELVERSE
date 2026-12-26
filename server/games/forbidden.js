'use strict';
const { BaseGame } = require('./base');
const { GameError, makeRng, shuffle, normalizeText, cleanText, rankResults } = require('./util');
const CARDS = [
  ['Luna','noche','satélite','cielo'], ['Bicicleta','ruedas','pedal','manillar'],
  ['Helado','frío','cono','dulce'], ['Biblioteca','libros','leer','silencio'],
  ['Volcán','lava','montaña','erupción'], ['Paraguas','lluvia','mojar','abrir'],
  ['Pingüino','ave','hielo','antártida'], ['Brújula','norte','aguja','dirección'],
  ['Astronauta','espacio','traje','cohete'], ['Guitarra','cuerdas','música','tocar'],
  ['Semáforo','rojo','verde','tráfico'], ['Jardín','plantas','flores','tierra']
];
class ForbiddenGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.cards = shuffle(makeRng(ctx.seed), CARDS).slice(0, 8);
    this.teams = [[], []];
    this.playerIds.forEach((id, i) => this.teams[i % 2].push(id));
    this.scores = [0, 0];
    this.index = 0;
    this.startTurn(this.startedAt);
  }
  startTurn(now) {
    this.team = this.index % 2;
    const members = this.teams[this.team];
    this.speaker = members[Math.floor(this.index / 2) % members.length];
    this.phase = 'turn';
    this.endsAt = now + 45000;
    this.clue = '';
    this.outcome = '';
    this.touch();
  }
  reveal(outcome, now) {
    this.outcome = outcome;
    if (outcome === 'correct') this.scores[this.team] += 100;
    this.phase = 'reveal';
    this.endsAt = now + 4000;
    this.touch();
  }
  action(id, type, p, now) {
    this.requirePlayer(id);
    if (this.finished || this._left.has(id) || this.phase !== 'turn' || now >= this.endsAt) throw new GameError('wrong_phase');
    if (!this.teams[this.team].includes(id)) throw new GameError('wrong_team');
    if (type === 'pass' && id === this.speaker) return this.reveal('pass', now);
    if (type === 'clue' && id === this.speaker) {
      const clue = cleanText(p.text, 100);
      const words = normalizeText(clue).split(' ');
      if (!clue || this.cards[this.index].some(w => words.includes(normalizeText(w)))) throw new GameError('forbidden_word', 'La pista contiene una palabra prohibida');
      this.clue = clue;
      this.touch();
      return;
    }
    if (type === 'guess' && id !== this.speaker) {
      if (normalizeText(cleanText(p.text, 50)) === normalizeText(this.cards[this.index][0])) return this.reveal('correct', now);
      return;
    }
    throw new GameError('invalid_action');
  }
  tick(now) {
    if (this.finished || now < this.endsAt) return;
    if (this.phase === 'turn') this.reveal('timeout', now);
    else if (++this.index >= this.cards.length) this.finish('rounds_complete');
    else this.startTurn(now);
  }
  onLeave(id, now) {
    super.onLeave(id);
    if (this.teams.some(t => !t.some(uid => !this._left.has(uid)))) this.finish('not_enough_players');
    else if (id === this.speaker && this.phase === 'turn') this.reveal('left', now);
  }
  getState(id) {
    const card = this.cards[Math.min(this.index, this.cards.length - 1)];
    return {
      phase: this.phase, index: this.index, total: this.cards.length, endsAt: this.endsAt,
      team: this.team, speaker: this.speaker, teams: this.teams, scores: this.scores,
      clue: this.teams[this.team].includes(id) || this.phase === 'reveal' ? this.clue : '',
      card: id === this.speaker || this.phase === 'reveal' ? card : null,
      outcome: this.phase === 'reveal' ? this.outcome : null,
      players: this.players.map(p => ({ ...p, score: this.scores[this.teams[0].includes(p.userId) ? 0 : 1], left: this._left.has(p.userId), connected: this._connected.get(p.userId) }))
    };
  }
  getResults() {
    const top = Math.max(...this.scores);
    const winners = this.players.filter(p => !this._left.has(p.userId) && this.scores[this.teams[0].includes(p.userId) ? 0 : 1] === top).map(p => p.userId);
    return rankResults(this.players.map(p => ({ ...p, left: this._left.has(p.userId) })), p => this.scores[this.teams[0].includes(p.userId) ? 0 : 1], { winnerIds: winners, draw: this.scores[0] === this.scores[1] });
  }
}
module.exports = { id: 'forbidden', title: 'PALABRA PROHIBIDA', minPlayers: 4, maxPlayers: 8, create: (ctx, opts) => new ForbiddenGame(ctx, opts), ForbiddenGame };

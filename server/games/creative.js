'use strict';
const { BaseGame } = require('./base');
const { GameError, makeRng, shuffle, cleanText, normalizeText, rankResults } = require('./util');
const PROMPTS = [
  'Tu nevera acaba de pedir vacaciones. ¿Adónde quiere ir?',
  'Un gato abre una tienda. ¿Qué vende?',
  'Inventan un deporte que se juega en las nubes. ¿Cómo se llama?',
  'Tu mochila tiene una excusa para llegar tarde. ¿Cuál?',
  'Un robot quiere ganar un concurso de talentos. ¿Qué presenta?',
  'El museo estrena una sala secreta. ¿Qué guarda?',
  'Un pingüino dirige un restaurante. ¿Cuál es el plato estrella?',
  'Una nave aterriza en el parque. ¿Qué busca?'
];
// A small family filter. Players can also flag a response during voting.
const BLOCKED = new Set(['MIERDA','JODER','PUTA','PUTO','CABRON','PENDEJO','IDIOTA','ESTUPIDO','SEX','SEXO','FUCK','SHIT']);
function familyText(raw) {
  const text = cleanText(raw, 120);
  if (!text || normalizeText(text).split(' ').some(w => BLOCKED.has(w))) throw new GameError('family_text', 'Escribe una respuesta familiar sin insultos');
  return text;
}
class CreativeGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.rng = makeRng(ctx.seed);
    this.prompts = shuffle(this.rng, PROMPTS).slice(0, 5);
    this.scores = Object.fromEntries(this.playerIds.map(id => [id, 0]));
    this.index = 0;
    this.startWrite(this.startedAt);
  }
  startWrite(now) {
    this.phase = 'write';
    this.endsAt = now + 45000;
    this.answers = new Map();
    this.votes = new Map();
    this.flags = new Map();
    this.entries = [];
    this.touch();
  }
  startVote(now) {
    this.entries = shuffle(this.rng, Array.from(this.answers, ([id, text]) => ({ id, text })))
      .map((entry, i) => ({ ...entry, key: i }));
    this.phase = 'vote';
    this.endsAt = now + 25000;
    this.touch();
  }
  reveal(now) {
    this.gains = Object.fromEntries(this.playerIds.map(id => [id, 0]));
    for (const entry of this.entries) {
      const flags = Array.from(this.flags.values()).filter(k => k === entry.key).length;
      entry.hidden = flags >= Math.max(1, Math.ceil((this.activeIds().length - 1) / 2));
      entry.votes = entry.hidden ? 0 : Array.from(this.votes.values()).filter(k => k === entry.key).length;
      this.gains[entry.id] = entry.votes * 100;
      this.scores[entry.id] += this.gains[entry.id];
    }
    this.phase = 'reveal';
    this.endsAt = now + 6000;
    this.touch();
  }
  action(id, type, p, now) {
    this.requirePlayer(id);
    if (this.finished || this._left.has(id) || now >= this.endsAt) throw new GameError('wrong_phase');
    if (type === 'write' && this.phase === 'write') {
      if (this.answers.has(id)) throw new GameError('already_answered');
      this.answers.set(id, familyText(p.text));
      this.touch();
      if (this.connectedIds().every(uid => this.answers.has(uid))) this.startVote(now);
      return;
    }
    if ((type === 'vote' || type === 'flag') && this.phase === 'vote') {
      const entry = this.entries.find(e => e.key === p.key);
      if (!entry || entry.id === id) throw new GameError('invalid_vote', 'No puedes votar o marcar tu respuesta');
      if (type === 'flag') this.flags.set(id, entry.key);
      else {
        if (this.votes.has(id)) throw new GameError('already_answered');
        this.votes.set(id, entry.key);
      }
      this.touch();
      if (this.connectedIds().every(uid => this.votes.has(uid) || !this.answers.has(uid))) this.reveal(now);
      return;
    }
    throw new GameError('wrong_phase');
  }
  tick(now) {
    if (this.finished || now < this.endsAt) return;
    if (this.phase === 'write') this.startVote(now);
    else if (this.phase === 'vote') this.reveal(now);
    else if (++this.index >= this.prompts.length) this.finish('rounds_complete');
    else this.startWrite(now);
  }
  onLeave(id, now) {
    super.onLeave(id);
    if (this.activeIds().length < 2) this.finish('not_enough_players');
  }
  getState(id) {
    return {
      phase: this.phase, index: this.index, total: this.prompts.length, endsAt: this.endsAt,
      prompt: this.prompts[Math.min(this.index, this.prompts.length - 1)],
      you: { written: this.answers.has(id), voted: this.votes.has(id) },
      entries: this.phase === 'write' ? [] : this.entries.map(e => ({
        key: e.key, text: e.hidden ? 'Respuesta retirada' : e.text, mine: e.id === id,
        ...(this.phase === 'reveal' ? { author: this.player(e.id).name, votes: e.votes || 0 } : {})
      })),
      players: this.players.map(p => ({ ...p, score: this.scores[p.userId], connected: this._connected.get(p.userId), left: this._left.has(p.userId) }))
    };
  }
  getResults() {
    return rankResults(this.players.map(p => ({ ...p, left: this._left.has(p.userId) })), p => this.scores[p.userId]);
  }
}
module.exports = { id: 'creative', title: 'RESPUESTA MÁS INGENIOSA', minPlayers: 3, maxPlayers: 8, create: (ctx, opts) => new CreativeGame(ctx, opts), CreativeGame };

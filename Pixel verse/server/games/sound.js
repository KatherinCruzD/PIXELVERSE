'use strict';
const { BaseGame } = require('./base');
const { GameError, makeRng, shuffle, rankResults } = require('./util');
const { sounds } = require('../../js/sound-bank');
const QUESTION_MS = 15000;
const REVEAL_MS = 4000;
class SoundGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    const rng = makeRng(ctx.seed);
    this.questions = shuffle(rng, sounds).slice(0, 8).map(sound => {
      const others = shuffle(rng, sounds.filter(s => s !== sound && s.category === sound.category)).slice(0, 3);
      const options = shuffle(rng, [sound.name, ...others.map(s => s.name)]);
      return { sound, options, correct: options.indexOf(sound.name) };
    });
    this.scores = Object.fromEntries(this.playerIds.map(id => [id, 0]));
    this.index = 0;
    this.phase = 'question';
    this.endsAt = this.startedAt + QUESTION_MS;
    this.answers = new Map();
  }
  action(id, type, p, now) {
    this.requirePlayer(id);
    if (this.finished || this._left.has(id) || this.phase !== 'question' || now >= this.endsAt) throw new GameError('wrong_phase');
    if (type !== 'answer' || p.index !== this.index || !Number.isInteger(p.option) || p.option < 0 || p.option > 3) throw new GameError('invalid_option');
    if (this.answers.has(id)) throw new GameError('already_answered');
    this.answers.set(id, { option: p.option, at: now });
    this.touch();
    if (this.connectedIds().every(uid => this.answers.has(uid))) this.reveal(now);
  }
  reveal(now) {
    const q = this.questions[this.index];
    this.gains = {};
    for (const id of this.activeIds()) {
      const answer = this.answers.get(id);
      const gain = answer && answer.option === q.correct ? 500 + Math.floor(500 * Math.min(QUESTION_MS, Math.max(0, this.endsAt - answer.at)) / QUESTION_MS) : 0;
      this.gains[id] = gain;
      this.scores[id] += gain;
    }
    this.phase = 'reveal';
    this.endsAt = now + REVEAL_MS;
    this.touch();
  }
  tick(now) {
    if (this.finished || now < this.endsAt) return;
    if (this.phase === 'question') this.reveal(now);
    else if (++this.index >= this.questions.length) this.finish('rounds_complete');
    else {
      this.phase = 'question';
      this.answers.clear();
      this.gains = {};
      this.endsAt = now + QUESTION_MS;
      this.touch();
    }
  }
  onLeave(id, now) {
    super.onLeave(id);
    if (!this.activeIds().length) this.finish('abandoned');
  }
  getState(id) {
    const q = this.questions[Math.min(this.index, this.questions.length - 1)];
    return {
      phase: this.phase, index: this.index, total: this.questions.length, endsAt: this.endsAt,
      category: q.sound.category, voices: q.sound.voices, options: q.options,
      you: { selected: this.answers.get(id)?.option ?? null, gain: this.gains?.[id] ?? 0 },
      correct: this.phase === 'reveal' ? q.correct : null,
      players: this.players.map(p => ({ ...p, score: this.scores[p.userId], connected: this._connected.get(p.userId), left: this._left.has(p.userId) }))
    };
  }
  getResults() {
    return rankResults(this.players.map(p => ({ ...p, left: this._left.has(p.userId) })), p => this.scores[p.userId]);
  }
}
module.exports = { id: 'sound', title: '¿QUÉ SONIDO ES?', minPlayers: 2, maxPlayers: 8, create: (ctx, opts) => new SoundGame(ctx, opts), SoundGame };

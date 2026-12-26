'use strict';
const { BaseGame } = require('./base');
const { GameError, makeRng, randInt, rankResults } = require('./util');
const LENGTH = 240, STEP = 50, ROUND_MS = 45000, REVEAL_MS = 5000;
function makeTrack(seed) {
  const rng = makeRng(seed), obstacles = [], boosts = [];
  for (let x = 24; x < LENGTH - 12; x += 17) {
    const lane = randInt(rng, 3);
    obstacles.push({ x, lane });
    if (randInt(rng, 3) === 0) obstacles.push({ x, lane: (lane + 1) % 3 });
    boosts.push({ x: x + 8, lane: (lane + 1 + randInt(rng, 2)) % 3 });
  }
  return { obstacles, boosts };
}
class RaceGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.round = 0;
    this.scores = Object.fromEntries(this.playerIds.map(id => [id, 0]));
    this.startRound(this.startedAt);
  }
  startRound(now) {
    this.track = makeTrack((this.seed + this.round * 7919) >>> 0);
    this.phase = 'race';
    this.endsAt = now + ROUND_MS;
    this.lastStep = now;
    this.runners = new Map(this.playerIds.map(id => [id, {
      x: 0, lane: 1, jumpUntil: 0, nextJump: 0, nextMove: 0, slowUntil: 0, boostUntil: 0,
      finishAt: null, hit: new Set(), boost: new Set()
    }]));
    this.touch();
  }
  advance(now) {
    if (this.phase !== 'race' || this.finished) return;
    const limit = Math.min(now, this.endsAt);
    let changed = false;
    while (this.lastStep < limit) {
      const t = Math.min(this.lastStep + STEP, limit);
      const dt = (t - this.lastStep) / 1000;
      for (const id of this.activeIds()) {
        const r = this.runners.get(id);
        if (r.finishAt !== null || this._connected.get(id) === false) continue;
        const speed = t < r.slowUntil ? 4 : t < r.boostUntil ? 13 : 9;
        const old = r.x;
        r.x = Math.min(LENGTH, r.x + speed * dt);
        for (let i = 0; i < this.track.obstacles.length; i++) {
          const o = this.track.obstacles[i];
          if (old < o.x && r.x >= o.x && r.lane === o.lane && !r.hit.has(i)) {
            r.hit.add(i);
            if (t >= r.jumpUntil) { r.slowUntil = t + 1100; r.boostUntil = 0; }
          }
        }
        for (let i = 0; i < this.track.boosts.length; i++) {
          const b = this.track.boosts[i];
          if (old < b.x && r.x >= b.x && r.lane === b.lane && !r.boost.has(i)) {
            r.boost.add(i);
            if (t >= r.slowUntil) r.boostUntil = t + 1500;
          }
        }
        if (r.x >= LENGTH) r.finishAt = t;
      }
      this.lastStep = t;
      changed = true;
    }
    if (changed) this.touch();
    if (this.activeIds().every(id => this.runners.get(id).finishAt !== null) || now >= this.endsAt) this.reveal(now);
  }
  reveal(now) {
    const order = this.activeIds().filter(id => this.runners.get(id).finishAt !== null)
      .sort((a, b) => this.runners.get(a).finishAt - this.runners.get(b).finishAt);
    this.roundOrder = order;
    order.forEach(id => {
      const at = this.runners.get(id).finishAt;
      const ahead = order.filter(other => this.runners.get(other).finishAt < at).length;
      this.scores[id] += Math.max(100, 500 - ahead * 50);
    });
    this.phase = 'reveal';
    this.endsAt = now + REVEAL_MS;
    this.touch();
  }
  action(id, type, p, now) {
    this.requirePlayer(id);
    this.advance(now);
    if (this.finished || this.phase !== 'race' || this._left.has(id) || this._connected.get(id) === false) throw new GameError('wrong_phase');
    const r = this.runners.get(id);
    if (r.finishAt !== null) throw new GameError('already_finished');
    if (type === 'move' && (p.dir === -1 || p.dir === 1)) {
      if (now < r.nextMove) throw new GameError('too_fast');
      r.lane = Math.max(0, Math.min(2, r.lane + p.dir));
      r.nextMove = now + 180;
    } else if (type === 'jump') {
      if (now < r.nextJump) throw new GameError('too_fast');
      r.jumpUntil = now + 650;
      r.nextJump = now + 1100;
    } else throw new GameError('invalid_action');
    this.touch();
  }
  tick(now) {
    if (this.finished) return;
    if (this.phase === 'race') this.advance(now);
    else if (now >= this.endsAt) {
      if (++this.round >= 2) this.finish('rounds_complete');
      else this.startRound(now);
    }
  }
  onLeave(id, now) {
    super.onLeave(id);
    if (this.activeIds().length < 2) this.finish('not_enough_players');
  }
  getState(id) {
    const r = this.runners.get(id);
    return {
      phase: this.phase, round: this.round, total: 2, endsAt: this.endsAt, length: LENGTH, track: this.track,
      you: { lane: r.lane, x: r.x },
      players: this.players.map(p => {
        const runner = this.runners.get(p.userId);
        return { ...p, x: runner.x, lane: runner.lane, jumping: runner.jumpUntil > this.lastStep,
          boosted: runner.boostUntil > this.lastStep, finished: runner.finishAt !== null,
          score: this.scores[p.userId], left: this._left.has(p.userId), connected: this._connected.get(p.userId) };
      }),
      order: this.phase === 'reveal' ? this.roundOrder : []
    };
  }
  getResults() {
    return rankResults(this.players.map(p => ({ ...p, left: this._left.has(p.userId) })), p => this.scores[p.userId]);
  }
}
module.exports = { id: 'obstacles', title: 'CARRERA DE OBSTÁCULOS', minPlayers: 2, maxPlayers: 8, create: (ctx, opts) => new RaceGame(ctx, opts), RaceGame, makeTrack };

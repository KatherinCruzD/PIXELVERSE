'use strict';
const { BaseGame } = require('./base');
const { GameError, rankResults } = require('./util');
const ROOMS = [
  { name: 'Observatorio', objects: ['Telescopio', 'Mapa estelar', 'Reloj'], clues: ['La estrella tiene 3 puntas.', 'El mapa marca 7 constelaciones.', 'El reloj señala las 2.'], code: '372', hint: 'Lee los números en el orden de los objetos.' },
  { name: 'Invernadero', objects: ['Maceta', 'Regadera', 'Etiqueta'], clues: ['Hay 4 semillas.', 'La regadera tiene 6 marcas.', 'La etiqueta dice 1 lote.'], code: '461', hint: 'Cuenta las semillas, las marcas y el lote.' },
  { name: 'Taller', objects: ['Caja', 'Panel', 'Lámpara'], clues: ['La caja tiene 5 cierres.', 'El panel muestra 8 luces.', 'La lámpara tiene 2 modos.'], code: '582', hint: 'Usa los números de caja, panel y lámpara.' }
];
const LEVELS = { easy: { ms: 240000, hints: 3 }, normal: { ms: 180000, hints: 2 }, hard: { ms: 120000, hints: 1 } };
class EscapeGame extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    this.host = this.playerIds[0];
    this.phase = 'setup';
    this.endsAt = this.startedAt + 15000;
    this.level = 'normal';
    this.mode = 'cooperative';
    this.index = 0;
    this.found = new Set();
    this.discoveries = [];
    this.hintsUsed = 0;
    this.won = false;
    this.points = 0;
  }
  beginMission(now) {
    this.phase = 'explore';
    this.endsAt = now + LEVELS[this.level].ms - (this.mode === 'time' ? 30000 : 0);
    this.touch();
  }
  action(id, type, p, now) {
    this.requirePlayer(id);
    if (this.finished || this._left.has(id) || now >= this.endsAt) throw new GameError('wrong_phase');
    if (this.phase === 'setup') {
      if (id !== this.host || type !== 'configure') throw new GameError('not_host');
      if (!Object.hasOwn(LEVELS, p.level) || !['cooperative', 'time'].includes(p.mode)) throw new GameError('invalid_option');
      this.level = p.level;
      this.mode = p.mode;
      return this.beginMission(now);
    }
    if (this.phase !== 'explore') throw new GameError('wrong_phase');
    const room = ROOMS[this.index];
    if (type === 'inspect') {
      if (!Number.isInteger(p.object) || p.object < 0 || p.object >= room.objects.length) throw new GameError('invalid_option');
      if (!this.found.has(p.object)) {
        this.found.add(p.object);
        this.discoveries.push({ object: p.object, player: this.player(id).name });
        this.touch();
      }
      return;
    }
    if (type === 'hint') {
      if (this.hintsUsed >= LEVELS[this.level].hints) throw new GameError('no_hints', 'No quedan pistas');
      this.hintsUsed++;
      this.hintRoom = this.index;
      this.touch();
      return;
    }
    if (type === 'code') {
      if (this.found.size !== room.objects.length) throw new GameError('missing_clues', 'Inspecciona los tres objetos');
      if (String(p.code) !== room.code) throw new GameError('wrong_code', 'El código no abre el mecanismo');
      this.points += 300;
      this.index++;
      this.found.clear();
      this.hintRoom = -1;
      if (this.index === ROOMS.length) {
        this.won = true;
        this.points += Math.max(0, Math.floor((this.endsAt - now) / 1000)) * 2;
        this.finish('rounds_complete');
      } else this.touch();
      return;
    }
    throw new GameError('invalid_action');
  }
  tick(now) {
    if (this.finished || now < this.endsAt) return;
    if (this.phase === 'setup') this.beginMission(now);
    else this.finish('timeout');
  }
  onLeave(id, now) {
    super.onLeave(id);
    if (this.host === id) this.host = this.activeIds()[0] || null;
    if (this.activeIds().length < 2) this.finish('not_enough_players');
  }
  getState(id) {
    const room = ROOMS[Math.min(this.index, ROOMS.length - 1)];
    return {
      phase: this.phase, endsAt: this.endsAt, index: this.index, total: ROOMS.length,
      level: this.level, mode: this.mode, host: this.host, won: this.won, points: this.points,
      hintsLeft: LEVELS[this.level].hints - this.hintsUsed,
      room: { name: room.name, objects: room.objects.map((name, i) => ({
        name, found: this.found.has(i), clue: this.found.has(i) ? room.clues[i] : null
      })) },
      hint: this.hintRoom === this.index ? room.hint : null,
      discoveries: this.discoveries.slice(-6),
      players: this.players.map(p => ({ ...p, score: this.points, left: this._left.has(p.userId), connected: this._connected.get(p.userId) }))
    };
  }
  getResults() {
    const players = this.players.map(p => ({ ...p, left: this._left.has(p.userId) }));
    const winners = this.won ? this.activeIds() : [];
    return rankResults(players, p => p.left ? 0 : this.points, { winnerIds: winners });
  }
}
module.exports = { id: 'escape', title: 'ESCAPE ROOM', minPlayers: 2, maxPlayers: 8, create: (ctx, opts) => new EscapeGame(ctx, opts), EscapeGame };

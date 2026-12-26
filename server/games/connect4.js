'use strict';
/* PIXELVERSE — CONECTA 4 (online engine, exactly 2 players).
   7 columns × 6 rows, gravity, alternating turns with a 25 s turn timer.
   The server validates turn ownership, column bounds/space, detects wins and
   draws, auto-drops a deterministic valid column on timeout and forfeits when a
   player leaves after the disconnect grace expires. */
const { BaseGame } = require('./base');
const { GameError, makeRng, rankResults } = require('./util');

const ROWS = 6;
const COLS = 7;
const TURN_MS = 25000;
const WIN_SCORE = 1000;
const DRAW_SCORE = 500;
const LOSS_SCORE = 100;

function emptyBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

/* Returns the 4+ winning cell coordinates for `disc` placed at (row, col), else null. */
function findWin(board, row, col, disc) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (const [dr, dc] of dirs) {
    const cells = [[row, col]];
    for (const sign of [1, -1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === disc) {
        cells.push([r, c]);
        r += dr * sign; c += dc * sign;
      }
    }
    if (cells.length >= 4) {
      cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return cells;
    }
  }
  return null;
}

function isFull(board) {
  for (let c = 0; c < COLS; c++) if (board[0][c] === 0) return false;
  return true;
}

class Connect4Game extends BaseGame {
  constructor(ctx, opts) {
    super(ctx, opts);
    if (this.playerIds.length !== 2) throw new Error('connect4 requires exactly 2 players');
    this.rng = makeRng((ctx.seed ^ 0x4c0c0c4) >>> 0);
    this.board = emptyBoard();
    this.discs = new Map([[this.playerIds[0], 1], [this.playerIds[1], 2]]);
    this.turn = this.playerIds[this.rng() < 0.5 ? 0 : 1];
    this.turnEndsAt = this.startedAt + TURN_MS;
    this.moveCount = 0;
    this.lastMove = null;
    this.winningCells = null;
    this.winnerId = null;
    this.isDraw = false;
    this.phase = 'playing';
    this.autoMoves = 0;
    this.touch();
  }

  discOf(userId) { return this.discs.get(userId) || 0; }
  opponentOf(userId) { return this.playerIds.find(id => id !== userId) || null; }

  canDrop(col) {
    return Number.isInteger(col) && col >= 0 && col < COLS && this.board[0][col] === 0;
  }

  validColumns() {
    const out = [];
    for (let c = 0; c < COLS; c++) if (this.canDrop(c)) out.push(c);
    return out;
  }

  _dropRow(col) {
    for (let r = ROWS - 1; r >= 0; r--) if (this.board[r][col] === 0) return r;
    return -1;
  }

  _applyDrop(userId, col, now) {
    const disc = this.discOf(userId);
    const row = this._dropRow(col);
    this.board[row][col] = disc;
    this.moveCount += 1;
    this.lastMove = { userId, col, row, disc };
    const win = findWin(this.board, row, col, disc);
    if (win) {
      this.winningCells = win;
      this.winnerId = userId;
      this.phase = 'finished';
      this.finish('connect4_win');
      return;
    }
    if (isFull(this.board)) {
      this.isDraw = true;
      this.phase = 'finished';
      this.finish('board_full');
      return;
    }
    this.turn = this.opponentOf(userId);
    this.turnEndsAt = now + TURN_MS;
    this.touch();
  }

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    if (this._left.has(userId)) throw new GameError('left_match', 'Has abandonado esta partida');
    const p = payload && typeof payload === 'object' ? payload : {};
    if (type === 'drop') {
      if (this.turn !== userId) throw new GameError('not_your_turn', 'Espera tu turno');
      const col = Number(p.col);
      if (!Number.isInteger(col) || col < 0 || col >= COLS) throw new GameError('invalid_column', 'Columna no válida');
      if (!this.canDrop(col)) throw new GameError('column_full', 'Esa columna está llena');
      this._applyDrop(userId, col, now);
      return;
    }
    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished || this.phase !== 'playing') return;
    if (now < this.turnEndsAt) return;
    const cols = this.validColumns();
    if (!cols.length) { this.isDraw = true; this.phase = 'finished'; this.finish('board_full'); return; }
    /* Auto-drop when the active player's timer expires. */
    const col = cols[Math.floor(this.rng() * cols.length)];
    this.autoMoves += 1;
    this._applyDrop(this.turn, col, now);
  }

  onLeave(userId, now) {
    super.onLeave(userId, now);
    if (this.finished) return;
    const active = this.activeIds();
    if (active.length === 1) {
      this.winnerId = active[0];
      this.phase = 'finished';
      this.finish('opponent_left');
    } else if (active.length === 0) {
      this.isDraw = true;
      this.phase = 'finished';
      this.finish('abandoned');
    }
  }

  _playersView() {
    return this.players.map(p => {
      const left = this._left.has(p.userId);
      return {
        userId: p.userId, name: p.name, avatar: p.avatar,
        connected: !left && this._connected.get(p.userId) !== false,
        left,
        score: this._scoreOf(p.userId),
        scoreLabel: 'pts',
        disc: this.discOf(p.userId),
        isTurn: this.turn === p.userId && !this.finished
      };
    });
  }

  _scoreOf(userId) {
    if (this._left.has(userId)) return 0;
    if (this.isDraw) return DRAW_SCORE;
    if (this.winnerId === userId) return WIN_SCORE;
    if (this.finished) return LOSS_SCORE;
    return 0;
  }

  getState(userId) {
    const left = this._left.has(userId);
    const state = {
      phase: this.finished ? 'finished' : 'playing',
      rows: ROWS,
      cols: COLS,
      board: this.board.map(row => row.slice()),
      turn: this.finished ? null : this.turn,
      turnName: (this.player(this.turn) || {}).name || null,
      endsAt: this.finished ? null : this.turnEndsAt,
      moveCount: this.moveCount,
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      winningCells: this.winningCells ? this.winningCells.map(c => c.slice()) : null,
      winnerId: this.winnerId,
      isDraw: this.isDraw,
      autoMoves: this.autoMoves,
      players: this._playersView(),
      you: {
        userId,
        disc: this.discOf(userId),
        isTurn: !this.finished && this.turn === userId,
        connected: !left && this._connected.get(userId) !== false,
        left,
        outcome: this.finished ? this._outcomeOf(userId) : null
      }
    };
    if (this.finished) state.results = this.getResults();
    return state;
  }

  _outcomeOf(userId) {
    if (this._left.has(userId)) return 'dnf';
    if (this.isDraw) return 'draw';
    if (this.winnerId === userId) return 'win';
    return 'loss';
  }

  getResults() {
    const opts = {};
    if (this.isDraw) opts.draw = true;
    else if (this.winnerId) opts.winnerIds = [this.winnerId];
    const rows = rankResults(
      this.players.map(p => ({ ...p, left: this._left.has(p.userId) })),
      p => this._scoreOf(p.userId),
      opts
    );
    return rows.map(r => {
      let detail = '';
      if (this._left.has(r.userId)) detail = 'Abandonó la partida';
      else if (this.isDraw) detail = 'Empate';
      else if (this.winnerId === r.userId) detail = 'Cuatro en línea';
      else detail = 'Sin línea de cuatro';
      return { ...r, scoreLabel: 'pts', detail, disc: this.discOf(r.userId) };
    });
  }
}

module.exports = {
  id: 'connect4', title: 'CONECTA 4', minPlayers: 2, maxPlayers: 2,
  create(ctx, opts) { return new Connect4Game(ctx, opts); },
  Connect4Game, findWin, emptyBoard, ROWS, COLS, TURN_MS
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const { RoomManager } = require('../server/realtime/roomManager');
const { GameHub } = require('../server/games/hub');
const games = require('../server/games');
const { findWin, emptyBoard } = require('../server/games/connect4');
const { createPixelverseServer } = require('../server/app');

const silentLogger = { log() {}, warn() {}, error() {} };

function user(id, name) {
  return { id, name: name || id.toUpperCase(), avatar: 'robot', isGuest: true };
}

function makeWorld(gameIds) {
  const clock = {
    t: 1000000,
    advance(ms) { this.t += ms; return this.t; }
  };
  const alphabet = 'ABCDEFGH';
  let n = 0;
  const rm = new RoomManager({
    graceMs: 60000,
    roomTtlMs: 600000,
    cleanupIntervalMs: 0,
    codeFactory: () => {
      const a = alphabet[n % 8], b = alphabet[Math.floor(n / 8) % 8];
      n++;
      return 'AAAA' + a + b;
    },
    tokenFactory: () => 'tok_' + (++n) + '_' + Math.random().toString(36).slice(2),
    now: () => clock.t
  });
  const sent = [];
  const transport = {
    sent,
    sendToUser(code, userId, event, payload) { sent.push({ code, userId, event, payload }); },
    broadcast() {},
    sendToOthers() {}
  };
  const registry = {};
  const ids = gameIds || Object.keys(games);
  for (const id of ids) if (games[id]) registry[id] = games[id];
  const hub = new GameHub({ roomManager: rm, games: registry, now: () => clock.t, tickIntervalMs: 0, transport, logger: silentLogger });
  return { clock, rm, hub, sent };
}

function startRoom(w, gameId, userIds, opts = {}) {
  const created = w.rm.createRoom(user(userIds[0]), { gameId, maxPlayers: opts.maxPlayers });
  const code = created.snapshot.code;
  for (const id of userIds.slice(1)) w.rm.joinRoom(code, user(id));
  for (const id of userIds) w.rm.setReady(code, id, true);
  w.hub.startMatch(code, userIds[0]);
  return code;
}

function lastState(w, code, userId) {
  for (let i = w.sent.length - 1; i >= 0; i--) {
    const e = w.sent[i];
    if (e.code === code && e.userId === userId && e.event === 'game:state') return e.payload.state;
  }
  return null;
}

function allEnded(w, code, userId) {
  return w.sent.filter(e => e.code === code && e.userId === userId && e.event === 'game:ended');
}

function lastEnded(w, code, userId) {
  const list = allEnded(w, code, userId);
  return list.length ? list[list.length - 1].payload : null;
}

function matchIdOf(w, code) { return w.hub.getSession(code).matchId; }

function act(w, code, userId, type, payload) {
  return w.hub.action(code, userId, { matchId: matchIdOf(w, code), type, payload: payload || {} });
}

function expectGameError(fn, code) {
  assert.throws(fn, err => {
    assert.equal(err.name, 'GameError', 'expected GameError, got ' + err.name + ': ' + err.message);
    assert.equal(err.code, code);
    return true;
  });
}

function stopWords(letter, count = 7) {
  const pool = ['ATO', 'ORO', 'UNA', 'AZA', 'OSA', 'OLA', 'UNO', 'ECO', 'IDO', 'ESO'];
  return Array.from({ length: count }, (_, i) => letter + pool[i % pool.length]);
}

function skipStopRound(w, code, eng, hostId = 'u-a') {
  w.clock.t = eng.phaseEndsAt; w.hub.tick(); // writing/closing -> validation
  assert.equal(eng.phase, 'validation');
  assert.equal(eng.phaseEndsAt, null, 'validation has no forced timer');
  act(w, code, hostId, 'finish_validation', {});
  assert.equal(eng.phase, 'round_result');
  assert.equal(eng.phaseEndsAt, null, 'round_result has no forced timer');
  act(w, code, hostId, 'next_round', {});
}

/* ============================ STOP ============================ */

test('Stop: classic 7 categories, voting validation, no forced timers, host control and final results', () => {
  const w = makeWorld();
  const ids = ['u-a', 'u-b', 'u-c'];
  const code = startRoom(w, 'stop', ids);
  const eng = w.hub.getSession(code).engine;
  assert.equal(eng.phase, 'writing');
  assert.equal(eng.stopMode, 'classic');
  assert.equal(eng.round, 1);
  assert.equal(eng.totalRounds, 5);
  const letter = eng.letter;
  let st = lastState(w, code, 'u-a');
  assert.equal(st.phase, 'writing');
  assert.equal(st.letter, letter);
  assert.deepEqual(st.categories, ['NOMBRE', 'APELLIDO', 'CIUDAD', 'COSA', 'ANIMAL', 'FRUTA', 'COLOR']);
  assert.equal(st.endsAt, eng.startedAt + 60000);
  assert.equal(st.submissions, undefined, 'answers are hidden while writing');
  assert.equal(st.players.length, 3);

  const wordsA = stopWords(letter, 7);
  const wordsB = [wordsA[0], letter + 'EON', letter + 'IMA', letter + 'ECHE', letter + 'APIZ', letter + 'UVA', letter + 'AZUL'];
  const wordsC = [letter + 'UIS', '', '', '', '', '', ''];
  act(w, code, 'u-a', 'set_answers', { answers: wordsA });
  act(w, code, 'u-b', 'set_answers', { answers: wordsB });
  act(w, code, 'u-c', 'set_answers', { answers: wordsC });
  st = lastState(w, code, 'u-a');
  assert.equal(st.players.find(p => p.userId === 'u-b').submitted, true);
  assert.deepEqual(st.you.answers, wordsA);
  assert.equal(JSON.stringify(st).includes(wordsB[1]), false, 'rival answers never leak during writing');
  assert.equal(JSON.stringify(st).includes(wordsC[0]), false, 'rival answers never leak during writing');

  expectGameError(() => act(w, code, 'u-a', 'vote', { targetId: 'u-b', cat: 0, vote: 'invalid' }), 'wrong_phase');

  w.clock.advance(4000);
  act(w, code, 'u-a', 'basta', {});
  st = lastState(w, code, 'u-a');
  assert.equal(st.phase, 'closing');
  assert.equal(st.bastaBy, 'u-a');
  assert.equal(st.bastaName, 'U-A');
  assert.equal(st.endsAt, w.clock.t + 10000);
  expectGameError(() => act(w, code, 'u-b', 'basta', {}), 'basta_called');
  act(w, code, 'u-c', 'set_answers', { answers: wordsC });

  w.clock.t = st.endsAt;
  w.hub.tick();
  assert.equal(eng.phase, 'validation');
  assert.equal(eng.phaseEndsAt, null);

  // Ticking far in the future MUST NOT auto-advance validation
  w.clock.advance(3600000);
  w.hub.tick();
  assert.equal(eng.phase, 'validation');

  st = lastState(w, code, 'u-a');
  assert.equal(st.phase, 'validation');
  assert.equal(st.endsAt, null);
  assert.equal(st.reviewCategory, 0);
  assert.equal(st.submissions.length, 3);

  expectGameError(() => act(w, code, 'u-b', 'vote', { targetId: 'u-b', cat: 0, vote: 'invalid' }), 'invalid_flag');
  expectGameError(() => act(w, code, 'u-a', 'vote', { targetId: 'u-c', cat: 1, vote: 'invalid' }), 'empty_answer');
  expectGameError(() => act(w, code, 'u-a', 'vote', { targetId: 'u-b', cat: 9, vote: 'invalid' }), 'invalid_flag');
  expectGameError(() => act(w, code, 'u-b', 'next_category', {}), 'not_host');
  expectGameError(() => act(w, code, 'u-b', 'finish_validation', {}), 'not_host');

  // Majority vote rejects u-b's category 0 answer (2 invalid vs 0 valid)
  act(w, code, 'u-a', 'vote', { targetId: 'u-b', cat: 0, vote: 'invalid' });
  act(w, code, 'u-c', 'vote', { targetId: 'u-b', cat: 0, vote: 'invalid' });
  st = lastState(w, code, 'u-a');
  assert.equal(st.votes['u-b'][0].invalid, 2);
  assert.equal(st.votes['u-b'][0].rejected, true);

  // A tie (1 valid vs 1 invalid) stays approved
  act(w, code, 'u-a', 'vote', { targetId: 'u-b', cat: 1, vote: 'invalid' });
  act(w, code, 'u-c', 'vote', { targetId: 'u-b', cat: 1, vote: 'valid' });
  st = lastState(w, code, 'u-a');
  assert.equal(st.votes['u-b'][1].rejected, false);

  // Host steps categories explicitly
  act(w, code, 'u-a', 'next_category', {});
  assert.equal(eng.reviewCategory, 1);
  act(w, code, 'u-a', 'prev_category', {});
  assert.equal(eng.reviewCategory, 0);

  // Ready does NOT auto-close validation
  act(w, code, 'u-a', 'ready_validation', {});
  act(w, code, 'u-b', 'ready_validation', {});
  act(w, code, 'u-c', 'ready_validation', {});
  assert.equal(eng.phase, 'validation');

  // Host calculates round points
  act(w, code, 'u-a', 'finish_validation', {});
  assert.equal(eng.phase, 'round_result');
  assert.equal(eng.phaseEndsAt, null);

  assert.equal(eng.scores['u-a'], 720, '700 unique + 20 basta bonus');
  assert.equal(eng.scores['u-b'], 600, 'cat 0 rejected (0) + 6 valid');
  assert.equal(eng.scores['u-c'], 100, 'unique name');

  st = lastState(w, code, 'u-a');
  assert.deepEqual(st.bastaBonus, { userId: 'u-a', name: 'U-A', points: 20 });
  const rowB = st.lastRound.rows.find(r => r.userId === 'u-b');
  assert.equal(rowB.cells[0].valid, false);
  assert.equal(rowB.cells[0].reason, 'rejected');
  assert.equal(rowB.cells[0].points, 0);

  // Ticking far in the future MUST NOT auto-advance round_result
  w.clock.advance(3600000);
  w.hub.tick();
  assert.equal(eng.phase, 'round_result');
  expectGameError(() => act(w, code, 'u-b', 'next_round', {}), 'not_host');

  // Host starts round 2
  act(w, code, 'u-a', 'next_round', {});
  assert.equal(eng.phase, 'writing');
  assert.equal(eng.round, 2);

  // Rounds 2, 3 and 4 skipped by host
  for (let r = 2; r <= 4; r++) {
    assert.equal(eng.round, r);
    skipStopRound(w, code, eng, 'u-a');
  }
  assert.equal(eng.round, 5);
  assert.equal(eng.phase, 'writing');

  // Round 5: B calls basta, host finishes validation and match
  const l5 = eng.letter;
  const words5A = stopWords(l5, 7);
  const words5B = [l5 + 'ELE', l5 + 'EON', l5 + 'IMA', l5 + 'ECHE', l5 + 'APIZ', l5 + 'UVA', l5 + 'AZUL'];
  act(w, code, 'u-a', 'set_answers', { answers: words5A });
  act(w, code, 'u-b', 'set_answers', { answers: words5B });
  act(w, code, 'u-b', 'basta', {});
  w.clock.t = eng.phaseEndsAt;
  w.hub.tick();
  assert.equal(eng.phase, 'validation');
  act(w, code, 'u-a', 'finish_validation', {});
  assert.equal(eng.phase, 'round_result');
  assert.equal(eng.scores['u-a'], 1420);
  assert.equal(eng.scores['u-b'], 1320);
  assert.equal(eng.scores['u-c'], 100);

  const endedA = allEnded(w, code, 'u-a').length;
  act(w, code, 'u-a', 'next_round', {});
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'rounds_complete');
  assert.equal(w.hub.hasSession(code), false);
  assert.equal(allEnded(w, code, 'u-a').length, endedA + 1);
  const end = lastEnded(w, code, 'u-a');
  assert.equal(end.aborted, false);
  assert.equal(end.reason, 'rounds_complete');
  assert.equal(end.results[0].userId, 'u-a');
  assert.equal(end.results[0].score, 1420);
  assert.equal(end.results[0].outcome, 'win');
  assert.equal(end.results[1].score, 1320);
  assert.equal(end.results[1].outcome, 'loss');
  assert.equal(end.results[2].score, 100);
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.match, null);
  assert.equal(snap.matchCount, 1);
  assert.equal(snap.lastMatch.reason, 'rounds_complete');
  assert.equal(snap.lastMatch.results.length, 3);
  assert.deepEqual(snap.lastMatch.results.map(r => r.score), [1420, 1320, 100]);
});

test('Stop: disconnect is deferred, reconnect restores presence, leaving ends the match with DNF', () => {
  const w = makeWorld();
  const code = startRoom(w, 'stop', ['u-a', 'u-b']);
  w.rm.handleDisconnect(code, 'u-b');
  assert.equal(w.rm.getSnapshot(code).state, 'in_game', 'disconnect does not abort while hub session exists');
  let st = lastState(w, code, 'u-a');
  assert.equal(st.players.find(p => p.userId === 'u-b').connected, false);
  assert.equal(st.players.find(p => p.userId === 'u-a').connected, true);

  w.rm.joinRoom(code, user('u-b'));
  assert.equal(w.rm.getSnapshot(code).state, 'in_game');
  st = lastState(w, code, 'u-a');
  assert.equal(st.players.find(p => p.userId === 'u-b').connected, true);

  w.rm.leaveRoom(code, 'u-b');
  assert.equal(w.hub.hasSession(code), false);
  const end = lastEnded(w, code, 'u-a');
  assert.equal(end.reason, 'not_enough_players');
  const rA = end.results.find(r => r.userId === 'u-a');
  const rB = end.results.find(r => r.userId === 'u-b');
  assert.equal(rA.outcome, 'win');
  assert.equal(rB.outcome, 'dnf');
  assert.equal(w.rm.getSnapshot(code).state, 'lobby');
});

/* ============================ TRIVIA ============================ */

test('Trivia: hidden answers, speed + streak scoring, early reveal, timeout and final results', () => {
  const w = makeWorld();
  const code = startRoom(w, 'trivia', ['u-a', 'u-b']);
  const eng = w.hub.getSession(code).engine;
  assert.equal(eng.questions.length, 10);
  assert.equal(eng.totalQuestions, 10);
  assert.ok(new Set(eng.questions.map(q => q.cat)).size >= 6, 'category-balanced selection');
  const matchId = matchIdOf(w, code);

  let sA = lastState(w, code, 'u-a');
  assert.equal(sA.phase, 'question');
  assert.equal(sA.index, 0);
  assert.equal(sA.endsAt, eng.startedAt + 15000);
  assert.equal(sA.question.options.length, 4);
  assert.equal(sA.correctIndex, undefined);
  assert.equal(JSON.stringify(sA).includes('correctIndex'), false);
  assert.equal(JSON.stringify(sA).includes('correctText'), false);

  expectGameError(() => w.hub.action(code, 'u-a', { matchId, type: 'answer', payload: { qIndex: 1, option: 0 } }), 'stale_question');
  expectGameError(() => w.hub.action(code, 'u-a', { matchId, type: 'answer', payload: { qIndex: 0, option: 9 } }), 'invalid_option');

  const c0 = eng.questions[0].correctIndex;
  const wrong0 = (c0 + 1) % 4;
  w.clock.advance(2500);
  w.hub.action(code, 'u-a', { matchId, type: 'answer', payload: { qIndex: 0, option: c0 } });
  expectGameError(() => w.hub.action(code, 'u-a', { matchId, type: 'answer', payload: { qIndex: 0, option: c0 } }), 'already_answered');
  assert.equal(eng.phase, 'question', 'still waiting for the other player');
  sA = lastState(w, code, 'u-a');
  assert.equal(sA.you.answered, true);
  assert.equal(sA.you.selected, c0);
  assert.equal(sA.you.score, 0, 'score is only granted on reveal');

  w.clock.advance(500);
  w.hub.action(code, 'u-b', { matchId, type: 'answer', payload: { qIndex: 0, option: wrong0 } });
  assert.equal(eng.phase, 'reveal', 'all connected players answered → instant reveal');
  sA = lastState(w, code, 'u-a');
  assert.equal(sA.phase, 'reveal');
  assert.equal(sA.correctIndex, c0);
  assert.equal(sA.correctText, eng.questions[0].correctText);
  assert.equal(sA.endsAt, w.clock.t + 5000);
  assert.deepEqual(sA.distribution, eng.questions[0].options.map((_, i) => (i === c0 || i === wrong0 ? 1 : 0)));
  assert.equal(sA.you.lastGain, 917, '500 + round((12500/15000)*500)');
  assert.equal(sA.you.streak, 1);
  assert.equal(sA.players.find(p => p.userId === 'u-b').lastCorrect, false);
  assert.equal(sA.players.find(p => p.userId === 'u-b').score, 0);

  /* Question 2: streak ×1.1 for A (faster), first correct for B (slow). */
  w.clock.t = sA.endsAt;
  w.hub.tick();
  assert.equal(eng.phase, 'question');
  assert.equal(eng.index, 1);
  const c1 = eng.questions[1].correctIndex;
  w.clock.advance(1000);
  act(w, code, 'u-a', 'answer', { qIndex: 1, option: c1 });
  w.clock.advance(13000);
  act(w, code, 'u-b', 'answer', { qIndex: 1, option: c1 });
  assert.equal(eng.phase, 'reveal');
  sA = lastState(w, code, 'u-a');
  assert.equal(sA.you.lastGain, 1064, 'round((500 + round(14000/15000*500)) * 1.1)');
  assert.equal(sA.you.streak, 2);
  assert.equal(sA.you.score, 1981);
  const sB = lastState(w, code, 'u-b');
  assert.equal(sB.you.lastGain, 533, '500 + round(1000/15000*500)');
  assert.equal(sB.you.streak, 1);
  assert.equal(sB.you.score, 533);

  /* Questions 3..10: A always correct instantly, B always wrong. */
  w.clock.t = sA.endsAt;
  w.hub.tick();
  for (let q = 2; q < 10; q++) {
    assert.equal(eng.phase, 'question');
    assert.equal(eng.index, q);
    const c = eng.questions[q].correctIndex;
    act(w, code, 'u-a', 'answer', { qIndex: q, option: c });
    act(w, code, 'u-b', 'answer', { qIndex: q, option: (c + 1) % 4 });
    assert.equal(eng.phase, 'reveal');
    const s = lastState(w, code, 'u-a');
    if (q === 2) assert.equal(s.you.lastGain, 1250, 'streak 3 → ×1.25');
    if (q === 3) assert.equal(s.you.lastGain, 1250, 'streak 4 → ×1.25');
    if (q === 4) assert.equal(s.you.lastGain, 1500, 'streak 5 → ×1.5');
    if (q === 5) assert.equal(s.you.lastGain, 1500, 'streak 6 → ×1.5');
    w.clock.t = s.endsAt;
    w.hub.tick();
  }
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'questions_complete');
  const end = lastEnded(w, code, 'u-a');
  assert.equal(end.aborted, false);
  assert.equal(end.results[0].userId, 'u-a');
  assert.equal(end.results[0].score, 13481);
  assert.equal(end.results[0].outcome, 'win');
  assert.equal(end.results[0].correct, 10);
  assert.equal(end.results[1].score, 533);
  assert.equal(end.results[1].outcome, 'loss');
  assert.equal(end.results[1].correct, 1);
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'questions_complete');
  assert.equal(snap.lastMatch.results[0].score, 13481);
  assert.ok(allEnded(w, code, 'u-b').length === 1);
});

test('Trivia: question timeout reveals unanswered players with zero gain and resets streak', () => {
  const w = makeWorld();
  const code = startRoom(w, 'trivia', ['u-a', 'u-b']);
  const eng = w.hub.getSession(code).engine;
  const c0 = eng.questions[0].correctIndex;
  act(w, code, 'u-a', 'answer', { qIndex: 0, option: c0 });
  assert.equal(eng.phase, 'question');
  w.clock.t = eng.phaseEndsAt;
  w.hub.tick();
  assert.equal(eng.phase, 'reveal');
  assert.equal(eng.scores['u-a'], 1000);
  let sB = lastState(w, code, 'u-b');
  assert.equal(sB.you.lastCorrect, false);
  assert.equal(sB.you.lastGain, 0);

  w.clock.t = sB.endsAt;
  w.hub.tick();
  assert.equal(eng.phase, 'question');
  assert.equal(eng.index, 1);
  sB = lastState(w, code, 'u-b');
  assert.equal(sB.you.streak, 0);
  /* Nobody answers question 2: both lose their streak, no points. */
  w.clock.t = eng.phaseEndsAt;
  w.hub.tick();
  assert.equal(eng.phase, 'reveal');
  const sA = lastState(w, code, 'u-a');
  assert.equal(sA.you.lastGain, 0);
  assert.equal(sA.you.lastCorrect, false);
  assert.equal(sA.you.streak, 0);
  assert.equal(eng.scores['u-a'], 1000);
  assert.equal(eng.answers.size, 0);
});

/* ============================ CONNECTA 4 ============================ */

test('Connect4: turn validation, gravity, horizontal win, winning cells and results', () => {
  const w = makeWorld();
  const code = startRoom(w, 'connect4', ['u-a', 'u-b']);
  const eng = w.hub.getSession(code).engine;
  let matchId = matchIdOf(w, code);
  const starter = eng.turn;
  const other = starter === 'u-a' ? 'u-b' : 'u-a';
  const sd = eng.discOf(starter);
  const od = eng.discOf(other);
  assert.deepEqual([sd, od].sort(), [1, 2]);

  let st = lastState(w, code, starter);
  assert.equal(st.board.length, 6);
  assert.equal(st.board[0].length, 7);
  assert.ok(st.board.flat().every(v => v === 0));
  assert.equal(st.turn, starter);
  assert.equal(st.you.disc, sd);
  assert.equal(st.you.isTurn, true);
  assert.equal(lastState(w, code, other).you.disc, od);
  assert.equal(st.endsAt, eng.startedAt + 25000);
  assert.equal(st.phase, 'playing');

  expectGameError(() => w.hub.action(code, other, { matchId, type: 'drop', payload: { col: 3 } }), 'not_your_turn');
  expectGameError(() => w.hub.action(code, starter, { matchId, type: 'drop', payload: { col: 7 } }), 'invalid_column');
  expectGameError(() => w.hub.action(code, starter, { matchId, type: 'drop', payload: { col: -1 } }), 'invalid_column');
  expectGameError(() => w.hub.action(code, starter, { matchId, type: 'drop', payload: { col: 'x' } }), 'invalid_column');

  /* Illegal moves must not advance the turn. */
  assert.equal(eng.moveCount, 0);
  assert.equal(eng.turn, starter);

  w.clock.advance(2000);
  w.hub.action(code, starter, { matchId, type: 'drop', payload: { col: 0 } });
  st = lastState(w, code, starter);
  assert.equal(st.board[5][0], sd);
  assert.equal(st.turn, other);
  assert.deepEqual(st.lastMove, { userId: starter, col: 0, row: 5, disc: sd });
  assert.equal(st.endsAt, w.clock.t + 25000);
  assert.equal(st.you.isTurn, false);

  /* Gravity: the second disc in the same column lands directly on top. */
  w.hub.action(code, other, { matchId, type: 'drop', payload: { col: 0 } });
  st = lastState(w, code, starter);
  assert.equal(st.board[5][0], sd);
  assert.equal(st.board[4][0], od);
  assert.equal(st.turn, starter);

  for (const col of [1, 2]) {
    w.hub.action(code, starter, { matchId, type: 'drop', payload: { col } });
    w.hub.action(code, other, { matchId, type: 'drop', payload: { col } });
  }
  st = lastState(w, code, starter);
  assert.equal(st.phase, 'playing');
  assert.equal(st.winningCells, null);
  assert.equal(st.moveCount, 6);

  /* Starter drops the 4th consecutive disc on the bottom row. */
  w.hub.action(code, starter, { matchId, type: 'drop', payload: { col: 3 } });
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'connect4_win');
  assert.equal(eng.winnerId, starter);
  const end = lastEnded(w, code, other);
  assert.equal(end.aborted, false);
  assert.deepEqual(end.state.winningCells, [[5, 0], [5, 1], [5, 2], [5, 3]]);
  const rWin = end.results.find(r => r.userId === starter);
  const rLose = end.results.find(r => r.userId === other);
  assert.equal(rWin.score, 1000);
  assert.equal(rWin.outcome, 'win');
  assert.equal(rLose.score, 100);
  assert.equal(rLose.outcome, 'loss');
  assert.equal(allEnded(w, code, starter).length, 1);
  assert.equal(allEnded(w, code, other).length, 1);
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'connect4_win');
  assert.deepEqual(snap.lastMatch.results.map(r => r.score).sort((a, b) => b - a), [1000, 100]);
  assert.equal(w.hub.hasSession(code), false);
});

test('Connect4: column full, diagonal detection helpers and draw scoring', () => {
  const w = makeWorld();
  const code = startRoom(w, 'connect4', ['u-a', 'u-b']);
  const eng = w.hub.getSession(code).engine;
  let matchId = matchIdOf(w, code);
  const starter = eng.turn;
  const other = starter === 'u-a' ? 'u-b' : 'u-a';
  const sd = eng.discOf(starter);
  const od = eng.discOf(other);
  for (let i = 0; i < 6; i++) {
    const actor = eng.turn;
    w.hub.action(code, actor, { matchId, type: 'drop', payload: { col: 6 } });
  }
  assert.equal(eng.phase, 'playing');
  assert.equal(eng.winningCells, null);
  for (let r = 5; r >= 0; r--) assert.equal(eng.board[r][6], (5 - r) % 2 === 0 ? sd : od);
  const next = eng.turn;
  expectGameError(() => w.hub.action(code, next, { matchId, type: 'drop', payload: { col: 6 } }), 'column_full');
  assert.equal(eng.moveCount, 6);

  /* Win detection helpers: vertical, diagonal and anti-diagonal. */
  const bDiag = emptyBoard();
  for (const [r, c] of [[2, 0], [3, 1], [4, 2], [5, 3]]) bDiag[r][c] = 1;
  assert.deepEqual(findWin(bDiag, 5, 3, 1), [[2, 0], [3, 1], [4, 2], [5, 3]]);
  const bAnti = emptyBoard();
  for (const [r, c] of [[2, 3], [3, 2], [4, 1], [5, 0]]) bAnti[r][c] = 2;
  assert.deepEqual(findWin(bAnti, 5, 0, 2), [[2, 3], [3, 2], [4, 1], [5, 0]]);
  const bVert = emptyBoard();
  for (const r of [2, 3, 4, 5]) bVert[r][4] = 1;
  assert.deepEqual(findWin(bVert, 5, 4, 1), [[2, 4], [3, 4], [4, 4], [5, 4]]);
  assert.equal(findWin(emptyBoard(), 5, 0, 1), null);

  /* Full board without any four-in-a-row → draw, 500 each. */
  const w2 = makeWorld();
  const code2 = startRoom(w2, 'connect4', ['u-a', 'u-b']);
  const eng2 = w2.hub.getSession(code2).engine;
  const matchId2 = matchIdOf(w2, code2);
  const pattern = [
    [0, 1, 2, 2, 1, 1, 2],
    [2, 2, 1, 1, 2, 2, 1],
    [1, 1, 2, 2, 1, 1, 2],
    [2, 2, 1, 1, 2, 2, 1],
    [1, 1, 2, 2, 1, 1, 2],
    [2, 2, 1, 1, 2, 2, 1]
  ];
  assert.deepEqual(pattern[0], [0, 1, 2, 2, 1, 1, 2]);
  assert.equal(eng2.discOf('u-a'), 1);
  eng2.board = pattern.map(r => r.slice());
  eng2.turn = 'u-a';
  eng2.turnEndsAt = w2.clock.t + 25000;
  eng2.moveCount = 41;
  w2.hub.action(code2, 'u-a', { matchId: matchId2, type: 'drop', payload: { col: 0 } });
  assert.equal(eng2.finished, true);
  assert.equal(eng2.endReason, 'board_full');
  assert.equal(eng2.isDraw, true);
  assert.equal(eng2.winnerId, null);
  const end = lastEnded(w2, code2, 'u-b');
  assert.equal(end.reason, 'board_full');
  assert.deepEqual(end.results.map(r => r.score), [500, 500]);
  assert.deepEqual(end.results.map(r => r.outcome), ['draw', 'draw']);
  assert.equal(end.state.isDraw, true);
  assert.equal(findWin(eng2.board, 0, 0, 1), null);
});

test('Connect4: turn timeout auto-drops deterministically and leaving forfeits', () => {
  /* Deterministic auto-drop for the same seed (direct engine instances). */
  function direct(seed) {
    let t = 1000;
    const ctx = {
      roomCode: 'AAAAAA', matchId: 'm1', gameId: 'connect4', seed, now: () => t,
      players: [
        { userId: 'u-a', name: 'A', avatar: 'robot' },
        { userId: 'u-b', name: 'B', avatar: 'robot' }
      ]
    };
    return { g: games.connect4.create(ctx, {}), setT(v) { t = v; } };
  }
  const d1 = direct(424242), d2 = direct(424242);
  d1.g.tick(d1.g.turnEndsAt);
  d2.g.tick(d2.g.turnEndsAt);
  assert.deepEqual(d1.g.lastMove, d2.g.lastMove);
  assert.equal(d1.g.moveCount, 1);
  assert.equal(d1.g.autoMoves, 1);
  assert.notEqual(d1.g.turn, d1.g.lastMove.userId);

  const w = makeWorld();
  const code = startRoom(w, 'connect4', ['u-a', 'u-b']);
  const eng = w.hub.getSession(code).engine;
  const starter = eng.turn;
  const other = starter === 'u-a' ? 'u-b' : 'u-a';
  w.clock.t = eng.turnEndsAt;
  w.hub.tick();
  assert.equal(eng.autoMoves, 1);
  assert.equal(eng.moveCount, 1);
  assert.equal(eng.turn, other);
  assert.equal(eng.turnEndsAt, w.clock.t + 25000);
  const st = lastState(w, code, other);
  assert.equal(st.moveCount, 1);
  assert.equal(st.lastMove.userId, starter);
  assert.equal(st.board[5][st.lastMove.col], eng.discOf(starter));
  assert.equal(st.you.isTurn, true);

  /* Leaving after grace → opponent wins by forfeit, leaver gets DNF (0 pts). */
  w.rm.leaveRoom(code, starter);
  assert.equal(w.hub.hasSession(code), false);
  const end = lastEnded(w, code, other);
  assert.equal(end.reason, 'opponent_left');
  const rw = end.results.find(r => r.userId === other);
  const rl = end.results.find(r => r.userId === starter);
  assert.equal(rw.score, 1000);
  assert.equal(rw.outcome, 'win');
  assert.equal(rl.score, 0);
  assert.equal(rl.outcome, 'dnf');
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'opponent_left');
});

/* ============================ ROOM MANAGER / HUB META ============================ */

test('RoomManager: per-game min/max metadata, too_many_players and unsupported hub games', () => {
  const w = makeWorld();
  const r1 = w.rm.createRoom(user('u-a'), { gameId: 'connect4', maxPlayers: 6 });
  assert.equal(r1.snapshot.maxPlayers, 2, 'capacity clamped to engine max');
  assert.equal(r1.snapshot.minPlayers, 2);
  assert.equal(r1.snapshot.gameTitle, 'CONECTA 4');
  assert.deepEqual(r1.snapshot.gameMeta, { minPlayers: 2, maxPlayers: 2 });
  assert.throws(() => w.rm.createRoom(user('u-a'), { gameId: 'connect4', maxPlayers: 1 }), err => err.code === 'invalid_max_players');

  const code = r1.snapshot.code;
  w.rm.joinRoom(code, user('u-b'));
  assert.throws(() => w.rm.joinRoom(code, user('u-c')), err => err.code === 'room_full');

  const r2 = w.rm.createRoom(user('u-a'), { gameId: 'stop', maxPlayers: 8 });
  assert.equal(r2.snapshot.maxPlayers, 8);
  assert.throws(() => w.rm.createRoom(user('u-a'), { gameId: 'stop', maxPlayers: 13 }), err => err.code === 'invalid_max_players');
  const code2 = r2.snapshot.code;
  w.rm.joinRoom(code2, user('u-b'));
  w.rm.joinRoom(code2, user('u-c'));
  assert.throws(() => w.rm.selectGame(code2, 'u-a', 'connect4'), err => err.code === 'too_many_players');
  w.rm.leaveRoom(code2, 'u-c');
  const sel = w.rm.selectGame(code2, 'u-a', 'connect4');
  assert.equal(sel.gameId, 'connect4');
  assert.equal(sel.maxPlayers, 2);
  assert.equal(sel.minPlayers, 2);
  assert.equal(sel.gameTitle, 'CONECTA 4');

  /* Hub refuses games without online engine and leaves the room in lobby. */
  const legacy = w.rm.createRoom(user('u-a'), { gameId: 'memory', maxPlayers: 4 });
  const code3 = legacy.snapshot.code;
  w.rm.joinRoom(code3, user('u-b'));
  w.rm.setReady(code3, 'u-a', true);
  w.rm.setReady(code3, 'u-b', true);
  assert.throws(() => w.hub.startMatch(code3, 'u-a'), err => err.name === 'GameError' && err.code === 'unsupported_game');
  const snap = w.rm.getSnapshot(code3);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.match, null);
  /* Legacy RoomManager.startMatch still works for integration tests of the old games. */
  assert.equal(w.rm.startMatch(code3, 'u-a').state, 'in_game');
});

/* ============================ SOCKET.IO INTEGRATION ============================ */

test('Socket integration: full Connect4 match to game:ended, rematch, action errors and host cancel', async () => {
  const server = await createPixelverseServer({
    databaseUrl: '',
    supabaseUrl: '',
    allowLegacyCookieAuth: true,
    pgliteDir: 'memory://',
    port: 0,
    host: '127.0.0.1',
    cookieSecure: false,
    clientOrigins: '',
    roomGraceMs: 160,
    roomTtlMs: 60000,
    cleanupIntervalMs: 0,
    gameTickMs: 50,
    logger: silentLogger
  });
  const { port } = await server.listen(0);
  const base = 'http://127.0.0.1:' + port;
  const sockets = [];
  async function api(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* ignore */ }
    const sc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return { status: res.status, json, cookie: sc.length ? sc[0].split(';')[0] : null };
  }
  async function guest(prefix) {
    const name = (prefix + Math.random().toString(36).slice(2, 6)).toUpperCase().slice(0, 16);
    const r = await api('POST', '/api/auth/guest', { name });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    return { name, cookie: r.cookie, user: r.json.user };
  }
  function connect(cookie) {
    return new Promise((resolve, reject) => {
      const socket = ioClient(base, { transports: ['websocket'], forceNew: true, reconnection: false, timeout: 3000, extraHeaders: { Cookie: cookie } });
      const timer = setTimeout(() => { socket.close(); reject(new Error('connect timeout')); }, 4000);
      socket.once('connect', () => { clearTimeout(timer); sockets.push(socket); resolve(socket); });
      socket.once('connect_error', err => { clearTimeout(timer); socket.close(); reject(err); });
    });
  }
  function emitAck(socket, event, payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ack timeout for ' + event)), 3000);
      const done = res => { clearTimeout(timer); resolve(res); };
      if (payload === undefined) socket.emit(event, done);
      else socket.emit(event, payload, done);
    });
  }
  function waitForEvent(socket, event, predicate = () => true, timeout = 3000, label = event) {
    return new Promise((resolve, reject) => {
      const on = data => {
        let ok = false;
        try { ok = !!predicate(data); } catch (e) { ok = false; }
        if (ok) { clearTimeout(timer); socket.off(event, on); resolve(data); }
      };
      const timer = setTimeout(() => { socket.off(event, on); reject(new Error('timeout waiting for ' + label)); }, timeout);
      socket.on(event, on);
    });
  }

  try {
    const a = await guest('C4A');
    const b = await guest('C4B');
    const c = await guest('C4C');
    const [sa, sb, sc] = await Promise.all([connect(a.cookie), connect(b.cookie), connect(c.cookie)]);

    /* Room capacity is clamped to the engine limit (max 2). */
    const created = await emitAck(sa, 'room:create', { isPublic: false, gameId: 'connect4', maxPlayers: 4 });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(created.room.maxPlayers, 2);
    assert.equal(created.room.minPlayers, 2);
    assert.equal(created.room.gameTitle, 'CONECTA 4');
    const code = created.room.code;
    const joined = await emitAck(sb, 'room:join', { code });
    assert.equal(joined.ok, true);
    const full = await emitAck(sc, 'room:join', { code });
    assert.equal(full.ok, false);
    assert.equal(full.error, 'room_full');

    assert.equal((await emitAck(sa, 'room:ready', { ready: true })).ok, true);
    assert.equal((await emitAck(sb, 'room:ready', { ready: true })).ok, true);

    const firstStateA = waitForEvent(sa, 'game:state', s => s.gameId === 'connect4');
    const firstStateB = waitForEvent(sb, 'game:state', s => s.gameId === 'connect4');
    const lobbyInGame = waitForEvent(sa, 'room:state', s => s.state === 'in_game');
    const started = await emitAck(sa, 'room:start', {});
    assert.equal(started.ok, true, JSON.stringify(started));
    await lobbyInGame;
    const ga = await firstStateA;
    const gb = await firstStateB;
    const matchId = ga.matchId;
    assert.equal(ga.matchId, gb.matchId);
    assert.equal(ga.state.board.length, 6);
    assert.equal(ga.state.turn, gb.state.turn);
    assert.notEqual(ga.you, gb.you);
    assert.deepEqual([ga.state.you.disc, gb.state.you.disc].sort(), [1, 2]);

    const starter = ga.state.turn;
    const sStarter = starter === a.user.id ? sa : sb;
    const sOther = starter === a.user.id ? sb : sa;
    const starterId = starter;
    const otherId = starter === a.user.id ? b.user.id : a.user.id;

    /* Wrong-turn error includes the fresh authoritative state for recovery. */
    const bad = await emitAck(sOther, 'game:action', { matchId, type: 'drop', payload: { col: 0 } });
    assert.equal(bad.ok, false);
    assert.equal(bad.error, 'not_your_turn');
    assert.equal(bad.matchId, matchId);
    assert.equal(bad.state.phase, 'playing');
    assert.equal(bad.state.turn, starterId);

    const drop = async (socket, col) => {
      const r = await emitAck(socket, 'game:action', { matchId, type: 'drop', payload: { col } });
      assert.equal(r.ok, true, 'drop col ' + col + ': ' + JSON.stringify(r));
    };
    for (const col of [0, 1, 2]) {
      await drop(sStarter, col);
      await drop(sOther, col);
    }
    const endA = waitForEvent(sa, 'game:ended', e => e.matchId === matchId);
    const endB = waitForEvent(sb, 'game:ended', e => e.matchId === matchId);
    const lobbyAfter = waitForEvent(sa, 'room:state', s => s.state === 'lobby' && s.matchCount === 1 && !!s.lastMatch);
    await drop(sStarter, 3);
    const [ea, eb, lobby] = await Promise.all([endA, endB, lobbyAfter]);
    assert.equal(ea.aborted, false);
    assert.equal(ea.reason, 'connect4_win');
    assert.deepEqual(ea.state.winningCells, [[5, 0], [5, 1], [5, 2], [5, 3]]);
    assert.equal(ea.results.find(r => r.userId === starterId).score, 1000);
    assert.equal(ea.results.find(r => r.userId === starterId).outcome, 'win');
    assert.equal(eb.results.find(r => r.userId === otherId).score, 100);
    assert.equal(eb.results.find(r => r.userId === otherId).outcome, 'loss');
    assert.equal(lobby.lastMatch.gameId, 'connect4');
    assert.equal(lobby.lastMatch.results.length, 2);
    assert.equal(lobby.lastMatch.results[0].score, 1000);
    assert.equal(lobby.players.every(p => p.ready === false), true);
    assert.equal(server.gameHub.hasSession(code), false);

    /* Action after the match ends is rejected cleanly. */
    const late = await emitAck(sStarter, 'game:action', { matchId, type: 'drop', payload: { col: 0 } });
    assert.equal(late.ok, false);
    assert.equal(late.error, 'no_active_game');

    /* Rematch: same room, fresh match id and empty board. */
    assert.equal((await emitAck(sa, 'room:ready', { ready: true })).ok, true);
    assert.equal((await emitAck(sb, 'room:ready', { ready: true })).ok, true);
    const secondStateA = waitForEvent(sa, 'game:state', s => s.matchId !== matchId);
    const rematch = await emitAck(sa, 'room:start', {});
    assert.equal(rematch.ok, true, JSON.stringify(rematch));
    const g2 = await secondStateA;
    assert.notEqual(g2.matchId, matchId);
    assert.equal(g2.state.moveCount, 0);
    assert.ok(g2.state.board.flat().every(v => v === 0));

    /* Host cancels the rematch → game:ended aborted + lobby with aborted lastMatch. */
    const abortedB = waitForEvent(sb, 'game:ended', e => e.matchId === g2.matchId);
    const cancel = await emitAck(sa, 'room:end', {});
    assert.equal(cancel.ok, true, JSON.stringify(cancel));
    const ab = await abortedB;
    assert.equal(ab.aborted, true);
    assert.equal(ab.reason, 'host_ended');
    assert.deepEqual(ab.results, []);
    assert.equal(cancel.room.state, 'lobby');
    assert.equal(cancel.room.lastMatch.id, g2.matchId);
    assert.equal(cancel.room.lastMatch.status, 'aborted');
    assert.equal(server.gameHub.hasSession(code), false);
  } finally {
    for (const s of sockets) { try { s.close(); } catch (e) { /* ignore */ } }
    await server.close();
  }
});

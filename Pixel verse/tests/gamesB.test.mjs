import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { io as ioClient } from 'socket.io-client';

const require = createRequire(import.meta.url);
const { RoomManager } = require('../server/realtime/roomManager');
const { GameHub } = require('../server/games/hub');
const games = require('../server/games');
const { LineCanvas, normalizeLine, MAX_LINES, MAX_LINE_BATCH } = require('../server/games/util');
const drawguess = require('../server/games/drawguess');
const telephone = require('../server/games/telephone');
const impostor = require('../server/games/impostor');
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

/* ============================ LINE CANVAS HELPERS ============================ */

test('LineCanvas: strict segment validation, batched strokes, append, undo, clear and cap', () => {
  assert.deepEqual(normalizeLine([100.4, 0, 200.6, 1000, 3, 5]), [100, 0, 201, 1000, 3, 5]);
  assert.deepEqual(normalizeLine([-20, 1200, 0, 0, 0, 24]), [0, 1000, 0, 0, 0, 24]);
  assert.equal(normalizeLine([0, 0, 1, 1, 8, 2]), null, 'color out of range');
  assert.equal(normalizeLine([0, 0, 1, 1, 1, 0]), null, 'width too small');
  assert.equal(normalizeLine([0, 0, 1, 1, 1, 25]), null, 'width too large');
  assert.equal(normalizeLine([0, 0, 1, 1, 1]), null, 'wrong length');
  assert.equal(normalizeLine([0, 0, 'x', 1, 1, 2]), null, 'non numeric');
  assert.equal(normalizeLine('nope'), null);

  const c = new LineCanvas();
  const l1 = [0, 0, 10, 10, 1, 2];
  const l2 = [10, 10, 20, 20, 1, 2];
  const l3 = [50, 50, 60, 60, 2, 3];
  c.draw([l1], false);
  c.draw([l2], true); // same stroke
  c.draw([l3], false); // new stroke
  assert.equal(c.count, 3);
  assert.equal(c.strokes.length, 2);
  assert.deepEqual(c.flat(), [l1, l2, l3]);
  assert.throws(() => c.draw([], false), err => err.code === 'invalid_lines');
  assert.throws(() => c.draw([[0, 0, 1, 1, 9, 2]], false), err => err.code === 'invalid_lines');
  assert.throws(() => c.draw(new Array(MAX_LINE_BATCH + 1).fill(l1), false), err => err.code === 'invalid_lines');
  /* Returning copies: mutating the input or flat output does not alter the canvas. */
  l3[0] = 999;
  const flat = c.flat();
  flat[0][0] = 777;
  assert.equal(c.flat()[0][0], 0);
  assert.equal(c.flat()[2][0], 50);
  /* Append without an existing stroke starts a new one. */
  const c2 = new LineCanvas();
  c2.draw([l1], true);
  assert.equal(c2.strokes.length, 1);
  assert.equal(c2.undo(), 1, 'append without a previous stroke creates a one-segment stroke');
  assert.equal(c2.count, 0);
  /* Undo removes the whole last stroke (including appended segments). */
  assert.equal(c.undo(), 1);
  assert.equal(c.count, 2);
  assert.deepEqual(c.flat(), [l1, l2]);
  assert.equal(c.undo(), 2, 'appended stroke removed as one unit');
  assert.equal(c.count, 0);
  assert.equal(c.undo(), 0, 'empty undo is a no-op');
  /* Cap of 320 lines across strokes. */
  const c3 = new LineCanvas();
  for (let i = 0; i < Math.floor(MAX_LINES / MAX_LINE_BATCH); i++) c3.draw(new Array(MAX_LINE_BATCH).fill(l1), false);
  assert.equal(c3.count, MAX_LINES);
  assert.throws(() => c3.draw([l1], false), err => err.code === 'drawing_full');
  c3.clear();
  assert.equal(c3.count, 0);
  assert.deepEqual(c3.flat(), []);
});

/* ============================ DIBUJA Y ADIVINA ============================ */

test('DrawGuess: secret choices/word, drawing validation, guessing, scoring, early end, reveal and results', () => {
  const w = makeWorld();
  const ids = ['u-a', 'u-b', 'u-c'];
  const code = startRoom(w, 'drawguess', ids);
  const eng = w.hub.getSession(code).engine;
  assert.equal(eng.phase, 'choosing');
  assert.equal(eng.round, 1);
  assert.equal(eng.totalRounds, 3);
  assert.equal(eng.choices.length, 3);
  const drawer = eng.drawerId;
  const guessers = ids.filter(id => id !== drawer);

  let stD = lastState(w, code, drawer);
  assert.equal(stD.phase, 'choosing');
  assert.equal(stD.you.isDrawer, true);
  assert.equal(stD.you.choices.length, 3);
  assert.equal(stD.players.find(p => p.userId === drawer).isTurn, true);
  const choiceWords = eng.choices.map(c => c.word);
  for (const g of guessers) {
    const stG = lastState(w, code, g);
    assert.equal(stG.you.isDrawer, false);
    assert.equal(stG.you.choices, undefined, 'choices are private to the drawer');
    assert.equal(stG.word, undefined);
    for (const word of choiceWords) assert.equal(JSON.stringify(stG).includes(word), false, 'word leaked: ' + word);
  }

  expectGameError(() => act(w, code, guessers[0], 'choose_word', { index: 0 }), 'not_drawer');
  expectGameError(() => act(w, code, drawer, 'choose_word', { index: 3 }), 'invalid_choice');
  expectGameError(() => act(w, code, drawer, 'choose_word', { index: -1 }), 'invalid_choice');
  expectGameError(() => act(w, code, drawer, 'choose_word', { index: 'x' }), 'invalid_choice');
  expectGameError(() => act(w, code, drawer, 'guess', { text: 'GATO' }), 'wrong_phase');
  expectGameError(() => act(w, code, drawer, 'draw', { lines: [[0, 0, 1, 1, 1, 1]] }), 'wrong_phase');

  act(w, code, drawer, 'choose_word', { index: 1 });
  const chosen = eng.choices[1];
  assert.equal(eng.phase, 'drawing');
  assert.equal(eng.word, chosen.word);
  assert.equal(eng.category, chosen.cat);
  stD = lastState(w, code, drawer);
  assert.equal(stD.word, chosen.word);
  assert.equal(stD.category, chosen.cat);
  assert.equal(stD.endsAt, eng.startedAt + 60000);
  for (const g of guessers) {
    const stG = lastState(w, code, g);
    assert.equal(stG.phase, 'drawing');
    assert.equal(stG.word, undefined);
    assert.equal(stG.category, undefined);
    assert.equal(JSON.stringify(stG).includes(chosen.word), false, 'chosen word leaked to guesser');
  }
  expectGameError(() => act(w, code, drawer, 'guess', { text: 'GATO' }), 'drawer_cannot_guess');

  /* Drawing: only the drawer, strict validation, undo/clear. */
  expectGameError(() => act(w, code, guessers[0], 'draw', { lines: [[0, 0, 10, 10, 1, 2]] }), 'not_drawer');
  expectGameError(() => act(w, code, drawer, 'draw', { lines: [[0, 0, 10, 10, 99, 2]] }), 'invalid_lines');
  expectGameError(() => act(w, code, drawer, 'draw', { lines: 'x' }), 'invalid_lines');
  expectGameError(() => act(w, code, guessers[0], 'undo', {}), 'not_drawer');
  expectGameError(() => act(w, code, guessers[0], 'clear', {}), 'not_drawer');

  const stroke = [[100, 100, 200, 200, 1, 4]];
  act(w, code, drawer, 'draw', { lines: stroke, append: false });
  stD = lastState(w, code, drawer);
  assert.deepEqual(stD.lines, stroke);
  assert.equal(lastState(w, code, guessers[0]).lines.length, 1, 'guessers see the live drawing');
  act(w, code, drawer, 'undo', {});
  assert.equal(lastState(w, code, drawer).lines.length, 0);
  act(w, code, drawer, 'draw', { lines: stroke });
  act(w, code, drawer, 'clear', {});
  assert.equal(lastState(w, code, drawer).lines.length, 0);
  act(w, code, drawer, 'draw', { lines: stroke });
  assert.equal(lastState(w, code, drawer).lines.length, 1);

  /* Guesses: private feedback, validation, correct hit scoring. */
  const g1 = guessers[0];
  const g2 = guessers[1];
  expectGameError(() => act(w, code, g1, 'guess', { text: '   ' }), 'invalid_guess');
  expectGameError(() => act(w, code, g1, 'guess', { text: '!!!' }), 'invalid_guess');
  act(w, code, g1, 'guess', { text: 'ZZZ' });
  let stG1 = lastState(w, code, g1);
  assert.deepEqual(stG1.you.lastGuess, { text: 'ZZZ', correct: false });
  assert.equal(stG1.you.hit, false);
  assert.equal(JSON.stringify(lastState(w, code, g2)).includes('ZZZ'), false, 'wrong guess is private');
  assert.equal(JSON.stringify(lastState(w, code, drawer)).includes('ZZZ'), false);

  w.clock.advance(3000); // remaining 57 s -> speed bonus round(200*57000/60000) = 190
  act(w, code, g1, 'guess', { text: chosen.word.toLowerCase() });
  stG1 = lastState(w, code, g1);
  assert.equal(stG1.you.hit, true);
  assert.equal(stG1.you.gain, 490);
  assert.equal(eng.scores[g1], 490);
  assert.equal(eng.scores[drawer], 150);
  assert.equal(eng.phase, 'drawing');
  assert.equal(JSON.stringify(lastState(w, code, g2)).includes(chosen.word), false, 'word still hidden from pending guessers');
  expectGameError(() => act(w, code, g1, 'guess', { text: chosen.word }), 'already_guessed');

  w.clock.advance(1000); // remaining 56 s -> bonus 187
  act(w, code, g2, 'guess', { text: chosen.word });
  assert.equal(eng.phase, 'reveal', 'all guessers hit ends the round early');
  assert.equal(eng.scores[g2], 487);
  assert.equal(eng.scores[drawer], 300);
  assert.equal(eng.phaseEndsAt, w.clock.t + 5000);

  const revealG1 = lastState(w, code, g1);
  assert.equal(revealG1.word, chosen.word);
  assert.equal(revealG1.category, chosen.cat);
  assert.deepEqual(revealG1.lines, stroke);
  assert.equal(revealG1.lastRound.round, 1);
  assert.equal(revealG1.lastRound.endedEarly, true);
  assert.equal(revealG1.lastRound.drawerId, drawer);
  assert.equal(revealG1.lastRound.hits.length, 2);
  assert.equal(revealG1.you.gain, 490);
  assert.equal(lastState(w, code, drawer).you.gain, 300);
  expectGameError(() => act(w, code, g1, 'guess', { text: chosen.word }), 'wrong_phase');
  expectGameError(() => act(w, code, drawer, 'draw', { lines: stroke }), 'wrong_phase');
  expectGameError(() => act(w, code, drawer, 'choose_word', { index: 0 }), 'wrong_phase');

  /* Reveal timer -> round 2 with a different drawer; choosing timeout auto-picks first. */
  w.clock.t = revealG1.endsAt - 1; w.hub.tick();
  assert.equal(eng.phase, 'reveal');
  w.clock.t = revealG1.endsAt; w.hub.tick();
  assert.equal(eng.phase, 'choosing');
  assert.equal(eng.round, 2);
  assert.notEqual(eng.drawerId, drawer);
  assert.equal(eng.choices.length, 3);
  assert.equal(eng.scores[g1], 490, 'scores persist across rounds');
  const autoWord = eng.choices[0].word;
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.phase, 'drawing');
  assert.equal(eng.word, autoWord);
  assert.equal(lastState(w, code, eng.drawerId).word, autoWord);
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.phase, 'reveal');
  assert.equal(eng.lastRound.word, autoWord);
  assert.equal(eng.lastRound.endedEarly, false);
  assert.equal(eng.lastRound.hits.length, 0);
  assert.equal(eng.lastRound.gains.every(x => x.gain === 0), true);

  /* Round 3 then finish. */
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.phase, 'choosing');
  assert.equal(eng.round, 3);
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.phase, 'reveal');
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'rounds_complete');

  const end = lastEnded(w, code, g1);
  assert.equal(end.aborted, false);
  assert.equal(end.reason, 'rounds_complete');
  assert.equal(end.results.length, 3);
  assert.equal(end.results[0].userId, g1);
  assert.equal(end.results[0].score, 490);
  assert.equal(end.results[0].outcome, 'win');
  assert.match(end.results[0].detail, /Aciertos: 1/);
  assert.match(end.results[0].detail, /Rondas dibujadas: 1/);
  assert.equal(end.results[1].userId, g2);
  assert.equal(end.results[1].score, 487);
  assert.equal(end.results[1].outcome, 'loss');
  assert.equal(end.results[2].userId, drawer);
  assert.equal(end.results[2].score, 300);
  assert.equal(end.results[2].outcome, 'loss');
  for (const id of ids) assert.equal(allEnded(w, code, id).length, 1);
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'rounds_complete');
  assert.equal(snap.lastMatch.results[0].score, 490);
  assert.equal(w.hub.hasSession(code), false);
});

test('DrawGuess: leaving during a round reveals/advances; last player standing ends match (DNF)', () => {
  const w = makeWorld();
  const ids = ['u-a', 'u-b', 'u-c', 'u-d'];
  const code = startRoom(w, 'drawguess', ids);
  const eng = w.hub.getSession(code).engine;
  assert.equal(eng.totalRounds, 4);
  const drawer = eng.drawerId;
  act(w, code, drawer, 'choose_word', { index: 0 });
  const word = eng.word;
  act(w, code, drawer, 'draw', { lines: [[0, 0, 50, 50, 2, 3]] });

  /* Two guessers hit, then the third guesser leaves -> remaining guessers all hit -> reveal. */
  const guessers = ids.filter(id => id !== drawer);
  act(w, code, guessers[0], 'guess', { text: word });
  act(w, code, guessers[1], 'guess', { text: word });
  assert.equal(eng.phase, 'drawing');
  w.rm.leaveRoom(code, guessers[2]);
  assert.equal(eng.finished, false);
  assert.equal(eng.phase, 'reveal');
  assert.equal(eng.lastRound.drawerLeft, false);
  assert.equal(eng.lastRound.hits.length, 2);
  const stLeft = lastState(w, code, guessers[2]);
  assert.equal(stLeft.players.find(p => p.userId === guessers[2]).left, true);
  assert.equal(eng.activeIds().length, 3);

  /* Next round: an active guesser draws; they leave during drawing -> reveal, game continues (2 active). */
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.phase, 'choosing');
  assert.equal(eng.round, 2);
  assert.notEqual(eng.drawerId, drawer);
  const newDrawer = eng.drawerId;
  act(w, code, newDrawer, 'choose_word', { index: 2 });
  const word2 = eng.word;
  w.rm.leaveRoom(code, newDrawer);
  assert.equal(eng.finished, false);
  assert.equal(eng.phase, 'reveal');
  assert.equal(eng.lastRound.drawerLeft, true);
  assert.equal(eng.lastRound.hits.length, 0);
  assert.equal(eng.lastRound.word, word2);
  assert.equal(eng.activeIds().length, 2);

  /* Round 3 starts with the two remaining players; one leaves -> 1 active -> finish. */
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.round, 3);
  assert.equal(eng.phase, 'choosing');
  assert.equal(eng.activeIds().length, 2);
  const leaver = eng.activeIds()[0];
  const winner = eng.activeIds()[1];
  w.rm.leaveRoom(code, leaver);
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'not_enough_players');
  const end = lastEnded(w, code, guessers[0]);
  assert.equal(end.reason, 'not_enough_players');
  assert.equal(end.results.length, 4);
  const outcomes = Object.fromEntries(end.results.map(r => [r.userId, r.outcome]));
  assert.equal(outcomes[leaver], 'dnf');
  assert.equal(outcomes[winner], 'win');
  assert.equal(Object.values(outcomes).filter(o => o === 'dnf').length, 3);
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'not_enough_players');
});

test('DrawGuess: two-player table limit and drawer leaving during choosing ends the match', () => {
  const w = makeWorld();
  const ids = ['u-a', 'u-b'];
  const code = startRoom(w, 'drawguess', ids);
  const eng = w.hub.getSession(code).engine;
  assert.equal(eng.totalRounds, 2);
  const drawer = eng.drawerId;
  assert.equal(eng.phase, 'choosing');
  w.rm.leaveRoom(code, drawer);
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'not_enough_players');
  const other = ids.find(id => id !== drawer);
  const end = lastEnded(w, code, other);
  assert.equal(end.results.find(r => r.userId === other).outcome, 'win');
  assert.equal(end.results.find(r => r.userId === drawer).outcome, 'dnf');
});

/* ============================ TELÉFONO ILUSTRADO ============================ */

test('Telephone: guessScore pure rules (exact, close, base, blank)', () => {
  assert.deepEqual(telephone.guessScore('un arbol', 'UN ÁRBOL'), { points: 600, exact: true, close: false, blank: false });
  assert.deepEqual(telephone.guessScore('UN ARBOLX', 'UN ÁRBOL'), { points: 300, exact: false, close: true, blank: false });
  assert.deepEqual(telephone.guessScore('CASA', 'UN ÁRBOL'), { points: 100, exact: false, close: false, blank: false });
  assert.deepEqual(telephone.guessScore('', 'UN ÁRBOL'), { points: 0, exact: false, close: false, blank: true });
  assert.deepEqual(telephone.guessScore('!!!', 'UN ÁRBOL'), { points: 0, exact: false, close: false, blank: true });
  assert.equal(telephone.guessScore('UN GAT', 'UN GATO').close, true, 'one missing letter is close');
  assert.equal(telephone.guessScore('GATO', 'UN GATO').points, 100, 'not exact and too far for close');
});

test('Telephone: rotated chains, drafts/autosubmit, private inputs, scoring, reveal and ready skip', () => {
  const w = makeWorld();
  const ids = ['u-a', 'u-b', 'u-c'];
  const code = startRoom(w, 'telephone', ids);
  const eng = w.hub.getSession(code).engine;
  const order = eng.order;
  assert.equal(eng.phase, 'drawing');
  assert.equal(eng.step, 0);
  assert.equal(eng.totalSteps, 3);
  assert.equal(eng.phaseEndsAt, eng.startedAt + 60000);
  const prompts = order.map((_, j) => eng.chains[j].items[0].text);
  assert.equal(new Set(prompts).size, 3, 'distinct prompts for 3 players');

  const s0 = order.map(id => lastState(w, code, id));
  s0.forEach((st, j) => {
    assert.equal(st.phase, 'drawing');
    assert.equal(st.step, 0);
    assert.equal(st.totalSteps, 3);
    assert.equal(st.you.input.type, 'prompt');
    assert.equal(st.you.input.text, prompts[j]);
    assert.equal(st.you.submitted, false);
    assert.equal(st.you.input.lines, undefined);
    assert.equal(st.chains, undefined);
    for (let k = 0; k < 3; k++) if (k !== j) {
      assert.equal(JSON.stringify(st).includes(prompts[k]), false, 'other prompt leaked: ' + prompts[k]);
    }
  });

  /* Step 0 drawing: draft + submit (uses draft), direct submit, and timeout autosubmit blank. */
  expectGameError(() => act(w, code, order[0], 'draft_drawing', { lines: [] }), 'invalid_lines');
  act(w, code, order[0], 'draft_drawing', { lines: [[0, 0, 100, 100, 2, 3]] });
  assert.equal(lastState(w, code, order[0]).you.workLines.length, 1);
  assert.deepEqual(lastState(w, code, order[1]).you.workLines, [], 'other players get no draft lines');
  act(w, code, order[0], 'submit_drawing', {});
  assert.equal(lastState(w, code, order[0]).you.submitted, true);
  assert.equal(lastState(w, code, order[0]).you.workLines.length, 1);
  expectGameError(() => act(w, code, order[0], 'submit_drawing', { lines: [[0, 0, 5, 5, 1, 2]] }), 'already_submitted');
  expectGameError(() => act(w, code, order[0], 'draft_drawing', { lines: [[0, 0, 5, 5, 1, 2]] }), 'already_submitted');
  expectGameError(() => act(w, code, order[1], 'guess', { text: 'UN GATO' }), 'wrong_phase');

  const lineB = [[10, 10, 200, 200, 1, 4]];
  act(w, code, order[1], 'submit_drawing', { lines: lineB });
  assert.equal(eng.phase, 'drawing', 'order[2] has not submitted yet');
  assert.equal(eng.scores[order[0]], 0);
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.phase, 'guessing');
  assert.equal(eng.step, 1);
  assert.equal(eng.phaseEndsAt, w.clock.t + 40000);
  assert.equal(eng.scores[order[0]], 100);
  assert.equal(eng.scores[order[1]], 100);
  assert.equal(eng.scores[order[2]], 0, 'timed-out blank drawing scores 0');

  /* Step 1 guessing: each player only sees the previous drawing of their assigned chain. */
  const s1 = order.map(id => lastState(w, code, id));
  s1.forEach((st, j) => {
    assert.equal(st.phase, 'guessing');
    assert.equal(st.step, 1);
    assert.equal(st.you.input.type, 'drawing');
    assert.equal(st.you.submitted, false);
    assert.equal(st.chains, undefined);
    for (let k = 0; k < 3; k++) {
      assert.equal(JSON.stringify(st).includes(prompts[k]), false, 'prompt leaked before reveal: ' + prompts[k]);
    }
  });
  /* Assignment: order[j] acts on chain (j - step + N) % N. */
  assert.deepEqual(s1[1].you.input.lines, [[0, 0, 100, 100, 2, 3]], 'order[1] sees chain0 drawing from order[0]');
  assert.deepEqual(s1[2].you.input.lines, lineB, 'order[2] sees chain1 drawing from order[1]');
  assert.deepEqual(s1[0].you.input.lines, [], 'order[0] sees blank chain2 drawing from order[2]');

  expectGameError(() => act(w, code, order[0], 'guess', { text: '' }), 'invalid_guess');
  expectGameError(() => act(w, code, order[0], 'guess', { text: '!!!' }), 'invalid_guess');
  expectGameError(() => act(w, code, order[0], 'draft_drawing', { lines: [[0, 0, 1, 1, 1, 1]] }), 'wrong_phase');
  act(w, code, order[0], 'draft_guess', { text: 'BORRADOR' });
  assert.equal(lastState(w, code, order[0]).you.draftText, 'BORRADOR');

  /* order[1] -> chain0 prompt[0] exact (600); order[2] -> chain1 prompt[1] close (300);
     order[0] -> chain2 prompt[2] wrong (100). */
  act(w, code, order[1], 'guess', { text: prompts[0].toLowerCase() });
  assert.equal(eng.phase, 'guessing');
  expectGameError(() => act(w, code, order[1], 'guess', { text: prompts[0] }), 'already_submitted');
  expectGameError(() => act(w, code, order[1], 'draft_guess', { text: 'X' }), 'already_submitted');
  act(w, code, order[2], 'guess', { text: prompts[1].slice(0, -1) });
  assert.equal(eng.phase, 'guessing');
  act(w, code, order[0], 'guess', { text: 'ZZZ' });
  assert.equal(eng.phase, 'drawing', 'all connected submitted ends the guess step early');
  assert.equal(eng.step, 2);
  assert.equal(eng.scores[order[0]], 200, '100 drawing + 100 base guess');
  assert.equal(eng.scores[order[1]], 700, '100 drawing + 600 exact guess');
  assert.equal(eng.scores[order[2]], 300, '0 blank drawing + 300 close guess');
  assert.equal(eng.exactCount[order[1]], 1);
  assert.equal(eng.closeCount[order[2]], 1);

  /* Step 2 drawing: the previous item is the guess text of the assigned chain. */
  const s2 = order.map(id => lastState(w, code, id));
  assert.equal(s2[0].you.input.type, 'guess');
  assert.equal(s2[0].you.input.text, prompts[1].slice(0, -1), 'order[0] -> chain1 guess from order[2]');
  assert.equal(s2[1].you.input.text, 'ZZZ', 'order[1] -> chain2 guess from order[0]');
  assert.equal(s2[2].you.input.text, prompts[0].toLowerCase(), 'order[2] -> chain0 guess from order[1]');
  for (const st of s2) {
    for (let k = 0; k < 3; k++) {
      assert.equal(JSON.stringify(st).includes(prompts[k]), false, 'prompt leaked before reveal: ' + prompts[k]);
    }
  }

  act(w, code, order[0], 'draft_drawing', { lines: [[1, 1, 2, 2, 0, 1]] });
  act(w, code, order[0], 'submit_drawing', { lines: [[2, 2, 3, 3, 0, 1]], append: true });
  assert.equal(lastState(w, code, order[0]).you.workLines.length, 2, 'draft stroke plus appended final stroke');
  /* Replace drafts are atomic validated snapshots (online canvas sync). */
  expectGameError(() => act(w, code, order[1], 'draft_drawing', { replace: true, lines: 'x' }), 'invalid_lines');
  expectGameError(() => act(w, code, order[1], 'draft_drawing', { replace: true, lines: [[0, 0, 1, 1, 0, 99]] }), 'invalid_lines');
  expectGameError(() => act(w, code, order[1], 'draft_drawing', { replace: true, lines: new Array(321).fill([0, 0, 1, 1, 0, 1]) }), 'drawing_full');
  act(w, code, order[1], 'draft_drawing', { replace: true, lines: [[5, 5, 60, 60, 4, 3]] });
  assert.deepEqual(lastState(w, code, order[1]).you.workLines, [[5, 5, 60, 60, 4, 3]]);
  assert.equal(lastState(w, code, order[1]).you.submitted, false);
  act(w, code, order[1], 'draft_drawing', { replace: true, lines: [] });
  assert.deepEqual(lastState(w, code, order[1]).you.workLines, [], 'replace with empty clears the draft');
  act(w, code, order[1], 'submit_drawing', {}); // explicit blank
  assert.equal(eng.phase, 'drawing');
  act(w, code, order[2], 'draft_drawing', { lines: [[1, 1, 2, 2, 0, 1]] });
  act(w, code, order[2], 'submit_drawing', { lines: [[9, 9, 90, 90, 3, 2]], replace: true });
  assert.equal(eng.phase, 'reveal');
  assert.equal(eng.scores[order[0]], 300);
  assert.equal(eng.scores[order[1]], 700);
  assert.equal(eng.scores[order[2]], 400);
  assert.equal(eng.phaseEndsAt, w.clock.t + 10000);

  /* Reveal: full chains to everyone, 3 steps per chain + prompt = 4 items. */
  const rev = lastState(w, code, order[0]);
  assert.equal(rev.chains.length, 3);
  for (const chain of rev.chains) {
    assert.equal(chain.items.length, 4);
    assert.deepEqual(chain.items.map(it => it.type), ['prompt', 'drawing', 'guess', 'drawing']);
    assert.equal(chain.originId, order[chain.index]);
    assert.equal(chain.items[0].text, prompts[chain.index]);
  }
  const c0 = rev.chains[0];
  assert.equal(c0.items[1].userId, order[0]);
  assert.equal(c0.items[1].points, 100);
  assert.equal(c0.items[2].userId, order[1]);
  assert.equal(c0.items[2].exact, true);
  assert.equal(c0.items[2].points, 600);
  assert.equal(c0.items[3].userId, order[2]);
  assert.equal(c0.items[3].points, 100);
  assert.deepEqual(c0.items[3].lines, [[9, 9, 90, 90, 3, 2]], 'replace submit discarded the stale draft');
  const c1 = rev.chains[1];
  assert.equal(c1.items[2].userId, order[2]);
  assert.equal(c1.items[2].close, true);
  assert.equal(c1.items[2].points, 300);
  assert.equal(c1.items[3].userId, order[0]);
  assert.equal(c1.items[3].lines.length, 2);
  const c2 = rev.chains[2];
  assert.equal(c2.items[1].blank, true);
  assert.equal(c2.items[1].points, 0);
  assert.equal(c2.items[2].userId, order[0]);
  assert.equal(c2.items[2].text, 'ZZZ');
  assert.equal(c2.items[2].points, 100);
  assert.equal(c2.items[3].blank, true);
  assert.equal(c2.items[3].points, 0);
  assert.equal(rev.you.ready, false);
  expectGameError(() => act(w, code, order[0], 'guess', { text: 'X' }), 'wrong_phase');
  expectGameError(() => act(w, code, order[0], 'draft_drawing', { lines: [[0, 0, 1, 1, 1, 1]] }), 'wrong_phase');

  /* Reveal skip: all connected players ready -> chains_complete. */
  act(w, code, order[0], 'ready_reveal', {});
  assert.equal(eng.finished, false);
  assert.equal(lastState(w, code, order[0]).you.ready, true);
  assert.equal(eng.readyReveal.has(order[1]), false);
  act(w, code, order[1], 'ready_reveal', {});
  assert.equal(eng.finished, false);
  act(w, code, order[2], 'ready_reveal', {});
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'chains_complete');

  const end = lastEnded(w, code, order[0]);
  assert.equal(end.aborted, false);
  assert.equal(end.reason, 'chains_complete');
  assert.equal(end.results.length, 3);
  assert.equal(end.results[0].userId, order[1]);
  assert.equal(end.results[0].score, 700);
  assert.equal(end.results[0].outcome, 'win');
  assert.equal(end.results[0].detail, 'Exactos: 1 · Cercanos: 0');
  assert.equal(end.results[1].userId, order[2]);
  assert.equal(end.results[1].score, 400);
  assert.equal(end.results[1].outcome, 'loss');
  assert.equal(end.results[1].detail, 'Exactos: 0 · Cercanos: 1');
  assert.equal(end.results[2].userId, order[0]);
  assert.equal(end.results[2].score, 300);
  assert.equal(end.results[2].outcome, 'loss');
  assert.equal(end.results[2].detail, 'Exactos: 0 · Cercanos: 0');
  for (const id of ids) assert.equal(allEnded(w, code, id).length, 1);
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'chains_complete');
  assert.equal(snap.lastMatch.results[0].score, 700);
  assert.equal(w.hub.hasSession(code), false);
});

test('Telephone: disconnected players are filled on tick, reveal timeout finishes, leaving ends match (player_left)', () => {
  /* Two players: order[1] disconnects after order[0] submits -> tick fills missing and advances. */
  const w = makeWorld();
  const ids = ['u-a', 'u-b'];
  const code = startRoom(w, 'telephone', ids);
  const eng = w.hub.getSession(code).engine;
  const order = eng.order;
  assert.equal(eng.totalSteps, 2);
  const prompts = order.map((_, j) => eng.chains[j].items[0].text);
  act(w, code, order[0], 'submit_drawing', { lines: [[0, 0, 10, 10, 1, 2]] });
  assert.equal(eng.phase, 'drawing');
  w.hub.handleDisconnect(code, order[1]);
  w.hub.tick(w.clock.t);
  assert.equal(eng.phase, 'guessing');
  assert.equal(eng.step, 1);
  assert.equal(eng.scores[order[0]], 100);
  assert.equal(eng.scores[order[1]], 0);

  /* order[0] is assigned chain1 (blank autosubmitted drawing from disconnected order[1]). */
  const st = lastState(w, code, order[0]);
  assert.equal(st.you.input.type, 'drawing');
  assert.deepEqual(st.you.input.lines, []);
  act(w, code, order[0], 'guess', { text: prompts[1] });
  assert.equal(eng.phase, 'reveal', 'only connected player submitted -> step ends early');
  assert.equal(eng.scores[order[0]], 700);
  assert.equal(eng.scores[order[1]], 0);
  const rev = lastState(w, code, order[0]);
  assert.equal(rev.chains.length, 2);
  assert.equal(rev.chains[1].items[2].userId, order[0]);
  assert.equal(rev.chains[1].items[2].exact, true);
  assert.equal(rev.chains[0].items[2].blank, true, 'disconnected player autosubmitted blank');

  /* Reveal timeout finishes the match. */
  w.clock.t = eng.phaseEndsAt - 1; w.hub.tick();
  assert.equal(eng.finished, false);
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'chains_complete');
  const end = lastEnded(w, code, order[0]);
  assert.equal(end.results.find(r => r.userId === order[0]).score, 700);
  assert.equal(end.results.find(r => r.userId === order[0]).outcome, 'win');
  assert.equal(end.results.find(r => r.userId === order[1]).score, 0);
  assert.equal(end.results.find(r => r.userId === order[1]).outcome, 'loss');
  assert.equal(w.rm.getSnapshot(code).lastMatch.reason, 'chains_complete');

  /* Leaving: any permanent leave ends the match with player_left and DNF for the leaver. */
  const w2 = makeWorld();
  const ids2 = ['u-a', 'u-b', 'u-c'];
  const code2 = startRoom(w2, 'telephone', ids2);
  const eng2 = w2.hub.getSession(code2).engine;
  act(w2, code2, eng2.order[0], 'submit_drawing', { lines: [[0, 0, 5, 5, 1, 1]] });
  w2.rm.leaveRoom(code2, 'u-b');
  assert.equal(eng2.finished, true);
  assert.equal(eng2.endReason, 'player_left');
  assert.equal(w2.hub.hasSession(code2), false);
  const end2 = lastEnded(w2, code2, 'u-a');
  assert.equal(end2.aborted, false);
  assert.equal(end2.reason, 'player_left');
  assert.equal(end2.results.find(r => r.userId === 'u-b').outcome, 'dnf');
  assert.equal(end2.results.find(r => r.userId === 'u-b').score, 0);
  const snap2 = w2.rm.getSnapshot(code2);
  assert.equal(snap2.state, 'lobby');
  assert.equal(snap2.lastMatch.reason, 'player_left');
});

/* ============================ IMPOSTOR ============================ */

test('Impostor: secret roles, clue rules, auto clue on timeout, voting, crew win, reveal and results', () => {
  const w = makeWorld();
  const ids = ['u-a', 'u-b', 'u-c', 'u-d'];
  const code = startRoom(w, 'impostor', ids);
  const eng = w.hub.getSession(code).engine;
  assert.equal(eng.phase, 'clues');
  const imp = eng.impostorId;
  const crew = ids.filter(id => id !== imp);
  assert.equal(crew.length, 3);
  assert.equal(eng.secret.word.length > 0, true);
  assert.equal(eng.secret.category.length > 0, true);
  const order = eng.clueOrder;
  assert.equal(order.length, 4);
  assert.equal(eng.phaseEndsAt, eng.startedAt + 25000);

  /* Roles/word privacy: crew see the word, the impostor only the category. */
  for (const id of ids) {
    const st = lastState(w, code, id);
    assert.equal(st.phase, 'clues');
    assert.equal(st.endsAt, eng.phaseEndsAt);
    assert.equal(st.reveal, undefined);
    assert.equal(st.secret, undefined);
    assert.equal(st.clues.length, 0);
    assert.equal(st.players.length, 4);
    assert.equal(st.turnId, order[0]);
    assert.equal(st.turnName, 'U-' + order[0].slice(-1).toUpperCase());
    assert.equal(st.players.filter(p => p.isTurn).length, 1);
    assert.equal(st.players.find(p => p.isTurn).userId, order[0]);
    assert.equal(st.you.category, eng.secret.category);
    assert.equal(st.you.isTurn, id === order[0]);
    assert.equal(st.you.submitted, false);
    if (id === imp) {
      assert.equal(st.you.role, 'impostor');
      assert.equal(st.you.isImpostor, true);
      assert.equal(st.you.word, null);
      assert.equal(JSON.stringify(st).includes(eng.secret.word), false, 'secret word leaked to impostor');
    } else {
      assert.equal(st.you.role, 'crew');
      assert.equal(st.you.isImpostor, false);
      assert.equal(st.you.word, eng.secret.word);
    }
  }

  const t0 = order[0];
  expectGameError(() => act(w, code, order[1], 'clue', { text: 'HOLA' }), 'not_your_turn');
  expectGameError(() => act(w, code, t0, 'clue', { text: '   ' }), 'invalid_clue');
  expectGameError(() => act(w, code, t0, 'clue', { text: '!!!' }), 'invalid_clue');
  const plainWord = eng.secret.word.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  expectGameError(() => act(w, code, t0, 'clue', { text: 'ES COMO ' + plainWord.toLowerCase() + ' RARO' }), 'clue_leak');
  expectGameError(() => act(w, code, t0, 'clue', { text: eng.secret.word }), 'clue_leak');
  expectGameError(() => act(w, code, t0, 'vote', { targetId: imp }), 'wrong_phase');
  expectGameError(() => act(w, code, t0, 'ready_result', {}), 'wrong_phase');

  act(w, code, t0, 'clue', { text: 'PISTA UNO' });
  assert.equal(eng.turnId, order[1]);
  assert.equal(eng.clues.length, 1);
  assert.deepEqual(eng.clues[0], { userId: t0, name: 'U-' + t0.slice(-1).toUpperCase(), avatar: 'robot', text: 'PISTA UNO', auto: false });
  let st = lastState(w, code, order[1]);
  assert.equal(st.you.isTurn, true);
  assert.equal(st.clues.length, 1);
  assert.equal(st.clues[0].text, 'PISTA UNO');
  assert.equal(st.you.submitted, false);
  assert.equal(lastState(w, code, t0).you.submitted, true);
  assert.equal(lastState(w, code, t0).you.isTurn, false);
  assert.equal(lastState(w, code, t0).players.find(p => p.userId === t0).submitted, true);
  assert.equal(lastState(w, code, t0).players.find(p => p.userId === order[1]).isTurn, true);

  /* Turn 2 given, turn 3 times out (auto 'SIN PISTA'), turn 4 given -> voting. */
  const t1 = order[1];
  act(w, code, t1, 'clue', { text: 'PISTA DOS' });
  assert.equal(eng.turnId, order[2]);
  assert.equal(eng.phaseEndsAt, w.clock.t + 25000);
  const t2 = order[2];
  const endsAt2 = eng.phaseEndsAt;
  w.clock.t = endsAt2 - 1; w.hub.tick();
  assert.equal(eng.phase, 'clues');
  assert.equal(eng.clues.length, 2);
  assert.equal(eng.turnId, t2);
  w.clock.t = endsAt2; w.hub.tick();
  assert.equal(eng.clues.length, 3);
  assert.deepEqual(eng.clues[2], { userId: t2, name: 'U-' + t2.slice(-1).toUpperCase(), avatar: 'robot', text: 'SIN PISTA', auto: true });
  assert.equal(eng.clueDone.has(t2), true);
  assert.equal(eng.turnId, order[3]);
  assert.equal(eng.phaseEndsAt, w.clock.t + 25000);
  const stAuto = lastState(w, code, order[3]);
  assert.equal(stAuto.clues[2].auto, true);
  assert.equal(stAuto.you.isTurn, true);
  assert.equal(lastState(w, code, t2).you.submitted, true);
  expectGameError(() => act(w, code, t2, 'clue', { text: 'TARDE' }), 'not_your_turn');
  act(w, code, order[3], 'clue', { text: 'PISTA FINAL' });
  assert.equal(eng.phase, 'voting');
  assert.equal(eng.turnId, null);
  assert.equal(eng.phaseEndsAt, w.clock.t + 30000);

  /* Voting: secret ballot, no self-vote, valid targets, re-vote allowed. */
  st = lastState(w, code, crew[0]);
  assert.equal(st.phase, 'voting');
  assert.equal(st.you.submitted, false);
  assert.equal(st.turnId, null);
  assert.equal(st.clues.length, 4);
  assert.equal(st.votes, undefined);
  assert.equal(st.reveal, undefined);
  expectGameError(() => act(w, code, crew[0], 'clue', { text: 'TARDE' }), 'wrong_phase');
  expectGameError(() => act(w, code, crew[0], 'ready_result', {}), 'wrong_phase');
  expectGameError(() => act(w, code, crew[0], 'vote', { targetId: crew[0] }), 'self_vote');
  expectGameError(() => act(w, code, crew[0], 'vote', { targetId: 'u-zzz' }), 'invalid_target');
  expectGameError(() => act(w, code, crew[0], 'vote', {}), 'invalid_target');

  act(w, code, crew[0], 'vote', { targetId: crew[1] });
  assert.equal(eng.phase, 'voting');
  assert.equal(lastState(w, code, crew[0]).you.submitted, true);
  assert.equal(lastState(w, code, crew[0]).you.vote, crew[1]);
  assert.equal(eng.votes.get(crew[0]), crew[1]);
  assert.equal(lastState(w, code, crew[0]).players.find(p => p.userId === crew[0]).submitted, true);
  act(w, code, crew[0], 'vote', { targetId: imp }); // change ballot
  assert.equal(eng.votes.get(crew[0]), imp);
  act(w, code, crew[1], 'vote', { targetId: imp });
  act(w, code, crew[2], 'vote', { targetId: imp });
  assert.equal(eng.phase, 'voting', 'impostor has not voted yet');
  expectGameError(() => act(w, code, imp, 'ready_result', {}), 'wrong_phase');
  act(w, code, imp, 'vote', { targetId: crew[0] });
  assert.equal(eng.phase, 'result');
  assert.equal(eng.endReason, 'crew_win');
  assert.equal(eng.winner, 'crew');
  for (const id of crew) assert.equal(eng.scores[id], 600);
  assert.equal(eng.scores[imp], 0);
  assert.equal(eng.phaseEndsAt, w.clock.t + 6000);

  /* Result phase: full reveal for everyone, gains per role. */
  for (const id of ids) {
    const s = lastState(w, code, id);
    assert.equal(s.phase, 'result');
    assert.equal(s.you.word, eng.secret.word);
    const rev = s.reveal;
    assert.equal(rev.impostorId, imp);
    assert.equal(rev.impostorName, 'U-' + imp.slice(-1).toUpperCase());
    assert.equal(rev.secretWord, eng.secret.word);
    assert.equal(rev.category, eng.secret.category);
    assert.equal(rev.winner, 'crew');
    assert.equal(rev.ejectedId, imp);
    assert.equal(rev.tie, false);
    assert.equal(rev.noVotes, false);
    assert.equal(rev.impostorLeft, false);
    assert.equal(rev.votes.length, 4);
    assert.equal(rev.votes.find(v => v.userId === imp).targetId, crew[0]);
    assert.equal(rev.votes.find(v => v.userId === imp).targetName, 'U-' + crew[0].slice(-1).toUpperCase());
    assert.equal(rev.counts.find(c => c.targetId === imp).count, 3);
    assert.equal(rev.counts.find(c => c.targetId === crew[0]).count, 1);
    assert.equal(rev.counts[0].targetId, imp, 'counts sorted by votes');
    assert.equal(s.you.ready, false);
    assert.equal(s.you.gain, id === imp ? 0 : 600);
    assert.equal(s.you.win, id !== imp);
  }
  expectGameError(() => act(w, code, crew[0], 'vote', { targetId: imp }), 'wrong_phase');
  act(w, code, crew[0], 'ready_result', {});
  assert.equal(eng.finished, false);
  assert.equal(lastState(w, code, crew[0]).you.ready, true);
  act(w, code, crew[1], 'ready_result', {});
  act(w, code, crew[2], 'ready_result', {});
  assert.equal(eng.finished, false, 'impostor is connected and not ready');
  act(w, code, imp, 'ready_result', {});
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'crew_win');

  for (const id of ids) assert.equal(allEnded(w, code, id).length, 1);
  const end = lastEnded(w, code, crew[0]);
  assert.equal(end.aborted, false);
  assert.equal(end.reason, 'crew_win');
  assert.equal(end.results.length, 4);
  const byId = Object.fromEntries(end.results.map(r => [r.userId, r]));
  for (const id of crew) {
    assert.equal(byId[id].score, 600);
    assert.equal(byId[id].outcome, 'win');
    assert.equal(byId[id].detail, 'Tripulación');
  }
  assert.equal(byId[imp].score, 0);
  assert.equal(byId[imp].outcome, 'loss');
  assert.equal(byId[imp].detail, 'Era el impostor');
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'crew_win');
  assert.equal(w.hub.hasSession(code), false);
});

test('Impostor: tie lets the impostor survive (+1000) and the result timeout finishes the match', () => {
  const w = makeWorld();
  const ids = ['u-a', 'u-b', 'u-c', 'u-d'];
  const code = startRoom(w, 'impostor', ids);
  const eng = w.hub.getSession(code).engine;
  const imp = eng.impostorId;
  const crew = ids.filter(id => id !== imp);
  /* Fast-forward all four clue turns via timeouts. */
  for (let i = 0; i < 4; i++) {
    assert.equal(eng.phase, 'clues');
    assert.equal(eng.clues.length, i);
    w.clock.t = eng.phaseEndsAt; w.hub.tick();
  }
  assert.equal(eng.phase, 'voting');
  assert.equal(eng.clues.length, 4);
  assert.equal(eng.clues.every(c => c.auto && c.text === 'SIN PISTA'), true);
  assert.equal(eng.phaseEndsAt, w.clock.t + 30000);

  /* 2-2 tie between two crew members -> nobody ejected -> impostor wins. */
  act(w, code, crew[0], 'vote', { targetId: crew[1] });
  act(w, code, crew[1], 'vote', { targetId: crew[0] });
  act(w, code, imp, 'vote', { targetId: crew[0] });
  assert.equal(eng.phase, 'voting');
  /* The impostor may change their vote before the last ballot. */
  act(w, code, imp, 'vote', { targetId: crew[2] });
  act(w, code, imp, 'vote', { targetId: crew[0] });
  assert.equal(eng.phase, 'voting');
  act(w, code, crew[2], 'vote', { targetId: crew[1] });
  assert.equal(eng.phase, 'result');
  assert.equal(eng.endReason, 'impostor_win');
  assert.equal(eng.winner, 'impostor');
  assert.equal(eng.scores[imp], 1000);
  for (const id of crew) assert.equal(eng.scores[id], 0);

  const rev = lastState(w, code, crew[0]).reveal;
  assert.equal(rev.tie, true);
  assert.equal(rev.noVotes, false);
  assert.equal(rev.ejectedId, null);
  assert.equal(rev.ejectedName, null);
  assert.equal(rev.winner, 'impostor');
  assert.equal(rev.counts[0].count, 2);
  assert.equal(rev.counts.filter(c => c.count === 2).length, 2);
  assert.equal(rev.impostorId, imp);
  assert.equal(lastState(w, code, imp).you.word, eng.secret.word, 'word revealed in result phase');
  assert.equal(lastState(w, code, imp).you.win, true);
  assert.equal(lastState(w, code, imp).you.gain, 1000);
  assert.equal(lastState(w, code, crew[0]).you.win, false);
  assert.equal(lastState(w, code, crew[0]).you.gain, 0);

  w.clock.t = eng.phaseEndsAt - 1; w.hub.tick();
  assert.equal(eng.finished, false);
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.finished, true);
  assert.equal(eng.endReason, 'impostor_win');
  const end = lastEnded(w, code, crew[0]);
  assert.equal(end.aborted, false);
  assert.equal(end.reason, 'impostor_win');
  const byId = Object.fromEntries(end.results.map(r => [r.userId, r]));
  assert.equal(byId[imp].outcome, 'win');
  assert.equal(byId[imp].score, 1000);
  assert.equal(byId[imp].detail, 'Era el impostor');
  for (const id of crew) {
    assert.equal(byId[id].outcome, 'loss');
    assert.equal(byId[id].score, 0);
    assert.equal(byId[id].detail, 'Tripulación');
  }
  const snap = w.rm.getSnapshot(code);
  assert.equal(snap.state, 'lobby');
  assert.equal(snap.lastMatch.reason, 'impostor_win');
  assert.equal(w.hub.hasSession(code), false);
});

test('Impostor: no-vote timeout, crew leaving (continues at 3, ends below 3) and impostor leaving (crew win)', () => {
  /* 3 players, nobody votes -> voting timeout -> impostor survives. */
  const w = makeWorld();
  const ids = ['u-a', 'u-b', 'u-c'];
  const code = startRoom(w, 'impostor', ids);
  const eng = w.hub.getSession(code).engine;
  const imp = eng.impostorId;
  for (let i = 0; i < 3; i++) { w.clock.t = eng.phaseEndsAt; w.hub.tick(); }
  assert.equal(eng.phase, 'voting');
  assert.equal(eng.phaseEndsAt, w.clock.t + 30000);
  w.clock.t = eng.phaseEndsAt - 1; w.hub.tick();
  assert.equal(eng.phase, 'voting');
  w.clock.t = eng.phaseEndsAt; w.hub.tick();
  assert.equal(eng.phase, 'result');
  assert.equal(eng.endReason, 'impostor_win');
  assert.equal(eng.scores[imp], 1000);
  const rev = lastState(w, code, ids.find(id => id !== imp)).reveal;
  assert.equal(rev.noVotes, true);
  assert.equal(rev.tie, false);
  assert.equal(rev.ejectedId, null);
  assert.equal(rev.votes.length, 0);
  assert.equal(rev.counts.every(c => c.count === 0), true);
  assert.equal(rev.counts.length, 3);
  assert.equal(eng.finished, false);

  /* 4 players: one crew leaves (continues with 3 active); another leaves -> not_enough_players. */
  const w2 = makeWorld();
  const ids2 = ['u-a', 'u-b', 'u-c', 'u-d'];
  const code2 = startRoom(w2, 'impostor', ids2);
  const eng2 = w2.hub.getSession(code2).engine;
  const imp2 = eng2.impostorId;
  const crew2 = ids2.filter(id => id !== imp2);
  w2.rm.leaveRoom(code2, crew2[0]);
  assert.equal(eng2.finished, false, '3 active players keep the match alive');
  assert.equal(eng2.phase, 'clues');
  assert.equal(eng2.activeIds().length, 3);
  assert.equal(lastState(w2, code2, imp2).players.find(p => p.userId === crew2[0]).left, true);
  assert.equal(eng2.turnId === crew2[0], false, 'a leaver never holds the clue turn');
  assert.equal(eng2.turnId === null || eng2.activeIds().includes(eng2.turnId), true);
  const stAfterLeave = lastState(w2, code2, crew2[1]);
  const turnRow = stAfterLeave.players.filter(p => p.isTurn);
  assert.equal(turnRow.length, 1);
  assert.equal(turnRow[0].userId, eng2.turnId);
  assert.equal(turnRow[0].left, false);
  w2.rm.leaveRoom(code2, crew2[1]);
  assert.equal(eng2.finished, true);
  assert.equal(eng2.endReason, 'not_enough_players');
  const end2 = lastEnded(w2, code2, imp2);
  assert.equal(end2.aborted, false);
  assert.equal(end2.reason, 'not_enough_players');
  const byId2 = Object.fromEntries(end2.results.map(r => [r.userId, r]));
  assert.equal(byId2[imp2].outcome, 'win');
  assert.equal(byId2[imp2].score, 1000);
  assert.equal(byId2[crew2[0]].outcome, 'dnf');
  assert.equal(byId2[crew2[1]].outcome, 'dnf');
  assert.equal(byId2[crew2[2]].outcome, 'loss');
  assert.equal(byId2[crew2[2]].score, 0);
  assert.equal(w2.hub.hasSession(code2), false);
  assert.equal(w2.rm.getSnapshot(code2).state, 'lobby');
  assert.equal(w2.rm.getSnapshot(code2).lastMatch.reason, 'not_enough_players');

  /* 5 players: the impostor leaves during clues -> result phase (impostor_left), crew wins. */
  const w3 = makeWorld();
  const ids3 = ['u-a', 'u-b', 'u-c', 'u-d', 'u-e'];
  const code3 = startRoom(w3, 'impostor', ids3, { maxPlayers: 8 });
  const eng3 = w3.hub.getSession(code3).engine;
  const imp3 = eng3.impostorId;
  const crew3 = ids3.filter(id => id !== imp3);
  w3.rm.leaveRoom(code3, imp3);
  assert.equal(eng3.finished, false, 'impostor leaving opens the result phase');
  assert.equal(eng3.phase, 'result');
  assert.equal(eng3.endReason, 'impostor_left');
  assert.equal(eng3.winner, 'crew');
  assert.equal(eng3.impostorLeft, true);
  for (const id of crew3) assert.equal(eng3.scores[id], 500);
  assert.equal(eng3.scores[imp3], 0);
  const st3 = lastState(w3, code3, crew3[0]);
  assert.equal(st3.phase, 'result');
  assert.equal(st3.reveal.impostorLeft, true);
  assert.equal(st3.reveal.impostorId, imp3);
  assert.equal(st3.reveal.winner, 'crew');
  assert.equal(st3.reveal.ejectedId, null);
  assert.equal(st3.you.win, true);
  assert.equal(st3.you.gain, 500);
  expectGameError(() => act(w3, code3, crew3[0], 'vote', { targetId: imp3 }), 'wrong_phase');
  for (let i = 0; i < crew3.length; i++) {
    act(w3, code3, crew3[i], 'ready_result', {});
    assert.equal(eng3.finished, i === crew3.length - 1);
  }
  const end3 = lastEnded(w3, code3, crew3[0]);
  assert.equal(end3.aborted, false);
  assert.equal(end3.reason, 'impostor_left');
  const byId3 = Object.fromEntries(end3.results.map(r => [r.userId, r]));
  for (const id of crew3) {
    assert.equal(byId3[id].outcome, 'win');
    assert.equal(byId3[id].score, 500);
    assert.equal(byId3[id].detail, 'Tripulación');
  }
  assert.equal(byId3[imp3].outcome, 'dnf');
  assert.equal(byId3[imp3].score, 0);
  assert.equal(byId3[imp3].detail, 'Era el impostor · abandonó');
  assert.equal(w3.rm.getSnapshot(code3).state, 'lobby');
  assert.equal(w3.rm.getSnapshot(code3).lastMatch.reason, 'impostor_left');
  assert.equal(w3.hub.hasSession(code3), false);
});

/* ============================ SOCKET.IO INTEGRATION ============================ */

test('Socket integration: DrawGuess roles, private word, drawing/guess to reveal and host cancel', async () => {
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
    const a = await guest('DGA');
    const b = await guest('DGB');
    const [sa, sb] = await Promise.all([connect(a.cookie), connect(b.cookie)]);

    const created = await emitAck(sa, 'room:create', { isPublic: false, gameId: 'drawguess', maxPlayers: 8 });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(created.room.minPlayers, 2);
    assert.equal(created.room.maxPlayers, 8);
    assert.equal(created.room.gameTitle, 'DIBUJA Y ADIVINA');
    const code = created.room.code;
    const joined = await emitAck(sb, 'room:join', { code });
    assert.equal(joined.ok, true, JSON.stringify(joined));
    assert.equal((await emitAck(sa, 'room:ready', { ready: true })).ok, true);
    assert.equal((await emitAck(sb, 'room:ready', { ready: true })).ok, true);

    const startA = waitForEvent(sa, 'game:state', s => s.gameId === 'drawguess');
    const startB = waitForEvent(sb, 'game:state', s => s.gameId === 'drawguess');
    const started = await emitAck(sa, 'room:start', {});
    assert.equal(started.ok, true, JSON.stringify(started));
    const [ga, gb] = await Promise.all([startA, startB]);
    const matchId = ga.matchId;
    assert.equal(gb.matchId, matchId);
    assert.equal(ga.state.phase, 'choosing');
    const drawerPack = ga.state.you.isDrawer ? { sock: sa, ev: ga, id: a.user.id } : { sock: sb, ev: gb, id: b.user.id };
    const guesserPack = ga.state.you.isDrawer ? { sock: sb, ev: gb, id: b.user.id } : { sock: sa, ev: ga, id: a.user.id };
    assert.equal(guesserPack.ev.state.you.isDrawer, false);
    assert.equal(guesserPack.ev.state.you.choices, undefined);
    assert.equal(guesserPack.ev.state.word, undefined);
    assert.equal(drawerPack.ev.state.you.choices.length, 3);
    assert.equal(drawerPack.ev.state.you.choices.every(c => typeof c.word === 'string' && typeof c.cat === 'string'), true);

    /* Non-drawer cannot pick the word; error carries the fresh authoritative state. */
    const badPick = await emitAck(guesserPack.sock, 'game:action', { matchId, type: 'choose_word', payload: { index: 0 } });
    assert.equal(badPick.ok, false);
    assert.equal(badPick.error, 'not_drawer');
    assert.equal(badPick.matchId, matchId);
    assert.equal(badPick.state.phase, 'choosing');

    const chosen = drawerPack.ev.state.you.choices[2];
    const drawingDrawer = waitForEvent(drawerPack.sock, 'game:state', s => s.matchId === matchId && s.state.phase === 'drawing');
    const drawingGuesser = waitForEvent(guesserPack.sock, 'game:state', s => s.matchId === matchId && s.state.phase === 'drawing');
    const pickAck = await emitAck(drawerPack.sock, 'game:action', { matchId, type: 'choose_word', payload: { index: 2 } });
    assert.equal(pickAck.ok, true, JSON.stringify(pickAck));
    const [dd, dg] = await Promise.all([drawingDrawer, drawingGuesser]);
    assert.equal(dd.state.word, chosen.word);
    assert.equal(dd.state.category, chosen.cat);
    assert.equal(dg.state.word, undefined);
    assert.equal(dg.state.category, undefined);
    assert.equal(dg.state.you.choices, undefined);
    assert.equal(dd.state.you.isDrawer, true);
    assert.equal(dg.state.you.isDrawer, false);

    const stroke = [[120, 200, 640, 700, 2, 6], [640, 700, 300, 800, 2, 6]];
    const badDraw = await emitAck(guesserPack.sock, 'game:action', { matchId, type: 'draw', payload: { lines: stroke, append: false } });
    assert.equal(badDraw.ok, false);
    assert.equal(badDraw.error, 'not_drawer');
    assert.equal(badDraw.matchId, matchId);
    assert.equal(badDraw.state.phase, 'drawing');
    assert.deepEqual(badDraw.state.lines, []);

    const drawSeen = waitForEvent(guesserPack.sock, 'game:state', s => s.matchId === matchId && s.state.lines.length === 2);
    const drawAck = await emitAck(drawerPack.sock, 'game:action', { matchId, type: 'draw', payload: { lines: stroke, append: false } });
    assert.equal(drawAck.ok, true, JSON.stringify(drawAck));
    const drawn = await drawSeen;
    assert.deepEqual(drawn.state.lines, stroke);
    assert.equal(drawn.state.you.isDrawer, false);

    /* Wrong guess is private feedback; the drawing stays on screen. */
    const wrongSeen = waitForEvent(guesserPack.sock, 'game:state', s => s.matchId === matchId && !!s.state.you.lastGuess);
    const wrongAck = await emitAck(guesserPack.sock, 'game:action', { matchId, type: 'guess', payload: { text: 'ZZZ' } });
    assert.equal(wrongAck.ok, true, JSON.stringify(wrongAck));
    const wrong = await wrongSeen;
    assert.equal(wrong.state.phase, 'drawing');
    assert.deepEqual(wrong.state.you.lastGuess, { text: 'ZZZ', correct: false });
    assert.equal(wrong.state.you.hit, false);
    assert.deepEqual(wrong.state.lines, stroke);

    /* Correct guess ends the round for the only guesser -> reveal. */
    const revealDrawer = waitForEvent(drawerPack.sock, 'game:state', s => s.matchId === matchId && s.state.phase === 'reveal');
    const revealGuesser = waitForEvent(guesserPack.sock, 'game:state', s => s.matchId === matchId && s.state.phase === 'reveal');
    const hitAck = await emitAck(guesserPack.sock, 'game:action', { matchId, type: 'guess', payload: { text: chosen.word.toLowerCase() } });
    assert.equal(hitAck.ok, true, JSON.stringify(hitAck));
    const [rd, rg] = await Promise.all([revealDrawer, revealGuesser]);
    assert.equal(rd.state.word, chosen.word);
    assert.equal(rg.state.word, chosen.word);
    assert.equal(rg.state.category, chosen.cat);
    assert.deepEqual(rg.state.lines, stroke);
    assert.equal(rg.state.you.hit, true);
    assert.equal(rg.state.lastRound.drawerId, drawerPack.id);
    assert.equal(rg.state.lastRound.endedEarly, true);
    assert.equal(rg.state.lastRound.hits.length, 1);
    assert.equal(rg.state.lastRound.hits[0].userId, guesserPack.id);
    const guesserScore = rg.state.players.find(p => p.userId === guesserPack.id).score;
    const drawerScore = rd.state.players.find(p => p.userId === drawerPack.id).score;
    assert.equal(guesserScore >= 497 && guesserScore <= 500, true, 'guesser score with speed bonus: ' + guesserScore);
    assert.equal(drawerScore, 150);
    assert.equal(rg.state.you.gain, guesserScore);
    assert.equal(rd.state.you.isDrawer, true);
    assert.equal(rg.state.you.isDrawer, false);
    assert.equal(rd.state.lastRound.hits[0].gain, guesserScore);
    assert.equal(rd.state.lastRound.gains.find(g => g.userId === drawerPack.id).gain, 150);
    assert.equal(rd.state.you.gain, 150);
    /* The wrong-guess feedback of the guesser never reaches the drawer. */
    assert.equal(JSON.stringify(rd.state).includes('ZZZ'), false);

    /* Host cancels during reveal -> aborted game:ended and lobby with aborted lastMatch. */
    const abortedB = waitForEvent(guesserPack.sock, 'game:ended', e => e.matchId === matchId);
    const lobbyState = waitForEvent(sa, 'room:state', s => s.state === 'lobby' && s.matchCount === 1 && !!s.lastMatch);
    const cancel = await emitAck(sa, 'room:end', {});
    assert.equal(cancel.ok, true, JSON.stringify(cancel));
    const ab = await abortedB;
    assert.equal(ab.aborted, true);
    assert.equal(ab.reason, 'host_ended');
    assert.deepEqual(ab.results, []);
    const lobby = await lobbyState;
    assert.equal(lobby.lastMatch.gameId, 'drawguess');
    assert.equal(lobby.lastMatch.status, 'aborted');
    assert.equal(lobby.lastMatch.id, matchId);
    assert.equal(server.gameHub.hasSession(code), false);
  } finally {
    for (const s of sockets) { try { s.close(); } catch (e) { /* ignore */ } }
    await server.close();
  }
});



'use strict';
const { GameError, makeRng, shuffle, LineCanvas, MAX_LINE_BATCH } = require('./util');
const bank = require('../../assets/data/trivia.json').questions;
const MODES = {
  stop: ['classic', 'random', 'chaos'],
  drawguess: ['classic', 'blind', 'limited', 'lightning'],
  impostor: ['classic', 'infiltrator'],
  trivia: ['classic', 'duel', 'category', 'quick'],
  telephone: ['normal', 'imitation', 'animation', 'icebreaker', 'exquisite', 'complement', 'masterpiece', 'story', 'missing']
};
const categories = Array.from(new Set(bank.map(q => q.cat)));
const stories = ['UN GATO ABRE UNA ESCUELA DE MAGIA', 'UN ROBOT PIERDE SU MALETA EN LA LUNA', 'UN DRAGÓN ORGANIZA UNA FIESTA EN UN FARO'];
function stamp(e) { return [e.phase, e.round, e.index, e.step].join(':'); }
function withVariants(def) {
  if (!MODES[def.id]) return def;
  return { ...def, create(ctx, opts = {}) {
    const e = def.create(ctx, opts);
    let mode = (def.id === 'stop' && e.stopMode) ? e.stopMode : ((def.id === 'telephone' && e.mode) ? e.mode : 'classic');
    let locked = false, selectedCategory = categories[0], initial = stamp(e);
    const originalAction = e.action.bind(e), originalState = e.getState.bind(e), originalTick = e.tick.bind(e);
    if (def.id === 'drawguess') {
      const pick = e._pickWord.bind(e);
      e._pickWord = (index, now) => {
        pick(index, now);
        if (mode === 'lightning') e.phaseEndsAt = now + 20000;
      };
    }
    if (def.id === 'impostor') {
      const voting = e._startVoting.bind(e);
      let extraRound = false;
      e._startVoting = now => {
        if (mode === 'infiltrator' && !extraRound) {
          extraRound = true;
          e.previousClues = e.clues.slice();
          e._startClues(now);
        } else voting(now);
      };
    }
    if (def.id === 'trivia') {
      const start = e._startQuestion.bind(e);
      e._startQuestion = (index, now) => {
        start(index, now);
        if (mode === 'quick') e.phaseEndsAt = now + 7000;
      };
    }
    function select(p, now) {
      mode = p.mode;
      if (def.id === 'stop') e.configureStop(mode, p, now);
      if (def.id === 'telephone') e.configureMode(mode, p, now);
      if (def.id === 'trivia') {
        if (mode === 'category') {
          selectedCategory = categories.includes(p.category) ? p.category : categories[0];
          const rng = makeRng(ctx.seed);
          e.questions = shuffle(rng, bank.filter(q => q.cat === selectedCategory)).slice(0, 10).map(q => {
            const order = shuffle(rng, q.options.map((_, i) => i));
            return { cat: q.cat, q: q.q, options: order.map(i => q.options[i]),
              correctIndex: order.indexOf(q.correct), correctText: q.options[q.correct] };
          });
        } else if (mode === 'duel' || mode === 'quick') e.questions = e.questions.slice(0, 5);
        e.totalQuestions = e.questions.length;
        e._startQuestion(0, now);
      }
      e.touch();
    }
    e.action = (id, type, p, now) => {
      if (type === 'select_mode') {
        if (id !== opts.hostId || locked || stamp(e) !== initial || !MODES[def.id].includes(p.mode)) throw new GameError('wrong_phase', 'Ya no se puede cambiar el modo');
        select(p, now);
        initial = stamp(e);
        locked = true;
        return;
      }
      if (def.id === 'drawguess' && mode === 'limited' && type === 'draw' && Array.isArray(p.lines)) {
        p = { ...p, lines: p.lines.map(l => Array.isArray(l) ? [...l.slice(0, 4), Number(l[4]) % 2 ? 2 : 6, Math.min(4, Number(l[5]))] : l) };
      }
      const out = originalAction(id, type, p, now);
      locked = true;
      return out;
    };
    e.tick = now => {
      originalTick(now);
      if (stamp(e) !== initial) locked = true;
    };
    e.getState = id => {
      const s = originalState(id);
      s.variant = { mode, modes: MODES[def.id], canSelect: !locked && stamp(e) === initial && id === opts.hostId,
        categories: def.id === 'trivia' ? categories : undefined, category: selectedCategory };
      if (def.id === 'stop') s.variant.traditional = require('./stop-categories').TRADITIONAL;
      if (def.id === 'drawguess' && mode === 'blind' && s.you.isDrawer && s.phase === 'drawing') s.lines = [];
      if (def.id === 'impostor' && mode === 'infiltrator') s.previousClues = e.previousClues || [];
      return s;
    };
    return e;
  } };
}
module.exports = { withVariants, MODES };

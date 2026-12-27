'use strict';
const { GameError, makeRng, shuffle, LineCanvas, MAX_LINE_BATCH } = require('./util');
const bank = require('../../assets/data/trivia.json').questions;
const MODES = {
  stop: ['classic', 'chaos'],
  drawguess: ['classic', 'blind', 'limited', 'lightning'],
  impostor: ['classic', 'infiltrator'],
  trivia: ['classic', 'duel', 'category', 'quick'],
  telephone: ['classic', 'story', 'monster', 'chain']
};
const categories = Array.from(new Set(bank.map(q => q.cat)));
const stories = ['UN GATO ABRE UNA ESCUELA DE MAGIA', 'UN ROBOT PIERDE SU MALETA EN LA LUNA', 'UN DRAGÓN ORGANIZA UNA FIESTA EN UN FARO'];
function stamp(e) { return [e.phase, e.round, e.index, e.step].join(':'); }
function withVariants(def) {
  if (!MODES[def.id]) return def;
  return { ...def, create(ctx, opts = {}) {
    const e = def.create(ctx, opts);
    let mode = 'classic', locked = false, selectedCategory = categories[0], initial = stamp(e);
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
    if (def.id === 'telephone') {
      const start = e._startStep.bind(e);
      e._startStep = (step, now) => {
        start(step, now);
        if (mode === 'monster') { e.phase = 'drawing'; e.phaseEndsAt = now + 60000; }
      };
      const finish = e._finishStep.bind(e);
      e._finishStep = now => {
        if (mode === 'monster') {
          for (const id of e.activeIds()) {
            if (e.works.has(id) || e.submissions.has(id)) continue;
            const prev = e._chainFor(id).items.at(-1);
            if (prev.type !== 'drawing') continue;
            const work = new LineCanvas();
            for (let i = 0; i < prev.lines.length; i += MAX_LINE_BATCH) work.draw(prev.lines.slice(i, i + MAX_LINE_BATCH), false);
            e.works.set(id, work);
          }
        }
        finish(now);
      };
    }
    function select(p, now) {
      mode = p.mode;
      if (def.id === 'stop') e.configureStop(mode, p, now);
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
      if (def.id === 'telephone') {
        const rng = makeRng(ctx.seed);
        const prompts = mode === 'monster' ? ['UN MONSTRUO COLECTIVO'] :
          mode === 'story' ? stories : mode === 'chain' ? ['UNA AVENTURA EN EL BOSQUE', 'UN VIAJE EN TREN A LAS ESTRELLAS', 'UNA FIESTA SORPRESA'] : null;
        if (prompts) {
          e.chains.forEach((chain, i) => {
            const text = prompts[i % prompts.length];
            chain.items[0].text = text;
            e.prompts[chain.origin] = text;
          });
        }
        if (mode === 'monster') e._startStep(0, now);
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
      if (def.id === 'telephone' && mode === 'monster' && s.phase === 'drawing') {
        const chain = e._chainFor(id), prev = chain.items[chain.items.length - 1];
        s.you.input = { type: 'prompt', text: 'Añade una parte al monstruo colectivo', blank: false };
        if (!s.you.workLines.length && prev.type === 'drawing') s.you.workLines = prev.lines.map(l => l.slice());
      }
      return s;
    };
    return e;
  } };
}
module.exports = { withVariants, MODES };

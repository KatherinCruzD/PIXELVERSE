'use strict';
/* PIXELVERSE — TELÉFONO ILUSTRADO (estilo Gartic Phone, autoritativo, 2–8 jugadores).
   Every player owns an album (chain). Chains rotate every step:
     at step s, player order[j] works on chain ((j - s) % N + N) % N.
   Turn 1 is player-authored (no forced fixed words in Normal mode).
   9 real modes:
     normal, imitation, animation, icebreaker, exquisite,
     complement, masterpiece, story, missing.
   Reveal (album presentation) has NO forced timer: the host advances step by step
   and album by album, then finishes to trigger match results & Supabase persistence. */
const { BaseGame } = require('./base');
const {
  GameError, makeRng, shuffle, cleanText, normalizeWord, levenshtein, rankResults, LineCanvas,
  MAX_LINES, MAX_LINE_BATCH
} = require('./util');

const DRAWING_POINTS = 100;
const TEXT_BASE = 100;
const GUESS_EXACT = 600;
const GUESS_CLOSE = 300;
const MAX_TEXT_LEN = 90;
const MAX_IMAGE_CHARS = 180000;
const IMAGE_DATA_URL_RE = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;

const TELEPHONE_MODES = Object.freeze([
  { id: 'normal', label: 'Normal', desc: 'Escribe una frase libre y alterna dibujar y adivinar.' },
  { id: 'imitation', label: 'Imitación', desc: 'Dibuja algo libre y los demás intentan copiarlo cada vez más rápido.' },
  { id: 'animation', label: 'Animación', desc: 'Dibuja fotogramas con capa fantasma (onion skin) para reproducir en bucle.' },
  { id: 'icebreaker', label: 'Rompehielos', desc: 'Responde una pregunta divertida inicial y luego dibuja y adivina.' },
  { id: 'exquisite', label: 'Cadáver Exquisito', desc: 'Dibuja por secciones (cabeza, torso, piernas) viendo solo la franja guía.' },
  { id: 'complement', label: 'Complementar', desc: 'Empieza un dibujo incompleto y el siguiente lo continúa en el mismo lienzo.' },
  { id: 'masterpiece', label: 'Obra Maestra', desc: 'Modo sin límite de tiempo para dibujar con calma.' },
  { id: 'story', label: 'Historia', desc: 'Encadena una historia leyendo únicamente el paso anterior.' },
  { id: 'missing', label: 'Falta una parte', desc: 'Dibuja una escena y el siguiente completa la zona borrada o la adivina.' }
]);

const VALID_MODE_IDS = new Set(TELEPHONE_MODES.map(m => m.id));

const SPEED_CONFIG = Object.freeze({
  fast: { writingMs: 30000, drawingMs: 45000 },
  normal: { writingMs: 45000, drawingMs: 75000 },
  slow: { writingMs: 75000, drawingMs: 120000 },
  unlimited: { writingMs: null, drawingMs: null }
});

const IMITATION_DECAY = [1, 1, 0.75, 0.6, 0.45, 0.35];
const MASK_ZONES = ['left', 'right', 'top', 'bottom', 'center'];
const EXQUISITE_SECTIONS = ['Cabeza', 'Torso', 'Piernas', 'Zapatos y fondo', 'Detalles extra', 'Toque final'];

const ICEBREAKER_QUESTIONS = [
  '¿Qué animal serías si pudieras volar y nadar?',
  '¿Cuál sería tu superpoder más inútil?',
  '¿Qué objeto llevarías sí o sí a una isla desierta?',
  '¿Cómo sería tu mascota inventada?',
  '¿Qué harías si despiertas siendo gigante?',
  '¿Qué comida absurda inventarías?',
  '¿Cuál es la excusa más rara para llegar tarde?',
  '¿Qué vehículo fantástico te gustaría conducir?',
  '¿Qué encontrarías dentro de un cofre alienígena?',
  '¿Cómo se vería tu casa ideal en otro planeta?',
  '¿Qué traje usarías para una fiesta en la luna?',
  '¿Qué invento haría tu mañana más fácil?',
  '¿Qué monstruo viviría debajo de tu cama?',
  '¿Cuál sería el nombre y logo de tu banda?',
  '¿Qué deporte olímpico absurdo inventarías?',
  '¿Qué le regalarías a un robot en su cumpleaños?',
  '¿Cómo sería un parque de diversiones submarino?',
  '¿Qué personaje histórico iría contigo de viaje?',
  '¿Qué criatura cuidaría tu castillo secreto?',
  '¿Cómo celebrarías el fin de un apocalipsis de caramelos?',
  '¿Qué objeto cotidiano cobraría vida para ayudarte?',
  '¿Cómo sería el villano de tus sueños?',
  '¿Qué te gustaría encontrar al final de un arcoíris?',
  '¿Qué profesión tendrías en el año 3000?'
];

/* Pure guess scoring against the chain's original prompt/first text. */
function guessScore(rawGuess, prompt) {
  const text = cleanText(rawGuess, MAX_TEXT_LEN);
  const guessNorm = normalizeWord(text);
  const answerNorm = normalizeWord(prompt);
  if (!guessNorm) return { points: 0, exact: false, close: false, blank: true };
  if (answerNorm && guessNorm === answerNorm) return { points: GUESS_EXACT, exact: true, close: false, blank: false };
  const dist = levenshtein(guessNorm, answerNorm);
  const limit = Math.max(1, Math.floor(answerNorm.length / 4));
  if (answerNorm.length >= 3 && dist <= limit) {
    return { points: GUESS_CLOSE, exact: false, close: true, blank: false };
  }
  return { points: TEXT_BASE, exact: false, close: false, blank: false };
}

function normalizeMode(raw) {
  return VALID_MODE_IDS.has(raw) ? raw : 'normal';
}

function normalizeSpeed(raw) {
  return Object.hasOwn(SPEED_CONFIG, raw) ? raw : 'normal';
}

function validateImageDataUrl(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'string') throw new GameError('invalid_image', 'Imagen no válida');
  if (raw.length > MAX_IMAGE_CHARS) throw new GameError('image_too_large', 'La imagen es demasiado pesada; intenta simplificar el dibujo');
  if (!IMAGE_DATA_URL_RE.test(raw)) throw new GameError('invalid_image', 'Formato de imagen no permitido (usa WebP o PNG)');
  return raw;
}

class TelephoneGame extends BaseGame {
  constructor(ctx, opts = {}) {
    super(ctx, opts);
    this.rng = makeRng((ctx.seed ^ 0x5a17e1c3) >>> 0);
    this.hostId = opts.hostId || this.playerIds[0];
    this.order = shuffle(this.rng, this.playerIds);
    const gOpts = (opts && opts.gameOptions) || {};
    this.mode = normalizeMode(gOpts.telephoneMode);
    this.speed = normalizeSpeed(gOpts.telephoneSpeed);
    const reqRounds = Math.floor(Number(gOpts.telephoneRounds));
    this.requestedRounds = (Number.isFinite(reqRounds) && reqRounds >= 3 && reqRounds <= 6) ? reqRounds : 0;

    this.scores = {};
    this.exactCount = {};
    this.closeCount = {};
    for (const id of this.playerIds) {
      this.scores[id] = 0;
      this.exactCount[id] = 0;
      this.closeCount[id] = 0;
    }

    this.revealAlbum = 0;
    this.revealStep = 0;
    this._setupMatch(this.startedAt);
  }

  _computeTotalSteps() {
    const n = this.order.length;
    if (this.requestedRounds > 0) return this.requestedRounds;
    if (this.mode === 'animation') return Math.max(n, 4);
    if (this.mode === 'story') return Math.max(n, 4);
    return Math.max(n, 3);
  }

  _stepSpec(step) {
    switch (this.mode) {
      case 'imitation':
        return step === 0
          ? { phase: 'drawing', kind: 'free_draw', meta: { copyRef: false } }
          : { phase: 'drawing', kind: 'copy_draw', meta: { copyRef: true } };
      case 'animation':
        return step === 0
          ? { phase: 'drawing', kind: 'anim_first', meta: { onionSkin: false } }
          : { phase: 'drawing', kind: 'anim_frame', meta: { onionSkin: true } };
      case 'icebreaker':
        if (step === 0) return { phase: 'writing', kind: 'icebreaker_answer', meta: {} };
        return step % 2 === 1
          ? { phase: 'drawing', kind: 'draw_prompt', meta: {} }
          : { phase: 'writing', kind: 'guess', meta: {} };
      case 'exquisite':
        return {
          phase: 'drawing',
          kind: 'exquisite_section',
          meta: {
            section: EXQUISITE_SECTIONS[step] || `Parte ${step + 1}`,
            sectionIndex: step,
            guideEdge: step > 0 ? 'bottom' : null
          }
        };
      case 'complement':
        return step === 0
          ? { phase: 'drawing', kind: 'complement_start', meta: { preloadedCanvas: false } }
          : { phase: 'drawing', kind: 'complement_continue', meta: { preloadedCanvas: true } };
      case 'story':
        if (step === 0) return { phase: 'writing', kind: 'story_start', meta: {} };
        if (step === 1) return { phase: 'writing', kind: 'story_continue', meta: {} };
        return step % 2 === 0
          ? { phase: 'drawing', kind: 'story_illustrate', meta: {} }
          : { phase: 'writing', kind: 'story_continue', meta: {} };
      case 'missing': {
        const mod = step % 3;
        if (mod === 0) return { phase: 'drawing', kind: 'missing_draw', meta: {} };
        if (mod === 1) return { phase: 'drawing', kind: 'missing_complete', meta: { needsMask: true } };
        return { phase: 'writing', kind: 'guess', meta: {} };
      }
      case 'masterpiece':
      case 'normal':
      default:
        if (step === 0) return { phase: 'writing', kind: 'write_prompt', meta: {} };
        return step % 2 === 1
          ? { phase: 'drawing', kind: 'draw_prompt', meta: {} }
          : { phase: 'writing', kind: 'guess', meta: {} };
    }
  }

  _durationFor(phase, step) {
    if (this.mode === 'masterpiece' || this.speed === 'unlimited') return null;
    const cfg = SPEED_CONFIG[this.speed] || SPEED_CONFIG.normal;
    let base = phase === 'drawing' ? cfg.drawingMs : cfg.writingMs;
    if (base == null) return null;
    if (this.mode === 'imitation' && phase === 'drawing' && step > 0) {
      const factor = IMITATION_DECAY[Math.min(step, IMITATION_DECAY.length - 1)];
      base = Math.max(15000, Math.round(base * factor));
    }
    return base;
  }

  _setupMatch(now) {
    this.totalSteps = this._computeTotalSteps();
    const qs = shuffle(this.rng, ICEBREAKER_QUESTIONS);
    this.chains = this.order.map((origin, idx) => {
      const question = this.mode === 'icebreaker' ? qs[idx % qs.length] : null;
      return {
        origin,
        question,
        items: [],
        lastMaskZone: null
      };
    });
    this.revealAlbum = 0;
    this.revealStep = 0;
    this._startStep(0, now);
  }

  configureMode(mode, options = {}, now) {
    this.mode = normalizeMode(mode);
    if (options.speed) this.speed = normalizeSpeed(options.speed);
    if (options.rounds !== undefined) {
      const r = Math.floor(Number(options.rounds));
      this.requestedRounds = (Number.isFinite(r) && r >= 3 && r <= 6) ? r : 0;
    }
    this._setupMatch(now);
  }

  _startStep(step, now) {
    const spec = this._stepSpec(step);
    this.step = step;
    this.phase = spec.phase;
    this.stepKind = spec.kind;
    this.stepMeta = { ...(spec.meta || {}) };
    const dur = this._durationFor(spec.phase, step);
    this.phaseEndsAt = dur == null ? null : (now + dur);

    const n = this.order.length;
    this.assign = new Map();
    for (let j = 0; j < n; j++) {
      const uid = this.order[j];
      this.assign.set(uid, ((j - step) % n + n) % n);
    }

    // Assign deterministic mask zone per chain for "missing" mode completion steps
    if (this.stepMeta.needsMask) {
      for (const chain of this.chains) {
        const pick = MASK_ZONES[Math.floor(this.rng() * MASK_ZONES.length)];
        chain.lastMaskZone = pick;
      }
    }

    this.works = new Map(); // userId -> { lines: LineCanvas, image: string|null }
    this.draftsText = new Map();
    this.submissions = new Map();
    this.touch();
  }

  _chainFor(userId) {
    const c = this.assign.get(userId);
    return this.chains[c == null ? 0 : c];
  }

  _allConnectedSubmitted() {
    const connected = this.connectedIds();
    if (!connected.length) return false;
    return connected.every(id => this.submissions.has(id));
  }

  _workFor(userId) {
    let w = this.works.get(userId);
    if (!w) {
      w = { canvas: new LineCanvas(), image: null };
      this.works.set(userId, w);
    }
    return w;
  }

  _replaceCanvas(work, rawLines) {
    if (!Array.isArray(rawLines)) throw new GameError('invalid_lines', 'Trazos no válidos');
    if (rawLines.length > MAX_LINES) throw new GameError('drawing_full', 'El lienzo está lleno');
    const next = new LineCanvas();
    for (let i = 0; i < rawLines.length; i += MAX_LINE_BATCH) {
      next.draw(rawLines.slice(i, i + MAX_LINE_BATCH), false);
    }
    work.canvas = next;
  }

  _finishStep(now) {
    if (this.phase !== 'drawing' && this.phase !== 'writing') return;
    const isDrawing = this.phase === 'drawing';
    const step = this.step;
    const kind = this.stepKind;

    for (const uid of this.activeIds()) {
      const chain = this._chainFor(uid);
      const actor = this.player(uid);
      if (isDrawing) {
        const sub = this.submissions.get(uid);
        let lines = [];
        let image = null;
        if (sub && sub.type === 'drawing') {
          lines = sub.lines || [];
          image = sub.image || null;
        } else {
          const w = this.works.get(uid);
          lines = w ? w.canvas.flat() : [];
          image = w ? w.image : null;
        }
        const blank = !image && lines.length === 0;
        const points = blank ? 0 : DRAWING_POINTS;
        if (points) this.scores[uid] = (this.scores[uid] || 0) + points;
        chain.items.push({
          type: 'drawing',
          kind,
          step,
          userId: uid,
          name: actor.name,
          avatar: actor.avatar,
          lines,
          image,
          blank,
          points,
          section: this.stepMeta.section || null,
          maskZone: this.stepMeta.needsMask ? chain.lastMaskZone : null
        });
      } else {
        const sub = this.submissions.get(uid);
        const rawText = (sub && sub.type === 'text') ? sub.text : (this.draftsText.get(uid) || '');
        const text = cleanText(rawText, MAX_TEXT_LEN);
        const blank = !text || !normalizeWord(text);
        let points = blank ? 0 : TEXT_BASE;
        let exact = false;
        let close = false;
        if (!blank && kind === 'guess' && chain.items.length > 0 && chain.items[0].type === 'text' && chain.items[0].text) {
          const gs = guessScore(text, chain.items[0].text);
          points = gs.points;
          exact = gs.exact;
          close = gs.close;
        }
        if (points) this.scores[uid] = (this.scores[uid] || 0) + points;
        if (exact) this.exactCount[uid] = (this.exactCount[uid] || 0) + 1;
        if (close) this.closeCount[uid] = (this.closeCount[uid] || 0) + 1;
        chain.items.push({
          type: 'text',
          kind,
          step,
          userId: uid,
          name: actor.name,
          avatar: actor.avatar,
          text: blank ? '' : text,
          question: kind === 'icebreaker_answer' ? chain.question : null,
          blank,
          points,
          exact,
          close
        });
      }
    }

    if (step + 1 >= this.totalSteps) this._enterReveal();
    else this._startStep(step + 1, now);
  }

  _enterReveal() {
    this.phase = 'reveal';
    this.phaseEndsAt = null; // Host controls album presentation (NO forced timer)
    this.revealAlbum = 0;
    this.revealStep = 0;
    this.touch();
  }

  _requireHost(userId) {
    if (userId !== this.hostId) {
      throw new GameError('not_host', 'Solo el anfitrión puede controlar la presentación');
    }
  }

  /* ---------------- actions ---------------- */

  action(userId, type, payload, now) {
    if (this.finished) throw new GameError('match_finished', 'La partida ya terminó');
    this.requirePlayer(userId);
    if (this._left.has(userId)) throw new GameError('left_match', 'Has abandonado esta partida');
    const p = payload && typeof payload === 'object' ? payload : {};

    if (type === 'draft_drawing') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'Ahora no se está dibujando');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu dibujo');
      const w = this._workFor(userId);
      if (p.image !== undefined) {
        w.image = validateImageDataUrl(p.image);
      }
      if (p.lines !== undefined) {
        if (p.replace === true) this._replaceCanvas(w, p.lines);
        else w.canvas.draw(p.lines, !!p.append);
      }
      return;
    }

    if (type === 'submit_drawing') {
      if (this.phase !== 'drawing') throw new GameError('wrong_phase', 'Ahora no se está dibujando');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu dibujo');
      const w = this._workFor(userId);
      if (p.image !== undefined) {
        w.image = validateImageDataUrl(p.image);
      }
      if (p.lines !== undefined) {
        if (p.replace === true) this._replaceCanvas(w, p.lines);
        else if (Array.isArray(p.lines) && p.lines.length > 0) w.canvas.draw(p.lines, !!p.append);
      }
      const lines = p.blank ? [] : w.canvas.flat();
      const image = p.blank ? null : w.image;
      this.submissions.set(userId, { type: 'drawing', lines, image, blank: !image && lines.length === 0 });
      if (this._allConnectedSubmitted()) this._finishStep(now);
      else this.touch();
      return;
    }

    if (type === 'draft_text' || type === 'draft_guess') {
      if (this.phase !== 'writing') throw new GameError('wrong_phase', 'Ahora no se está escribiendo');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu texto');
      const text = cleanText(p.text, MAX_TEXT_LEN);
      if (text) this.draftsText.set(userId, text);
      else this.draftsText.delete(userId);
      return;
    }

    if (type === 'submit_text' || type === 'guess') {
      if (this.phase !== 'writing') throw new GameError('wrong_phase', 'Ahora no se está escribiendo');
      if (this.submissions.has(userId)) throw new GameError('already_submitted', 'Ya enviaste tu texto');
      const text = cleanText(p.text, MAX_TEXT_LEN);
      if (!text || !normalizeWord(text)) throw new GameError('invalid_guess', 'Escribe una frase o respuesta válida');
      this.submissions.set(userId, { type: 'text', text });
      if (this._allConnectedSubmitted()) this._finishStep(now);
      else this.touch();
      return;
    }

    if (type === 'force_advance') {
      if (this.phase !== 'writing' && this.phase !== 'drawing') {
        throw new GameError('wrong_phase', 'No hay un turno activo para avanzar');
      }
      this._requireHost(userId);
      this._finishStep(now);
      return;
    }

    /* Host-controlled album presentation (no forced timer) */
    if (type === 'reveal_next') {
      if (this.phase !== 'reveal') throw new GameError('wrong_phase', 'La presentación no está activa');
      this._requireHost(userId);
      const chain = this.chains[this.revealAlbum];
      const maxStep = chain ? Math.max(0, chain.items.length - 1) : 0;
      if (this.revealStep < maxStep) {
        this.revealStep += 1;
        this.touch();
      } else if (this.revealAlbum < this.chains.length - 1) {
        this.revealAlbum += 1;
        this.revealStep = 0;
        this.touch();
      } else {
        this.finish('chains_complete');
      }
      return;
    }

    if (type === 'reveal_prev') {
      if (this.phase !== 'reveal') throw new GameError('wrong_phase', 'La presentación no está activa');
      this._requireHost(userId);
      if (this.revealStep > 0) {
        this.revealStep -= 1;
        this.touch();
      } else if (this.revealAlbum > 0) {
        this.revealAlbum -= 1;
        const prevChain = this.chains[this.revealAlbum];
        this.revealStep = prevChain ? Math.max(0, prevChain.items.length - 1) : 0;
        this.touch();
      }
      return;
    }

    if (type === 'reveal_album') {
      if (this.phase !== 'reveal') throw new GameError('wrong_phase', 'La presentación no está activa');
      this._requireHost(userId);
      const idx = Number(p.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= this.chains.length) {
        throw new GameError('invalid_action', 'Álbum fuera de rango');
      }
      this.revealAlbum = idx;
      const chain = this.chains[idx];
      this.revealStep = p.showAll ? Math.max(0, chain.items.length - 1) : 0;
      this.touch();
      return;
    }

    if (type === 'reveal_all_steps') {
      if (this.phase !== 'reveal') throw new GameError('wrong_phase', 'La presentación no está activa');
      this._requireHost(userId);
      const chain = this.chains[this.revealAlbum];
      this.revealStep = chain ? Math.max(0, chain.items.length - 1) : 0;
      this.touch();
      return;
    }

    if (type === 'finish_reveal') {
      if (this.phase !== 'reveal') throw new GameError('wrong_phase', 'La presentación no está activa');
      this._requireHost(userId);
      this.finish('chains_complete');
      return;
    }

    throw new GameError('invalid_action', 'Acción no válida');
  }

  tick(now) {
    if (this.finished) return;
    if (this.phase === 'writing' || this.phase === 'drawing') {
      if (this._allConnectedSubmitted()) { this._finishStep(now); return; }
      if (this.phaseEndsAt != null && now >= this.phaseEndsAt) this._finishStep(now);
    }
    // reveal has NO automatic timer — controlled strictly by the host
  }

  onLeave(userId, now) {
    super.onLeave(userId, now);
    if (this.finished) return;
    if (this.activeIds().length < 2) {
      this.finish('player_left');
      return;
    }
    if (this.hostId === userId) {
      const next = this.connectedIds()[0] || this.activeIds()[0];
      if (next) this.hostId = next;
    }
    if ((this.phase === 'writing' || this.phase === 'drawing') && this._allConnectedSubmitted()) {
      this._finishStep(now);
    } else {
      this.touch();
    }
  }

  /* ---------------- views / results ---------------- */

  _playersView() {
    return this.players.map(p => {
      const id = p.userId;
      return {
        userId: id,
        name: p.name,
        avatar: p.avatar,
        connected: !this._left.has(id) && this._connected.get(id) !== false,
        left: this._left.has(id),
        isHost: id === this.hostId,
        score: this.scores[id] || 0,
        scoreLabel: 'pts',
        submitted: this.submissions.has(id)
      };
    });
  }

  _chainsView() {
    return this.chains.map((chain, c) => {
      const origin = this.player(chain.origin);
      return {
        index: c,
        originId: chain.origin,
        originName: origin ? origin.name : 'JUGADOR',
        originAvatar: origin ? origin.avatar : 'astro',
        question: chain.question || null,
        items: chain.items.map((it, i) => ({
          index: i,
          type: it.type,
          kind: it.kind || it.type,
          text: it.text || '',
          question: it.question || null,
          image: it.image || null,
          lines: it.lines ? it.lines.map(l => l.slice()) : null,
          blank: !!it.blank,
          points: it.points || 0,
          exact: !!it.exact,
          close: !!it.close,
          section: it.section || null,
          maskZone: it.maskZone || null,
          userId: it.userId || null,
          name: it.name || null,
          avatar: it.avatar || null
        }))
      };
    });
  }

  getState(userId) {
    const hostPlayer = this.player(this.hostId);
    const state = {
      phase: this.phase,
      mode: this.mode,
      speed: this.speed,
      step: this.step,
      totalSteps: this.totalSteps,
      displayStep: this.phase === 'reveal' ? this.totalSteps : this.step + 1,
      stepKind: this.stepKind,
      hostId: this.hostId,
      hostName: hostPlayer ? hostPlayer.name : null,
      isHost: userId === this.hostId,
      endsAt: this.phaseEndsAt,
      players: this._playersView(),
      you: {
        submitted: this.submissions.has(userId),
        isHost: userId === this.hostId,
        step: this.step
      }
    };

    if (this.phase !== 'reveal') {
      const chain = this._chainFor(userId);
      const prev = chain.items.length ? chain.items[chain.items.length - 1] : null;
      const stepMeta = { ...(this.stepMeta || {}) };
      if (this.stepKind === 'icebreaker_answer') stepMeta.question = chain.question;
      if (stepMeta.needsMask) stepMeta.maskZone = chain.lastMaskZone;
      state.stepMeta = stepMeta;

      if (prev) {
        const input = { type: prev.type, kind: prev.kind, blank: !!prev.blank };
        if (prev.type === 'drawing') {
          input.image = prev.image || null;
          input.lines = prev.lines ? prev.lines.map(l => l.slice()) : [];
          input.section = prev.section || null;
        } else {
          input.text = prev.text || '';
          input.question = prev.question || null;
        }
        state.you.input = input;
      } else {
        state.you.input = { type: 'start', blank: false, question: stepMeta.question || null };
      }

      if (this.phase === 'drawing') {
        const sub = this.submissions.get(userId);
        const w = this.works.get(userId);
        state.you.workImage = sub && sub.type === 'drawing' ? sub.image : (w ? w.image : null);
        state.you.workLines = sub && sub.type === 'drawing'
          ? (sub.lines || []).map(l => l.slice())
          : (w ? w.canvas.flat() : []);
      } else {
        const sub = this.submissions.get(userId);
        state.you.draftText = sub && sub.type === 'text'
          ? sub.text
          : (this.draftsText.get(userId) || '');
      }
    } else {
      const curChain = this.chains[this.revealAlbum] || { items: [] };
      state.reveal = {
        album: this.revealAlbum,
        step: this.revealStep,
        totalAlbums: this.chains.length,
        totalStepsInAlbum: curChain.items.length
      };
      state.chains = this._chainsView();
    }

    if (this.finished) state.results = this.getResults();
    return state;
  }

  getResults() {
    const rows = rankResults(
      this.players.map(p => ({ ...p, left: this._left.has(p.userId) })),
      p => this.scores[p.userId] || 0
    );
    return rows.map(r => ({
      ...r,
      scoreLabel: 'pts',
      detail: r.outcome === 'dnf'
        ? 'Abandonó la partida'
        : `Exactos: ${this.exactCount[r.userId] || 0} · Cercanos: ${this.closeCount[r.userId] || 0}`
    }));
  }
}

module.exports = {
  id: 'telephone',
  title: 'TELÉFONO ILUSTRADO',
  minPlayers: 2,
  maxPlayers: 8,
  create(ctx, opts) { return new TelephoneGame(ctx, opts); },
  TelephoneGame,
  TELEPHONE_MODES,
  SPEED_CONFIG,
  ICEBREAKER_QUESTIONS,
  guessScore,
  validateImageDataUrl,
  DRAWING_POINTS,
  TEXT_BASE,
  GUESS_EXACT,
  GUESS_CLOSE,
  MAX_IMAGE_CHARS
};

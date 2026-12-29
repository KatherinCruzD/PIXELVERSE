/* PIXELVERSE — core: state, audio, chrome, shared UI, effects */
(function () {
  'use strict';
  const D = window.PV_DATA, ART = window.PV_ART;
  const PV = (window.PV = {});
  PV.D = D; PV.ART = ART;
  PV.VERSION = '2.10.0';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  PV.$ = $; PV.$$ = $$;
  PV.icon = ART.icon;
  PV.sprite = ART.spriteSVG;
  PV.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  PV.fmt = n => new Intl.NumberFormat('es-ES').format(Math.round(n || 0));
  PV.fmtDate = ts => new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
  PV.gameById = id => D.GAMES.find(g => g.id === id);
  PV.catById = id => D.CATEGORIES.find(c => c.id === id);
  PV.gamesByCat = cat => D.GAMES.filter(g => g.categories.includes(cat));

  /* ---------------- route cleanup registry ---------------- */
  const cleanups = [];
  PV.onCleanup = fn => { if (typeof fn === 'function') cleanups.push(fn); return fn; };
  PV._cleanup = function () {
    while (cleanups.length) {
      const fn = cleanups.pop();
      try { fn(); } catch (e) { console.error('[cleanup]', e); }
    }
  };

  /* ---------------- state ---------------- */
  const KEY = 'pixelverse_state_v2';
  const XP_PER_LEVEL = 500;

  /* New profiles start clean: real progression only (no pre-seeded fake records or generic name). */
  function freshState() {
    const best = {}, playCounts = {}, winsByGame = {};
    D.GAMES.forEach(g => { best[g.id] = 0; playCounts[g.id] = 0; winsByGame[g.id] = 0; });
    return {
      userId: null, name: '', email: null, isGuest: true, avatar: 'astro',
      xp: 0, level: 1, coins: 0, gamesPlayed: 0, wins: 0, comboBest: 0,
      best, playCounts, winsByGame, visits: {}, lastPlayed: null, favorites: [], achievements: {},
      cosmetics: {
        palette: 'astral',
        expression: 'happy',
        accessory: 'none',
        frame: 'default',
        banner: 'obsidian',
        title: 'viajero',
        nameStyle: 'default'
      },
      settings: {
        sfx: true, music: false, animations: true, scanlines: false, particles: true,
        performance: false, theme: 'neon'
      }
    };
  }
  PV.freshState = freshState;

  function validName(name) {
    return typeof name === 'string' && /^[A-Z0-9_-]{3,16}$/.test(name.toUpperCase());
  }
  PV.validName = validName;

  function load() {
    const d = freshState();
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return d;
      const s = JSON.parse(raw);
      const validIds = new Set(D.GAMES.map(g => g.id));
      const best = { ...d.best }, playCounts = { ...d.playCounts }, winsByGame = { ...d.winsByGame };
      Object.keys(s.best || {}).forEach(k => { if (validIds.has(k)) best[k] = Math.max(0, Number(s.best[k]) || 0); });
      Object.keys(s.playCounts || {}).forEach(k => { if (validIds.has(k)) playCounts[k] = Math.max(0, Number(s.playCounts[k]) || 0); });
      Object.keys(s.winsByGame || {}).forEach(k => { if (validIds.has(k)) winsByGame[k] = Math.max(0, Number(s.winsByGame[k]) || 0); });
      const visits = {};
      Object.keys(s.visits || {}).forEach(k => { if (validIds.has(k)) visits[k] = true; });
      const rawName = validName(s.name) ? s.name.toUpperCase() : '';
      const cleanName = rawName === 'JUGADOR_01' ? '' : rawName;
      return {
        ...d, ...s,
        userId: typeof s.userId === 'string' && s.userId ? s.userId : null,
        name: cleanName,
        email: typeof s.email === 'string' && s.email ? s.email : null,
        isGuest: s.isGuest !== false,
        xp: Math.max(0, Number(s.xp) || 0),
        level: Math.max(1, Number(s.level) || 1),
        coins: Math.max(0, Number(s.coins) || 0),
        gamesPlayed: Math.max(0, Number(s.gamesPlayed) || 0),
        wins: Math.max(0, Number(s.wins) || 0),
        comboBest: Math.max(0, Number(s.comboBest) || 0),
        lastPlayed: validIds.has(s.lastPlayed) ? s.lastPlayed : null,
        settings: { ...d.settings, ...(s.settings || {}) },
        cosmetics: { ...d.cosmetics, ...(s.cosmetics || {}) },
        best, playCounts, winsByGame, visits,
        achievements: (s.achievements && typeof s.achievements === 'object') ? s.achievements : {},
        favorites: Array.isArray(s.favorites) ? s.favorites.filter((id, i, a) => validIds.has(id) && a.indexOf(id) === i) : []
      };
    } catch (e) { return d; }
  }
  const state = PV.state = load();
  PV.save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  PV.resetState = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
  PV.resetUserProgress = () => {
    const keepSettings = { ...(state.settings || {}) };
    const clean = freshState();
    clean.settings = { ...clean.settings, ...keepSettings };
    Object.keys(state).forEach(k => delete state[k]);
    Object.assign(state, clean);
    PV.save();
  };

  PV.levelInfo = xp => {
    xp = xp == null ? state.xp : xp;
    const level = Math.floor(xp / XP_PER_LEVEL) + 1;
    const into = xp % XP_PER_LEVEL;
    return { level, into, need: XP_PER_LEVEL, pct: Math.round(into / XP_PER_LEVEL * 100), title: D.LEVEL_TITLES[Math.min(level - 1, D.LEVEL_TITLES.length - 1)] };
  };
  PV.totalScore = () => Object.values(state.best).reduce((a, b) => a + (b || 0), 0);

  /* ---------------- audio ---------------- */
  const Audio = PV.audio = {
    ctx: null, master: null, musicTimer: null, musicStep: 0,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.22;
        this.master.connect(this.ctx.destination);
      } catch (e) {}
    },
    /* All notes are scheduled against AudioContext.currentTime (no per-note timers). */
    tone(freq, dur, type, vol, endFreq, offset) {
      if (!this.ctx || !state.settings.sfx) return;
      const t = this.ctx.currentTime + (offset || 0);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, t);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol == null ? 0.12 : vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    sfx(name) {
      if (!state.settings.sfx) return;
      this.init();
      switch (name) {
        case 'click': this.tone(520, 0.05, 'square', 0.09); break;
        case 'hover': this.tone(900, 0.03, 'sine', 0.03); break;
        case 'shoot': this.tone(880, 0.06, 'sawtooth', 0.06, 620); break;
        case 'hit': this.tone(240, 0.09, 'square', 0.1, 120); break;
        case 'coin':
          this.tone(880, 0.06, 'square', 0.09);
          this.tone(1320, 0.08, 'square', 0.08, null, 0.055);
          break;
        case 'jump': this.tone(420, 0.12, 'square', 0.08, 760); break;
        case 'land': this.tone(180, 0.06, 'sine', 0.06); break;
        case 'bad': this.tone(140, 0.18, 'sawtooth', 0.09, 80); break;
        case 'lose': this.tone(220, 0.3, 'sawtooth', 0.1, 70); break;
        case 'clear':
          this.tone(660, 0.07, 'square', 0.09);
          this.tone(990, 0.1, 'square', 0.08, null, 0.06);
          break;
        case 'win':
          [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.16, 'square', 0.09, null, i * 0.09));
          break;
        default: this.tone(440, 0.05, 'square', 0.07);
      }
    },
    startMusic() {
      if (this.musicTimer) return;
      if (!state.settings.music || !state.settings.sfx) return;
      this.init();
      if (!this.ctx) return;
      const notes = [130.8, 155.6, 196, 261.6, 196, 155.6, 174.6, 220];
      const bass = [65.4, 65.4, 77.8, 87.3, 65.4, 65.4, 58.3, 58.3];
      this.musicStep = 0;
      const step = () => {
        if (!state.settings.music || !state.settings.sfx) return;
        const i = this.musicStep % notes.length;
        this.tone(notes[i], 0.24, 'triangle', 0.028);
        if (i % 2 === 0) this.tone(bass[i], 0.5, 'sine', 0.035);
        this.musicStep++;
      };
      step();
      this.musicTimer = setInterval(step, 300);
    },
    stopMusic() { if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; } }
  };
  PV.sfx = n => Audio.sfx(n);

  /* ---------------- toasts ---------------- */
  PV.toast = function (opts) {
    const root = $('#toasts'); if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.setProperty('--t', opts.color || 'var(--a1)');
    el.innerHTML = `<div class="toast-ico">${PV.icon(opts.icon || 'spark', 18)}</div>
      <div class="toast-body"><b>${PV.esc(opts.title || 'INFO')}</b><span>${PV.esc(opts.msg || '')}</span></div>`;
    root.appendChild(el);
    const dur = opts.duration || 3400;
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, dur);
  };

  /* ---------------- modal (single active instance) ---------------- */
  let activeModal = null;
  PV.modal = function (opts) {
    if (activeModal) activeModal.close();
    const root = $('#modal-root');
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head"><h3 class="modal-title">${opts.title || ''}</h3>
        <button class="modal-x" aria-label="Cerrar">${PV.icon('close', 16)}</button></div>
      <div class="modal-body">${opts.body || ''}</div>
      ${opts.actions ? `<div class="modal-actions">${opts.actions.map((a, i) => `<button class="btn ${a.cls || 'btn-ghost'} ${a.small ? 'btn-sm' : ''}" data-mi="${i}">${a.label}</button>`).join('')}</div>` : ''}
    </div>`;
    root.appendChild(back);
    let focusTimer = 0;
    let closing = false;
    const onKey = e => { if (e.key === 'Escape') close(); };
    const close = () => {
      if (!back.isConnected || closing) return;
      closing = true;
      if (focusTimer) { clearTimeout(focusTimer); focusTimer = 0; }
      document.removeEventListener('keydown', onKey);
      if (activeModal && activeModal.el === back) activeModal = null;
      const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.body.classList.contains('no-anim') ? 0 : 170;
      back.classList.add('closing');
      setTimeout(() => { if (back.isConnected) back.remove(); }, duration);
    };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', e => { if (e.target === back) close(); });
    $('.modal-x', back).addEventListener('click', close);
    (opts.actions || []).forEach((a, i) => {
      const b = $(`[data-mi="${i}"]`, back);
      if (b) b.addEventListener('click', () => { if (a.onClick) a.onClick(); if (a.close !== false) close(); });
    });
    focusTimer = setTimeout(() => { focusTimer = 0; const inp = $('input', back); if (inp) inp.focus(); }, 60);
    activeModal = { close, el: back };
    return activeModal;
  };
  PV.closeModal = function () { if (activeModal) activeModal.close(); };

  PV.confirm = function (opts) {
    return PV.modal({
      title: opts.title || '¿SEGURO?',
      body: `<p>${opts.body || ''}</p>`,
      actions: [
        { label: 'CANCELAR', cls: 'btn-ghost' },
        { label: opts.confirmLabel || 'CONFIRMAR', cls: opts.danger ? 'btn-danger' : 'btn-primary', onClick: opts.onConfirm }
      ]
    });
  };

  /* ---------------- achievements ---------------- */
  PV.unlock = function (id, silent) {
    if (PV.progression) return false;
    if (state.achievements[id]) return false;
    const a = D.ACHIEVEMENTS.find(x => x.id === id);
    if (!a) return false;
    state.achievements[id] = Date.now();
    PV.save();
    if (!silent) {
      PV.sfx('win');
      PV.toast({ title: 'LOGRO LOCAL', msg: a.title, icon: a.icon, color: a.color, duration: 4800 });
    }
    return true;
  };

  PV.grantXP = function (n, silent) {
    const before = PV.levelInfo().level;
    state.xp += n;
    const after = PV.levelInfo().level;
    PV.save();
    if (after > before && !silent) {
      PV.toast({ title: 'SUBISTE DE NIVEL', msg: `Nivel ${after} · ${PV.levelInfo().title}`, icon: 'shield', color: 'var(--a3)', duration: 4200 });
      PV.sfx('win');
    }
  };

  PV.checkAchievements = function (ctx) {
    ctx = ctx || {};
    const scores = Object.values(state.best);
    const lvl = PV.levelInfo().level;
    const won = ctx.win;
    if (state.gamesPlayed >= 1) PV.unlock('first');
    if (Object.keys(state.visits).length >= 5) PV.unlock('explorer');
    if (scores.some(s => s >= 1000)) PV.unlock('score1000');
    if (scores.some(s => s >= 5000)) PV.unlock('score5000');
    if (state.favorites.length >= 3) PV.unlock('collector');
    if (won && ctx.gameId === 'survivor') PV.unlock('survivor');
    if (won && ctx.gameId === 'circuit') PV.unlock('circuit');
    if (won && ctx.gameId === 'memory') PV.unlock('memory');
    if ((state.comboBest || 0) >= 10) PV.unlock('combo10');
    if (lvl >= 5) PV.unlock('level5');
    if (state.gamesPlayed >= 10) PV.unlock('marathon');
    if (scores.filter(s => s >= 3000).length >= 3) PV.unlock('perfectionist');
  };

  PV.recordPlay = function (gameId, score, opts) {
    opts = opts || {};
    const prevBest = state.best[gameId] || 0;
    const isRecord = score > prevBest;
    if (isRecord) state.best[gameId] = score;
    state.gamesPlayed++;
    state.playCounts[gameId] = (state.playCounts[gameId] || 0) + 1;
    state.lastPlayed = gameId;
    state.visits[gameId] = true;
    const xpGain = 0;
    const before = new Set(Object.keys(state.achievements));
    PV.checkAchievements({ gameId, score, win: opts.win });
    const unlocked = Object.keys(state.achievements).filter(k => !before.has(k));
    PV.save();
    return { isRecord, prevBest, xpGain, best: state.best[gameId], unlocked, plays: state.playCounts[gameId] };
  };

  PV.toggleFav = function (id) {
    const i = state.favorites.indexOf(id);
    const added = i < 0;
    if (added) state.favorites.push(id); else state.favorites.splice(i, 1);
    PV.save();
    if (PV.progression && PV.progression.authenticated && PV.net && typeof PV.net.api === 'function') {
      PV.net.api(added ? 'PUT' : 'DELETE', '/api/profile/favorites/' + encodeURIComponent(id)).catch(() => {});
    }
    const g = PV.gameById(id);
    PV.sfx(added ? 'coin' : 'bad');
    PV.toast({
      title: added ? 'AÑADIDO A FAVORITOS' : 'QUITADO DE FAVORITOS',
      msg: g ? g.title : '', icon: 'heart', color: added ? '#ff2bd6' : '#8b93c8', duration: 2200
    });
    PV.checkAchievements({});
    return added;
  };

  PV.markVisit = function (id) {
    if (!state.visits[id]) { state.visits[id] = true; PV.save(); PV.checkAchievements({}); }
  };

  /* ---------------- background particles (idle-safe) ---------------- */
  let particles = [], pctx = null, praf = 0, pW = 0, pH = 0, pLast = 0, pPalette = [];
  let pResizeTimer = 0;
  const PARTICLE_COUNT = 70;

  function particlePalette() {
    const cs = getComputedStyle(document.documentElement);
    return [cs.getPropertyValue('--a1').trim(), cs.getPropertyValue('--a2').trim(), cs.getPropertyValue('--a3').trim(), '#8b93c8'];
  }
  function particlesWanted() {
    return !!state.settings.particles && !state.settings.performance &&
      !document.hidden && !document.body.classList.contains('is-playing') && !!pctx;
  }
  function syncParticles() {
    if (particlesWanted()) startParticles(); else stopParticles();
  }
  function stopParticles() {
    if (praf) { cancelAnimationFrame(praf); praf = 0; }
  }
  function startParticles() {
    if (praf || !particlesWanted()) return;
    pLast = performance.now();
    const loop = now => {
      if (!particlesWanted()) { praf = 0; return; }
      const dt = Math.min(0.05, (now - pLast) / 1000); pLast = now;
      const k = dt * 60;
      pctx.clearRect(0, 0, pW, pH);
      for (const p of particles) {
        p.x += p.vx * k; p.y += p.vy * k;
        if (p.y < -4) { p.y = pH + 4; p.x = Math.random() * pW; }
        if (p.x < -4) p.x = pW + 4; else if (p.x > pW + 4) p.x = -4;
        pctx.globalAlpha = p.a;
        pctx.fillStyle = pPalette[p.ci];
        pctx.fillRect(p.x | 0, p.y | 0, p.s, p.s);
      }
      pctx.globalAlpha = 1;
      praf = requestAnimationFrame(loop);
    };
    praf = requestAnimationFrame(loop);
  }
  function resizeParticles() {
    const cv = $('#bg-particles'); if (!cv || !pctx) return;
    /* dpr = 1: particles are 1-2 px, a 4x backing store would only waste fill-rate. */
    pW = window.innerWidth; pH = window.innerHeight;
    cv.width = pW; cv.height = pH;
    cv.style.width = pW + 'px'; cv.style.height = pH + 'px';
    for (const p of particles) {
      if (p.x > pW) p.x = Math.random() * pW;
      if (p.y > pH) p.y = Math.random() * pH;
    }
  }
  function refreshParticlePalette() {
    pPalette = particlePalette();
    for (const p of particles) if (p.ci >= pPalette.length) p.ci = 0;
  }
  function initParticles() {
    const cv = $('#bg-particles'); if (!cv) return;
    pctx = cv.getContext('2d');
    pPalette = particlePalette();
    particles = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) particles.push({
      x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.18, vy: -(0.15 + Math.random() * 0.5),
      s: Math.random() < 0.75 ? 1 : 2, a: 0.15 + Math.random() * 0.55,
      ci: Math.floor(Math.random() * pPalette.length)
    });
    resizeParticles();
    window.addEventListener('resize', () => {
      clearTimeout(pResizeTimer);
      pResizeTimer = setTimeout(resizeParticles, 150);
    });
    document.addEventListener('visibilitychange', syncParticles);
    syncParticles();
  }
  PV.syncParticles = syncParticles;

  /* ---------------- shared UI builders ---------------- */
  PV.avatar = function (opts, cls) {
    let cfg = opts;
    if (!cfg) {
      cfg = {
        ...(state.cosmetics || {}),
        avatar: state.avatar || 'astro',
        palette: (state.cosmetics && state.cosmetics.palette) || 'astral',
        expression: (state.cosmetics && state.cosmetics.expression) || 'happy',
        accessory: (state.cosmetics && state.cosmetics.accessory) || 'none',
        frame: (state.cosmetics && state.cosmetics.frame) || 'default'
      };
    } else if (typeof cfg === 'string') {
      const isMe = cfg === state.avatar && state.cosmetics;
      cfg = {
        avatar: cfg,
        palette: isMe ? state.cosmetics.palette : (cfg === 'robot' ? 'astral' : cfg === 'ninja' ? 'berry' : cfg === 'knight' ? 'amber' : cfg === 'fox' ? 'coral' : cfg === 'ghost' ? 'mint' : 'mint'),
        expression: isMe ? state.cosmetics.expression : 'happy',
        accessory: isMe ? state.cosmetics.accessory : 'none',
        frame: isMe ? state.cosmetics.frame : 'default'
      };
    }
    const frame = cfg.frame || 'default';
    return `<span class="pv-avatar frame-${PV.esc(frame)} ${cls || ''}">
      <span class="pv-avatar-bg" style="background:radial-gradient(circle at 30% 20%, rgba(42,212,232,.22), transparent 65%), #13182B"></span>
      ${ART.avatarCharacterSVG(cfg)}
      <span class="pv-avatar-frame"></span>
    </span>`;
  };

  PV.styledName = function (name, equipped, extraCls) {
    const eq = equipped && typeof equipped === 'object' ? equipped : {};
    const ns = typeof eq.nameStyle === 'string' && /^[a-z0-9_-]+$/i.test(eq.nameStyle) ? eq.nameStyle : 'default';
    return `<span class="pv-name name-style-${ns}${extraCls ? ' ' + extraCls : ''}">${PV.esc(name)}</span>`;
  };

  PV.cover = function (g, cls, opts) {
    const o = opts || {};
    const useHero = o.hero || (cls && cls.includes('cover-hero'));
    const src = useHero ? (g.coverHero || g.coverThumb) : (g.coverThumb || g.coverHero);
    const loading = o.eager ? 'eager' : 'lazy';
    const artHTML = src
      ? `<img class="cover-img" src="${src}" alt="${PV.esc(g.title)}" loading="${loading}" decoding="async">`
      : `<div class="cover-sprite">${PV.sprite(g.sprite)}</div>`;
    return `<div class="cover ${cls || ''}" style="--g1:${g.color};--g2:${g.color2}">
      <div class="cover-glow"></div>
      ${artHTML}
      <div class="cover-vignette"></div>
    </div>`;
  };

  PV.diffBadge = function (g) {
    return `<span class="diff diff-${g.diff}"><i>${[1, 2, 3].map(n => `<b class="${n <= g.diff ? 'on' : ''}"></b>`).join('')}</i>${g.difficulty}</span>`;
  };

  PV.catTag = function (id) {
    const c = PV.catById(id); if (!c) return '';
    return `<a class="cat-tag" href="#/browse" data-cat="${c.id}" style="--g1:${c.color}">${c.name}</a>`;
  };

  PV.gameCard = function (g, opts) {
    const o = opts || {};
    const fav = state.favorites.includes(g.id);
    const canSolo = g.solo !== false;
    const canOnline = g.online === true;
    const players = g.maxPlayers
      ? (g.minPlayers && g.minPlayers !== g.maxPlayers ? `${g.minPlayers}–${g.maxPlayers}` : `${g.maxPlayers}`)
      : '1';
    const modeLabel = canOnline && canSolo ? 'SOLO · ONLINE' : (canOnline ? 'ONLINE' : 'SOLO');
    const modeCls = canOnline ? 'is-online' : 'is-local';
    const ctaHref = canSolo ? `#/play/${g.id}` : '#/rooms';
    const ctaAttr = canSolo ? '' : ` data-online-game="${g.id}"`;
    const ctaLabel = canSolo ? 'JUGAR AHORA' : 'CREAR SALA';
    const ctaIcon = canSolo ? 'play' : 'users';
    return `<article class="gamecard ${o.wide ? 'is-wide' : ''} ${o.poster ? 'is-poster' : ''}" style="--g1:${g.color};--g2:${g.color2}">
      <a class="gamecard-link" href="#/game/${g.id}" aria-label="Ver ${PV.esc(g.title)}">
        <div class="gamecard-cover">
          ${PV.cover(g, '', { hero: !!o.wide, eager: !!o.eager })}
          <div class="cover-scrim"></div>
          <span class="badge badge-glass">${PV.esc(g.badge)}</span>
          <span class="game-status ${modeCls}"><i></i>${modeLabel}</span>
        </div>
      </a>
      <button class="fav-btn ${fav ? 'is-fav' : ''}" data-action="fav" data-id="${g.id}" aria-label="${fav ? 'Quitar de favoritos' : 'Añadir a favoritos'}" aria-pressed="${fav}">${PV.icon('heart', 15)}</button>
      <div class="gamecard-body">
        <div class="gamecard-top-row">
          <div class="gamecard-cats">${g.categories.slice(0, 2).map(PV.catTag).join('')}</div>
          <span class="gamecard-rating">${PV.icon('star', 12)} ${g.rating.toFixed(1)}</span>
        </div>
        <h3><a href="#/game/${g.id}">${PV.esc(g.title)}</a></h3>
        <p class="gamecard-desc">${PV.esc(g.tagline)}</p>
        <div class="gamecard-meta-row">
          <span class="players-fact">${PV.icon('users', 13)} ${players} ${g.maxPlayers > 1 ? 'jug.' : 'jug.'}</span>
          ${PV.diffBadge(g)}
          <a class="gamecard-cta" href="${ctaHref}"${ctaAttr}>${PV.icon(ctaIcon, 13)} ${ctaLabel}</a>
        </div>
      </div>
    </article>`;
  };

  PV.gameGrid = (games, extra) => `<div class="game-grid ${extra || ''}">${games.map(PV.gameCard).join('')}</div>`;

  PV.sectionHead = function (title, sub, href, label) {
    return `<div class="section-head">
      <div class="section-heading"><h2 class="section-title">${title}</h2>${sub ? `<p class="section-sub">${sub}</p>` : ''}</div>
      ${href ? `<a class="link-more" href="${href}">${label || 'VER TODO'} ${PV.icon('right', 12)}</a>` : ''}
    </div>`;
  };

  PV.xpBar = function (extra) {
    const li = PV.levelInfo();
    return `<div class="xp ${extra || ''}">
      <div class="xp-head"><span>NIVEL ${li.level} · ${li.title}</span><b>${li.into} / ${li.need} XP</b></div>
      <div class="xp-track"><div class="xp-fill" style="width:${li.pct}%"></div></div>
    </div>`;
  };

  PV.emptyState = function (icon, title, text, action) {
    return `<div class="empty"><div class="empty-icon">${PV.icon(icon, 32)}</div>
      <h3>${title}</h3><p>${text}</p>${action || ''}</div>`;
  };

  PV.statCard = function (icon, value, label, color) {
    return `<div class="stat-card" style="--s:${color || 'var(--a1)'}">${PV.icon(icon, 20)}
      <b>${value}</b><span>${label}</span></div>`;
  };

  PV.quickTile = function (href, icon, title, sub, color) {
    return `<a class="quick" href="${href}" style="--q:${color}">
      <span class="quick-icon">${PV.icon(icon, 20)}</span>
      <span class="quick-text"><b>${title}</b><span>${sub}</span></span>
      ${PV.icon('right', 14, 'icon-arrow')}</a>`;
  };

  PV.themeSwatches = theme => {
    const map = {
      neon: ['#2AD4E8', '#9E7BFF', '#FF6B5B'],
      synthwave: ['#FF8C42', '#B07CFF', '#FFD166'],
      matrix: ['#5CE6A0', '#2AD4E8', '#FFE066'],
      amber: ['#FFB84D', '#FF6B5B', '#9FE084']
    };
    return (map[theme] || map.neon).map(c => `<i style="background:${c};color:${c}"></i>`).join('');
  };

  /* ---------------- chrome ---------------- */
  const NAV = [
    { key: 'home', label: 'Inicio', href: '#/home', icon: 'home' },
    { key: 'browse', label: 'Juegos', href: '#/browse', icon: 'grid' },
    { key: 'rooms', label: 'Salas', href: '#/rooms', icon: 'users' },
    { key: 'events', label: 'Eventos', href: '#/events', icon: 'calendar' },
    { key: 'profile', label: 'Perfil', href: '#/profile', icon: 'user' }
  ];
  PV.NAV = NAV;

  function buildNav() {
    const main = $('#mainnav'), bottom = $('#bottomnav');
    if (main) main.innerHTML = NAV.map(n => `<a class="nav-link" data-nav="${n.key}" href="${n.href}">${PV.icon(n.icon, 16)}${n.label}</a>`).join('');
    if (bottom) bottom.innerHTML = NAV.map(n => `<a class="bn-link" data-nav="${n.key}" href="${n.href}">${PV.icon(n.icon, 20)}<span>${n.label}</span></a>`).join('');
  }

  PV.setActiveNav = function (route) {
    let key = route;
    if (route === 'game' || route === 'play' || route === 'categories') key = 'browse';
    else if (route === 'room') key = 'rooms';
    else if (route === 'customize' || route === 'inventory' || route === 'shop' || route === 'achievements' || route === 'favorites' || route === 'ranking') key = 'profile';
    $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === key));
  };

  PV.refreshChrome = function () {
    const av = $('#avatar-btn');
    if (av) {
      const authed = !!(PV.net && PV.net.user && PV.net.user.id) || !!(PV.progression && PV.progression.authenticated);
      const displayName = (PV.net && PV.net.user && PV.net.user.name) || state.name || '';
      if (authed && displayName) {
        av.innerHTML = `<span class="avatar-btn-pic">${PV.avatar()}</span>${PV.styledName(displayName, state.cosmetics, 'avatar-btn-name')}`;
        av.classList.remove('is-anon');
        av.removeAttribute('data-action');
        av.setAttribute('href', '#/profile');
        av.setAttribute('aria-label', 'Perfil de ' + displayName);
        av.setAttribute('title', displayName);
      } else {
        av.innerHTML = `${PV.icon('user', 16)}<span class="avatar-btn-name">Entrar</span>`;
        av.classList.add('is-anon');
        av.setAttribute('data-action', 'open-auth');
        av.setAttribute('href', '#/profile');
        av.setAttribute('aria-label', 'Iniciar sesión o crear perfil');
        av.setAttribute('title', 'Iniciar sesión o crear perfil');
      }
    }
    const ensureLogo = (el, size) => {
      if (!el) return;
      let img = el.querySelector('.brand-logo-img');
      if (!img) {
        el.innerHTML = `<img class="brand-logo-img" src="assets/logo-pixelverse-circle.png" alt="PIXELVERSE" width="${size}" height="${size}" decoding="async">`;
        img = el.querySelector('.brand-logo-img');
      }
      if (img && !img.dataset.pvErrBound) {
        img.dataset.pvErrBound = '1';
        img.addEventListener('error', () => {
          if (img.dataset.pvRetry) return;
          img.dataset.pvRetry = '1';
          img.src = 'assets/logo-pixelverse.png';
        });
      }
    };
    ensureLogo($('#brand-mark'), 40);
    ensureLogo($('#boot-mark'), 92);
    const bs = $('#btn-search'); if (bs) bs.innerHTML = PV.icon('search', 18);
    const br = $('#btn-ranking'); if (br) br.innerHTML = PV.icon('trophy', 18);
    const bg = $('#btn-settings'); if (bg) bg.innerHTML = PV.icon('gear', 18);
    $$('.theme-card').forEach(c => c.classList.toggle('active', c.dataset.themeChoice === state.settings.theme));
    $$('.avatar-opt').forEach(c => c.classList.toggle('active', c.dataset.avatar === state.avatar));
  };

  PV.applySettings = function () {
    const s = state.settings;
    document.documentElement.dataset.theme = s.theme || 'neon';
    document.body.classList.toggle('no-scanlines', !s.scanlines);
    document.body.classList.toggle('no-particles', !s.particles);
    document.body.classList.toggle('no-anim', !s.animations);
    document.body.classList.toggle('perf-mode', !!s.performance);
    refreshParticlePalette();
    syncParticles();
    if (s.music && s.sfx) Audio.startMusic(); else Audio.stopMusic();
    PV.refreshChrome();
  };

  /* ---------------- search palette ---------------- */
  PV.openSearch = function () {
    const games = D.GAMES;
    const m = PV.modal({
      title: 'BUSCAR EN PIXELVERSE',
      body: `<div class="search-box">${PV.icon('search', 18)}
        <input class="search-input" id="pv-search" placeholder="Escribe un juego, categoría..." autocomplete="off" spellcheck="false"></div>
        <div class="search-results" id="pv-search-results"></div>`,
      actions: [{ label: 'CERRAR', cls: 'btn-ghost' }]
    });
    const input = $('#pv-search', m.el), res = $('#pv-search-results', m.el);
    const catName = id => ((PV.catById(id) || {}).name || '');
    const render = q => {
      q = (q || '').toLowerCase().trim();
      const list = games.filter(g => !q || g.title.toLowerCase().includes(q) || g.tagline.toLowerCase().includes(q) || g.categories.some(c => catName(c).toLowerCase().includes(q)));
      res.innerHTML = list.length ? list.map(g => `<a class="search-item" href="#/game/${g.id}" data-search-link>
        <span class="search-thumb" style="--g1:${g.color};--g2:${g.color2}">${PV.cover(g)}</span>
        <span><b>${g.title}</b><span>${g.categories.map(catName).join(' · ')}</span></span>
        ${PV.icon('right', 14)}</a>`).join('')
        : `<div class="no-results">Sin resultados para “${PV.esc(q)}”.</div>`;
    };
    render('');
    input.addEventListener('input', () => render(input.value));
    res.addEventListener('click', e => { if (e.target.closest('[data-search-link]')) m.close(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { const first = $('[data-search-link]', res); if (first) { m.close(); location.hash = first.getAttribute('href'); } }
    });
  };

  /* ---------------- boot / init ---------------- */
  PV.initChrome = function () {
    buildNav();
    PV.applySettings();
    initParticles();
    const boot = $('#boot');
    let bootTimer = 0;
    const hide = () => {
      if (!boot || boot.classList.contains('hidden')) return;
      clearTimeout(bootTimer);
      boot.classList.add('hidden');
      setTimeout(() => { if (boot.isConnected) boot.remove(); }, 650);
    };
    bootTimer = setTimeout(hide, 1050);
    const skip = $('#boot-skip'); if (skip) skip.addEventListener('click', hide);
    const search = $('#btn-search'); if (search) search.addEventListener('click', () => { PV.sfx('click'); PV.openSearch(); });
    $('#topbar').addEventListener('click', e => {
      const a = e.target.closest('.nav-link, .brand, .icon-btn, .avatar-btn');
      if (a) PV.sfx('click');
    });
    $('#bottomnav').addEventListener('click', e => { if (e.target.closest('.bn-link')) PV.sfx('click'); });
    document.addEventListener('pointerdown', () => {
      Audio.init();
      if (state.settings.music && state.settings.sfx) Audio.startMusic();
    }, { once: true });
    document.addEventListener('keydown', e => {
      const t = e.target;
      if ((e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) && !(t && t.matches && t.matches('input,textarea,select'))) {
        e.preventDefault(); PV.openSearch();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) Audio.stopMusic();
      else if (state.settings.music && state.settings.sfx) Audio.startMusic();
    });
  };
})();

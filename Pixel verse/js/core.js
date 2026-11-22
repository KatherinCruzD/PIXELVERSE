/* PIXELVERSE — core: state, audio, chrome, shared UI, effects */
(function () {
  'use strict';
  const D = window.PV_DATA, ART = window.PV_ART;
  const PV = (window.PV = {});
  PV.D = D; PV.ART = ART;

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

  /* ---------------- state ---------------- */
  const KEY = 'pixelverse_state_v2';
  const XP_PER_LEVEL = 500;

  function seed() {
    const now = Date.now(), day = 86400000;
    const best = { nova: 2450, memory: 1800, hyperclick: 3200, runner: 1450, blocks: 2100, survivor: 1600, circuit: 1250, commander: 1400 };
    const playCounts = { nova: 4, memory: 2, hyperclick: 3, runner: 2, blocks: 1, survivor: 1, circuit: 1, commander: 0 };
    const visits = {}; Object.keys(playCounts).forEach(k => { if (playCounts[k] > 0) visits[k] = true; });
    return {
      name: 'JUGADOR_01', avatar: 'robot', xp: 1860, gamesPlayed: 14, comboBest: 12,
      best, playCounts, visits, lastPlayed: 'hyperclick',
      favorites: ['nova', 'memory', 'runner', 'blocks'],
      achievements: {
        first: now - 12 * day, explorer: now - 9 * day, score1000: now - 7 * day,
        collector: now - 6 * day, memory: now - 4 * day, combo10: now - 2 * day
      },
      settings: { sfx: true, music: false, animations: true, scanlines: true, particles: true, theme: 'neon' }
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return seed();
      const s = JSON.parse(raw), d = seed();
      return {
        ...d, ...s,
        settings: { ...d.settings, ...(s.settings || {}) },
        best: { ...d.best, ...(s.best || {}) },
        playCounts: { ...d.playCounts, ...(s.playCounts || {}) },
        visits: { ...d.visits, ...(s.visits || {}) },
        achievements: s.achievements || d.achievements,
        favorites: Array.isArray(s.favorites) ? s.favorites : d.favorites
      };
    } catch (e) { return seed(); }
  }
  const state = PV.state = load();
  PV.save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  PV.resetState = () => { try { localStorage.removeItem(KEY); } catch (e) {} };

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
    tone(freq, dur, type, vol, endFreq) {
      if (!this.ctx || !state.settings.sfx) return;
      const t = this.ctx.currentTime;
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
        case 'coin': this.tone(880, 0.06, 'square', 0.09); setTimeout(() => this.tone(1320, 0.08, 'square', 0.08), 55); break;
        case 'jump': this.tone(420, 0.12, 'square', 0.08, 760); break;
        case 'land': this.tone(180, 0.06, 'sine', 0.06); break;
        case 'bad': this.tone(140, 0.18, 'sawtooth', 0.09, 80); break;
        case 'lose': this.tone(220, 0.3, 'sawtooth', 0.1, 70); break;
        case 'clear': this.tone(660, 0.07, 'square', 0.09); setTimeout(() => this.tone(990, 0.1, 'square', 0.08), 60); break;
        case 'win': [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.16, 'square', 0.09), i * 90)); break;
        default: this.tone(440, 0.05, 'square', 0.07);
      }
    },
    startMusic() {
      if (this.musicTimer) return;
      this.init();
      if (!this.ctx) return;
      const notes = [130.8, 155.6, 196, 261.6, 196, 155.6, 174.6, 220];
      const bass = [65.4, 65.4, 77.8, 87.3, 65.4, 65.4, 58.3, 58.3];
      this.musicStep = 0;
      this.musicTimer = setInterval(() => {
        if (!state.settings.music || !state.settings.sfx) return;
        const i = this.musicStep % notes.length;
        this.tone(notes[i], 0.24, 'triangle', 0.028);
        if (i % 2 === 0) this.tone(bass[i], 0.5, 'sine', 0.035);
        this.musicStep++;
      }, 300);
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

  /* ---------------- modal ---------------- */
  PV.modal = function (opts) {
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
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', e => { if (e.target === back) close(); });
    $('.modal-x', back).addEventListener('click', close);
    (opts.actions || []).forEach((a, i) => {
      const b = $(`[data-mi="${i}"]`, back);
      if (b) b.addEventListener('click', () => { if (a.onClick) a.onClick(); if (a.close !== false) close(); });
    });
    setTimeout(() => { const inp = $('input', back); if (inp) inp.focus(); }, 60);
    return { close, el: back };
  };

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
    if (state.achievements[id]) return false;
    const a = D.ACHIEVEMENTS.find(x => x.id === id);
    if (!a) return false;
    state.achievements[id] = Date.now();
    state.xp += a.xp;
    const before = PV.levelInfo(state.xp - a.xp).level;
    const after = PV.levelInfo(state.xp).level;
    PV.save();
    if (!silent) {
      PV.sfx('win');
      PV.toast({ title: 'LOGRO DESBLOQUEADO', msg: `${a.title} · +${a.xp} XP`, icon: a.icon, color: a.color, duration: 4800 });
    }
    if (after > before && !silent) {
      PV.toast({ title: 'SUBISTE DE NIVEL', msg: `Nivel ${after} · ${PV.levelInfo().title}`, icon: 'shield', color: 'var(--a3)', duration: 4200 });
      PV.sfx('win');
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
    const xpGain = 25 + Math.floor(score / 12) + (opts.win ? 60 : 0);
    PV.grantXP(xpGain);
    const before = new Set(Object.keys(state.achievements));
    PV.checkAchievements({ gameId, score, win: opts.win });
    const unlocked = Object.keys(state.achievements).filter(k => !before.has(k));
    PV.save();
    return { isRecord, prevBest, xpGain, best: state.best[gameId], unlocked, plays: state.playCounts[gameId] };
  };

  PV.toggleFav = function (id) {
    const i = state.favorites.indexOf(id);
    if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(id);
    PV.save();
    const g = PV.gameById(id);
    PV.sfx(i >= 0 ? 'bad' : 'coin');
    PV.toast({
      title: i >= 0 ? 'QUITADO DE FAVORITOS' : 'AÑADIDO A FAVORITOS',
      msg: g ? g.title : '', icon: 'heart', color: i >= 0 ? '#8b93c8' : '#ff2bd6', duration: 2200
    });
    PV.checkAchievements({});
    return i < 0;
  };

  PV.markVisit = function (id) {
    if (!state.visits[id]) { state.visits[id] = true; PV.save(); PV.checkAchievements({}); }
  };

  /* ---------------- background particles ---------------- */
  let particles = [], pctx = null, praf = 0, pW = 0, pH = 0;
  function initParticles() {
    const cv = $('#bg-particles'); if (!cv) return;
    pctx = cv.getContext('2d');
    resizeParticles();
    window.addEventListener('resize', resizeParticles);
    const colors = () => {
      const cs = getComputedStyle(document.documentElement);
      return [cs.getPropertyValue('--a1').trim(), cs.getPropertyValue('--a2').trim(), cs.getPropertyValue('--a3').trim(), '#8b93c8'];
    };
    particles = [];
    const cols = colors();
    for (let i = 0; i < 70; i++) particles.push({
      x: Math.random() * pW, y: Math.random() * pH, vx: (Math.random() - 0.5) * 0.18, vy: -(0.15 + Math.random() * 0.5),
      s: Math.random() < 0.75 ? 1 : 2, a: 0.15 + Math.random() * 0.55, c: cols[Math.floor(Math.random() * cols.length)]
    });
    if (praf) cancelAnimationFrame(praf);
    const loop = () => {
      if (!state.settings.particles) { praf = requestAnimationFrame(loop); return; }
      pctx.clearRect(0, 0, pW, pH);
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy;
        if (p.y < -4) { p.y = pH + 4; p.x = Math.random() * pW; }
        if (p.x < -4) p.x = pW + 4; if (p.x > pW + 4) p.x = -4;
        pctx.globalAlpha = p.a;
        pctx.fillStyle = p.c;
        pctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
      }
      pctx.globalAlpha = 1;
      praf = requestAnimationFrame(loop);
    };
    praf = requestAnimationFrame(loop);
  }
  function resizeParticles() {
    const cv = $('#bg-particles'); if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    pW = window.innerWidth; pH = window.innerHeight;
    cv.width = pW * dpr; cv.height = pH * dpr;
    cv.style.width = pW + 'px'; cv.style.height = pH + 'px';
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ---------------- shared UI builders ---------------- */
  PV.cover = function (g, cls) {
    return `<div class="cover ${cls || ''}" style="--g1:${g.color};--g2:${g.color2}">
      <div class="cover-grid"></div><div class="cover-glow"></div>
      <div class="cover-sprite">${PV.sprite(g.sprite)}</div><div class="cover-scan"></div></div>`;
  };

  PV.diffBadge = function (g) {
    return `<span class="diff diff-${g.diff}"><i>${[1, 2, 3].map(n => `<b class="${n <= g.diff ? 'on' : ''}"></b>`).join('')}</i>${g.difficulty}</span>`;
  };

  PV.catTag = function (id) {
    const c = PV.catById(id); if (!c) return '';
    return `<a class="cat-tag" href="#/browse" data-cat="${c.id}" style="--g1:${c.color}">${c.name}</a>`;
  };

  PV.gameCard = function (g) {
    const fav = state.favorites.includes(g.id);
    return `<article class="gamecard" style="--g1:${g.color};--g2:${g.color2}">
      <a class="gamecard-link" href="#/game/${g.id}" aria-label="Ver ${g.title}">
        <div class="gamecard-cover">
          ${PV.cover(g)}
          <span class="badge">${g.badge}</span>
        </div>
      </a>
      <button class="fav-btn ${fav ? 'is-fav' : ''}" data-action="fav" data-id="${g.id}" aria-label="Favorito" aria-pressed="${fav}">${PV.icon('heart', 16)}</button>
      <div class="gamecard-body">
        <div class="gamecard-cats">${g.categories.slice(0, 2).map(PV.catTag).join('')}</div>
        <h3><a href="#/game/${g.id}">${g.title}</a></h3>
        <p class="gamecard-desc">${g.tagline}</p>
        <div class="gamecard-meta">
          <span>${PV.icon('star', 13)} ${g.rating.toFixed(1)}</span>
          <span>${PV.icon('users', 13)} ${PV.fmt(g.plays)}</span>
          ${PV.diffBadge(g)}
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
      neon: ['#22e6ff', '#ff2bd6', '#9dff3c'], synthwave: ['#ff7a2f', '#9d4dff', '#ffe93c'],
      matrix: ['#9dff3c', '#22e6ff', '#ffe93c'], amber: ['#ffb020', '#ff4d2f', '#ffe93c']
    };
    return (map[theme] || map.neon).map(c => `<i style="background:${c};color:${c}"></i>`).join('');
  };

  /* ---------------- chrome ---------------- */
  const NAV = [
    { key: 'home', label: 'Inicio', href: '#/home', icon: 'home' },
    { key: 'browse', label: 'Juegos', href: '#/browse', icon: 'grid' },
    { key: 'ranking', label: 'Ranking', href: '#/ranking', icon: 'trophy' },
    { key: 'achievements', label: 'Logros', href: '#/achievements', icon: 'medal' },
    { key: 'favorites', label: 'Favoritos', href: '#/favorites', icon: 'heart' },
    { key: 'profile', label: 'Perfil', href: '#/profile', icon: 'user' }
  ];
  PV.NAV = NAV;

  function buildNav() {
    const main = $('#mainnav'), bottom = $('#bottomnav');
    if (main) main.innerHTML = NAV.map(n => `<a class="nav-link" data-nav="${n.key}" href="${n.href}">${PV.icon(n.icon, 15)}${n.label}</a>`).join('');
    if (bottom) bottom.innerHTML = NAV.map(n => `<a class="bn-link" data-nav="${n.key}" href="${n.href}">${PV.icon(n.icon, 19)}<span>${n.label}</span></a>`).join('');
  }

  PV.setActiveNav = function (route) {
    const key = route === 'game' || route === 'play' ? 'browse' : route;
    $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === key));
  };

  PV.refreshChrome = function () {
    const av = $('#avatar-btn');
    if (av) av.innerHTML = PV.sprite(state.avatar);
    const brand = $('#brand-mark');
    if (brand) brand.innerHTML = PV.sprite('alienArt');
    const bootMark = $('#boot-mark');
    if (bootMark) bootMark.innerHTML = PV.sprite('alienArt');
    const bs = $('#btn-search'); if (bs) bs.innerHTML = PV.icon('search', 18);
    const bg = $('#btn-settings'); if (bg) bg.innerHTML = PV.icon('gear', 18);
    $$('.theme-card').forEach(c => c.classList.toggle('active', c.dataset.theme === state.settings.theme));
    $$('.avatar-opt').forEach(c => c.classList.toggle('active', c.dataset.avatar === state.avatar));
  };

  PV.applySettings = function () {
    document.documentElement.dataset.theme = state.settings.theme || 'neon';
    document.body.classList.toggle('no-scanlines', !state.settings.scanlines);
    document.body.classList.toggle('no-particles', !state.settings.particles);
    document.body.classList.toggle('no-anim', !state.settings.animations);
    if (state.settings.music && state.settings.sfx) Audio.startMusic(); else Audio.stopMusic();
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
    const render = q => {
      q = (q || '').toLowerCase().trim();
      const list = games.filter(g => !q || g.title.toLowerCase().includes(q) || g.tagline.toLowerCase().includes(q) || g.categories.some(c => (PV.catById(c) || {}).name.toLowerCase().includes(q)));
      res.innerHTML = list.length ? list.map(g => `<a class="search-item" href="#/game/${g.id}" data-search-link>
        <span class="search-thumb" style="--g1:${g.color};--g2:${g.color2}">${PV.cover(g)}</span>
        <span><b>${g.title}</b><span>${g.categories.map(c => (PV.catById(c) || {}).name).join(' · ')}</span></span>
        ${PV.icon('right', 14)}</a>`).join('')
        : `<div class="no-results">Sin resultados para “${PV.esc(q)}”.</div>`;
    };
    render('');
    input.addEventListener('input', () => render(input.value));
    res.addEventListener('click', e => { if (e.target.closest('[data-search-link]')) m.close(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { const first = $('[data-search-link]', res); if (first) { m.close(); location.hash = first.getAttribute('href'); } }
    });
    setTimeout(() => input.focus(), 80);
  };

  /* ---------------- boot / init ---------------- */
  PV.initChrome = function () {
    buildNav();
    PV.applySettings();
    PV.refreshChrome();
    initParticles();
    const boot = $('#boot');
    const hide = () => { if (boot) boot.classList.add('hidden'); };
    setTimeout(hide, 1050);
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
      if ((e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) && !e.target.matches('input,textarea')) {
        e.preventDefault(); PV.openSearch();
      }
    });
  };
})();

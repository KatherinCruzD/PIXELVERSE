/* PIXELVERSE — Page Views ("Arcade Astral") */
(function () {
  'use strict';
  const D = window.PV_DATA, PV = window.PV, ART = window.PV_ART, icon = PV.icon, fmt = PV.fmt, esc = PV.esc;
  const V = PV.views = {};
  const state = PV.state;

  const BANNERS = {
    obsidian: 'radial-gradient(120% 100% at 15% 15%, rgba(42,212,232,.24), transparent 60%), radial-gradient(90% 100% at 85% 90%, rgba(158,123,255,.20), transparent 62%), #101528',
    sunset: 'radial-gradient(110% 100% at 10% 0%, rgba(255,107,91,.34), transparent 60%), radial-gradient(90% 90% at 90% 100%, rgba(255,200,87,.24), transparent 60%), #1D1126',
    mint: 'radial-gradient(110% 100% at 20% 15%, rgba(92,230,160,.26), transparent 60%), radial-gradient(80% 90% at 80% 80%, rgba(42,212,232,.24), transparent 60%), #0D1E21',
    studio: 'radial-gradient(90% 90% at 15% 20%, rgba(255,107,157,.28), transparent 62%), radial-gradient(100% 100% at 85% 10%, rgba(42,212,232,.22), transparent 60%), #1B1730',
    holo: 'linear-gradient(125deg, rgba(42,212,232,.30), rgba(158,123,255,.30), rgba(255,107,157,.28), rgba(255,200,87,.26)), #111528',
    banner_cyber: 'radial-gradient(120% 100% at 20% 0%, rgba(0,229,255,.35), transparent 62%), repeating-linear-gradient(90deg, rgba(0,229,255,.08) 0 1px, transparent 1px 28px), #071324',
    banner_aurora: 'radial-gradient(100% 90% at 15% 25%, rgba(52,211,153,.38), transparent 60%), radial-gradient(90% 100% at 85% 15%, rgba(56,189,248,.34), transparent 62%), #081A24',
    banner_crimson: 'radial-gradient(110% 95% at 20% 80%, rgba(255,92,114,.40), transparent 60%), radial-gradient(90% 90% at 85% 10%, rgba(255,140,66,.30), transparent 62%), #1C0D18',
    banner_galaxy: 'linear-gradient(135deg, rgba(139,92,246,.42), rgba(236,72,153,.34), rgba(0,229,255,.36), rgba(250,204,21,.28)), #0D0E26'
  };
  PV.bannerCSS = id => BANNERS[id] || BANNERS.obsidian;

  PV.profileTabs = function (active) {
    const tabs = [
      { id: 'profile', label: 'Resumen', href: '#/profile', icon: 'user' },
      { id: 'shop', label: 'Tienda', href: '#/shop', icon: 'spark' },
      { id: 'customize', label: 'Personaje', href: '#/customize', icon: 'palette' },
      { id: 'inventory', label: 'Inventario', href: '#/inventory', icon: 'bag' },
      { id: 'achievements', label: 'Logros', href: '#/achievements', icon: 'medal' },
      { id: 'favorites', label: 'Favoritos', href: '#/favorites', icon: 'heart' },
      { id: 'ranking', label: 'Ranking', href: '#/ranking', icon: 'trophy' }
    ];
    return `<nav class="subtabs" aria-label="Secciones del perfil">
      ${tabs.map(t => `<a class="subtab ${active === t.id ? 'active' : ''}" href="${t.href}">${icon(t.icon, 15)} ${t.label}</a>`).join('')}
    </nav>`;
  };

  function posterCard(g) {
    const players = g.minPlayers && g.maxPlayers
      ? (g.minPlayers === g.maxPlayers ? `${g.minPlayers} jug.` : `${g.minPlayers}–${g.maxPlayers} jug.`)
      : '1 jug.';
    return `<a class="poster-card" href="#/game/${g.id}" style="--g1:${g.color};--g2:${g.color2}">
      ${PV.cover(g, '', { eager: false })}
      <span class="badge badge-glass badge-top">${esc(g.badge)}</span>
      <div class="poster-overlay">
        <span class="poster-title">${esc(g.title)}</span>
        <span class="poster-meta"><i class="online-dot"></i> Online · ${players}</span>
      </div>
    </a>`;
  }

  /* ---------------- home (Bento Editorial + 3D Welcome Stage) ---------------- */
  const PV3D_PARTICLES = [
    ['z-far', 10, 18, 0.0, '#00E5FF'], ['z-far', 84, 14, 1.1, '#8B5CF6'],
    ['z-far', 24, 78, 2.0, '#FFC857'], ['z-far', 72, 82, 0.7, '#00E5FF'],
    ['z-mid', 18, 42, 0.4, '#FF6B5B'], ['z-mid', 88, 52, 1.6, '#22C55E'],
    ['z-mid', 34, 16, 2.5, '#00E5FF'], ['z-mid', 66, 24, 1.2, '#A855F7'],
    ['z-near', 12, 66, 0.9, '#00E5FF'], ['z-near', 90, 28, 2.2, '#FFC857'],
    ['z-near', 48, 86, 1.4, '#FF6B5B'], ['z-near', 56, 10, 0.3, '#22C55E']
  ];

  V.home = function () {
    const featured = D.GAMES.filter(g => g.featured);
    const day = Math.floor(Date.now() / 86400000);
    const hero = featured[day % featured.length];
    const heroSolo = hero.solo !== false;
    const onlineGames = D.GAMES.filter(g => g.online);
    const totalGames = D.GAMES.length;
    const onlineCount = onlineGames.length;
    const soloCount = D.GAMES.filter(g => g.solo !== false).length;
    const soloBento = D.GAMES.filter(g => g.id !== hero.id && !g.online).slice(0, 4);
    const popular = [...D.GAMES].sort((a, b) => b.plays - a.plays).slice(0, 5);
    const last = PV.gameById(state.lastPlayed) || D.GAMES[0];
    const lastSolo = last.solo !== false;
    const daily = D.GAMES[day % D.GAMES.length];
    const li = PV.levelInfo();
    const unlocked = Object.keys(state.achievements).length;
    const recentAch = D.ACHIEVEMENTS.filter(a => state.achievements[a.id])
      .sort((a, b) => state.achievements[b.id] - state.achievements[a.id]).slice(0, 3);
    const particlesHTML = PV3D_PARTICLES.map(([z, x, y, d, c]) =>
      `<i class="pv3d-p ${z}" style="--x:${x}%;--y:${y}%;--d:${d}s;--c:${c}"></i>`).join('');

    const html = `
      <section class="pv3d-hero" id="pv3d-hero" aria-label="Bienvenida 3D a PIXELVERSE">
        <div class="pv3d-spotlight" aria-hidden="true"></div>
        <div class="pv3d-copy">
          <div class="pv3d-eyebrow"><span class="pv3d-live-dot" aria-hidden="true"></span> SALÓN ESPACIAL 3D · <b>${totalGames}+</b> JUEGOS EN VIVO</div>
          <h1 class="pv3d-title">PIXEL<span>VERSE</span></h1>
          <p class="pv3d-sub">Acción arcade, clásicos tácticos y salas multijugador en tiempo real dentro de un universo voxel.</p>
          <div class="pv3d-counters" aria-label="Estadísticas del salón">
            <div class="pv3d-pill"><b>${totalGames}+</b><span>Juegos</span></div>
            <div class="pv3d-pill"><b>${onlineCount}</b><span>Salas Online</span></div>
            <div class="pv3d-pill"><b>${soloCount}</b><span>Arcade Solo</span></div>
          </div>
          <div class="pv3d-actions">
            <a class="btn btn-primary pv3d-cta" href="#/browse">${icon('grid', 16)} Explorar Juegos</a>
            <a class="btn btn-coral pv3d-cta" href="#/rooms">${icon('users', 16)} Crear Sala Online</a>
          </div>
        </div>
        <div class="pv3d-stage" aria-hidden="true">
          <div class="pv3d-scene">
            <div class="pv3d-glow"></div>
            <div class="pv3d-grid"></div>
            <div class="pv3d-portal">
              <div class="pv3d-ring pv3d-ring-outer"></div>
              <div class="pv3d-ring pv3d-ring-inner"></div>
            </div>
            <div class="pv3d-cube-wrap">
              <div class="pv3d-cube">
                <span class="pv3d-face f-front"><i></i></span>
                <span class="pv3d-face f-back"><i></i></span>
                <span class="pv3d-face f-right"><i></i></span>
                <span class="pv3d-face f-left"><i></i></span>
                <span class="pv3d-face f-top"><i></i></span>
                <span class="pv3d-face f-bottom"><i></i></span>
                <span class="pv3d-core"></span>
              </div>
            </div>
            <div class="pv3d-orbit-wrap">
              <span class="pv3d-sat sat-1"></span>
              <span class="pv3d-sat sat-2"></span>
              <span class="pv3d-sat sat-3"></span>
            </div>
            <div class="pv3d-particles">${particlesHTML}</div>
            <div class="pv3d-hud-tag"><span>SECTOR 09 // ${totalGames}+ MUNDOS</span></div>
          </div>
        </div>
      </section>

      <section class="hero" style="--g1:${hero.color};--g2:${hero.color2}">
        ${PV.ui.heroStage(hero, PV.cover(hero, 'cover-hero', { hero: true, eager: true }))}
        <div class="hero-copy">
          <div class="eyebrow"><span class="dot"></span> ${hero.online ? 'DESTACADO MULTIJUGADOR' : 'DESTACADO DE HOY'}</div>
          <h2 class="hero-title">${esc(hero.title)}</h2>
          <p class="hero-tag">${esc(hero.tagline)}</p>
          <div class="hero-meta">
            ${hero.categories.slice(0, 2).map(PV.catTag).join('')}
            <span class="chip">${icon('star', 13)} ${hero.rating.toFixed(1)}</span>
            ${PV.diffBadge(hero)}
          </div>
          <div class="hero-actions">
            ${heroSolo
              ? `<a class="btn btn-primary" href="#/play/${hero.id}">${icon('play', 15)} JUGAR AHORA</a>`
              : `<a class="btn btn-primary" href="#/rooms" data-online-game="${hero.id}">${icon('users', 15)} CREAR SALA</a>`}
            <a class="btn btn-ghost" href="#/game/${hero.id}">VER FICHA</a>
            <button class="icon-btn" data-action="fav" data-id="${hero.id}" aria-label="Favorito" title="Favorito">${icon('heart', 17)}</button>
          </div>
          <div class="hero-stats">
            <div class="hero-stat"><b>${heroSolo ? fmt(state.best[hero.id] || 0) : (hero.minPlayers + '–' + hero.maxPlayers)}</b><span>${heroSolo ? 'Tu récord' : 'Jugadores'}</span></div>
            <div class="hero-stat"><b>${esc(hero.difficulty)}</b><span>Dificultad</span></div>
            <div class="hero-stat"><b>${fmt(hero.plays)}</b><span>Partidas</span></div>
          </div>
        </div>
      </section>

      <section class="home-dual">
        <a class="spotlight-tile" href="${lastSolo ? '#/play/' + last.id : '#/rooms'}" ${lastSolo ? '' : `data-online-game="${last.id}"`} style="--q:${last.color}">
          <span class="spotlight-thumb">${PV.cover(last)}</span>
          <span class="spotlight-copy">
            <small>${state.lastPlayed ? 'Continúa jugando' : 'Recomendado para empezar'}</small>
            <b>${esc(last.title)}</b>
            <span>${lastSolo ? 'Modo solitario · tu récord: ' + fmt(state.best[last.id] || 0) : 'Sala online con amigos'}</span>
          </span>
          <span class="spotlight-arrow">${icon(lastSolo ? 'play' : 'users', 16)}</span>
        </a>
        <a class="spotlight-tile" href="#/events" style="--q:#FF6B5B">
          <span class="spotlight-thumb">${PV.cover(daily)}</span>
          <span class="spotlight-copy">
            <small>Eventos y retos</small>
            <b>Noches de Salón Astral</b>
            <span>Desafío diario: ${esc(daily.title)}</span>
          </span>
          <span class="spotlight-arrow">${icon('calendar', 16)}</span>
        </a>
      </section>

      <section class="section">
        ${PV.sectionHead('Multijugador en vivo', 'Crea una sala privada por código o únete a una abierta', '#/rooms', 'Ir a salas')}
        <div class="poster-strip">
          ${onlineGames.map(posterCard).join('')}
        </div>
      </section>

      <section class="section">
        ${PV.sectionHead('Selección Arcade', 'Partidas rápidas en solitario con récords locales', '#/browse', 'Explorar catálogo')}
        <div class="game-grid bento-grid">
          ${soloBento.map((g, i) => PV.gameCard(g, { wide: i === 0 })).join('')}
        </div>
      </section>

      <section class="section home-split">
        <div>
          ${PV.sectionHead('Populares ahora', 'Los títulos más jugados del salón')}
          <div class="pop-list">
            ${popular.map((g, i) => `<a class="pop-row" href="#/game/${g.id}" style="--g1:${g.color};--g2:${g.color2}">
              <span class="pop-rank">${String(i + 1).padStart(2, '0')}</span>
              <span class="pop-thumb">${PV.cover(g)}</span>
              <span class="pop-info"><b>${esc(g.title)}</b><span>${g.categories.slice(0, 2).map(c => (PV.catById(c) || {}).name).join(' · ')}</span></span>
              <span class="pop-play"><span class="pct">${g.rating.toFixed(1)}</span>${icon('right', 15)}</span>
            </a>`).join('')}
          </div>
        </div>
        <aside class="panel progress-panel">
          <div class="panel-title">${icon('spark', 18)} Tu pasaporte</div>
          <div class="mini-profile">
            <span class="mini-avatar" style="padding:0;overflow:hidden;border-radius:14px">${PV.avatar()}</span>
            <div class="mini-id"><b>${esc(state.name || 'Sin cuenta')}</b><span>${PV.progression && PV.progression.authenticated ? `Nivel ${li.level} · ${li.title}` : 'Crea tu perfil o inicia sesión'}</span></div>
            <a class="icon-btn" href="#/customize" aria-label="Personalizar personaje" title="Taller">${icon('palette', 16)}</a>
          </div>
          ${PV.xpBar('mt')}
          <div class="mini-stats">
            <div><b>${fmt(PV.totalScore())}</b><span>PUNTOS</span></div>
            <div><b>${unlocked}/${D.ACHIEVEMENTS.length}</b><span>LOGROS</span></div>
            <div><b>${state.favorites.length}</b><span>FAVORITOS</span></div>
          </div>
          ${recentAch.length ? `<div class="mini-ach">
            ${recentAch.map(a => `<div class="mini-ach-row" style="--c:${a.color}">${icon(a.icon, 15)}<span>${esc(a.title)}</span></div>`).join('')}
          </div>` : `<p class="muted" style="font-size:12.5px">Juega tu primera partida para desbloquear medallas y accesorios.</p>`}
          <div class="row" style="gap:8px">
            ${PV.progression && PV.progression.authenticated
              ? `<a class="btn btn-primary btn-sm" style="flex:1" href="#/customize">${icon('palette', 14)} Personaje</a>
                 <a class="btn btn-ghost btn-sm" style="flex:1" href="#/inventory">${icon('bag', 14)} Inventario</a>`
              : `<button class="btn btn-primary btn-sm" style="flex:1" type="button" data-action="open-auth">${icon('user', 14)} Iniciar sesión / Crear perfil</button>`}
          </div>
        </aside>
      </section>

      <section class="section">
        ${PV.sectionHead('Explora por categoría', 'Cuatro mundos para elegir tu ritmo', '#/categories', 'Ver mundos')}
        <div class="cat-grid">
          ${D.CATEGORIES.slice(0, 6).map(c => `<a class="cat-card" href="#/browse" data-cat="${c.id}" style="--c:${c.color}">
            <span class="cat-icon">${icon(c.icon, 21)}</span>
            <span class="cat-name">${esc(c.name)}</span>
            <span class="cat-desc">${esc(c.desc)}</span>
            <span class="cat-foot"><span>${PV.gamesByCat(c.id).length} juegos</span><b>Entrar →</b></span>
          </a>`).join('')}
        </div>
      </section>`;
    return {
      html,
      init() {
        const heroEl = document.getElementById('pv3d-hero');
        if (!heroEl) return;
        const ac = new AbortController();
        let rafId = 0;
        const canParallax = () => {
          if (document.body.classList.contains('no-anim') || document.body.classList.contains('perf-mode')) return false;
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
          if (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches) return false;
          return true;
        };
        const resetParallax = () => {
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
          heroEl.style.setProperty('--px3d-rx', '0deg');
          heroEl.style.setProperty('--px3d-ry', '0deg');
          heroEl.style.setProperty('--px3d-tx', '0px');
          heroEl.style.setProperty('--px3d-ty', '0px');
          heroEl.style.setProperty('--px3d-gx', '68%');
          heroEl.style.setProperty('--px3d-gy', '42%');
        };
        heroEl.addEventListener('pointermove', e => {
          if (e.pointerType === 'touch' || !canParallax()) return;
          const rect = heroEl.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const nx = Math.max(-0.5, Math.min(0.5, (e.clientX - rect.left) / rect.width - 0.5));
          const ny = Math.max(-0.5, Math.min(0.5, (e.clientY - rect.top) / rect.height - 0.5));
          if (rafId) return;
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            heroEl.style.setProperty('--px3d-rx', (-ny * 14).toFixed(2) + 'deg');
            heroEl.style.setProperty('--px3d-ry', (nx * 18).toFixed(2) + 'deg');
            heroEl.style.setProperty('--px3d-tx', (nx * 18).toFixed(1) + 'px');
            heroEl.style.setProperty('--px3d-ty', (ny * 14).toFixed(1) + 'px');
            heroEl.style.setProperty('--px3d-gx', ((nx + 0.5) * 100).toFixed(1) + '%');
            heroEl.style.setProperty('--px3d-gy', ((ny + 0.5) * 100).toFixed(1) + '%');
          });
        }, { signal: ac.signal });
        heroEl.addEventListener('pointerleave', resetParallax, { signal: ac.signal });
        heroEl.addEventListener('pointercancel', resetParallax, { signal: ac.signal });
        PV.onCleanup(() => {
          ac.abort();
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        });
      }
    };
  };

  /* ---------------- browse (Poster Gallery) ---------------- */
  const browse = PV.browseState = { cat: 'all', q: '', diff: 'all', mode: 'all', sort: 'pop' };

  function filteredGames() {
    const q = browse.q.toLowerCase().trim();
    let list = D.GAMES.filter(g => {
      if (browse.cat !== 'all' && !g.categories.includes(browse.cat)) return false;
      if (browse.diff !== 'all' && g.diff !== +browse.diff) return false;
      if (browse.mode === 'online' && !g.online) return false;
      if (browse.mode === 'solo' && g.solo === false) return false;
      if (q) {
        const hay = (g.title + ' ' + g.tagline + ' ' + g.categories.map(c => (PV.catById(c) || {}).name).join(' ')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (browse.sort === 'pop') list.sort((a, b) => b.plays - a.plays);
    else if (browse.sort === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (browse.sort === 'new') list.sort((a, b) => b.released.localeCompare(a.released));
    else if (browse.sort === 'az') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (browse.sort === 'best') list.sort((a, b) => (state.best[b.id] || 0) - (state.best[a.id] || 0));
    return list;
  }

  function browseGridHTML() {
    const list = filteredGames();
    return `<div class="results-line"><span class="results-count"><b>${list.length}</b> juegos encontrados</span>
      <span class="results-count">${browse.cat === 'all' ? 'Todas las categorías' : (PV.catById(browse.cat) || {}).name}</span></div>
      ${list.length ? PV.gameGrid(list) : PV.emptyState('search', 'Sin resultados', 'Prueba con otra búsqueda o limpia los filtros activos.', '<button class="btn btn-ghost btn-sm" data-action="clear-filters">Limpiar filtros</button>')}`;
  }

  V.browse = function () {
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> Catálogo</div>
          <h1 class="page-title">Explorar <em>juegos</em></h1>
          <p class="page-sub">${D.GAMES.length} juegos con identidad propia: arcade en solitario, clásicos tácticos y salas multijugador en vivo.</p></div>
        <a class="btn btn-ghost btn-sm" href="#/categories">${icon('grid', 14)} Mundos y categorías</a>
      </div>
      <div class="browse-toolbar">
        <div class="browse-top">
          <label class="browse-search">${icon('search', 16)}
            <input id="browse-q" type="search" placeholder="Buscar juego, categoría o modo..." value="${esc(browse.q)}" autocomplete="off">
          </label>
          <div class="row" style="gap:6px">
            <button class="chip ${browse.mode === 'all' ? 'active' : ''}" data-mode-filter="all">Todos</button>
            <button class="chip ${browse.mode === 'online' ? 'active' : ''}" data-mode-filter="online">${icon('users', 13)} Online</button>
            <button class="chip ${browse.mode === 'solo' ? 'active' : ''}" data-mode-filter="solo">${icon('user', 13)} Solo</button>
          </div>
          <div class="select"><select id="browse-sort" aria-label="Ordenar">
            <option value="pop"${browse.sort === 'pop' ? ' selected' : ''}>Más jugados</option>
            <option value="rating"${browse.sort === 'rating' ? ' selected' : ''}>Mejor valorados</option>
            <option value="new"${browse.sort === 'new' ? ' selected' : ''}>Novedades</option>
            <option value="best"${browse.sort === 'best' ? ' selected' : ''}>Mis récords</option>
            <option value="az"${browse.sort === 'az' ? ' selected' : ''}>A — Z</option>
          </select></div>
        </div>
        <div class="filter-chips">
          <span class="filter-label">CATEGORÍA</span>
          <button class="chip ${browse.cat === 'all' ? 'active' : ''}" data-cat-filter="all">Todas</button>
          ${D.CATEGORIES.filter(c => PV.gamesByCat(c.id).length > 0).map(c => `<button class="chip ${browse.cat === c.id ? 'active' : ''}" data-cat-filter="${c.id}">${icon(c.icon, 13)}${c.name}</button>`).join('')}
        </div>
        <div class="filter-chips">
          <span class="filter-label">DIFICULTAD</span>
          <button class="chip ${browse.diff === 'all' ? 'active' : ''}" data-diff-filter="all">Todas</button>
          <button class="chip ${browse.diff === '1' ? 'active' : ''}" data-diff-filter="1">Fácil</button>
          <button class="chip ${browse.diff === '2' ? 'active' : ''}" data-diff-filter="2">Media</button>
          <button class="chip ${browse.diff === '3' ? 'active' : ''}" data-diff-filter="3">Difícil</button>
        </div>
      </div>
      <div id="browse-results">${browseGridHTML()}</div>`;
    return {
      html,
      init() {
        const root = document.getElementById('browse-results');
        const input = document.getElementById('browse-q');
        const sort = document.getElementById('browse-sort');
        const refresh = () => { root.innerHTML = browseGridHTML(); };
        const applyCat = id => {
          browse.cat = id;
          PV.$$('[data-cat-filter]').forEach(b => b.classList.toggle('active', b.dataset.catFilter === id));
          refresh();
        };
        V._browseApplyCat = applyCat;
        let t = null;
        const cancelPending = () => { if (t) { clearTimeout(t); t = null; } };
        PV.onCleanup(() => { cancelPending(); if (V._browseApplyCat === applyCat) V._browseApplyCat = null; });
        input.addEventListener('input', () => { cancelPending(); t = setTimeout(() => { t = null; browse.q = input.value; refresh(); }, 140); });
        sort.addEventListener('change', () => { browse.sort = sort.value; refresh(); });
        document.querySelector('.browse-toolbar').addEventListener('click', e => {
          const cf = e.target.closest('[data-cat-filter]');
          const df = e.target.closest('[data-diff-filter]');
          const mf = e.target.closest('[data-mode-filter]');
          if (cf) { applyCat(cf.dataset.catFilter); PV.sfx('click'); }
          if (df) {
            browse.diff = df.dataset.diffFilter;
            PV.$$('[data-diff-filter]').forEach(b => b.classList.toggle('active', b === df));
            refresh(); PV.sfx('click');
          }
          if (mf) {
            browse.mode = mf.dataset.modeFilter;
            PV.$$('[data-mode-filter]').forEach(b => b.classList.toggle('active', b === mf));
            refresh(); PV.sfx('click');
          }
        });
        root.addEventListener('click', e => {
          if (e.target.closest('[data-action="clear-filters"]')) {
            cancelPending();
            browse.cat = 'all'; browse.q = ''; browse.diff = 'all'; browse.mode = 'all';
            input.value = '';
            PV.$$('[data-cat-filter]').forEach(b => b.classList.toggle('active', b.dataset.catFilter === 'all'));
            PV.$$('[data-diff-filter]').forEach(b => b.classList.toggle('active', b.dataset.diffFilter === 'all'));
            PV.$$('[data-mode-filter]').forEach(b => b.classList.toggle('active', b.dataset.modeFilter === 'all'));
            refresh();
          }
        });
      }
    };
  };

  /* ---------------- categories (4 Thematic Worlds) ---------------- */
  V.categories = function () {
    const worlds = [
      { id: 'social', title: 'Social & Fiesta', sub: 'Risas, pistas, dibujos y competencia en grupo' },
      { id: 'accion', title: 'Acción & Reflejos', sub: 'Arcade rápido, saltos y supervivencia' },
      { id: 'mente', title: 'Mente & Estrategia', sub: 'Tableros tácticos, memoria y lógica pura' },
      { id: 'proximo', title: 'Próximamente', sub: 'Nuevos géneros en preparación' }
    ];
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> Mundos</div>
          <h1 class="page-title">Explora por <em>categorías</em></h1>
          <p class="page-sub">Cada categoría reúne un ambiente distinto dentro del salón Pixelverse con vistas previas reales de sus juegos.</p></div>
        <a class="btn btn-ghost btn-sm" href="#/browse">${icon('grid', 14)} Ver catálogo</a>
      </div>
      ${worlds.map(w => {
        const cats = D.CATEGORIES.filter(c => c.world === w.id);
        if (!cats.length) return '';
        return `<section class="world-section">
          <div class="world-head"><h2>${w.title}</h2><span>${w.sub}</span></div>
          <div class="world-grid">
            ${cats.map(c => {
              const list = PV.gamesByCat(c.id);
              const collage = list.length
                ? `<div class="world-collage">${list.slice(0, 3).map(g => `<span class="world-collage-tile">${PV.cover(g)}</span>`).join('')}</div>`
                : `<div class="world-collage-empty">${icon(c.icon, 18)} Próximamente</div>`;
              return `<a class="world-card" href="${list.length ? '#/browse' : '#/events'}" ${list.length ? `data-cat="${c.id}"` : ''} style="--c:${c.color}">
                ${collage}
                <div class="row" style="gap:10px;align-items:center">
                  <span class="cat-icon">${icon(c.icon, 20)}</span>
                  <div><h3>${esc(c.name)}</h3><p>${esc(c.desc)}</p></div>
                </div>
                <span class="cat-foot"><span>${list.length} ${list.length === 1 ? 'juego' : 'juegos'}</span><b>${list.length ? 'Explorar →' : 'Ver agenda →'}</b></span>
              </a>`;
            }).join('')}
          </div>
        </section>`;
      }).join('')}`;
    return { html };
  };

  /* ---------------- game detail (Key-Art Immersive) ---------------- */
  V.game = function (id) {
    const g = PV.gameById(id);
    if (!g) return { html: PV.emptyState('search', 'Juego no encontrado', 'Ese título no existe en este universo.', '<a class="btn btn-ghost btn-sm" href="#/browse">Volver al catálogo</a>') };
    PV.markVisit(g.id);
    const best = state.best[g.id] || 0;
    const plays = state.playCounts[g.id] || 0;
    const fav = state.favorites.includes(g.id);
    const online = !!PV.hasOnlineMode(g.id);
    const solo = g.solo !== false;
    const related = D.GAMES.filter(x => x.id !== g.id && x.categories.some(c => g.categories.includes(c))).slice(0, 3);
    if (related.length < 3) D.GAMES.forEach(x => { if (related.length < 3 && x.id !== g.id && !related.includes(x)) related.push(x); });
    const gameAch = D.ACHIEVEMENTS.filter(a => a.gameId === g.id || a.id === g.id);

    const html = `
      <div class="breadcrumb"><a href="#/home">Inicio</a><span class="sep">/</span><a href="#/browse">Juegos</a><span class="sep">/</span><span>${esc(g.title)}</span></div>
      <section class="detail-hero" style="--g1:${g.color};--g2:${g.color2}">
        <div class="detail-hero-bg">${PV.cover(g, 'cover-hero', { hero: true, eager: true })}</div>
        <div class="detail-hero-fade"></div>
        <div class="detail-info">
          <div class="row" style="gap:8px">
            <span class="badge badge-glass">${esc(g.badge)}</span>
            <span class="eyebrow">${esc(g.difficulty)} · ${online && solo ? 'Solo y Online' : (online ? 'Multijugador' : 'Solitario')}</span>
          </div>
          <h1 class="detail-title">${esc(g.title)}</h1>
          <p class="detail-tag">${esc(g.tagline)}</p>
          <div class="detail-cats">${g.categories.map(PV.catTag).join('')}</div>
          <div class="detail-meta">
            <span>${icon('star', 15)} <b>${g.rating.toFixed(1)}</b> valoración</span>
            <span>${icon('users', 15)} <b>${fmt(g.plays)}</b> partidas</span>
            ${PV.diffBadge(g)}
          </div>
          <div class="detail-actions">
            ${solo ? `<a class="btn ${online ? 'btn-ghost' : 'btn-primary'} btn-play" href="#/play/${g.id}">${icon('play', 16)} ${online ? 'Jugar en solitario' : 'Jugar ahora'}</a>` : ''}
            ${online ? `<a class="btn ${solo ? 'btn-primary' : 'btn-primary btn-play'}" href="#/rooms" data-online-game="${g.id}">${icon('users', 16)} Jugar online</a>` : ''}
            <button class="btn btn-ghost" data-action="fav" data-id="${g.id}" aria-pressed="${fav}">${icon('heart', 15)} ${fav ? 'En favoritos' : 'Favorito'}</button>
          </div>
          <div class="detail-stats">
            <div class="dstat"><span>${solo ? 'Tu récord' : 'Jugadores'}</span><b>${solo ? fmt(best) : (g.minPlayers + '–' + g.maxPlayers)}</b></div>
            <div class="dstat"><span>${solo ? 'Tus partidas' : 'Modo'}</span><b>${solo ? plays : 'Online'}</b></div>
            <div class="dstat"><span>Recompensa</span><b>+XP</b></div>
          </div>
        </div>
      </section>
      <div class="detail-body" style="--g1:${g.color};--g2:${g.color2}">
        <div class="detail-main">
          <div class="panel">
            <div class="panel-title">${icon('spark', 17)} Acerca del juego</div>
            <p class="prose">${esc(g.desc)}</p>
            <div class="tip">${icon('bolt', 16)}<span><b>Consejo pro:</b> ${esc(g.tip)}</span></div>
          </div>
          ${Array.isArray(g.rules) && g.rules.length ? `<div class="panel">
            <div class="panel-title">${icon('shield', 17)} Cómo se juega</div>
            <ol class="rules-list">${g.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
          </div>` : ''}
          <div class="panel">
            <div class="panel-title">${icon('gamepad', 17)} Modos disponibles</div>
            <div class="mode-grid">
              <div class="mode-card ${solo ? 'on' : 'off'}">
                <div class="mode-ico">${icon('user', 18)}</div>
                <b>Un jugador</b>
                <span>${solo ? 'Modo solitario offline con récords personales y logros.' : 'Este juego se disfruta en sala multijugador en tiempo real.'}</span>
                <em>${solo ? 'DISPONIBLE' : 'NO DISPONIBLE'}</em>
              </div>
              <div class="mode-card ${online ? 'on' : 'off'}">
                <div class="mode-ico">${icon('users', 18)}</div>
                <b>Multijugador online</b>
                <span>${online
                  ? `Salas reales de ${g.minPlayers === g.maxPlayers ? g.minPlayers : g.minPlayers + '–' + g.maxPlayers} jugadores con reglas y resultados validados por el servidor.`
                  : 'Próximamente en salas online.'}</span>
                <em>${online ? 'DISPONIBLE' : 'PRÓXIMAMENTE'}</em>
              </div>
            </div>
          </div>
        </div>
        <aside class="panel">
          <div class="panel-title">${icon('gamepad', 17)} Controles</div>
          <ul class="control-list">${g.controls.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
          ${gameAch.length ? `<div class="divider"></div>
            <div class="panel-title">${icon('medal', 17)} Medallas del juego</div>
            ${gameAch.map(a => `<div class="mini-ach-row" style="--c:${a.color};padding:6px 0">${icon(a.icon, 16)}<span style="flex:1">${esc(a.title)}</span><span class="mono" style="font-size:11px;color:var(--brand-amber)">+${a.xp}</span></div>`).join('')}` : ''}
          <div class="divider"></div>
          <div class="panel-title">${icon('trophy', 17)} Tu historial</div>
          <div class="row" style="justify-content:space-between"><span class="muted" style="font-size:13.5px">${solo ? 'Mejor puntuación' : 'Partidas en sala'}</span><b class="mono" style="color:var(--g1);font-size:14px">${solo ? fmt(best) : 'Online'}</b></div>
          ${solo ? `<div class="row" style="justify-content:space-between;margin-top:8px"><span class="muted" style="font-size:13.5px">Partidas jugadas</span><b class="mono" style="font-size:14px">${plays}</b></div>` : ''}
          <div class="divider"></div>
          <div class="between" style="margin-bottom:8px">
            <div class="panel-title" style="margin:0">${icon('crown', 17)} Top global</div>
            <a class="link-more" href="#/ranking/${g.id}">Ver todo ${icon('right', 12)}</a>
          </div>
          <div id="game-detail-ranking"><p class="muted" style="font-size:12.5px">Cargando ranking…</p></div>
        </aside>
      </div>
      <section class="section">
        ${PV.sectionHead('También te puede gustar', 'Del mismo ambiente en Pixelverse', '#/browse', 'Ver todo')}
        <div class="related-grid">${related.map(g2 => PV.gameCard(g2)).join('')}</div>
      </section>`;
    return {
      html,
      init() {
        const root = document.getElementById('game-detail-ranking');
        if (!root || !PV.progression || typeof PV.progression.ranking !== 'function') return;
        let alive = true;
        PV.onCleanup(() => { alive = false; });
        PV.progression.ranking(g.id).then(out => {
          if (!alive || !root.isConnected) return;
          const entries = (out && Array.isArray(out.entries) ? out.entries : []).slice(0, 10);
          if (!entries.length) {
            root.innerHTML = `<p class="muted" style="font-size:12.5px">Aún no hay récords registrados para ${esc(g.title)}. ¡Sé el primero!</p>`;
            return;
          }
          const meId = PV.net && PV.net.user && PV.net.user.id;
          root.innerHTML = entries.map((e, i) => {
            const isMe = !!(meId && e.id === meId);
            const eq = e.equipped || {};
            return `<div class="detail-rank-row ${isMe ? 'is-me' : ''}">
              <span class="detail-rank-pos">#${i + 1}</span>
              <span class="detail-rank-ava">${PV.avatar(isMe ? null : { ...eq, avatar: e.avatar || 'astro', frame: eq.frame || 'default' })}</span>
              <span class="detail-rank-info">
                <b>${PV.styledName ? PV.styledName(e.username, isMe ? state.cosmetics : eq) : esc(e.username)}${isMe ? ' (TÚ)' : ''}</b>
                <small>Nivel ${Number(e.level) || 1}${e.plays_count ? ` · ${Number(e.plays_count)} part.` : ''}</small>
              </span>
              <span class="detail-rank-score">${fmt(Number(e.score) || 0)}</span>
            </div>`;
          }).join('');
        }).catch(() => {
          if (alive && root.isConnected) root.innerHTML = '<p class="muted" style="font-size:12.5px">Ranking no disponible ahora.</p>';
        });
      }
    };
  };

  /* ---------------- profile (Player Passport + Sub-tabs) ---------------- */
  V.profile = function () {
    const authed = !!(PV.progression && PV.progression.authenticated);
    if (!authed) {
      const html = `
        <div class="page-head">
          <div><div class="eyebrow"><span class="dot"></span> Pasaporte</div>
            <h1 class="page-title">Tu <em>perfil</em></h1>
            <p class="page-sub">Inicia sesión o crea tu perfil para guardar tu nombre, récords, victorias, monedas y apariencia.</p></div>
        </div>
        ${PV.profileTabs('profile')}
        <section class="panel rm-prompt">
          <div class="rm-prompt-ico">${icon('user', 34)}</div>
          <h2 class="rm-prompt-title">Aún no has iniciado sesión</h2>
          <p class="rm-prompt-text">Elige tu propio nombre de usuario o entra con tu cuenta real para sincronizar todo tu progreso en la nube.</p>
          <div class="row rm-prompt-actions">
            <button class="btn btn-primary" type="button" data-action="open-auth" data-auth-tab="quick">${icon('plus', 14)} Jugar rápido</button>
            <button class="btn btn-ghost" type="button" data-action="open-auth" data-auth-tab="login">${icon('user', 14)} Iniciar sesión</button>
          </div>
        </section>`;
      return { html };
    }

    const li = PV.levelInfo();
    const unlocked = D.ACHIEVEMENTS.filter(a => state.achievements[a.id]);
    const winsByGame = state.winsByGame || {};
    const recordGames = [...D.GAMES]
      .filter(g => g.solo !== false || (state.playCounts[g.id] || 0) > 0 || (state.best[g.id] || 0) > 0)
      .sort((a, b) => (state.best[b.id] || 0) - (state.best[a.id] || 0) || (state.playCounts[b.id] || 0) - (state.playCounts[a.id] || 0));
    const maxPlays = Math.max(1, ...Object.values(state.playCounts));
    const recent = unlocked.sort((a, b) => state.achievements[b.id] - state.achievements[a.id]).slice(0, 4);
    const banner = PV.bannerCSS((state.cosmetics && state.cosmetics.banner) || 'obsidian');
    const titleId = (state.cosmetics && state.cosmetics.title) || 'viajero';
    const titleNames = {
      viajero: 'Viajero Astral', detective: 'Cazador de Pistas', artista: 'Trazo Rápido',
      estratega: 'Mente Táctica', leyenda: 'Icono del Salón',
      title_arcade: 'Maestro Arcade', title_viper: 'Rey de la Serpiente', title_champion: 'Campeón Online'
    };
    const nameStyleCls = `name-style-${(state.cosmetics && state.cosmetics.nameStyle) || 'default'}`;
    const isGuest = state.isGuest !== false;
    const totalWins = Number(state.wins) || Object.values(winsByGame).reduce((a, b) => a + (Number(b) || 0), 0);

    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> Pasaporte</div>
          <h1 class="page-title">Tu <em>perfil</em></h1>
          <p class="page-sub" id="profile-sub">Identidad, estadísticas, medallas y progreso de ${esc(state.name)}.</p></div>
        <div class="row">
          <a class="btn btn-coral btn-sm" href="#/shop">${icon('spark', 14)} Tienda</a>
          <a class="btn btn-ghost btn-sm" href="#/customize">${icon('palette', 14)} Personalizar</a>
          <a class="btn btn-primary btn-sm" href="#/settings">${icon('gear', 14)} Ajustes</a>
        </div>
      </div>
      ${PV.profileTabs('profile')}
      <section class="profile-hero" style="background:${banner}">
        <div class="avatar-frame">${PV.avatar()}<span class="avatar-lvl">NIVEL ${li.level}</span></div>
        <div class="profile-id">
          <div class="eyebrow">${esc(titleNames[titleId] || 'Viajero Astral')}</div>
          <div class="profile-name-row">
            <h2 class="profile-name pv-name ${esc(nameStyleCls)}" id="profile-display-name">${esc(state.name)}</h2>
            <button class="btn btn-ghost btn-sm" type="button" id="profile-edit-name-btn" aria-expanded="false">${icon('gear', 13)} Editar nombre</button>
          </div>
          <form class="profile-name-form hidden" id="profile-name-form" novalidate>
            <div class="profile-name-controls">
              <input id="profile-name-input" type="text" maxlength="16" value="${esc(state.name)}" autocomplete="nickname" spellcheck="false" aria-label="Nuevo nombre de usuario" placeholder="3–16 caracteres">
              <button class="btn btn-primary btn-sm" type="submit" id="profile-name-save">${icon('check', 13)} Guardar</button>
              <button class="btn btn-ghost btn-sm" type="button" id="profile-name-cancel">Cancelar</button>
            </div>
            <span class="profile-name-hint">3–16 caracteres: A–Z, 0–9, _ o -</span>
            <div class="auth-err hidden" id="profile-name-err" role="alert"></div>
          </form>
          <div class="profile-account-bar">
            <span class="rm-tag ${isGuest ? 'wait' : 'ready'}">${icon(isGuest ? 'clock' : 'shield', 11)} ${isGuest ? 'Perfil rápido' : 'Cuenta registrada'}</span>
            ${!isGuest && state.email ? `<span class="profile-email">${esc(state.email)}</span>` : ''}
            ${isGuest ? `<button class="btn btn-ghost btn-sm" type="button" data-action="open-auth" data-auth-tab="upgrade">${icon('plus', 12)} Vincular correo</button>` : ''}
            <button class="btn btn-ghost btn-sm" type="button" id="profile-logout-btn">${icon('door', 12)} Cerrar sesión</button>
          </div>
          <div class="profile-rank">${icon('shield', 15)} Rango ${li.title} · ${state.gamesPlayed} partidas</div>
          ${PV.xpBar('profile-xp')}
          <div class="profile-actions">
            <a class="btn btn-primary btn-sm" href="#/customize">${icon('palette', 14)} Taller de avatar</a>
            <a class="btn btn-ghost btn-sm" href="#/inventory">${icon('bag', 14)} Inventario</a>
            <a class="btn btn-ghost btn-sm" href="#/rooms">${icon('users', 14)} Salas online</a>
          </div>
        </div>
      </section>
      <div class="stats-grid">
        ${PV.statCard('play', fmt(state.gamesPlayed), 'Partidas jugadas', '#2AD4E8')}
        ${PV.statCard('trophy', fmt(totalWins), 'Victorias', '#7EE081')}
        ${PV.statCard('star', fmt(PV.totalScore()), 'Puntos totales', '#FFC857')}
        ${PV.statCard('medal', unlocked.length + '/' + D.ACHIEVEMENTS.length, 'Medallas', '#7EE081')}
        ${PV.statCard('heart', state.favorites.length, 'Favoritos', '#FF6B9D')}
        ${PV.statCard('coin', PV.progression.ready ? fmt(state.coins || 0) : '—', 'Monedas', '#FFC857')}
      </div>
      <div class="panel" style="margin-top:18px">
        <div class="panel-title">${icon('clock', 17)} Partidas recientes</div>
        <div id="match-history">Cargando historial…</div>
      </div>
      <div class="panel" style="margin-top:18px">
        <div class="panel-title">${icon('clock', 17)} Historial de movimientos</div>
        ${(PV.progression.wallet.transactions || []).map(t => `<div class="record-row"><span>${esc(t.reason || 'Movimiento')}</span><b>${Number(t.delta) > 0 ? '+' : ''}${Number(t.delta) || 0}</b><span>${PV.fmtDate(t.created_at)}</span></div>`).join('') || '<p class="muted">Sin movimientos disponibles.</p>'}
      </div>
      <div class="profile-cols">
        <div class="panel">
          <div class="panel-title">${icon('trophy', 17)} Récords y victorias</div>
          ${recordGames.slice(0, 10).map(g => {
            const w = Number(winsByGame[g.id]) || 0;
            const href = g.solo !== false ? `#/play/${g.id}` : `#/game/${g.id}`;
            return `<div class="record-row" style="--g1:${g.color};--g2:${g.color2}">
              <span class="record-thumb">${PV.cover(g)}</span>
              <span class="record-name"><b>${esc(g.title)}</b><span>${state.playCounts[g.id] || 0} partidas${w > 0 ? ` · ${w} vic.` : ''} · ${g.difficulty}</span></span>
              <span class="record-score"><b>${fmt(state.best[g.id] || 0)}</b><span>Récord</span></span>
              <a class="icon-btn" href="${href}" aria-label="Jugar ${esc(g.title)}">${icon('play', 14)}</a>
            </div>`;
          }).join('')}
        </div>
        <div>
          <div class="panel">
            <div class="panel-title">${icon('grid', 17)} Actividad por juego</div>
            <div class="bars">
              ${recordGames.slice(0, 6).map(g => `<div class="bar-row" style="--g1:${g.color};--g2:${g.color2}">
                <span>${esc(g.title)}</span><span class="bar-track"><span class="bar-fill" style="width:${Math.round((state.playCounts[g.id] || 0) / maxPlays * 100)}%"></span></span><b>${state.playCounts[g.id] || 0}</b>
              </div>`).join('')}
            </div>
          </div>
          <div class="panel" style="margin-top:18px">
            <div class="panel-title">${icon('medal', 17)} Medallas recientes</div>
            ${recent.length ? recent.map(a => `<div class="mini-ach-row" style="--c:${a.color};padding:8px 0;border-bottom:1px solid var(--line)">
              ${icon(a.icon, 16)}<span style="flex:1">${esc(a.title)}</span><span style="font-size:11px;color:var(--dim)">${PV.fmtDate(state.achievements[a.id])}</span>
            </div>`).join('') : '<p class="muted" style="font-size:13.5px">Aún no has desbloqueado medallas.</p>'}
            <a class="btn btn-ghost btn-sm btn-block" style="margin-top:14px" href="#/achievements">Ver colección</a>
          </div>
        </div>
      </div>`;
    return { html, init() {
      const editBtn = document.getElementById('profile-edit-name-btn');
      const form = document.getElementById('profile-name-form');
      const input = document.getElementById('profile-name-input');
      const saveBtn = document.getElementById('profile-name-save');
      const cancelBtn = document.getElementById('profile-name-cancel');
      const errEl = document.getElementById('profile-name-err');
      const displayNameEl = document.getElementById('profile-display-name');
      const subEl = document.getElementById('profile-sub');
      const logoutBtn = document.getElementById('profile-logout-btn');

      const showErr = msg => {
        if (!errEl) return;
        errEl.textContent = msg || '';
        errEl.classList.toggle('hidden', !msg);
      };
      const setEditing = on => {
        if (!form || !editBtn) return;
        form.classList.toggle('hidden', !on);
        editBtn.classList.toggle('hidden', on);
        editBtn.setAttribute('aria-expanded', String(on));
        showErr('');
        if (on && input) {
          input.value = state.name || '';
          input.focus();
          input.select();
        }
      };

      if (editBtn) editBtn.addEventListener('click', () => { PV.sfx('click'); setEditing(true); });
      if (cancelBtn) cancelBtn.addEventListener('click', () => { PV.sfx('click'); setEditing(false); });
      if (form) form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!input || !saveBtn) return;
        const nextName = input.value.trim().toUpperCase();
        if (!nextName) {
          PV.sfx('bad');
          showErr('El nombre de usuario no puede estar vacío.');
          input.focus();
          return;
        }
        if (!PV.validName(nextName)) {
          PV.sfx('bad');
          showErr('Usa de 3 a 16 caracteres: letras (A–Z), números (0–9), _ o -.');
          input.focus();
          return;
        }
        if (nextName === state.name) {
          setEditing(false);
          return;
        }
        saveBtn.disabled = true;
        showErr('');
        try {
          const updated = await PV.progression.update({ name: nextName });
          const finalName = (updated && (updated.name || updated.username)) || nextName;
          if (displayNameEl) displayNameEl.textContent = finalName;
          if (subEl) subEl.textContent = `Identidad, estadísticas, medallas y progreso de ${finalName}.`;
          PV.refreshChrome();
          PV.sfx('coin');
          setEditing(false);
          PV.toast({ title: 'Nombre actualizado', msg: `Ahora apareces como ${finalName}`, icon: 'user', color: 'var(--a1)', duration: 2200 });
        } catch (err) {
          PV.sfx('bad');
          const msg = err && err.code === 'username_taken'
            ? 'Ese nombre ya está en uso. Prueba con otro.'
            : ((err && err.message) || 'No se pudo guardar el nombre.');
          showErr(msg);
          input.focus();
        } finally {
          saveBtn.disabled = false;
        }
      });

      if (logoutBtn) logoutBtn.addEventListener('click', () => {
        PV.sfx('click');
        if (PV.authUI && typeof PV.authUI.logout === 'function') PV.authUI.logout();
      });

      const root = document.getElementById('match-history');
      const outcomeMap = { win: 'Victoria', loss: 'Derrota', draw: 'Empate', dnf: 'Abandono' };
      PV.net.api('GET', '/api/economy/history').then(out => {
        if (!root || !root.isConnected) return;
        root.innerHTML = (out.matches || []).map(m => {
          const modeLabel = m.mode === 'online' ? 'Online' : 'Solo';
          const outLabel = outcomeMap[m.outcome] || '';
          const rewards = [];
          if (Number(m.xp_awarded) > 0) rewards.push(`+${Number(m.xp_awarded)} XP`);
          if (Number(m.coins_awarded) > 0) rewards.push(`+${Number(m.coins_awarded)} monedas`);
          return `<div class="record-row">
            <span class="record-name"><b>${esc(PV.gameById(m.game_id)?.title || m.game_id)}</b><span>${modeLabel}${outLabel ? ' · ' + outLabel : ''}${rewards.length ? ' · ' + rewards.join(' · ') : ''}</span></span>
            <span class="record-score"><b>${fmt(m.score)}</b><span>${PV.fmtDate(m.ended_at)}</span></span>
          </div>`;
        }).join('') || '<p class="muted">Sin partidas registradas.</p>';
      }).catch(() => { if (root) root.textContent = 'No se pudo cargar el historial.'; });
    } };
  };

  /* ---------------- achievements (Vector Medals) ---------------- */
  const achFilter = PV.achFilter = { mode: 'all' };
  function achGridHTML() {
    const list = D.ACHIEVEMENTS.filter(a => achFilter.mode === 'all' || (achFilter.mode === 'unlocked' ? state.achievements[a.id] : !state.achievements[a.id]));
    return list.length ? `<div class="ach-grid">${list.map(a => {
      const on = !!state.achievements[a.id];
      const holo = on && a.rarity === 'holo' ? 'holo-border holo-sheen' : '';
      return `<article class="ach-card ${on ? 'unlocked' : 'locked'} ${holo}" style="--c:${a.color}">
        <div class="ach-medal">${ART.medalSVG(a.icon, a.color, on, a.rarity)}</div>
        <div class="ach-info">
          <b>${esc(a.title)}</b>
          <p>${esc(a.desc)}</p>
          <span class="ach-xp">${icon('bolt', 12)} +${a.xp} XP · ${(a.rarity || 'comun').toUpperCase()}</span>
        </div>
        <span class="ach-state">${on ? '✓ ' + PV.fmtDate(state.achievements[a.id]) : 'BLOQUEADO'}</span>
      </article>`;
    }).join('')}</div>` : PV.emptyState('medal', 'Nada por aquí', 'No hay logros en este filtro.', '');
  }
  V.achievements = function () {
    const unlocked = Object.keys(state.achievements).length;
    const pct = D.ACHIEVEMENTS.length ? Math.round(unlocked / D.ACHIEVEMENTS.length * 100) : 0;
    const circ = 2 * Math.PI * 30;
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> Colección</div>
          <h1 class="page-title">Tus <em>logros</em></h1>
          <p class="page-sub">Emblemas, desafíos arcade y metas multijugador. Cada medalla otorga XP permanente.</p></div>
      </div>
      ${PV.profileTabs('achievements')}
      <div class="ach-progress">
        <div class="ach-ring">
          <svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="30" fill="none" stroke="rgba(210,220,255,.14)" stroke-width="6"/>
          <circle cx="36" cy="36" r="30" fill="none" stroke="var(--a1)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct / 100)}"/></svg>
          <span class="val">${pct}%</span>
        </div>
        <div class="ach-progress-text"><b>${unlocked} de ${D.ACHIEVEMENTS.length} desbloqueados</b>
          <p>Completa desafíos para subir de nivel y desbloquear accesorios holográficos en el Inventario.</p></div>
        <div class="row">
          <button class="chip ${achFilter.mode === 'all' ? 'active' : ''}" data-ach-filter="all">Todos</button>
          <button class="chip ${achFilter.mode === 'unlocked' ? 'active' : ''}" data-ach-filter="unlocked">Desbloqueados</button>
          <button class="chip ${achFilter.mode === 'locked' ? 'active' : ''}" data-ach-filter="locked">Bloqueados</button>
        </div>
      </div>
      <div id="ach-results">${achGridHTML()}</div>`;
    return {
      html,
      init() {
        const root = document.getElementById('ach-results');
        document.querySelector('.ach-progress').addEventListener('click', e => {
          const b = e.target.closest('[data-ach-filter]');
          if (!b) return;
          achFilter.mode = b.dataset.achFilter;
          PV.$$('[data-ach-filter]').forEach(x => x.classList.toggle('active', x === b));
          root.innerHTML = achGridHTML(); PV.sfx('click');
        });
      }
    };
  };

  /* ---------------- ranking (Depth Podium) ---------------- */
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function buildLeaderboard(mode) {
    const avatars = ['astro', 'robot', 'ninja', 'knight', 'fox', 'ghost', 'alienArt'];
    const frames = ['default', 'cyan', 'violet', 'coral', 'gold'];
    const entries = D.NAMES.map((name, idx) => {
      const per = {};
      D.GAMES.forEach(g => {
        const r = mulberry32(hashStr(name + '|' + g.id));
        per[g.id] = Math.round(700 + r() * 3900 + (12 - (idx % 13)) * 55);
      });
      const total = Object.values(per).reduce((a, b) => a + b, 0);
      return { name, per, total, level: 3 + Math.floor(mulberry32(hashStr(name))() * 13), avatar: avatars[idx % avatars.length], frame: frames[idx % frames.length] };
    });
    const you = {
      name: state.name, per: { ...state.best }, total: PV.totalScore(), level: PV.levelInfo().level,
      avatar: state.avatar, frame: (state.cosmetics && state.cosmetics.frame) || 'default', you: true
    };
    entries.push(you);
    const list = entries.map(e => ({
      name: e.name, level: e.level, avatar: e.avatar, frame: e.frame, you: !!e.you,
      score: mode === 'global' ? e.total : (e.per[mode] || 0)
    }));
    list.sort((a, b) => b.score - a.score || (a.you ? -1 : 1));
    return list;
  }
  const rankMode = PV.rankMode = { mode: 'global' };
  function rankHTML(list, mode) {
    const isOnline = mode === 'online';
    const isGlobal = mode === 'global';
    const youIndex = list.findIndex(e => e.you);
    const youRank = youIndex + 1;
    const podium = list.slice(0, 3);
    const rows = list.slice(0, 20).map((e, i) => ({ e, rank: i + 1 }));
    if (youIndex >= 0 && youRank > 20) rows.push({ e: list[youIndex], rank: youRank });
    const medalColor = i => i === 0 ? '#FFC857' : i === 1 ? '#DCE3FF' : '#FF9666';
    const metricMain = e => isOnline ? `${fmt(e.wins_count || 0)} vic.` : fmt(e.score);
    const metricCol = isOnline ? 'VICTORIAS' : (isGlobal ? 'XP TOTAL' : 'MEJOR RÉCORD');
    const extraCol = isOnline ? 'PTS ONLINE' : (isGlobal ? 'NIVEL' : 'PARTIDAS');
    const extraVal = e => isOnline ? fmt(e.score) : (isGlobal ? `Nivel <b>${e.level}</b>` : `${fmt(e.plays_count || 0)} · Nv.${e.level}`);
    return `<div class="podium">
        ${podium.map((e, i) => {
          const eq = e.you ? state.cosmetics : (e.equipped || {});
          return `<div class="podium-card p${i + 1} ${i === 0 ? 'holo-border holo-sheen' : ''} ${e.you ? 'you' : ''}" style="--p:${medalColor(i)}">
            <span class="podium-rank">${i === 0 ? icon('crown', 16) + ' ' : ''}${i + 1}º</span>
            <span class="podium-ava">${PV.avatar(e.you ? null : { ...eq, avatar: e.avatar || 'astro', frame: eq.frame || (i === 0 ? 'holo' : 'default') })}</span>
            <span class="podium-name">${PV.styledName ? PV.styledName(e.name, eq) : esc(e.name)}${e.you ? ' (TÚ)' : ''}</span>
            <span class="podium-score">${metricMain(e)}</span>
            ${isOnline ? `<span class="muted" style="font-size:11px">${fmt(e.score)} pts</span>` : ''}
          </div>`;
        }).join('')}
      </div>
      <div class="rank-table">
        <div class="rank-head"><span>POS</span><span>JUGADOR</span><span style="text-align:right">${metricCol}</span><span style="text-align:right">${extraCol}</span></div>
        ${rows.map(({ e, rank }) => {
          const eq = e.you ? state.cosmetics : (e.equipped || {});
          return `<div class="rank-row ${e.you ? 'you' : ''}">
            <span class="rank-pos">${String(rank).padStart(2, '0')}</span>
            <span class="rank-player"><span class="rank-ava">${PV.avatar(e.you ? null : { ...eq, avatar: e.avatar || 'astro', frame: eq.frame || 'default' })}</span><b>${PV.styledName ? PV.styledName(e.name, eq) : esc(e.name)}</b>${e.you ? '<span class="rank-you-tag">TÚ</span>' : ''}</span>
            <span class="rank-score">${metricMain(e)}</span>
            <span class="rank-lvl">${extraVal(e)}</span>
          </div>`;
        }).join('')}
      </div>`;
  }
  V.ranking = function (initialMode) {
    if (initialMode === 'global' || initialMode === 'online' || PV.gameById(initialMode)) {
      rankMode.mode = initialMode;
    }
    let list = [];
    const activeGame = PV.gameById(rankMode.mode);
    const subtitleMode = rankMode.mode === 'online'
      ? 'Salas Online (victorias reales)'
      : (activeGame ? activeGame.title : 'Global por XP');
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> Arena de clasificación</div>
          <h1 class="page-title">Ranking <em>${rankMode.mode === 'online' ? 'online' : (activeGame ? esc(activeGame.title) : 'global')}</em></h1>
          <p class="page-sub">Clasificación real de Supabase (<span id="rank-mode-label">${esc(subtitleMode)}</span>). Tu posición: <b class="mono" style="color:var(--a1)" id="rank-pos">—</b>.</p></div>
        <a class="btn btn-primary btn-sm" href="#/rooms">${icon('users', 14)} Jugar online</a>
      </div>
      ${PV.profileTabs('ranking')}
      <div class="rank-controls-bar">
        <button class="chip ${rankMode.mode === 'global' ? 'active' : ''}" data-rank-mode="global">${icon('trophy', 13)} Global (XP)</button>
        <button class="chip ${rankMode.mode === 'online' ? 'active' : ''}" data-rank-mode="online">${icon('users', 13)} Salas Online</button>
        <div class="select">
          <select id="rank-game-select" aria-label="Elegir juego para ranking">
            <option value="global"${rankMode.mode === 'global' ? ' selected' : ''}>Global (XP)</option>
            <option value="online"${rankMode.mode === 'online' ? ' selected' : ''}>Salas Online (Victorias)</option>
            ${D.GAMES.map(g => `<option value="${g.id}"${rankMode.mode === g.id ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="rank-tabs">
        ${D.GAMES.map(g => `<button class="chip ${rankMode.mode === g.id ? 'active' : ''}" data-rank-mode="${g.id}">${esc(g.title)}</button>`).join('')}
      </div>
      <div id="rank-results"><div class="panel muted">Cargando clasificación…</div></div>`;
    return {
      html,
      init() {
        const root = document.getElementById('rank-results');
        const pos = document.getElementById('rank-pos');
        const sel = document.getElementById('rank-game-select');
        const modeLbl = document.getElementById('rank-mode-label');
        let request = 0;
        function syncModeUI() {
          if (sel) sel.value = rankMode.mode;
          PV.$$('[data-rank-mode]').forEach(x => x.classList.toggle('active', x.dataset.rankMode === rankMode.mode));
          if (modeLbl) {
            const g = PV.gameById(rankMode.mode);
            modeLbl.textContent = rankMode.mode === 'online' ? 'Salas Online (victorias reales)' : (g ? g.title : 'Global por XP');
          }
        }
        async function refresh() {
          const current = ++request;
          syncModeUI();
          root.innerHTML = '<div class="panel muted">Cargando clasificación…</div>';
          try {
            const out = await PV.progression.ranking(rankMode.mode);
            if (current !== request || !root.isConnected) return;
            list = (out.entries || []).map(e => ({
              id: e.id,
              name: e.username,
              avatar: e.avatar,
              level: Number(e.level) || 1,
              score: Number(e.score) || 0,
              wins_count: Number(e.wins_count) || 0,
              plays_count: Number(e.plays_count) || 0,
              equipped: e.equipped || {},
              you: !!(PV.net && PV.net.user && e.id === PV.net.user.id)
            }));
            const index = list.findIndex(e => e.you);
            pos.textContent = index < 0 ? '—' : '#' + (index + 1);
            root.innerHTML = list.length ? rankHTML(list, rankMode.mode) : PV.emptyState('trophy', 'Sin resultados aún', 'Juega una partida para aparecer en la clasificación de este modo.', '');
          } catch (err) {
            if (current === request && root.isConnected) root.innerHTML = '<div class="panel muted">No se pudo cargar la clasificación.</div>';
          }
        }
        refresh();
        if (sel) {
          sel.addEventListener('change', () => {
            rankMode.mode = sel.value;
            refresh();
            PV.sfx('click');
          });
        }
        document.querySelectorAll('.rank-controls-bar [data-rank-mode], .rank-tabs [data-rank-mode]').forEach(btn => {
          btn.addEventListener('click', () => {
            rankMode.mode = btn.dataset.rankMode;
            refresh();
            PV.sfx('click');
          });
        });
      }
    };
  };

  /* ---------------- favorites ---------------- */
  V.favorites = function () {
    const list = state.favorites.map(PV.gameById).filter(Boolean);
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> Colección personal</div>
          <h1 class="page-title">Tus <em>favoritos</em></h1>
          <p class="page-sub">${list.length} ${list.length === 1 ? 'juego guardado' : 'juegos guardados'} en tu biblioteca.</p></div>
        <a class="btn btn-ghost btn-sm" href="#/browse">${icon('grid', 14)} Añadir más</a>
      </div>
      ${PV.profileTabs('favorites')}
      ${list.length ? PV.gameGrid(list) : PV.emptyState('heart', 'Biblioteca vacía', 'Pulsa el corazón de cualquier juego para guardarlo aquí.', '<a class="btn btn-primary btn-sm" href="#/browse">Explorar juegos</a>')}`;
    return { html };
  };

  /* ---------------- settings ---------------- */
  V.settings = function () {
    const s = state.settings;
    const sw = (key, on) => `<button class="switch ${on ? 'on' : ''}" data-setting="${key}" role="switch" aria-checked="${on}" aria-label="${key}"></button>`;
    const themes = [
      { id: 'neon', name: 'Astral', desc: 'Índigo, cian y violeta' },
      { id: 'synthwave', name: 'Sunset Club', desc: 'Ciruela, coral y ámbar' },
      { id: 'matrix', name: 'Bio Lab', desc: 'Verde abisal y menta' },
      { id: 'amber', name: 'Arcade Lounge', desc: 'Espresso cálido y oro' }
    ];
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> Sistema</div>
          <h1 class="page-title">Configuración</h1>
          <p class="page-sub">Ajusta ambiente, audio, rendimiento y perfil. Todo se guarda automáticamente.</p></div>
      </div>
      <div class="settings-grid">
        <div>
          <div class="set-panel">
            <div class="set-title">${icon('sound', 17)} Audio</div>
            <p class="set-desc">Efectos de sonido sintetizados en tiempo real.</p>
            <div class="set-row"><div class="set-row-label"><b>Efectos de sonido</b><span>Clics, disparos, monedas y victorias</span></div>${sw('sfx', s.sfx)}</div>
            <div class="set-row"><div class="set-row-label"><b>Música ambiental</b><span>Arpegio chiptune de fondo</span></div>${sw('music', s.music)}</div>
          </div>
          <div class="set-panel">
            <div class="set-title">${icon('palette', 17)} Ambiente visual</div>
            <p class="set-desc">Cada tema cambia fondo, superficies y acentos del salón.</p>
            <div class="theme-grid">
              ${themes.map(t => `<button class="theme-card ${s.theme === t.id ? 'active' : ''}" data-theme-choice="${t.id}">
                <span class="theme-swatches">${PV.themeSwatches(t.id)}</span><b>${t.name}</b><span>${t.desc}</span>
              </button>`).join('')}
            </div>
            <div class="divider"></div>
            <div class="set-row"><div class="set-row-label"><b>Animaciones</b><span>Transiciones y movimiento suave</span></div>${sw('animations', s.animations)}</div>
            <div class="set-row"><div class="set-row-label"><b>Líneas CRT retro</b><span>Filtro opcional de escaneo clásico</span></div>${sw('scanlines', s.scanlines)}</div>
            <div class="set-row"><div class="set-row-label"><b>Partículas ambientales</b><span>Destellos sutiles en el fondo</span></div>${sw('particles', s.particles)}</div>
            <div class="set-row"><div class="set-row-label"><b>Modo rendimiento</b><span>Desactiva blur, partículas y efectos en equipos modestos</span></div>${sw('performance', s.performance)}</div>
          </div>
        </div>
        <div>
          <div class="set-panel">
            <div class="set-title">${icon('user', 17)} Identidad</div>
            <p class="set-desc">Tu nombre y personaje en el salón.</p>
            <div class="field"><label for="set-name">Nombre de jugador</label>
              <input id="set-name" maxlength="16" value="${esc(state.name)}" autocomplete="off" spellcheck="false" aria-describedby="set-name-hint">
              <span class="set-row-label" id="set-name-hint"><span>3–16 caracteres: A–Z, 0–9, guion y guion bajo</span></span></div>
            <button class="btn btn-primary btn-sm" id="save-name">${icon('check', 13)} Guardar nombre</button>
            <div class="divider"></div>
            <div class="between" style="margin-bottom:10px">
              <div class="set-row-label"><b>Personaje rápido</b><span>Cambia tu arquetipo</span></div>
              <a class="link-more" href="#/customize">Abrir Taller ${icon('right', 13)}</a>
            </div>
            <div class="avatar-picker">
              ${['astro', 'robot', 'ninja', 'knight', 'fox', 'ghost', 'alienArt'].map(a => `<button class="avatar-opt ${state.avatar === a ? 'active' : ''}" data-avatar="${a}" aria-label="Avatar ${a}${a === 'ghost' && !state.gamesPlayed ? ' · requiere una partida' : ''}" ${a === 'ghost' && !state.gamesPlayed ? 'disabled' : ''}>${PV.avatar({ avatar: a, palette: state.cosmetics.palette, expression: state.cosmetics.expression, accessory: state.cosmetics.accessory, frame: 'default' })}</button>`).join('')}
            </div>
          </div>
          <div class="set-panel danger-zone">
            <div class="set-title">${icon('shield', 17)} Zona de peligro</div>
            <p class="set-desc">Restablece tu progreso local: nivel, récords, favoritos y logros.</p>
            <button class="btn btn-danger btn-sm" id="reset-progress">${icon('restart', 13)} Restablecer progreso</button>
          </div>
          <div class="set-panel">
            <div class="set-title">${icon('spark', 17)} Acerca de</div>
            <div class="about-box">
              <p><b>PIXELVERSE</b> v${PV.VERSION} — Dirección visual Arcade Astral.</p>
              <p style="margin-top:6px">${D.GAMES.length} juegos con portadas originales · ${D.ACHIEVEMENTS.length} logros · multijugador en tiempo real.</p>
            </div>
          </div>
        </div>
      </div>`;
    return {
      html,
      init() {
        document.querySelectorAll('[data-setting]').forEach(btn => {
          btn.addEventListener('click', () => {
            const k = btn.dataset.setting;
            state.settings[k] = !state.settings[k];
            btn.classList.toggle('on', state.settings[k]);
            btn.setAttribute('aria-checked', String(state.settings[k]));
            PV.save(); PV.applySettings(); PV.sfx('click');
            PV.toast({ title: 'Preferencia actualizada', msg: k.toUpperCase() + ': ' + (state.settings[k] ? 'ON' : 'OFF'), icon: 'gear', color: 'var(--a1)', duration: 1500 });
          });
        });
        document.querySelectorAll('[data-theme-choice]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.settings.theme = btn.dataset.themeChoice;
            PV.save(); PV.applySettings(); PV.sfx('click');
            PV.$$('[data-theme-choice]').forEach(x => x.classList.toggle('active', x === btn));
          });
        });
        document.querySelectorAll('[data-avatar]').forEach(btn => {
          btn.addEventListener('click', async () => {
            try { await PV.progression.update({ avatar: btn.dataset.avatar }); }
            catch (err) { PV.progression.report(err); return; }
            PV.save(); PV.refreshChrome(); PV.sfx('coin');
            PV.$$('[data-avatar]').forEach(x => x.classList.toggle('active', x === btn));
          });
        });
        document.getElementById('save-name').addEventListener('click', async () => {
          if (!PV.progression.authenticated) {
            if (PV.authUI) PV.authUI.openWelcome({ tab: 'quick' });
            return;
          }
          const input = document.getElementById('set-name');
          const v = input.value.trim().toUpperCase();
          if (!PV.validName(v)) {
            PV.sfx('bad'); input.focus();
            PV.toast({ title: 'Nombre no válido', msg: 'Usa de 3 a 16 caracteres: letras, números, _ o -', icon: 'shield', color: '#FF5C72', duration: 2400 });
            return;
          }
          try { await PV.progression.update({ name: v }); }
          catch (err) {
            PV.sfx('bad');
            const msg = err && err.code === 'username_taken'
              ? 'Ese nombre ya está en uso. Prueba con otro.'
              : ((err && err.message) || 'Inténtalo de nuevo.');
            PV.toast({ title: 'No se pudo guardar', msg, icon: 'close', color: '#FF5C72', duration: 2600 });
            return;
          }
          input.value = state.name;
          PV.save(); PV.sfx('coin');
          PV.toast({ title: 'Nombre actualizado', msg: v, icon: 'user', color: 'var(--a1)', duration: 1800 });
        });
        document.getElementById('set-name').addEventListener('keydown', e => {
          if (e.key === 'Enter') { e.preventDefault(); document.getElementById('save-name').click(); }
        });
        document.getElementById('reset-progress').addEventListener('click', () => {
          PV.confirm({
            title: '¿Restablecer progreso?',
            body: 'Se borrarán tu nivel, récords, favoritos y logros locales. Esta acción no se puede deshacer.',
            confirmLabel: 'Sí, borrar todo', danger: true,
            onConfirm() { PV.resetState(); location.reload(); }
          });
        });
      }
    };
  };
})();

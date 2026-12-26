/* PIXELVERSE — page views */
(function () {
  'use strict';
  const D = window.PV_DATA, PV = window.PV, icon = PV.icon, fmt = PV.fmt, esc = PV.esc;
  const V = PV.views = {};
  const state = PV.state;

  V.home = function () {
    const featured = D.GAMES.filter(g => g.featured);
    const day = Math.floor(Date.now() / 86400000);
    const hero = featured[day % featured.length];
    const others = D.GAMES.filter(g => g.id !== hero.id && g.featured).slice(0, 3);
    const newest = [...D.GAMES].sort((a, b) => b.released.localeCompare(a.released)).slice(0, 4);
    const popular = [...D.GAMES].sort((a, b) => b.plays - a.plays).slice(0, 5);
    const last = PV.gameById(state.lastPlayed) || D.GAMES[0];
    const daily = D.GAMES[day % D.GAMES.length];
    const li = PV.levelInfo();
    const unlocked = Object.keys(state.achievements).length;
    const recentAch = D.ACHIEVEMENTS.filter(a => state.achievements[a.id]).sort((a, b) => state.achievements[b.id] - state.achievements[a.id]).slice(0, 3);

    const html = `
      <section class="hero" style="--g1:${hero.color};--g2:${hero.color2}">
        <div class="hero-copy">
          <div class="eyebrow"><span class="dot"></span> DESTACADO DE HOY</div>
          <h1 class="hero-title">${hero.title}</h1>
          <p class="hero-tag">${hero.tagline}</p>
          <div class="hero-meta">
            ${hero.categories.map(PV.catTag).join('')}
            <span class="chip">${icon('star', 12)} ${hero.rating.toFixed(1)}</span>
            <span class="chip">${icon('users', 12)} ${fmt(hero.plays)}</span>
            ${PV.diffBadge(hero)}
          </div>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#/play/${hero.id}">${icon('play', 14)} JUGAR AHORA</a>
            <a class="btn btn-ghost" href="#/game/${hero.id}">VER DETALLES</a>
            <button class="icon-btn" data-action="fav" data-id="${hero.id}" aria-label="Favorito" title="Favorito">${icon('heart', 17)}</button>
          </div>
          <div class="hero-stats">
            <div class="hero-stat"><b>${fmt(state.best[hero.id] || 0)}</b><span>Tu récord</span></div>
            <div class="hero-stat"><b>${hero.difficulty}</b><span>Dificultad</span></div>
            <div class="hero-stat"><b>${fmt(state.playCounts[hero.id] || 0)}</b><span>Tus partidas</span></div>
          </div>
        </div>
        <div class="hero-art">
          <div class="hero-rings"></div>
          ${PV.cover(hero, 'cover-hero')}
          <span class="hero-corner tl"></span><span class="hero-corner tr"></span>
          <span class="hero-corner bl"></span><span class="hero-corner br"></span>
        </div>
      </section>

      <section class="section" style="margin-top:26px">
        <div class="quick-grid">
          ${PV.quickTile('#/play/' + last.id, 'play', 'Continuar', last.title, last.color)}
          ${PV.quickTile('#/play/' + daily.id, 'bolt', 'Desafío diario', daily.title, daily.color)}
          ${PV.quickTile('#/rooms', 'users', 'Salas', 'Crea o únete por código', '#22e6ff')}
          ${PV.quickTile('#/ranking', 'trophy', 'Ranking', 'Mejores puntuaciones', '#ffe93c')}
          ${PV.quickTile('#/achievements', 'medal', 'Logros', unlocked + ' de ' + D.ACHIEVEMENTS.length, '#9dff3c')}
          ${PV.quickTile('#/favorites', 'heart', 'Favoritos', state.favorites.length + ' guardados', '#ff2bd6')}
          ${PV.quickTile('#/settings', 'gear', 'Ajustes', 'Sonido y tema', '#8b93c8')}
        </div>
      </section>

      <section class="section">
        ${PV.sectionHead('JUEGOS DESTACADOS', 'Selección curada por el sistema', '#/browse', 'EXPLORAR TODO')}
        ${PV.gameGrid(others, 'cols-3')}
      </section>

      <section class="section home-split">
        <div>
          ${PV.sectionHead('POPULARES AHORA', 'Lo que más se está jugando en la red')}
          <div class="pop-list">
            ${popular.map((g, i) => `<a class="pop-row" href="#/game/${g.id}" style="--g1:${g.color};--g2:${g.color2}">
              <span class="pop-rank">${String(i + 1).padStart(2, '0')}</span>
              <span class="pop-thumb">${PV.cover(g)}</span>
              <span class="pop-info"><b>${g.title}</b><span>${g.categories.map(c => (PV.catById(c) || {}).name).join(' · ')}</span></span>
              <span class="pop-play"><span class="pct">${g.rating.toFixed(1)}</span>${icon('right', 15)}</span>
            </a>`).join('')}
          </div>
        </div>
        <aside class="panel progress-panel">
          <div class="panel-title">${icon('user', 16)} TU PROGRESO</div>
          <div class="mini-profile">
            <span class="mini-avatar">${PV.sprite(state.avatar)}</span>
            <div class="mini-id"><b>${esc(state.name)}</b><span>NIVEL ${li.level} · ${li.title}</span></div>
            <a class="icon-btn" href="#/profile" aria-label="Ver perfil">${icon('right', 16)}</a>
          </div>
          ${PV.xpBar('mt')}
          <div class="mini-stats">
            <div><b>${fmt(PV.totalScore())}</b><span>PUNTOS</span></div>
            <div><b>${unlocked}/${D.ACHIEVEMENTS.length}</b><span>LOGROS</span></div>
            <div><b>${state.favorites.length}</b><span>FAVORITOS</span></div>
          </div>
          <div class="mini-ach">
            ${recentAch.map(a => `<div class="mini-ach-row" style="--c:${a.color}">${icon(a.icon, 15)}<span>${a.title}</span></div>`).join('')}
          </div>
          <a class="btn btn-ghost btn-sm btn-block" href="#/achievements">VER LOGROS</a>
        </aside>
      </section>

      <section class="section">
        ${PV.sectionHead('NUEVOS LANZAMIENTOS', 'Recién llegados a la plataforma', '#/browse', 'VER CATÁLOGO')}
        ${PV.gameGrid(newest)}
      </section>

      <section class="section">
        ${PV.sectionHead('EXPLORA POR CATEGORÍA', 'Encuentra tu próximo vicio', '#/categories', 'TODAS LAS CATEGORÍAS')}
        <div class="cat-grid">
          ${D.CATEGORIES.slice(0, 6).map(c => `<a class="cat-card" href="#/browse" data-cat="${c.id}" style="--c:${c.color}">
            <span class="cat-icon">${icon(c.icon, 22)}</span>
            <span class="cat-name">${c.name}</span>
            <span class="cat-desc">${c.desc}</span>
            <span class="cat-foot"><span>${PV.gamesByCat(c.id).length} juegos</span><b>EXPLORAR ▸</b></span>
          </a>`).join('')}
        </div>
      </section>`;
    return { html };
  };

  /* ---------------- browse ---------------- */
  const browse = PV.browseState = { cat: 'all', q: '', diff: 'all', sort: 'pop' };

  function filteredGames() {
    const q = browse.q.toLowerCase().trim();
    let list = D.GAMES.filter(g => {
      if (browse.cat !== 'all' && !g.categories.includes(browse.cat)) return false;
      if (browse.diff !== 'all' && g.diff !== +browse.diff) return false;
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
      ${list.length ? PV.gameGrid(list) : PV.emptyState('search', 'SIN RESULTADOS', 'Prueba con otra búsqueda o quita los filtros activos.', '<button class="btn btn-ghost btn-sm" data-action="clear-filters">LIMPIAR FILTROS</button>')}`;
  }

  V.browse = function () {
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> CATÁLOGO</div>
          <h1 class="page-title">EXPLORAR <em>JUEGOS</em></h1>
          <p class="page-sub">${D.GAMES.length} minijuegos, ${D.GAMES.length} formas de perder la noción del tiempo. Filtra, busca y lánzate.</p></div>
        <a class="btn btn-ghost btn-sm" href="#/categories">${icon('grid', 13)} CATEGORÍAS</a>
      </div>
      <div class="browse-toolbar">
        <div class="browse-top">
          <label class="browse-search">${icon('search', 16)}
            <input id="browse-q" type="search" placeholder="Buscar juego, categoría o etiqueta..." value="${esc(browse.q)}" autocomplete="off">
          </label>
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
          ${D.CATEGORIES.map(c => `<button class="chip ${browse.cat === c.id ? 'active' : ''}" data-cat-filter="${c.id}">${icon(c.icon, 12)}${c.name}</button>`).join('')}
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
          if (cf) {
            applyCat(cf.dataset.catFilter); PV.sfx('click');
          }
          if (df) {
            browse.diff = df.dataset.diffFilter;
            PV.$$('[data-diff-filter]').forEach(b => b.classList.toggle('active', b === df));
            refresh(); PV.sfx('click');
          }
        });
        root.addEventListener('click', e => {
          if (e.target.closest('[data-action="clear-filters"]')) {
            cancelPending();
            browse.cat = 'all'; browse.q = ''; browse.diff = 'all';
            input.value = '';
            PV.$$('[data-cat-filter]').forEach(b => b.classList.toggle('active', b.dataset.catFilter === 'all'));
            PV.$$('[data-diff-filter]').forEach(b => b.classList.toggle('active', b.dataset.diffFilter === 'all'));
            refresh();
          }
        });
      }
    };
  };

  /* ---------------- categories ---------------- */
  V.categories = function () {
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> GÉNEROS</div>
          <h1 class="page-title">TODAS LAS <em>CATEGORÍAS</em></h1>
          <p class="page-sub">Cada género es un portal distinto dentro de PIXELVERSE. Elige tu frecuencia.</p></div>
      </div>
      <div class="cat-page-grid">
        ${D.CATEGORIES.map(c => {
          const list = PV.gamesByCat(c.id);
          return `<a class="cat-feature" href="#/browse" data-cat="${c.id}" style="--c:${c.color}">
            <span class="cat-icon">${icon(c.icon, 25)}</span>
            <h3>${c.name}</h3>
            <p>${c.desc}</p>
            <span class="cat-foot"><span>${list.length} ${list.length === 1 ? 'juego' : 'juegos'}</span><b>ENTRAR ▸</b></span>
          </a>`;
        }).join('')}
      </div>`;
    return { html };
  };

  /* ---------------- game detail ---------------- */
  V.game = function (id) {
    const g = PV.gameById(id);
    if (!g) return { html: PV.emptyState('search', 'JUEGO NO ENCONTRADO', 'Ese título no existe en este universo.', '<a class="btn btn-ghost btn-sm" href="#/browse">VOLVER AL CATÁLOGO</a>') };
    PV.markVisit(g.id);
    const best = state.best[g.id] || 0;
    const plays = state.playCounts[g.id] || 0;
    const fav = state.favorites.includes(g.id);
    const online = !!PV.hasOnlineMode(g.id);
    const solo = g.solo !== false;
    const related = D.GAMES.filter(x => x.id !== g.id && x.categories.some(c => g.categories.includes(c))).slice(0, 3);
    if (related.length < 3) D.GAMES.forEach(x => { if (related.length < 3 && x.id !== g.id && !related.includes(x)) related.push(x); });
    const html = `
      <div class="breadcrumb"><a href="#/home">Inicio</a><span class="sep">/</span><a href="#/browse">Juegos</a><span class="sep">/</span><span>${g.title}</span></div>
      <section class="detail-hero" style="--g1:${g.color};--g2:${g.color2}">
        <div class="detail-art">
          ${PV.cover(g)}
          <span class="badge">${g.badge}</span>
        </div>
        <div class="detail-info">
          <div class="eyebrow"><span class="dot"></span> MINIJUEGO · ${g.difficulty.toUpperCase()}</div>
          <h1 class="detail-title">${g.title}</h1>
          <p class="detail-tag">${g.tagline}</p>
          <div class="detail-cats">${g.categories.map(PV.catTag).join('')}</div>
          <div class="detail-meta">
            <span>${icon('star', 15)} <b>${g.rating.toFixed(1)}</b> valoración</span>
            <span>${icon('users', 15)} <b>${fmt(g.plays)}</b> partidas</span>
            ${PV.diffBadge(g)}
          </div>
          <div class="detail-actions">
            ${solo ? `<a class="btn ${online ? 'btn-ghost' : 'btn-primary'} btn-play" href="#/play/${g.id}">${icon('play', 16)} ${online ? 'JUGAR EN SOLITARIO' : 'JUGAR AHORA'}</a>` : ''}
            ${online ? `<a class="btn ${solo ? 'btn-ghost' : 'btn-primary btn-play'}" href="#/rooms" data-online-game="${g.id}">${icon('users', 15)} JUGAR ONLINE</a>` : ''}
            <button class="btn btn-ghost" data-action="fav" data-id="${g.id}" aria-pressed="${fav}">${icon('heart', 15)} ${fav ? 'EN FAVORITOS' : 'FAVORITO'}</button>
          </div>
          <div class="detail-stats">
            <div class="dstat"><span>Tu récord</span><b>${fmt(best)}</b></div>
            <div class="dstat"><span>Tus partidas</span><b>${plays}</b></div>
            <div class="dstat"><span>Recompensa</span><b>+XP</b></div>
          </div>
        </div>
      </section>
      <div class="detail-body" style="--g1:${g.color};--g2:${g.color2}">
        <div class="detail-main">
          <div class="panel">
            <div class="panel-title">${icon('spark', 16)} DESCRIPCIÓN</div>
            <p class="prose">${g.desc}</p>
            <div class="tip">${icon('bolt', 16)}<span><b>CONSEJO PRO:</b> ${g.tip}</span></div>
          </div>
          ${Array.isArray(g.rules) && g.rules.length ? `<div class="panel">
            <div class="panel-title">${icon('shield', 16)} CÓMO SE JUEGA</div>
            <ol class="rules-list">${g.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
          </div>` : ''}
          <div class="panel">
            <div class="panel-title">${icon('gamepad', 16)} MODOS DE JUEGO</div>
            <div class="mode-grid">
              <div class="mode-card ${solo ? 'on' : 'off'}">
                <div class="mode-ico">${icon('user', 18)}</div>
                <b>UN JUGADOR</b>
                <span>${solo ? 'Modo solitario offline con récords personales y logros.' : 'Este minijuego no tiene modo solitario: se juega en sala online.'}</span>
                <em>${solo ? 'DISPONIBLE' : 'NO DISPONIBLE'}</em>
              </div>
              <div class="mode-card ${online ? 'on' : 'off'}">
                <div class="mode-ico">${icon('users', 18)}</div>
                <b>ONLINE</b>
                <span>${online
                  ? `Salas reales de ${g.minPlayers === g.maxPlayers ? g.minPlayers : g.minPlayers + '–' + g.maxPlayers} jugadores con reglas, tiempos y resultados validados por el servidor.`
                  : 'Todavía no disponible para este minijuego: su modo online llegará en próximas actualizaciones.'}</span>
                <em>${online ? 'DISPONIBLE' : 'PRÓXIMAMENTE'}</em>
              </div>
            </div>
          </div>
        </div>
        <aside class="panel">
          <div class="panel-title">${icon('gamepad', 16)} CONTROLES</div>
          <ul class="control-list">${g.controls.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
          <div class="divider"></div>
          <div class="panel-title">${icon('trophy', 16)} TU HISTORIAL</div>
          <div class="row" style="justify-content:space-between"><span class="muted" style="font-size:13px">Mejor puntuación</span><b class="pixel" style="color:var(--g1);font-size:12px">${fmt(best)}</b></div>
          <div class="row" style="justify-content:space-between;margin-top:8px"><span class="muted" style="font-size:13px">Partidas jugadas</span><b class="pixel" style="font-size:12px">${plays}</b></div>
        </aside>
      </div>
      <section class="section">
        ${PV.sectionHead('TAMBIÉN TE PUEDE GUSTAR', 'Sigue explorando el universo', '#/browse', 'VER TODO')}
        <div class="related-grid">${related.map(PV.gameCard).join('')}</div>
      </section>`;
    return { html };
  };

  /* ---------------- profile ---------------- */
  V.profile = function () {
    const li = PV.levelInfo();
    const unlocked = D.ACHIEVEMENTS.filter(a => state.achievements[a.id]);
    const records = [...D.GAMES].sort((a, b) => (state.best[b.id] || 0) - (state.best[a.id] || 0));
    const maxPlays = Math.max(1, ...Object.values(state.playCounts));
    const recent = unlocked.sort((a, b) => state.achievements[b.id] - state.achievements[a.id]).slice(0, 4);
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> JUGADOR</div>
          <h1 class="page-title">TU <em>PERFIL</em></h1>
          <p class="page-sub">Estadísticas, récords y logros de ${esc(state.name)}.</p></div>
        <div class="row">
          <a class="btn btn-ghost btn-sm" href="#/settings">${icon('gear', 13)} EDITAR PERFIL</a>
          <a class="btn btn-primary btn-sm" href="#/achievements">${icon('medal', 13)} LOGROS</a>
        </div>
      </div>
      <section class="profile-hero">
        <div class="avatar-frame">${PV.sprite(state.avatar)}<span class="avatar-lvl">NIVEL ${li.level}</span></div>
        <div class="profile-id">
          <div class="eyebrow"><span class="dot"></span> ${li.title}</div>
          <h2 class="profile-name">${esc(state.name)}</h2>
          <div class="profile-rank">${icon('shield', 15)} Rango ${li.title} · ${state.gamesPlayed} partidas</div>
          ${PV.xpBar('profile-xp')}
          <div class="profile-actions">
            <a class="btn btn-primary btn-sm" href="#/play/${state.lastPlayed || D.GAMES[0].id}">${icon('play', 12)} CONTINUAR</a>
            <a class="btn btn-ghost btn-sm" href="#/favorites">${icon('heart', 12)} FAVORITOS</a>
            <a class="btn btn-ghost btn-sm" href="#/ranking">${icon('trophy', 12)} RANKING</a>
          </div>
        </div>
      </section>
      <div class="stats-grid">
        ${PV.statCard('play', fmt(state.gamesPlayed), 'Partidas', '#22e6ff')}
        ${PV.statCard('star', fmt(PV.totalScore()), 'Puntos totales', '#ffe93c')}
        ${PV.statCard('medal', unlocked.length + '/' + D.ACHIEVEMENTS.length, 'Logros', '#9dff3c')}
        ${PV.statCard('heart', state.favorites.length, 'Favoritos', '#ff2bd6')}
        ${PV.statCard('bolt', 'x' + (state.comboBest || 0), 'Mejor combo', '#ff7a2f')}
        ${PV.statCard('trophy', fmt(Math.max(...Object.values(state.best))), 'Récord máximo', '#9d4dff')}
      </div>
      <div class="profile-cols">
        <div class="panel">
          <div class="panel-title">${icon('trophy', 16)} TUS RÉCORDS</div>
          ${records.map(g => `<div class="record-row" style="--g1:${g.color};--g2:${g.color2}">
            <span class="record-thumb">${PV.cover(g)}</span>
            <span class="record-name"><b>${g.title}</b><span>${state.playCounts[g.id] || 0} partidas · ${g.difficulty}</span></span>
            <span class="record-score"><b>${fmt(state.best[g.id] || 0)}</b><span>Récord</span></span>
            <a class="icon-btn" href="#/play/${g.id}" aria-label="Jugar ${g.title}">${icon('play', 14)}</a>
          </div>`).join('')}
        </div>
        <div>
          <div class="panel">
            <div class="panel-title">${icon('grid', 16)} ACTIVIDAD POR JUEGO</div>
            <div class="bars">
              ${records.slice(0, 6).map(g => `<div class="bar-row" style="--g1:${g.color};--g2:${g.color2}">
                <span>${g.title}</span><span class="bar-track"><span class="bar-fill" style="width:${Math.round((state.playCounts[g.id] || 0) / maxPlays * 100)}%"></span></span><b>${state.playCounts[g.id] || 0}</b>
              </div>`).join('')}
            </div>
          </div>
          <div class="panel" style="margin-top:18px">
            <div class="panel-title">${icon('medal', 16)} LOGROS RECIENTES</div>
            ${recent.length ? recent.map(a => `<div class="mini-ach-row" style="--c:${a.color};padding:8px 0;border-bottom:1px solid var(--line)">
              ${icon(a.icon, 16)}<span style="flex:1">${a.title}</span><span style="font-size:10px;color:var(--dim)">${PV.fmtDate(state.achievements[a.id])}</span>
            </div>`).join('') : '<p class="muted" style="font-size:13px">Aún no has desbloqueado logros.</p>'}
            <a class="btn btn-ghost btn-sm btn-block" style="margin-top:14px" href="#/achievements">VER COLECCIÓN</a>
          </div>
        </div>
      </div>`;
    return { html };
  };

  /* ---------------- achievements ---------------- */
  const achFilter = PV.achFilter = { mode: 'all' };
  function achGridHTML() {
    const list = D.ACHIEVEMENTS.filter(a => achFilter.mode === 'all' || (achFilter.mode === 'unlocked' ? state.achievements[a.id] : !state.achievements[a.id]));
    return list.length ? `<div class="ach-grid">${list.map(a => {
      const on = !!state.achievements[a.id];
      return `<article class="ach-card ${on ? 'unlocked' : 'locked'}" style="--c:${a.color}">
        <div class="ach-medal">${icon(on ? a.icon : 'lock', 26)}</div>
        <div class="ach-info"><b>${a.title}</b><p>${a.desc}</p>
          <span class="ach-xp">${icon('bolt', 11)} +${a.xp} XP</span></div>
        <span class="ach-state">${on ? '✓ ' + PV.fmtDate(state.achievements[a.id]) : 'BLOQUEADO'}</span>
      </article>`;
    }).join('')}</div>` : PV.emptyState('medal', 'NADA POR AQUÍ', 'No hay logros en este filtro.', '');
  }
  V.achievements = function () {
    const unlocked = Object.keys(state.achievements).length;
    const pct = Math.round(unlocked / D.ACHIEVEMENTS.length * 100);
    const circ = 2 * Math.PI * 30;
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> COLECCIÓN</div>
          <h1 class="page-title">TUS <em>LOGROS</em></h1>
          <p class="page-sub">Desafíos, medallas y recompensas. Cada partida cuenta.</p></div>
      </div>
      <div class="ach-progress">
        <div class="ach-ring">
          <svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="30" fill="none" stroke="rgba(120,140,255,.14)" stroke-width="6"/>
          <circle cx="36" cy="36" r="30" fill="none" stroke="var(--a1)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct / 100)}" style="filter:drop-shadow(0 0 6px var(--a1))"/></svg>
          <span class="val">${pct}%</span>
        </div>
        <div class="ach-progress-text"><b>${unlocked} DE ${D.ACHIEVEMENTS.length} DESBLOQUEADOS</b>
          <p>Los logros otorgan XP permanente. Completa desafíos para subir de nivel.</p></div>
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

  /* ---------------- ranking ---------------- */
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
    const avatars = ['robot', 'ninja', 'knight', 'alienArt'];
    const entries = D.NAMES.map((name, idx) => {
      const per = {};
      D.GAMES.forEach(g => {
        const r = mulberry32(hashStr(name + '|' + g.id));
        per[g.id] = Math.round(700 + r() * 3900 + (12 - (idx % 13)) * 55);
      });
      const total = Object.values(per).reduce((a, b) => a + b, 0);
      return { name, per, total, level: 3 + Math.floor(mulberry32(hashStr(name))() * 13), avatar: avatars[idx % avatars.length] };
    });
    const you = {
      name: state.name, per: { ...state.best }, total: PV.totalScore(), level: PV.levelInfo().level,
      avatar: state.avatar, you: true
    };
    entries.push(you);
    const list = entries.map(e => ({
      name: e.name, level: e.level, avatar: e.avatar, you: !!e.you,
      score: mode === 'global' ? e.total : (e.per[mode] || 0)
    }));
    list.sort((a, b) => b.score - a.score || (a.you ? -1 : 1));
    return list;
  }
  const rankMode = PV.rankMode = { mode: 'global' };
  function rankHTML(list) {
    const youIndex = list.findIndex(e => e.you);
    const youRank = youIndex + 1;
    const podium = list.slice(0, 3);
    const rows = list.slice(0, 12).map((e, i) => ({ e, rank: i + 1 }));
    if (youIndex >= 0 && youRank > 12) rows.push({ e: list[youIndex], rank: youRank });
    const medalColor = i => i === 0 ? '#ffe93c' : i === 1 ? '#d6e0ff' : '#ff9a4d';
    return `<div class="podium">
        ${podium.map((e, i) => `<div class="podium-card p${i + 1} ${e.you ? 'you' : ''}" style="--p:${medalColor(i)}">
          <span class="podium-rank">${i + 1}º</span>
          <span class="podium-ava">${PV.sprite(e.avatar)}</span>
          <span class="podium-name">${esc(e.name)}${e.you ? ' (TÚ)' : ''}</span>
          <span class="podium-score">${fmt(e.score)}</span>
        </div>`).join('')}
      </div>
      <div class="rank-table">
        <div class="rank-head"><span>POS</span><span>JUGADOR</span><span style="text-align:right">PUNTOS</span><span style="text-align:right">NIVEL</span></div>
        ${rows.map(({ e, rank }) => `<div class="rank-row ${e.you ? 'you' : ''}">
            <span class="rank-pos">${String(rank).padStart(2, '0')}</span>
            <span class="rank-player"><span class="rank-ava">${PV.sprite(e.avatar)}</span><b>${esc(e.name)}</b>${e.you ? '<span class="rank-you-tag">TÚ</span>' : ''}</span>
            <span class="rank-score">${fmt(e.score)}</span>
            <span class="rank-lvl">NIVEL <b>${e.level}</b></span>
          </div>`).join('')}
      </div>`;
  }
  V.ranking = function () {
    /* One leaderboard computation per render (previously recalculated twice on load). */
    let list = buildLeaderboard(rankMode.mode);
    let youRank = list.findIndex(e => e.you) + 1;
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> CLASIFICACIÓN LOCAL</div>
          <h1 class="page-title">RANKING <em>LOCAL</em></h1>
          <p class="page-sub">Clasificación de práctica <b>simulada</b> con bots locales (el ranking global real llegará con el backend). Tu posición: <b class="pixel" style="color:var(--a1);font-size:11px" id="rank-pos">#${youRank}</b>.</p></div>
        <a class="btn btn-ghost btn-sm" href="#/profile">${icon('user', 13)} MI PERFIL</a>
      </div>
      <div class="rank-tabs filter-chips">
        <button class="chip ${rankMode.mode === 'global' ? 'active' : ''}" data-rank-mode="global">${icon('trophy', 12)} Global</button>
        ${D.GAMES.map(g => `<button class="chip ${rankMode.mode === g.id ? 'active' : ''}" data-rank-mode="${g.id}">${g.title}</button>`).join('')}
      </div>
      <div id="rank-results">${rankHTML(list)}</div>`;
    return {
      html,
      init() {
        const root = document.getElementById('rank-results');
        const pos = document.getElementById('rank-pos');
        document.querySelector('.rank-tabs').addEventListener('click', e => {
          const b = e.target.closest('[data-rank-mode]');
          if (!b) return;
          rankMode.mode = b.dataset.rankMode;
          PV.$$('[data-rank-mode]').forEach(x => x.classList.toggle('active', x === b));
          list = buildLeaderboard(rankMode.mode);
          youRank = list.findIndex(entry => entry.you) + 1;
          root.innerHTML = rankHTML(list);
          if (pos) pos.textContent = '#' + youRank;
          PV.sfx('click');
        });
      }
    };
  };

  /* ---------------- favorites ---------------- */
  V.favorites = function () {
    const list = state.favorites.map(PV.gameById).filter(Boolean);
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> COLECCIÓN PERSONAL</div>
          <h1 class="page-title">TUS <em>FAVORITOS</em></h1>
          <p class="page-sub">${list.length} ${list.length === 1 ? 'juego guardado' : 'juegos guardados'} en tu biblioteca.</p></div>
        <a class="btn btn-ghost btn-sm" href="#/browse">${icon('grid', 13)} AÑADIR MÁS</a>
      </div>
      ${list.length ? PV.gameGrid(list) : PV.emptyState('heart', 'BIBLIOTECA VACÍA', 'Pulsa el corazón de cualquier juego para guardarlo aquí.', '<a class="btn btn-primary btn-sm" href="#/browse">EXPLORAR JUEGOS</a>')}`;
    return { html };
  };

  /* ---------------- settings ---------------- */
  V.settings = function () {
    const s = state.settings;
    const sw = (key, on) => `<button class="switch ${on ? 'on' : ''}" data-setting="${key}" role="switch" aria-checked="${on}" aria-label="${key}"></button>`;
    const themes = [
      { id: 'neon', name: 'Neón', desc: 'Cian y magenta' },
      { id: 'synthwave', name: 'Synthwave', desc: 'Naranja y violeta' },
      { id: 'matrix', name: 'Matrix', desc: 'Verde digital' },
      { id: 'amber', name: 'Ámbar', desc: 'Cálido retro' }
    ];
    const html = `
      <div class="page-head">
        <div><div class="eyebrow"><span class="dot"></span> SISTEMA</div>
          <h1 class="page-title">CONFIGURACIÓN</h1>
          <p class="page-sub">Ajusta tu experiencia en PIXELVERSE. Los cambios se guardan automáticamente.</p></div>
      </div>
      <div class="settings-grid">
        <div>
          <div class="set-panel">
            <div class="set-title">${icon('sound', 16)} AUDIO</div>
            <p class="set-desc">Efectos de sonido sintetizados en tiempo real.</p>
            <div class="set-row"><div class="set-row-label"><b>Efectos de sonido</b><span>Clics, disparos, monedas y victorias</span></div>${sw('sfx', s.sfx)}</div>
            <div class="set-row"><div class="set-row-label"><b>Música ambiental</b><span>Arpegio chiptune de fondo</span></div>${sw('music', s.music)}</div>
          </div>
          <div class="set-panel">
            <div class="set-title">${icon('palette', 16)} APARIENCIA</div>
            <p class="set-desc">Elige el esquema de color de la plataforma.</p>
            <div class="theme-grid">
              ${themes.map(t => `<button class="theme-card ${s.theme === t.id ? 'active' : ''}" data-theme-choice="${t.id}">
                <span class="theme-swatches">${PV.themeSwatches(t.id)}</span><b>${t.name}</b><span>${t.desc}</span>
              </button>`).join('')}
            </div>
            <div class="divider"></div>
            <div class="set-row"><div class="set-row-label"><b>Animaciones</b><span>Transiciones, brillos y movimiento</span></div>${sw('animations', s.animations)}</div>
            <div class="set-row"><div class="set-row-label"><b>Líneas de escaneo</b><span>Efecto CRT retro</span></div>${sw('scanlines', s.scanlines)}</div>
            <div class="set-row"><div class="set-row-label"><b>Partículas</b><span>Píxeles flotando en el fondo</span></div>${sw('particles', s.particles)}</div>
            <div class="set-row"><div class="set-row-label"><b>Modo rendimiento</b><span>Desactiva partículas y efectos pesados en equipos lentos</span></div>${sw('performance', s.performance)}</div>
          </div>
        </div>
        <div>
          <div class="set-panel">
            <div class="set-title">${icon('user', 16)} PERFIL DE JUGADOR</div>
            <p class="set-desc">Tu identidad en la red.</p>
            <div class="field"><label for="set-name">Nombre de jugador</label>
              <input id="set-name" maxlength="16" value="${esc(state.name)}" autocomplete="off" spellcheck="false" aria-describedby="set-name-hint">
              <span class="set-row-label" id="set-name-hint"><span>3–16 caracteres: A–Z, 0–9, guion y guion bajo</span></span></div>
            <button class="btn btn-ghost btn-sm" id="save-name">${icon('check', 12)} GUARDAR NOMBRE</button>
            <div class="divider"></div>
            <div class="set-row-label" style="margin-bottom:10px"><b>Avatar</b><span>Elige tu identidad pixel art</span></div>
            <div class="avatar-picker">
              ${['robot', 'ninja', 'knight', 'alienArt'].map(a => `<button class="avatar-opt ${state.avatar === a ? 'active' : ''}" data-avatar="${a}" aria-label="Avatar ${a}">${PV.sprite(a)}</button>`).join('')}
            </div>
          </div>
          <div class="set-panel danger-zone">
            <div class="set-title">${icon('shield', 16)} ZONA DE PELIGRO</div>
            <p class="set-desc">Restablece todo tu progreso: nivel, récords, favoritos y logros.</p>
            <button class="btn btn-danger btn-sm" id="reset-progress">${icon('restart', 12)} RESTABLECER PROGRESO</button>
          </div>
          <div class="set-panel">
            <div class="set-title">${icon('spark', 16)} ACERCA DE</div>
            <div class="about-box">
              <p><b>PIXELVERSE</b> v${PV.VERSION} — Plataforma de minijuegos pixel art.</p>
              <p style="margin-top:8px">${D.GAMES.length} minijuegos · ${D.ACHIEVEMENTS.length} logros · ranking local simulado · progreso local.</p>
              <p style="margin-top:8px">Hecho con HTML, CSS y JavaScript puro. Sin dependencias externas de juego.</p>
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
            /* applySettings() already starts/stops ambient music when needed. */
            PV.toast({ title: 'PREFERENCIA ACTUALIZADA', msg: k.toUpperCase() + ': ' + (state.settings[k] ? 'ON' : 'OFF'), icon: 'gear', color: 'var(--a1)', duration: 1600 });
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
          btn.addEventListener('click', () => {
            state.avatar = btn.dataset.avatar;
            PV.save(); PV.refreshChrome(); PV.sfx('coin');
            PV.$$('[data-avatar]').forEach(x => x.classList.toggle('active', x === btn));
          });
        });
        document.getElementById('save-name').addEventListener('click', () => {
          const input = document.getElementById('set-name');
          const v = input.value.trim().toUpperCase();
          if (!PV.validName(v)) {
            PV.sfx('bad');
            input.focus();
            PV.toast({ title: 'NOMBRE NO VÁLIDO', msg: 'Usa de 3 a 16 caracteres: letras, números, _ o -', icon: 'shield', color: '#ff5c7a', duration: 2400 });
            return;
          }
          state.name = v; input.value = v;
          PV.save(); PV.sfx('coin');
          PV.toast({ title: 'NOMBRE ACTUALIZADO', msg: v, icon: 'user', color: 'var(--a1)', duration: 1800 });
        });
        document.getElementById('set-name').addEventListener('keydown', e => {
          if (e.key === 'Enter') { e.preventDefault(); document.getElementById('save-name').click(); }
        });
        document.getElementById('reset-progress').addEventListener('click', () => {
          PV.confirm({
            title: '¿RESTABLECER PROGRESO?',
            body: 'Se borrarán tu nivel, récords, favoritos y logros. Esta acción no se puede deshacer.',
            confirmLabel: 'SÍ, BORRAR TODO', danger: true,
            onConfirm() { PV.resetState(); location.reload(); }
          });
        });
      }
    };
  };

})();

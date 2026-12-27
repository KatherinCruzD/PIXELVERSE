/* PIXELVERSE — router & app bootstrap */
(function () {
  'use strict';
  const PV = window.PV;
  const app = document.getElementById('app');
  let enterToken = 0;

  const renderers = {
    home: () => PV.views.home(),
    browse: () => PV.views.browse(),
    categories: () => PV.views.categories(),
    game: id => PV.views.game(id),
    play: id => PV.renderPlay(id),
    profile: () => PV.views.profile(),
    customize: () => PV.views.customize(),
    inventory: () => PV.views.inventory(),
    events: () => PV.views.events(),
    achievements: () => PV.views.achievements(),
    ranking: () => PV.views.ranking(),
    favorites: () => PV.views.favorites(),
    settings: () => PV.views.settings(),
    rooms: () => PV.views.rooms(),
    room: code => PV.views.room(code)
  };

  const TITLES = {
    home: 'PIXELVERSE — Tu universo de minijuegos',
    browse: 'Explorar juegos — PIXELVERSE',
    categories: 'Categorías — PIXELVERSE',
    profile: 'Perfil — PIXELVERSE',
    customize: 'Taller de personaje — PIXELVERSE',
    inventory: 'Inventario — PIXELVERSE',
    events: 'Eventos — PIXELVERSE',
    achievements: 'Logros — PIXELVERSE',
    ranking: 'Ranking — PIXELVERSE',
    favorites: 'Favoritos — PIXELVERSE',
    settings: 'Configuración — PIXELVERSE',
    rooms: 'Salas multijugador — PIXELVERSE',
    room: 'Sala — PIXELVERSE'
  };

  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const parts = h.split('/');
    return { name: parts[0] || 'home', param: parts[1] ? decodeURIComponent(parts[1]) : null };
  }

  function route() {
    if (PV._cleanup) PV._cleanup();
    const { name, param } = parseHash();
    const key = renderers[name] ? name : 'home';
    const res = renderers[key](param);

    app.innerHTML = res.html;
    /* Restart the enter animation without forcing a synchronous reflow. */
    const token = ++enterToken;
    app.classList.remove('view-enter');
    requestAnimationFrame(() => { if (token === enterToken) app.classList.add('view-enter'); });

    PV.setActiveNav(key);

    const g = PV.gameById(param);
    if (key === 'game' && g) document.title = g.title + ' — PIXELVERSE';
    else if (key === 'play' && g) document.title = 'Jugando ' + g.title + ' — PIXELVERSE';
    else document.title = TITLES[key] || TITLES.home;

    window.scrollTo({ top: 0, behavior: 'auto' });
    if (res.init) res.init();
  }

  /* global delegated interactions */
  document.addEventListener('click', e => {
    const fav = e.target.closest('[data-action="fav"]');
    if (fav) {
      e.preventDefault();
      const id = fav.dataset.id;
      PV.toggleFav(id);
      const on = PV.state.favorites.includes(id);
      document.querySelectorAll(`[data-action="fav"][data-id="${id}"]`).forEach(btn => {
        btn.classList.toggle('is-fav', on);
        btn.setAttribute('aria-pressed', String(on));
        if (btn.classList.contains('btn')) btn.innerHTML = PV.icon('heart', 15) + ' ' + (on ? 'EN FAVORITOS' : 'FAVORITO');
      });
      return;
    }

    /* "JUGAR ONLINE" on a game detail page preselects that game in the room form. */
    const onlineLink = e.target.closest('[data-online-game]');
    if (onlineLink) {
      const id = onlineLink.dataset.onlineGame;
      const og = PV.gameById(id);
      if (og) {
        const pref = PV.views._roomsPrefs || (PV.views._roomsPrefs = { gameId: id, isPublic: false, maxPlayers: 4 });
        pref.gameId = id;
        const min = Math.max(2, Number(og.minPlayers) || 2);
        const max = Math.max(min, Math.min(12, Number(og.maxPlayers) || 8));
        pref.maxPlayers = Math.max(min, Math.min(max, Number(pref.maxPlayers) || 4));
        PV.sfx('click');
      }
    }

    const cat = e.target.closest('[data-cat]');
    if (cat) {
      const id = cat.dataset.cat;
      PV.browseState.cat = id;
      PV.sfx('click');
      if (location.hash === '#/browse') {
        e.preventDefault();
        /* In-place filter instead of a full route re-render. */
        if (PV.views._browseApplyCat) PV.views._browseApplyCat(id);
        else route();
      }
    }
  });

  /* subtle hover audio */
  const hovered = new WeakSet();
  document.addEventListener('pointerover', e => {
    const el = e.target.closest('.gamecard, .quick, .cat-card, .cat-feature, .pop-row, .ach-card.unlocked, .theme-card');
    if (!el || hovered.has(el)) return;
    hovered.add(el);
    PV.sfx('hover');
  });

  /* Opt-9: predictive prefetch of a game module when its play link is hovered/focused. */
  function prefetchPlayLink(target) {
    const a = target && target.closest ? target.closest('a[href^="#/play/"]') : null;
    if (!a || !PV.loadGame) return;
    const id = a.getAttribute('href').slice(7).split(/[/?#]/)[0];
    if (id) PV.loadGame(id).catch(() => {});
  }
  document.addEventListener('pointerover', e => prefetchPlayLink(e.target));
  document.addEventListener('focusin', e => prefetchPlayLink(e.target));

  function boot() {
    PV.initChrome();
    if (PV.supaAuth && PV.supaAuth.enabled && typeof PV.supaAuth.consumeAuthCallback === 'function') {
      PV.supaAuth.consumeAuthCallback().catch(() => {});
    }
    if (!location.hash) {
      try { history.replaceState(null, '', '#/home'); } catch (err) { location.hash = '#/home'; }
    }
    window.addEventListener('hashchange', route);
    window.addEventListener('pv:progression-ready', () => {
      const name = parseHash().name;
      if (['home', 'profile', 'customize', 'inventory', 'ranking', 'achievements'].includes(name)) route();
    });
    route();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* PIXELVERSE — router & app bootstrap */
(function () {
  'use strict';
  const PV = window.PV, D = PV.D;
  const app = document.getElementById('app');
  let currentRoute = 'home';

  const renderers = {
    home: () => PV.views.home(),
    browse: () => PV.views.browse(),
    categories: () => PV.views.categories(),
    game: id => PV.views.game(id),
    play: id => PV.renderPlay(id),
    profile: () => PV.views.profile(),
    achievements: () => PV.views.achievements(),
    ranking: () => PV.views.ranking(),
    favorites: () => PV.views.favorites(),
    settings: () => PV.views.settings()
  };

  const TITLES = {
    home: 'PIXELVERSE — Tu universo de minijuegos',
    browse: 'Explorar juegos — PIXELVERSE',
    categories: 'Categorías — PIXELVERSE',
    profile: 'Perfil — PIXELVERSE',
    achievements: 'Logros — PIXELVERSE',
    ranking: 'Ranking — PIXELVERSE',
    favorites: 'Favoritos — PIXELVERSE',
    settings: 'Configuración — PIXELVERSE'
  };

  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const parts = h.split('/');
    return { name: parts[0] || 'home', param: parts[1] || null };
  }

  function route() {
    if (PV._cleanup) PV._cleanup();
    const { name, param } = parseHash();
    const key = renderers[name] ? name : 'home';
    const res = renderers[key](param);

    app.innerHTML = res.html;
    app.classList.remove('view-enter');
    void app.offsetWidth;
    app.classList.add('view-enter');

    PV.setActiveNav(key);
    currentRoute = key;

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

    const cat = e.target.closest('[data-cat]');
    if (cat) {
      const id = cat.dataset.cat;
      PV.browseState.cat = id;
      PV.sfx('click');
      if (location.hash === '#/browse') {
        e.preventDefault();
        route();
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

  function boot() {
    PV.initChrome();
    if (!location.hash) {
      try { history.replaceState(null, '', '#/home'); } catch (err) { location.hash = '#/home'; }
    }
    window.addEventListener('hashchange', route);
    route();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

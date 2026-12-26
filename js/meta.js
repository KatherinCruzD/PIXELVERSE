/* PIXELVERSE — Meta Views: Character Studio (#/customize),
   Inventory Vault (#/inventory) & Events Board (#/events) */
(function () {
  'use strict';
  const PV = window.PV, D = PV.D, V = PV.views, ART = PV.ART, state = PV.state;
  const icon = PV.icon, esc = PV.esc;

  let cosmeticsCache = null;
  let eventsCache = null;

  async function loadCosmetics() {
    if (cosmeticsCache) return cosmeticsCache;
    try {
      const r = await fetch('assets/data/cosmetics.json');
      if (r.ok) cosmeticsCache = await r.json();
    } catch (e) {}
    return cosmeticsCache;
  }

  async function loadEvents() {
    if (eventsCache) return eventsCache;
    try {
      const r = await fetch('assets/data/events.json');
      if (r.ok) eventsCache = await r.json();
    } catch (e) {}
    return eventsCache;
  }

  function isUnlocked(item) {
    const u = item && item.unlock;
    if (!u || u.type === 'default') return true;
    const lvl = PV.levelInfo().level;
    const achCount = Object.keys(state.achievements || {}).length;
    if (u.type === 'level') return lvl >= (u.level || 1);
    if (u.type === 'games') return (state.gamesPlayed || 0) >= (u.count || 1);
    if (u.type === 'achievements') return achCount >= (u.count || 1);
    return true;
  }

  function unlockText(item) {
    const u = item && item.unlock;
    if (!u || u.type === 'default') return 'Disponible';
    if (u.type === 'level') return `Nivel ${u.level}`;
    if (u.type === 'games') return `${u.count} partida${u.count > 1 ? 's' : ''}`;
    if (u.type === 'achievements') return `${u.count} logro${u.count > 1 ? 's' : ''}`;
    return 'Bloqueado';
  }

  function ensureCosmeticsState() {
    state.cosmetics = state.cosmetics || {
      palette: 'astral', expression: 'happy', accessory: 'none',
      frame: 'default', banner: 'obsidian', title: 'viajero'
    };
    return state.cosmetics;
  }

  /* ---------------- Character Customizer (#/customize) ---------------- */
  V.customize = function () {
    const html = `
      <div class="page-head">
        <div>
          <div class="eyebrow"><span class="dot"></span> Taller creativo</div>
          <h1 class="page-title">Personaliza tu <em>personaje</em></h1>
          <p class="page-sub">Combina arquetipos, paletas, expresiones, accesorios y marcos. Se refleja en tu perfil, salas y ranking.</p>
        </div>
        <a class="btn btn-ghost btn-sm" href="#/inventory">${icon('bag', 14)} Ver inventario</a>
      </div>
      ${PV.profileTabs('customize')}
      <div id="studio-root"><div class="panel muted">Cargando taller de avatar…</div></div>`;

    return {
      html,
      init() {
        const root = document.getElementById('studio-root');
        let alive = true;
        PV.onCleanup(() => { alive = false; });

        loadCosmetics().then(data => {
          if (!alive || !root || !data) {
            if (root) root.innerHTML = PV.emptyState('palette', 'No se pudo cargar el taller', 'Intenta recargar la página.', '');
            return;
          }
          const render = () => {
            const c = ensureCosmeticsState();
            const titleObj = (data.titles || []).find(t => t.id === c.title) || { name: 'Viajero Astral' };
            const banner = PV.bannerCSS(c.banner);

            root.innerHTML = `<div class="studio-grid">
              <aside class="studio-stage" style="background:${banner}">
                <div class="studio-avatar-pedestal">${PV.avatar()}</div>
                <div class="studio-identity">
                  <h2>${esc(state.name)}</h2>
                  <span>${esc(titleObj.name)} · Nivel ${PV.levelInfo().level}</span>
                </div>
                <div class="studio-previews">
                  <div class="studio-mini-card">
                    <span class="studio-mini-ava">${PV.avatar()}</span>
                    <div style="min-width:0"><b>${esc(state.name)}</b><small>En sala</small></div>
                  </div>
                  <div class="studio-mini-card">
                    <span class="studio-mini-ava" style="border-radius:999px">${PV.avatar()}</span>
                    <div style="min-width:0"><b>${esc(state.name)}</b><small>En ranking</small></div>
                  </div>
                </div>
              </aside>

              <div class="studio-controls">
                <section class="panel">
                  <div class="panel-title">${icon('user', 17)} Personaje base</div>
                  <div class="opt-grid">
                    ${data.avatars.map(a => {
                      const ok = isUnlocked(a);
                      const on = state.avatar === a.id;
                      return `<button class="opt-card ${on ? 'active' : ''} ${ok ? '' : 'locked'}" data-set-kind="avatar" data-val="${a.id}" ${ok ? '' : 'disabled'}>
                        <span class="opt-card-thumb">${PV.avatar({ avatar: a.id, palette: c.palette, expression: c.expression, accessory: 'none', frame: 'default' })}</span>
                        <b>${esc(a.name)}</b>
                        <small>${ok ? (a.rarity || 'comun').toUpperCase() : unlockText(a)}</small>
                      </button>`;
                    }).join('')}
                  </div>
                </section>

                <section class="panel">
                  <div class="panel-title">${icon('palette', 17)} Paleta de color</div>
                  <div class="swatch-row">
                    ${data.palettes.map(p => `<button class="pal-btn ${c.palette === p.id ? 'active' : ''}" data-set-kind="palette" data-val="${p.id}">
                      <i style="background:linear-gradient(135deg,${p.primary},${p.secondary})"></i>${esc(p.name)}
                    </button>`).join('')}
                  </div>
                </section>

                <section class="panel">
                  <div class="panel-title">${icon('spark', 17)} Expresión facial</div>
                  <div class="swatch-row">
                    ${data.expressions.map(e => `<button class="chip ${c.expression === e.id ? 'active' : ''}" data-set-kind="expression" data-val="${e.id}">${esc(e.name)}</button>`).join('')}
                  </div>
                </section>

                <section class="panel">
                  <div class="panel-title">${icon('crown', 17)} Accesorio superior</div>
                  <div class="opt-grid">
                    ${data.accessories.map(acc => {
                      const ok = isUnlocked(acc);
                      const on = c.accessory === acc.id;
                      return `<button class="opt-card ${on ? 'active' : ''} ${ok ? '' : 'locked'} ${ok && acc.rarity === 'holo' ? 'holo-border' : ''}" data-set-kind="accessory" data-val="${acc.id}" ${ok ? '' : 'disabled'}>
                        <span class="opt-card-thumb">${PV.avatar({ avatar: state.avatar, palette: c.palette, expression: c.expression, accessory: acc.id, frame: 'default' })}</span>
                        <b>${esc(acc.name)}</b>
                        <small>${ok ? (acc.rarity || 'comun').toUpperCase() : unlockText(acc)}</small>
                      </button>`;
                    }).join('')}
                  </div>
                </section>

                <section class="panel">
                  <div class="panel-title">${icon('shield', 17)} Marco y fondo</div>
                  <div class="swatch-row" style="margin-bottom:14px">
                    ${data.frames.map(f => {
                      const ok = isUnlocked(f);
                      return `<button class="chip ${c.frame === f.id ? 'active' : ''}" data-set-kind="frame" data-val="${f.id}" ${ok ? '' : 'disabled style="opacity:.48"'}>${esc(f.name)}${ok ? '' : ' · ' + unlockText(f)}</button>`;
                    }).join('')}
                  </div>
                  <div class="swatch-row">
                    ${data.banners.map(b => {
                      const ok = isUnlocked(b);
                      return `<button class="pal-btn ${c.banner === b.id ? 'active' : ''}" data-set-kind="banner" data-val="${b.id}" ${ok ? '' : 'disabled style="opacity:.48"'}>
                        <i style="background:${b.css}"></i>${esc(b.name)}
                      </button>`;
                    }).join('')}
                  </div>
                </section>
              </div>
            </div>`;
          };

          root.addEventListener('click', e => {
            const btn = e.target.closest('[data-set-kind]');
            if (!btn || btn.disabled) return;
            const kind = btn.dataset.setKind;
            const val = btn.dataset.val;
            const c = ensureCosmeticsState();
            if (kind === 'avatar') state.avatar = val;
            else c[kind] = val;
            PV.save();
            PV.refreshChrome();
            PV.unlock('stylist', false);
            PV.sfx('coin');
            render();
          });

          render();
        });
      }
    };
  };

  /* ---------------- Inventory Vault (#/inventory) ---------------- */
  const invFilter = { kind: 'all' };
  V.inventory = function () {
    const html = `
      <div class="page-head">
        <div>
          <div class="eyebrow"><span class="dot"></span> Vitrina de colección</div>
          <h1 class="page-title">Tu <em>inventario</em></h1>
          <p class="page-sub">Marcos, fondos, accesorios y títulos que desbloqueas jugando, subiendo nivel o consiguiendo logros.</p>
        </div>
        <a class="btn btn-primary btn-sm" href="#/customize">${icon('palette', 14)} Abrir Taller</a>
      </div>
      ${PV.profileTabs('inventory')}
      <div id="inv-root"><div class="panel muted">Cargando colección…</div></div>`;

    return {
      html,
      init() {
        const root = document.getElementById('inv-root');
        let alive = true;
        PV.onCleanup(() => { alive = false; });

        loadCosmetics().then(data => {
          if (!alive || !root) return;
          if (!data) {
            root.innerHTML = PV.emptyState('bag', 'No se pudo cargar el inventario', 'Intenta recargar la página.', '');
            return;
          }
          const allItems = [
            ...data.accessories.filter(x => x.id !== 'none').map(x => ({ ...x, kind: 'accessory', kindLabel: 'Accesorio' })),
            ...data.frames.map(x => ({ ...x, kind: 'frame', kindLabel: 'Marco' })),
            ...data.banners.map(x => ({ ...x, kind: 'banner', kindLabel: 'Fondo' })),
            ...data.titles.map(x => ({ ...x, kind: 'title', kindLabel: 'Título', desc: 'Etiqueta visible en tu pasaporte de jugador.' }))
          ];

          const render = () => {
            const c = ensureCosmeticsState();
            const list = allItems.filter(it => invFilter.kind === 'all' || it.kind === invFilter.kind);
            const unlockedCount = allItems.filter(isUnlocked).length;

            root.innerHTML = `
              <div class="ach-progress" style="margin-bottom:20px">
                <div class="ach-progress-text">
                  <b>${unlockedCount} de ${allItems.length} coleccionables desbloqueados</b>
                  <p>Equipa tus favoritos con un clic. Todo se guarda en tu perfil local.</p>
                </div>
                <div class="row">
                  ${[['all', 'Todos'], ['accessory', 'Accesorios'], ['frame', 'Marcos'], ['banner', 'Fondos'], ['title', 'Títulos']].map(([k, l]) =>
                    `<button class="chip ${invFilter.kind === k ? 'active' : ''}" data-inv-kind="${k}">${l}</button>`).join('')}
                </div>
              </div>
              <div class="inv-grid">
                ${list.map(it => {
                  const ok = isUnlocked(it);
                  const eq = c[it.kind] === it.id;
                  const holo = ok && it.rarity === 'holo' ? 'holo-border holo-sheen' : '';
                  let preview = '';
                  if (it.kind === 'accessory') preview = PV.avatar({ avatar: state.avatar, palette: c.palette, expression: c.expression, accessory: it.id, frame: 'default' });
                  else if (it.kind === 'frame') preview = PV.avatar({ avatar: state.avatar, palette: c.palette, expression: c.expression, accessory: c.accessory, frame: it.id });
                  else if (it.kind === 'banner') preview = `<div style="width:100%;height:100%;background:${it.css}"></div>`;
                  else preview = `<span class="rarity-chip rarity-${it.rarity || 'comun'}">${esc(it.name)}</span>`;

                  return `<article class="inv-card ${eq ? 'is-equipped' : ''} ${ok ? '' : 'is-locked'} ${holo}">
                    <div class="inv-preview">${preview}</div>
                    <div class="inv-head">
                      <span class="rarity-chip rarity-${it.rarity || 'comun'}">${(it.rarity || 'comun').toUpperCase()}</span>
                      <span class="muted" style="font-size:11px">${it.kindLabel}</span>
                    </div>
                    <b>${esc(it.name)}</b>
                    <p>${esc(it.desc || '')}</p>
                    <div class="inv-foot">
                      <span class="muted" style="font-size:11.5px">${ok ? (eq ? 'Equipado' : 'Disponible') : 'Requiere ' + unlockText(it)}</span>
                      ${ok
                        ? `<button class="btn ${eq ? 'btn-ghost' : 'btn-primary'} btn-sm" data-equip-kind="${it.kind}" data-equip-id="${it.id}">${eq ? 'Equipado' : 'Equipar'}</button>`
                        : `<span class="muted">${icon('lock', 15)}</span>`}
                    </div>
                  </article>`;
                }).join('')}
              </div>`;
          };

          root.addEventListener('click', e => {
            const fk = e.target.closest('[data-inv-kind]');
            if (fk) { invFilter.kind = fk.dataset.invKind; PV.sfx('click'); render(); return; }
            const eq = e.target.closest('[data-equip-kind]');
            if (eq) {
              const c = ensureCosmeticsState();
              c[eq.dataset.equipKind] = eq.dataset.equipId;
              PV.save(); PV.refreshChrome(); PV.sfx('coin');
              PV.toast({ title: 'Coleccionable equipado', msg: 'Ya se ve en tu perfil y salas.', icon: 'bag', color: 'var(--a1)', duration: 1800 });
              render();
            }
          });

          render();
        });
      }
    };
  };

  /* ---------------- Events Board (#/events) ---------------- */
  V.events = function () {
    const day = Math.floor(Date.now() / 86400000);
    const daily = D.GAMES[day % D.GAMES.length];
    const dailySolo = daily.solo !== false;

    const html = `
      <div class="page-head">
        <div>
          <div class="eyebrow"><span class="dot"></span> Agenda del salón</div>
          <h1 class="page-title">Eventos y <em>retos</em></h1>
          <p class="page-sub">Desafíos diarios, noches temáticas en salas online y retos de puntuación.</p>
        </div>
        <a class="btn btn-primary btn-sm" href="#/rooms">${icon('users', 14)} Abrir sala</a>
      </div>
      <div id="events-root"><div class="panel muted">Cargando eventos…</div></div>`;

    return {
      html,
      init() {
        const root = document.getElementById('events-root');
        let alive = true;
        PV.onCleanup(() => { alive = false; });

        loadEvents().then(data => {
          if (!alive || !root) return;
          if (!data) {
            root.innerHTML = PV.emptyState('calendar', 'No se pudieron cargar los eventos', 'Intenta recargar la página.', '');
            return;
          }
          const s = data.season || {};
          const sg = PV.gameById(s.gameId) || D.GAMES[0];
          root.innerHTML = `
            <section class="event-hero holo-sheen" style="--ev1:${s.accent || '#FF6B5B'}">
              ${PV.cover(sg, 'cover-hero', { hero: true, eager: true })}
              <div class="event-hero-fade"></div>
              <div class="event-hero-copy">
                <span class="pixel-pill">${esc(s.tag || 'TEMPORADA')}</span>
                <h2>${esc(s.title || 'Noches de Salón Astral')}</h2>
                <p>${esc(s.subtitle || '')}</p>
                <div class="row" style="margin-top:4px">
                  <a class="btn btn-coral" href="#/rooms" data-online-game="${sg.id}">${icon('users', 15)} Unirse a sala destacada</a>
                  <a class="btn btn-ghost" href="#/game/${sg.id}">Ver juego</a>
                </div>
              </div>
            </section>

            <section class="section" style="margin-top:26px">
              <div class="spotlight-tile" style="--q:${daily.color}">
                <span class="spotlight-thumb">${PV.cover(daily)}</span>
                <span class="spotlight-copy">
                  <small>Desafío diario de hoy</small>
                  <b>${esc(daily.title)}</b>
                  <span>${esc(daily.tagline)}</span>
                </span>
                <a class="btn btn-primary btn-sm" href="${dailySolo ? '#/play/' + daily.id : '#/rooms'}" ${dailySolo ? '' : `data-online-game="${daily.id}"`}>${icon(dailySolo ? 'play' : 'users', 14)} ${dailySolo ? 'Jugar reto' : 'Crear sala'}</a>
              </div>
            </section>

            <section class="section" style="margin-top:26px">
              ${PV.sectionHead('Eventos activos', 'Rotación destacada de la temporada')}
              <div class="events-grid">
                ${(data.events || []).map(ev => {
                  const g = PV.gameById(ev.gameId) || D.GAMES[0];
                  const online = ev.mode === 'online' || ev.mode === 'both';
                  const solo = ev.mode === 'solo' || ev.mode === 'both';
                  return `<article class="event-card" style="--ev1:${ev.accent || g.color};--g1:${g.color};--g2:${g.color2}">
                    <div class="event-card-art">${PV.cover(g)}</div>
                    <div class="event-card-body">
                      <small>${esc(ev.kind)}</small>
                      <h3>${esc(ev.title)}</h3>
                      <p>${esc(ev.desc)}</p>
                      <div class="event-card-foot">
                        <span class="event-reward">${icon('clock', 13)} ${esc(ev.schedule || '')}</span>
                        <span class="row">
                          ${solo ? `<a class="btn btn-ghost btn-sm" href="#/play/${g.id}">Jugar solo →</a>` : ''}
                          ${online ? `<a class="btn btn-ghost btn-sm" href="#/rooms" data-online-game="${g.id}">Crear sala →</a>` : ''}
                        </span>
                      </div>
                    </div>
                  </article>`;
                }).join('')}
              </div>
            </section>`;
        });
      }
    };
  };
})();

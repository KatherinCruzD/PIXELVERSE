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
      if (r.ok) cosmeticsCache = Object.assign(await r.json(), globalThis.PV_WARDROBE || {});
    } catch (e) {}
    return cosmeticsCache;
  }

  async function loadEvents() {
    eventsCache = null;
    try {
      const board = await PV.progression.board();
      const events = (board.events || []).map(e => ({
        kind: e.kind, title: e.title, desc: e.subtitle, gameId: e.game_id,
        id: e.id, status: e.status || 'active', reward: e.reward_json || {},
        mode: e.status && e.status !== 'active' ? '' : 'online',
        schedule: PV.fmtDate(e.starts_at) + (e.ends_at ? ' – ' + PV.fmtDate(e.ends_at) : '')
      }));
      const featured = events.find(e => e.status === 'active');
      eventsCache = { events, missions: board.missions || [], season: {
        tag: 'EVENTO ACTIVO', title: featured?.title || 'Salón Astral',
        subtitle: featured?.desc || 'Consulta la agenda del salón.', gameId: featured?.gameId
      } };
    } catch (e) {}
    return eventsCache;
  }

  function isUnlocked(item, kind = item.kind) {
    const owned = PV.progression.inventory.some(i => i.item_id === item.id && (!kind || i.kind === kind));
    if (owned) return true;
    const sale = PV.progression.catalogItems?.find(i => i.id === item.id && i.kind === kind && Number(i.price_coins) > 0);
    if (sale) return false;
    const u = item && item.unlock;
    if (!u || u.type === 'default') return true;
    if (u.type === 'purchase') return PV.progression.inventory.some(i => i.item_id === item.id);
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
    if (u.type === 'purchase') return item.price + ' monedas';
    if (u.type === 'level') return `Nivel ${u.level}`;
    if (u.type === 'games') return `${u.count} partida${u.count > 1 ? 's' : ''}`;
    if (u.type === 'achievements') return `${u.count} logro${u.count > 1 ? 's' : ''}`;
    return 'Bloqueado';
  }

  function ensureCosmeticsState() {
    state.cosmetics = state.cosmetics || {
      palette: 'astral', expression: 'happy', accessory: 'none',
      frame: 'default', banner: 'obsidian', title: 'viajero', nameStyle: 'default'
    };
    if (!state.cosmetics.nameStyle) state.cosmetics.nameStyle = 'default';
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
          let draft = { ...ensureCosmeticsState() };
          let draftAvatar = state.avatar;
          const slots = { outfit: ['outfits', 'Ropa y conjuntos'], hat: ['hats', 'Sombreros'],
            hair: ['hair', 'Peinados'], style: ['styles', 'Colores y estilos'],
            face: ['faces', 'Caras y expresiones'], extra: ['extras', 'Accesorios adicionales'] };
          const owned = id => !id || id === 'none' || PV.progression.inventory.some(i => i.item_id === id);
          /* ---- presentation helpers (no data/logic changes) ---- */
          let tab = 'avatar';
          const TABS = [['avatar', 'Personaje'], ['outfit', 'Ropa'], ['hat', 'Sombreros'], ['hair', 'Peinados'], ['style', 'Estilos'],
            ['face', 'Caras'], ['extra', 'Extras'], ['look', 'Color y gesto'], ['acc', 'Accesorio y marco']];
          const RAR = { comun: ['Común', '#9FB0D0'], poco_comun: ['Poco común', '#22C55E'], raro: ['Raro', '#00E5FF'],
            epico: ['Épico', '#8B5CF6'], legendario: ['Legendario', '#FFC857'] };
          const SLOT_VIEW = { outfit: ['14 56 72 45', 'Torso'], hat: ['16 2 68 42.5', 'Cabeza'], hair: ['16 6 68 42.5', 'Pelo'],
            style: ['8 8 84 52.5', 'Color'], face: ['22 30 56 35', 'Cara'], extra: ['12 54 76 47.5', 'Espalda'] };
          const pane = id => 'studio-pane' + (tab === id ? ' is-active' : '');
          const thumb = (slot, cfg) => '<span class="ward-thumb">' + ART.avatarCharacterSVG(cfg)
            .replace('viewBox="0 0 100 100"', 'viewBox="' + SLOT_VIEW[slot][0] + '"')
            .replace('class="pv-avatar-art"', 'class="ward-thumb-art"') + '</span>';
          const cabinChar = cfg => { const s = PV.avatar(cfg);
            return '<span class="cabin-layer cl-3">' + s + '</span><span class="cabin-layer cl-2">' + s + '</span><span class="cabin-layer cl-1">' + s + '</span><span class="cabin-layer cl-0">' + s + '</span>'; };
          const wardState = (slot, item) => {
            if (state.cosmetics && state.cosmetics[slot] === item.id) return ['Equipado', 'eq'];
            if (owned(item.id)) return ['Desbloqueado', 'ok'];
            return ['Bloqueado · ' + item.price + ' monedas', 'lock'];
          };
          const render = () => {
            const c = draft;
            const canSave = Object.keys(slots).every(k => owned(c[k]));
            const titleObj = (data.titles || []).find(t => t.id === c.title) || { name: 'Viajero Astral' };
            const banner = PV.bannerCSS(c.banner);

            root.innerHTML = `<div class="studio-grid">
              <aside class="studio-stage" style="background:${banner}">
                <div class="studio-avatar-pedestal holo-cabin" data-cabin>
                  <span class="cabin-beam"></span><span class="cabin-ring"></span>
                  <div class="cabin-tilt"><div class="cabin-char">${cabinChar({ avatar: draftAvatar, ...c })}</div></div>
                  <span class="cabin-shadow"></span>
                  <span class="cabin-base"><i></i><i></i></span>
                  <span class="cabin-tag" hidden></span>
                </div>
                <button class="btn btn-ghost btn-sm" type="button" data-studio-pose>Animar / Pose</button>
                <div class="studio-identity">
                  <h2>${PV.styledName ? PV.styledName(state.name, c) : esc(state.name)}</h2>
                  <span>${esc(titleObj.name)} · Nivel ${PV.levelInfo().level}</span>
                </div>
                <div class="studio-previews">
                  <div class="studio-mini-card">
                    <span class="studio-mini-ava">${PV.avatar({ avatar: draftAvatar, ...c })}</span>
                    <div style="min-width:0"><b>${esc(state.name)}</b><small>En sala</small></div>
                  </div>
                  <div class="studio-mini-card">
                    <span class="studio-mini-ava" style="border-radius:999px">${PV.avatar({ avatar: draftAvatar, ...c })}</span>
                    <div style="min-width:0"><b>${esc(state.name)}</b><small>En ranking</small></div>
                  </div>
                </div>
                <div class="ward-actions">
                  <button class="btn btn-primary" data-studio-save ${canSave ? '' : 'disabled'}>Guardar apariencia</button>
                  <button class="btn btn-ghost" data-studio-reset>Restablecer</button>
                  ${canSave ? '' : '<small>Compra los artículos seleccionados para equiparlos.</small>'}
                </div>
              </aside>

              <div class="studio-controls">
                <div class="studio-tabs" role="tablist" aria-label="Categorías">
                  ${TABS.map(([id, label]) => `<button type="button" role="tab" aria-selected="${tab === id}" class="studio-tab ${tab === id ? 'active' : ''}" data-studio-tab="${id}">${label}</button>`).join('')}
                </div>
                <section class="panel ${pane('avatar')}" data-pane="avatar">
                  <div class="panel-title">${icon('user', 17)} Personaje base</div>
                  <div class="opt-grid">
                    ${data.avatars.map(a => {
                      const ok = isUnlocked(a, 'avatar');
                      const on = draftAvatar === a.id;
                      return `<button class="opt-card ${on ? 'active' : ''} ${ok ? '' : 'locked'}" data-set-kind="avatar" data-val="${a.id}" ${ok ? '' : 'disabled'}>
                        <span class="opt-card-thumb">${PV.avatar({ avatar: a.id, ...c })}</span>
                        <b>${esc(a.name)}</b>
                        <small>${ok ? (a.rarity || 'comun').toUpperCase() : unlockText(a)}</small>
                      </button>`;
                    }).join('')}
                  </div>
                </section>
                ${Object.entries(slots).map(([slot, [category, label]]) => `<section class="panel ${pane(slot)}" data-pane="${slot}">
                  <div class="panel-title">${icon('palette', 17)} ${label}</div>
                  <div class="ward-grid">
                    <button class="opt-card ${!c[slot] || c[slot] === 'none' ? 'active' : ''}" data-set-kind="${slot}" data-val="none">Sin selección</button>
                    ${(data[category] || []).map(item => { const [rl, rc] = RAR[item.rarity] || RAR.comun; const [st, sk] = wardState(slot, item);
                      return `<button type="button" class="opt-card ward-card rarity-${item.rarity} ${c[slot] === item.id ? 'active' : ''}" style="--rar:${rc}" data-set-kind="${slot}" data-val="${item.id}" data-name="${esc(item.name)}">
                      <span class="ward-badge">${rl}</span>
                      ${thumb(slot, { avatar: draftAvatar, ...c, [slot]: item.id })}
                      <em class="ward-slot">${SLOT_VIEW[slot][1]}</em>
                      <b>${esc(item.name)}</b><small class="ward-state ws-${sk}">${st}</small>
                    </button>`; }).join('')}
                  </div></section>`).join('')}

                <section class="panel ${pane('look')}" data-pane="look">
                  <div class="panel-title">${icon('palette', 17)} Paleta de color</div>
                  <div class="swatch-row">
                    ${data.palettes.map(p => `<button class="pal-btn ${c.palette === p.id ? 'active' : ''}" data-set-kind="palette" data-val="${p.id}">
                      <i style="background:linear-gradient(135deg,${p.primary},${p.secondary})"></i>${esc(p.name)}
                    </button>`).join('')}
                  </div>
                </section>

                <section class="panel ${pane('look')}" data-pane="look">
                  <div class="panel-title">${icon('spark', 17)} Expresión facial</div>
                  <div class="swatch-row">
                    ${data.expressions.map(e => `<button class="chip ${c.expression === e.id ? 'active' : ''}" data-set-kind="expression" data-val="${e.id}">${esc(e.name)}</button>`).join('')}
                  </div>
                </section>

                <section class="panel ${pane('acc')}" data-pane="acc">
                  <div class="panel-title">${icon('crown', 17)} Accesorio superior</div>
                  <div class="opt-grid">
                    ${data.accessories.map(acc => {
                      const ok = isUnlocked(acc, 'accessory');
                      const on = c.accessory === acc.id;
                      return `<button class="opt-card ${on ? 'active' : ''} ${ok ? '' : 'locked'} ${ok && acc.rarity === 'holo' ? 'holo-border' : ''}" data-set-kind="accessory" data-val="${acc.id}" ${ok ? '' : 'disabled'}>
                        <span class="opt-card-thumb">${PV.avatar({ avatar: state.avatar, palette: c.palette, expression: c.expression, accessory: acc.id, frame: 'default' })}</span>
                        <b>${esc(acc.name)}</b>
                        <small>${ok ? (acc.rarity || 'comun').toUpperCase() : unlockText(acc)}</small>
                      </button>`;
                    }).join('')}
                  </div>
                </section>

                <section class="panel ${pane('acc')}" data-pane="acc">
                  <div class="panel-title">${icon('shield', 17)} Marco, fondo, nombre y título</div>
                  <div class="swatch-row" style="margin-bottom:14px">
                    ${data.frames.map(f => {
                      const ok = isUnlocked(f, 'frame');
                      return `<button class="chip ${c.frame === f.id ? 'active' : ''}" data-set-kind="frame" data-val="${f.id}" ${ok ? '' : 'disabled style="opacity:.48"'}>${esc(f.name)}${ok ? '' : ' · ' + unlockText(f)}</button>`;
                    }).join('')}
                  </div>
                  <div class="swatch-row" style="margin-bottom:14px">
                    ${data.banners.map(b => {
                      const ok = isUnlocked(b, 'banner');
                      return `<button class="pal-btn ${c.banner === b.id ? 'active' : ''}" data-set-kind="banner" data-val="${b.id}" ${ok ? '' : 'disabled style="opacity:.48"'}>
                        <i style="background:${b.css}"></i>${esc(b.name)}
                      </button>`;
                    }).join('')}
                  </div>
                  ${Array.isArray(data.nameStyles) && data.nameStyles.length ? `<div class="swatch-row" style="margin-bottom:14px">
                    ${data.nameStyles.map(ns => {
                      const ok = isUnlocked(ns, 'name_style');
                      return `<button class="chip ${c.nameStyle === ns.id ? 'active' : ''}" data-set-kind="nameStyle" data-val="${ns.id}" ${ok ? '' : 'disabled style="opacity:.48"'}><span class="pv-name name-style-${esc(ns.id)}">${esc(ns.name)}</span>${ok ? '' : ' · ' + unlockText(ns)}</button>`;
                    }).join('')}
                  </div>` : ''}
                  <div class="swatch-row">
                    ${(data.titles || []).map(t => {
                      const ok = isUnlocked(t, 'title');
                      return `<button class="chip ${c.title === t.id ? 'active' : ''}" data-set-kind="title" data-val="${t.id}" ${ok ? '' : 'disabled style="opacity:.48"'}>${esc(t.name)}${ok ? '' : ' · ' + unlockText(t)}</button>`;
                    }).join('')}
                  </div>
                </section>
              </div>
            </div>`;
          };

          root.addEventListener('click', async e => {
            if (e.target.closest('[data-studio-reset]')) {
              draftAvatar = 'astro';
              draft = { palette: 'astral', expression: 'happy', accessory: 'none', frame: 'default', banner: 'obsidian', title: 'viajero',
                outfit: 'none', hat: 'none', hair: 'none', style: 'none', face: 'none', extra: 'none' };
              render(); return;
            }
            const save = e.target.closest('[data-studio-save]');
            if (save && !save.disabled) {
              save.disabled = true;
              try {
                await PV.progression.update({ avatar: draftAvatar, equipped: draft });
                PV.save(); PV.refreshChrome(); PV.sfx('coin');
                PV.toast({ title: 'Apariencia guardada', msg: 'Tu personaje se ha actualizado.', icon: 'palette' });
              } catch (err) { PV.progression.report(err); }
              render(); return;
            }
            const tb = e.target.closest('[data-studio-tab]');
            if (tb) { tab = tb.dataset.studioTab; PV.sfx('click'); render(); return; }
            if (e.target.closest('[data-studio-pose]')) {
              const cab = root.querySelector('[data-cabin]');
              if (cab) { cab.classList.remove('posing'); void cab.offsetWidth; cab.classList.add('posing'); }
              PV.sfx('click'); return;
            }
            const btn = e.target.closest('[data-set-kind]');
            if (!btn || btn.disabled) return;
            const kind = btn.dataset.setKind;
            const val = btn.dataset.val;
            if (kind === 'avatar') draftAvatar = val;
            else { draft[kind] = val; if (kind === 'palette') draft.style = 'none'; }
            PV.sfx('click');
            render();
          });

          /* ---- instant preview on hover/focus + 3D tilt (display only; nothing is saved) ---- */
          const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const setStage = (cfg, label) => {
            const ch = root.querySelector('.cabin-char'); if (!ch) return;
            ch.innerHTML = cabinChar(cfg);
            const tag = root.querySelector('.cabin-tag');
            if (tag) { tag.hidden = !label; tag.textContent = label ? 'VISTA PREVIA · ' + label : ''; }
          };
          const showPreview = btn => {
            const k = btn.dataset.setKind, v = btn.dataset.val;
            const cfg = { avatar: draftAvatar, ...draft };
            if (k === 'avatar') cfg.avatar = v; else { cfg[k] = v; if (k === 'palette') cfg.style = 'none'; }
            setStage(cfg, btn.dataset.name || (btn.textContent || '').trim().slice(0, 24));
          };
          const endPreview = () => setStage({ avatar: draftAvatar, ...draft }, '');
          root.addEventListener('pointerover', e => {
            const b = e.target.closest('[data-set-kind]');
            if (b && !b.disabled && !b.contains(e.relatedTarget)) showPreview(b);
          });
          root.addEventListener('pointerout', e => {
            const b = e.target.closest('[data-set-kind]');
            if (b && !b.contains(e.relatedTarget)) endPreview();
            const cab = e.target.closest('[data-cabin]');
            if (cab && !cab.contains(e.relatedTarget)) { cab.style.setProperty('--rx', '0deg'); cab.style.setProperty('--ry', '0deg'); }
          });
          root.addEventListener('focusin', e => { const b = e.target.closest && e.target.closest('[data-set-kind]'); if (b && !b.disabled) showPreview(b); });
          root.addEventListener('focusout', e => { const b = e.target.closest && e.target.closest('[data-set-kind]'); if (b) endPreview(); });
          root.addEventListener('pointermove', e => {
            if (reduceMotion) return;
            const cab = e.target.closest('[data-cabin]'); if (!cab) return;
            const r = cab.getBoundingClientRect();
            cab.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 30).toFixed(1) + 'deg');
            cab.style.setProperty('--rx', ((0.5 - (e.clientY - r.top) / r.height) * 22).toFixed(1) + 'deg');
          });

          render();
        });
      }
    };
  };

  /* ---------------- Real Cosmetics Shop (#/shop) ---------------- */
  const shopFilter = { cat: 'all' };
  V.shop = function () {
    const coins = PV.progression && PV.progression.ready ? PV.fmt(state.coins || 0) : '—';
    const html = `
      <div class="page-head">
        <div>
          <div class="eyebrow"><span class="dot"></span> Tienda oficial</div>
          <h1 class="page-title">Tienda de <em>cosméticos</em></h1>
          <p class="page-sub">Gasta tus monedas ganadas jugando en ropa, accesorios, marcos, banners, colores de nombre y títulos.</p>
        </div>
        <div class="shop-wallet-pill">${icon('spark', 15)} <span id="shop-coins-val">${coins}</span> monedas</div>
      </div>
      ${PV.profileTabs('shop')}
      <div id="shop-page-root"><div class="panel muted">Cargando tienda de cosméticos…</div></div>`;

    return {
      html,
      init() {
        const root = document.getElementById('shop-page-root');
        const coinsEl = document.getElementById('shop-coins-val');
        let alive = true;
        PV.onCleanup(() => { alive = false; });

        if (!PV.progression || !PV.progression.authenticated) {
          root.innerHTML = `<section class="panel rm-prompt">
            <div class="rm-prompt-ico">${icon('bag', 34)}</div>
            <h2 class="rm-prompt-title">Inicia sesión para usar la Tienda</h2>
            <p class="rm-prompt-text">Necesitas una cuenta para guardar tus monedas reales, compras y decoraciones de perfil en la nube.</p>
            <div class="row rm-prompt-actions">
              <button class="btn btn-primary" type="button" data-action="open-auth" data-auth-tab="quick">${icon('plus', 14)} Crear perfil</button>
              <button class="btn btn-ghost" type="button" data-action="open-auth" data-auth-tab="login">${icon('user', 14)} Iniciar sesión</button>
            </div>
          </section>`;
          return;
        }

        Promise.all([loadCosmetics(), PV.progression.catalog()]).then(([data, catOut]) => {
          if (!alive || !root) return;
          const items = (catOut && Array.isArray(catOut.items)) ? catOut.items : [];
          const wSlots = { outfits: 'outfit', hats: 'hat', hair: 'hair', styles: 'style', faces: 'face', extras: 'extra' };
          const wLookup = new Map(Object.entries(wSlots).flatMap(([category, slot]) =>
            (globalThis.PV_WARDROBE?.[category] || []).map(item => [item.id, { slot, item }])));
          const cLookup = new Map();
          if (data) {
            ['accessories', 'frames', 'banners', 'titles', 'nameStyles'].forEach(k => {
              (data[k] || []).forEach(it => cLookup.set(it.id, it));
            });
          }
          const titleMap = new Map((data && data.titles || []).map(t => [t.id, t.name]));

          let previewCfg = { ...ensureCosmeticsState() };

          function classify(it) {
            const w = wLookup.get(it.id);
            if (w) {
              if (w.slot === 'outfit') return { cat: 'outfit', equipKey: 'outfit', label: 'Ropa' };
              if (w.slot === 'hat' || w.slot === 'hair') return { cat: 'accessory', equipKey: w.slot, label: w.slot === 'hat' ? 'Sombrero' : 'Peinado' };
              return { cat: 'accessory', equipKey: w.slot, label: w.slot === 'style' ? 'Estilo' : (w.slot === 'face' ? 'Cara' : 'Extra') };
            }
            if (it.kind === 'frame') return { cat: 'frame', equipKey: 'frame', label: 'Marco' };
            if (it.kind === 'banner') return { cat: 'banner', equipKey: 'banner', label: 'Banner' };
            if (it.kind === 'name_style') return { cat: 'name_style', equipKey: 'nameStyle', label: 'Nombre' };
            if (it.kind === 'title') return { cat: 'title', equipKey: 'title', label: 'Título' };
            return { cat: 'accessory', equipKey: 'accessory', label: 'Accesorio' };
          }

          const CATS = [
            ['all', 'Todos'],
            ['name_style', 'Estilos de nombre'],
            ['frame', 'Marcos'],
            ['banner', 'Banners'],
            ['title', 'Títulos'],
            ['outfit', 'Ropa'],
            ['accessory', 'Accesorios y sombreros']
          ];

          function renderPreviewHTML(it, meta) {
            const cur = ensureCosmeticsState();
            const metaItem = cLookup.get(it.id);
            if (meta.equipKey === 'banner') {
              const css = (metaItem && metaItem.css) || PV.bannerCSS(it.id);
              return `<div style="width:100%;height:100%;border-radius:8px;background:${css}"></div>`;
            }
            if (meta.equipKey === 'nameStyle') {
              return `<span class="pv-name name-style-${esc(it.id)}" style="font-family:var(--font-display);font-size:18px;font-weight:800">${esc(state.name || 'PIXEL')}</span>`;
            }
            if (meta.equipKey === 'title') {
              return `<span class="rarity-chip rarity-${esc(it.rarity || 'raro')}">${esc(it.name)}</span>`;
            }
            return PV.avatar({ avatar: state.avatar, ...cur, [meta.equipKey]: it.id });
          }

          function render() {
            if (coinsEl) coinsEl.textContent = PV.fmt(state.coins || 0);
            const cur = ensureCosmeticsState();
            const ownedSet = new Set((PV.progression.inventory || []).map(x => x.item_id));
            const decorated = items.map(it => ({ it, meta: classify(it) }));
            const filtered = decorated.filter(x => shopFilter.cat === 'all' || x.meta.cat === shopFilter.cat);

            const bannerCss = PV.bannerCSS(previewCfg.banner);
            const titleLabel = titleMap.get(previewCfg.title) || 'Viajero Astral';

            root.innerHTML = `
              <section class="shop-hero-preview" style="background:${bannerCss}">
                <div class="shop-preview-id">
                  <div class="shop-preview-ava">${PV.avatar({ avatar: state.avatar, ...previewCfg })}</div>
                  <div class="shop-preview-meta">
                    <small class="eyebrow" style="align-self:flex-start">${esc(titleLabel)}</small>
                    <b>${PV.styledName(state.name || 'JUGADOR', previewCfg)}</b>
                    <span>Vista previa en vivo de tu perfil, salas y ranking</span>
                  </div>
                </div>
                <div class="row" style="gap:8px">
                  <button class="btn btn-ghost btn-sm" type="button" data-shop-reset-preview>Restaurar actual</button>
                  <a class="btn btn-primary btn-sm" href="#/customize">${icon('palette', 13)} Abrir Taller</a>
                </div>
              </section>
              <div class="shop-filters">
                ${CATS.map(([k, l]) => `<button type="button" class="chip ${shopFilter.cat === k ? 'active' : ''}" data-shop-cat="${k}">${l}</button>`).join('')}
              </div>
              <div class="shop-grid">
                ${filtered.map(({ it, meta }) => {
                  const owned = ownedSet.has(it.id);
                  const eq = cur[meta.equipKey] === it.id;
                  const price = Number(it.price_coins) || 0;
                  const canAfford = (Number(state.coins) || 0) >= price;
                  return `<article class="shop-card ${owned ? 'is-owned' : ''} ${eq ? 'is-equipped' : ''}">
                    <div class="shop-card-preview">${renderPreviewHTML(it, meta)}</div>
                    <div class="shop-card-head">
                      <span class="rarity-chip rarity-${esc(it.rarity || 'comun')}">${esc((it.rarity || 'comun').toUpperCase())}</span>
                      <span class="muted" style="font-size:11px">${esc(meta.label)}</span>
                    </div>
                    <b>${esc(it.name)}</b>
                    <div class="shop-price">${owned ? '✓ En tu inventario' : `${PV.fmt(price)} monedas`}</div>
                    <div class="shop-card-actions">
                      <button type="button" class="btn btn-ghost btn-sm" data-shop-try="${esc(it.id)}" data-shop-key="${esc(meta.equipKey)}">Probar</button>
                      ${owned
                        ? `<button type="button" class="btn ${eq ? 'btn-ghost' : 'btn-primary'} btn-sm" data-shop-equip="${esc(it.id)}" data-shop-key="${esc(meta.equipKey)}" ${eq ? 'disabled' : ''}>${eq ? 'Equipado' : 'Equipar'}</button>`
                        : `<button type="button" class="btn btn-primary btn-sm" data-shop-buy="${esc(it.id)}" ${!canAfford ? 'title="Necesitas más monedas"' : ''}>Comprar</button>`}
                    </div>
                  </article>`;
                }).join('') || '<p class="muted">No hay artículos en esta categoría.</p>'}
              </div>`;
          }

          root.addEventListener('click', async e => {
            const catBtn = e.target.closest('[data-shop-cat]');
            if (catBtn) {
              shopFilter.cat = catBtn.dataset.shopCat;
              PV.sfx('click');
              render();
              return;
            }
            if (e.target.closest('[data-shop-reset-preview]')) {
              previewCfg = { ...ensureCosmeticsState() };
              PV.sfx('click');
              render();
              return;
            }
            const tryBtn = e.target.closest('[data-shop-try]');
            if (tryBtn) {
              previewCfg = { ...previewCfg, [tryBtn.dataset.shopKey]: tryBtn.dataset.shopTry };
              PV.sfx('click');
              render();
              return;
            }
            const equipBtn = e.target.closest('[data-shop-equip]');
            if (equipBtn && !equipBtn.disabled) {
              equipBtn.disabled = true;
              const k = equipBtn.dataset.shopKey;
              const val = equipBtn.dataset.shopEquip;
              try {
                await PV.progression.update({ equipped: { [k]: val } });
                previewCfg = { ...ensureCosmeticsState() };
                PV.sfx('coin');
                PV.toast({ title: 'Equipado', msg: 'Ya se muestra en tu perfil, navbar, salas y ranking.', icon: 'spark', color: 'var(--a1)' });
              } catch (err) {
                PV.progression.report(err);
              }
              render();
              return;
            }
            const buyBtn = e.target.closest('[data-shop-buy]');
            if (buyBtn && !buyBtn.disabled) {
              const id = buyBtn.dataset.shopBuy;
              buyBtn.disabled = true;
              try {
                await PV.progression.purchase(id);
                const item = items.find(x => x.id === id);
                const m = item ? classify(item) : null;
                if (m) {
                  await PV.progression.update({ equipped: { [m.equipKey]: id } }).catch(() => {});
                  previewCfg = { ...ensureCosmeticsState() };
                }
                PV.sfx('win');
                PV.toast({ title: '¡Compra exitosa!', msg: `${item ? item.name : 'Artículo'} comprado y equipado.`, icon: 'bag', color: '#34D399' });
              } catch (err) {
                PV.progression.report(err);
              }
              render();
            }
          });

          render();
        }).catch(() => {
          if (alive && root) root.innerHTML = '<div class="panel muted">No se pudo cargar la tienda.</div>';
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
      <section class="panel" style="margin-bottom:18px"><div class="panel-title">${icon('bag', 17)} Tienda</div><div id="shop-preview"></div><div id="shop-root">Cargando catálogo…</div></section>
      <div id="inv-root"><div class="panel muted">Cargando colección…</div></div>`;

    return {
      html,
      init() {
        const root = document.getElementById('inv-root');
        const shop = document.getElementById('shop-root');
        let alive = true;
        PV.onCleanup(() => { alive = false; });

        PV.progression.catalog().then(out => {
          if (!alive) return;
          const owned = new Set(PV.progression.inventory.map(i => i.item_id));
          const slots = { outfits: 'outfit', hats: 'hat', hair: 'hair', styles: 'style', faces: 'face', extras: 'extra' };
          const labels = { outfit: 'Ropa', hat: 'Sombreros', hair: 'Cabello', style: 'Estilos', face: 'Caras', extra: 'Accesorios adicionales' };
          const wardrobe = new Map(Object.entries(slots).flatMap(([category, slot]) =>
            (globalThis.PV_WARDROBE?.[category] || []).map(item => [item.id, { slot, item }])));
          const groups = new Map();
          (out.items || []).forEach(i => {
            const w = wardrobe.get(i.id);
            const group = w ? labels[w.slot] : ({ accessory: 'Accesorios', frame: 'Marcos', banner: 'Fondos', title: 'Títulos', avatar: 'Personajes' }[i.kind] || i.kind);
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push(i);
          });
          shop.innerHTML = [...groups].map(([group, items]) => `<details class="ward-shop-group"><summary>${esc(group)} · ${items.length}</summary>
            ${items.map(i => `<div class="record-row"><span>${esc(i.name)} · ${esc(wardrobe.get(i.id)?.item.rarity || i.rarity)}</span><b>${Number(i.price_coins)} monedas</b>
            <button class="btn btn-ghost btn-sm" data-preview="${esc(i.id)}">Vista previa</button>
            <button class="btn btn-primary btn-sm" data-buy="${esc(i.id)}" ${owned.has(i.id) || !i.price_coins ? 'disabled' : ''}>${owned.has(i.id) ? 'En inventario' : 'Comprar'}</button></div>`).join('')}</details>`).join('') || '<p class="muted">No hay artículos disponibles.</p>';
          shop.querySelectorAll('[data-preview]').forEach(b => b.addEventListener('click', () => {
            const id = b.dataset.preview, item = out.items.find(i => i.id === id);
            const slot = wardrobe.get(id)?.slot || item.kind;
            const preview = document.getElementById('shop-preview');
            preview.innerHTML = `<div class="ward-preview">${PV.avatar({ avatar: state.avatar, ...state.cosmetics, [slot]: id })}<b>${esc(item.name)}</b></div>`;
          }));
        }).catch(() => { if (alive) shop.textContent = 'No se pudo cargar la tienda.'; });
        shop.addEventListener('click', async e => {
          const button = e.target.closest('[data-buy]');
          if (!button || button.disabled) return;
          button.disabled = true;
          try {
            await PV.progression.purchase(button.dataset.buy);
            PV.toast({ title: 'Compra completada', msg: 'Artículo añadido al inventario.', icon: 'bag' });
            window.dispatchEvent(new CustomEvent('pv:progression-ready'));
          } catch (err) { PV.progression.report(err); button.disabled = false; }
        });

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
          for (const [category, slot, label] of [['outfits','outfit','Ropa'],['hats','hat','Sombrero'],['hair','hair','Cabello'],['styles','style','Estilo'],['faces','face','Cara'],['extras','extra','Accesorio']]) {
            allItems.push(...(data[category] || []).filter(x => PV.progression.inventory.some(i => i.item_id === x.id))
              .map(x => ({ ...x, kind: slot, kindLabel: label, wardrobe: true })));
          }

          const render = () => {
            const c = ensureCosmeticsState();
            const list = allItems.filter(it => invFilter.kind === 'all' || it.kind === invFilter.kind);
            const unlockedCount = allItems.filter(it => isUnlocked(it)).length;

            root.innerHTML = `
              <div class="ach-progress" style="margin-bottom:20px">
                <div class="ach-progress-text">
                  <b>${unlockedCount} de ${allItems.length} coleccionables desbloqueados</b>
                  <p>Equipa tus favoritos en tu perfil de jugador.</p>
                </div>
                <div class="row">
                  ${[['all', 'Todos'], ['accessory', 'Accesorios'], ['frame', 'Marcos'], ['banner', 'Fondos'], ['title', 'Títulos'],
                    ['outfit','Ropa'], ['hat','Sombreros'], ['hair','Cabello'], ['style','Estilos'], ['face','Caras'], ['extra','Extras']].map(([k, l]) =>
                    `<button class="chip ${invFilter.kind === k ? 'active' : ''}" data-inv-kind="${k}">${l}</button>`).join('')}
                </div>
              </div>
              <div class="inv-grid">
                ${list.map(it => {
                  const ok = isUnlocked(it);
                  const eq = c[it.kind] === it.id;
                  const holo = ok && it.rarity === 'holo' ? 'holo-border holo-sheen' : '';
                  let preview = '';
                  if (it.wardrobe) preview = PV.avatar({ avatar: state.avatar, ...c, [it.kind]: it.id });
                  else if (it.kind === 'accessory') preview = PV.avatar({ avatar: state.avatar, palette: c.palette, expression: c.expression, accessory: it.id, frame: 'default' });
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
                        ? `<button class="btn ${eq ? 'btn-ghost' : 'btn-primary'} btn-sm" data-equip-kind="${it.kind}" data-equip-id="${eq ? ({ accessory: 'none', frame: 'default', banner: 'obsidian', title: 'viajero' }[it.kind] || 'none') : it.id}">${eq ? 'Desequipar' : 'Equipar'}</button>`
                        : `<span class="muted">${icon('lock', 15)}</span>`}
                    </div>
                  </article>`;
                }).join('')}
              </div>`;
          };

          root.addEventListener('click', async e => {
            const fk = e.target.closest('[data-inv-kind]');
            if (fk) { invFilter.kind = fk.dataset.invKind; PV.sfx('click'); render(); return; }
            const eq = e.target.closest('[data-equip-kind]');
            if (eq) {
              const c = ensureCosmeticsState();
              try {
                await PV.progression.update({ equipped: { ...c, [eq.dataset.equipKind]: eq.dataset.equipId } });
              } catch (err) { PV.progression.report(err); return; }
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
                  <small>Juego destacado</small>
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
                      <small>${esc(ev.kind)} · ${({ upcoming: 'Próximo', active: 'Activo', finished: 'Finalizado' })[ev.status] || ''}</small>
                      <h3>${esc(ev.title)}</h3>
                      <p>${esc(ev.desc)}</p>
                      ${ev.reward.coins || ev.reward.xp ? `<p>Recompensa prevista · ${Number(ev.reward.coins) || 0} monedas · ${Number(ev.reward.xp) || 0} XP</p>` : ''}
                      ${(data.missions || []).filter(m => m.rule_json?.event_id === ev.id).map(m =>
                        `<p>${esc(m.title)} · ${Number(m.progress) || 0}/${Number(m.target) || 1}</p>`).join('')}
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
            </section>
            <section class="panel" style="margin-top:18px"><div class="panel-title">${icon('calendar', 17)} Misiones</div>
              ${(data.missions || []).filter(m => m.cadence !== 'event').map(m => `<div class="record-row"><span>${esc(m.title)} · ${esc(m.cadence)}</span><b>${Number(m.progress) || 0}/${Number(m.target) || 1}</b></div>`).join('') || '<p class="muted">No hay misiones disponibles.</p>'}
            </section>`;
        });
      }
    };
  };
})();

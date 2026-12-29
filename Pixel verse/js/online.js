/* PIXELVERSE — online match controller shared by every game with an authoritative
   server engine. The server owns the rules, timers and official results:
   - game:state  → personalized snapshot (versioned) for this player
   - game:ended  → final results (or host cancellation) + lobby return
   Each game only registers a view factory via PV.registerOnlineGame(id, fn); the
   factory receives a context (container, action(), sync(), timers…) and returns
   { update(state, payload), destroy() }. */
(function () {
  'use strict';
  const PV = window.PV;

  PV.RESULT_REASONS = {
    host_ended: 'El anfitrión canceló la partida antes de terminar.',
    host_finished: 'El anfitrión finalizó la partida.',
    rounds_complete: 'Se completaron todas las rondas.',
    not_enough_players: 'La partida terminó porque faltaban jugadores.',
    questions_complete: 'Se respondieron las 10 preguntas.',
    connect4_win: 'Cuatro en línea.',
    board_full: 'El tablero se llenó sin una línea de cuatro.',
    opponent_left: 'Tu rival abandonó la partida.',
    chains_complete: 'Se completaron todas las cadenas.',
    player_left: 'Un jugador abandonó la partida.',
    impostor_left: 'El impostor abandonó la partida.',
    crew_win: 'La tripulación descubrió al impostor.',
    impostor_win: 'El impostor sobrevivió a la votación.',
    seeker_win: 'El buscador atrapó a todos los escondidos.',
    hiders_win: 'Al menos un escondido sobrevivió al reloj.',
    seeker_left: 'El buscador abandonó la partida.',
    hiders_left: 'No quedaron escondidos en la partida.',
    coop_victory: '¡Aventura cooperativa completada en equipo!',
    campaign_complete: '¡Derrotaron al Autómata Supremo juntos!',
    partner_left: 'Tu compañero abandonó la aventura cooperativa.',
    team_defeat: 'El equipo se quedó sin vidas.',
    puzzle_complete: '¡Rompecabezas completado en equipo!',
    puzzle_race_win: '¡Primer jugador en completar el rompecabezas!',
    race_complete: 'Todos los pilotos cruzaron la meta.',
    race_timeout: 'Se agotó el tiempo límite tras cruzar la meta el ganador.',
    opponents_left: 'Todos los rivales abandonaron la carrera.',
    soccer_complete: 'Final del partido.',
    soccer_golden_goal: '¡Gol de oro en la prórroga!',
    team_abandoned: 'El equipo rival abandonó el partido.',
    abandoned: 'Todos los jugadores abandonaron la partida.',
    start_failed: 'No se pudo iniciar la partida.',
    unknown_game: 'Minijuego desconocido.'
  };

  /* Online views are plain scripts loaded on demand (like solo minigames). This
     registry expands progressively as each game group is implemented. */
  PV.ONLINE_MODULES = { stop: true, trivia: true, connect4: true, drawguess: true, telephone: true, impostor: true, hideseek: true, superpixel: true, mariobros: true, puzzles: true, pixelkart: true, pixelsoccer: true };
  window.PV_ONLINE_GAMES = window.PV_ONLINE_GAMES || {};
  PV.registerOnlineGame = function (id, factory) {
    window.PV_ONLINE_GAMES[id] = factory;
  };
  PV.onlineLoaded = function (id) { return !!(window.PV_ONLINE_GAMES && window.PV_ONLINE_GAMES[id]); };
  PV.hasOnlineMode = function (id) {
    const g = PV.gameById(id);
    return !!(g && g.online && PV.ONLINE_MODULES[id]);
  };

  const loads = new Map();
  PV.loadOnlineGame = function (id) {
    if (PV.onlineLoaded(id)) return Promise.resolve(true);
    if (typeof id !== 'string' || !PV.ONLINE_MODULES[id]) return Promise.resolve(false);
    if (loads.has(id)) return loads.get(id);
    const p = new Promise(resolve => {
      const s = document.createElement('script');
      s.src = 'js/online-games/' + id + '.js';
      s.async = true;
      s.dataset.onlineGame = id;
      s.onload = () => { loads.delete(id); resolve(PV.onlineLoaded(id)); };
      s.onerror = () => {
        loads.delete(id);
        if (s.parentNode) s.parentNode.removeChild(s);
        resolve(false);
      };
      document.head.appendChild(s);
    });
    loads.set(id, p);
    return p;
  };

  /* Shared visual podium for top-3 finished results (works for 2+ players). */
  PV.renderMatchPodium = function (results, meId) {
    const list = Array.isArray(results) ? results.slice(0, 3) : [];
    if (!list.length) return '';
    const ordered = list.length === 3 ? [list[1], list[0], list[2]] : list;
    return `<div class="rm-podium count-${ordered.length}">
      ${ordered.map(r => {
        const pos = Number(r.rank) || (list.indexOf(r) + 1);
        const isMe = r.userId === meId;
        const medal = pos === 1 ? '🥇' : (pos === 2 ? '🥈' : '🥉');
        return `<div class="rm-podium-slot pos-${pos} ${isMe ? 'is-me' : ''}">
          <span class="rm-podium-medal">${medal}</span>
          <span class="rm-podium-ava">${PV.avatar(isMe ? null : { ...(r.equipped || {}), avatar: r.avatar || 'astro', frame: r.equipped?.frame || (pos === 1 ? 'gold' : 'default') })}</span>
          <b class="rm-podium-name">${PV.styledName ? PV.styledName(r.name || 'JUGADOR', isMe ? PV.state.cosmetics : r.equipped) : PV.esc(r.name || 'JUGADOR')}${isMe ? ' (TÚ)' : ''}</b>
          <span class="rm-podium-score">${PV.fmt(r.score || 0)} ${PV.esc(r.scoreLabel || 'pts')}</span>
          <div class="rm-podium-bar">${pos}º</div>
        </div>`;
      }).join('')}
    </div>`;
  };

  /* Shared official-results list (used by the end overlay and the lobby panel). */
  PV.renderResultsRows = function (results, meId) {
    const list = Array.isArray(results) ? results.slice() : [];
    if (!list.length) return '';
    return `<div class="onl-results">${list.map((r, i) => {
      const pos = r.rank || (i + 1);
      const outcome = r.outcome || '';
      const isMe = r.userId === meId;
      const badges = [];
      if (isMe) badges.push('<span class="rm-tag me">TÚ</span>');
      if (outcome === 'win') badges.push('<span class="onl-out win">VICTORIA</span>');
      else if (outcome === 'draw') badges.push('<span class="onl-out draw">EMPATE</span>');
      else if (outcome === 'dnf') badges.push('<span class="onl-out dnf">ABANDONÓ</span>');
      else if (outcome === 'loss') badges.push('<span class="onl-out loss">DERROTA</span>');
      if (r.detail) badges.push(`<em>${PV.esc(r.detail)}</em>`);
      return `<div class="onl-result-row out-${PV.esc(outcome || 'none')} ${isMe ? 'is-me' : ''}">
        <span class="onl-rank">#${PV.esc(pos)}</span>
        <span class="onl-ava" style="padding:0">${PV.avatar(isMe ? null : { ...(r.equipped || {}), avatar: r.avatar || 'astro', frame: r.equipped?.frame || (outcome === 'win' ? 'gold' : 'default') })}</span>
        <span class="onl-rinfo"><b>${PV.styledName ? PV.styledName(r.name || 'JUGADOR', isMe ? PV.state.cosmetics : r.equipped) : PV.esc(r.name || 'JUGADOR')}</b><span class="onl-rtags">${badges.join('')}</span></span>
        <span class="onl-rscore"><b>${PV.fmt(r.score || 0)}</b><span>${PV.esc(r.scoreLabel || 'pts')}</span></span>
      </div>`;
    }).join('')}</div>`;
  };

  /* =====================================================================
     GENERIC ONLINE MATCH CONTROLLER
     ===================================================================== */
  PV.mountOnlineGame = function (opts) {
    const o = opts || {};
    const host = o.host;
    const gameId = o.gameId;
    const roomCode = o.roomCode;
    const matchId = o.matchId;
    const meId = typeof o.me === 'string' ? o.me : (o.me && o.me.id);
    const socket = o.socket;
    const game = o.game || PV.gameById(gameId) || { title: gameId, color: '#22e6ff', color2: '#ff2bd6' };

    let destroyed = false;
    let view = null;
    let state = null;
    let endedInfo = null;
    let lastVersion = -1;
    let offset = 0;
    let loadingError = null;

    host.innerHTML = `<div class="onl-shell">
      <div class="onl-players" data-onl="players"></div>
      <div class="onl-stage">
        <div class="onl-mount" data-onl="mount"><div class="onl-loading">${PV.icon('clock', 16)} CARGANDO MINIJUEGO…</div></div>
        <div class="onl-overlay" data-onl="overlay" hidden></div>
      </div>
    </div>`;
    const playersEl = host.querySelector('[data-onl="players"]');
    const mountEl = host.querySelector('[data-onl="mount"]');
    const overlayEl = host.querySelector('[data-onl="overlay"]');

    function toast(title, msg, ic, color) {
      if (destroyed) return;
      PV.toast({ title: title || 'AVISO', msg: msg || '', icon: ic || 'spark', color: color || 'var(--a1)', duration: 2600 });
    }

    const ctx = {
      gameId, roomCode, matchId, socket, game,
      me: meId,
      meUser: o.me || null,
      isHost: !!o.isHost,
      container: mountEl,
      mountEl,
      playersEl,
      host,
      now: () => Date.now() + offset,
      serverNow: () => Date.now() + offset,
      remaining: endsAt => Math.max(0, (Number(endsAt) || 0) - (Date.now() + offset)),
      get state() { return state; },
      toast,
      sfx(name) { if (!destroyed) PV.sfx(name); },
      action(type, payload, actionOpts) { return action(type, payload, actionOpts); },
      sync() { return sync(); }
    };

    async function action(type, payload, actionOpts) {
      const silent = !!(actionOpts && actionOpts.silent);
      if (destroyed) return { ok: false, error: 'destroyed' };
      if (!PV.net || !PV.net.isConnected()) {
        if (!silent) toast('SIN CONEXIÓN', 'No se pudo enviar la acción; espera a reconectar.', 'wifi', '#ff5c7a');
        return { ok: false, error: 'offline' };
      }
      try {
        const out = await PV.net.request('game:action', { matchId, type, payload: payload || {} });
        return { ok: true, ...out };
      } catch (err) {
        if (!destroyed) {
          if (err && err.state && err.matchId === matchId && !endedInfo) ingestState(err.state, null);
          if (!silent) toast('ACCIÓN RECHAZADA', (err && err.message) || 'El servidor rechazó la acción.', 'close', '#ff5c7a');
        }
        return { ok: false, error: (err && err.code) || 'unknown', message: (err && err.message) || '' };
      }
    }

    async function sync() {
      if (destroyed || !PV.net || !PV.net.isConnected()) return;
      try { await PV.net.request('game:sync', { matchId }); } catch (e) { /* the next broadcast or retry will resync */ }
    }

    /* ---------------- players bar ---------------- */
    function renderPlayers() {
      if (destroyed || !state || !Array.isArray(state.players)) { if (playersEl) playersEl.innerHTML = ''; return; }
      playersEl.innerHTML = state.players.map(p => {
        const isMe = p.userId === meId;
        const off = p.left || p.connected === false;
        const tags = [];
        if (isMe) tags.push('<span class="rm-tag me">TÚ</span>');
        if (p.left) tags.push('<span class="onl-tag dnf">ABANDONÓ</span>');
        else if (p.connected === false) tags.push('<span class="rm-tag off">DESCONECTADO</span>');
        if (p.role === 'seeker') tags.push('<span class="onl-tag basta">BUSCADOR</span>');
        else if (p.role === 'spectator' && p.caught) tags.push('<span class="onl-tag dnf">ATRAPADO</span>');
        else if (p.role === 'spectator') tags.push('<span class="onl-tag">ESPECTADOR</span>');
        if (p.characterId === 'astra') tags.push('<span class="onl-tag astra">ASTRA</span>');
        else if (p.characterId === 'moss') tags.push('<span class="onl-tag moss">MOSS</span>');
        if (p.bastaPressed) tags.push('<span class="onl-tag basta">¡BASTA!</span>');
        if (p.isTurn && !endedInfo) tags.push('<span class="onl-tag turn">SU TURNO</span>');
        if (p.ready && !p.left) tags.push('<span class="onl-tag ok">LISTO</span>');
        if (p.submitted) tags.push('<span class="onl-tag ok">ENVIADO</span>');
        if (p.answered) tags.push('<span class="onl-tag ok">RESPONDIÓ</span>');
        if (p.hit && !endedInfo) tags.push('<span class="onl-tag ok">¡ACERTÓ!</span>');
        if (p.finished && !p.left) tags.push('<span class="onl-tag ok">META</span>');
        if (p.rank && state.trackId) tags.push(`<span class="onl-tag turn">${p.rank}º</span>`);
        if (state.stadiumId && (p.team === 0 || p.team === 1)) {
          tags.push(p.team === 0 ? '<span class="onl-tag ps-team-a">AZUL</span>' : '<span class="onl-tag ps-team-b">ROJO</span>');
        }
        if ((p.streak || 0) >= 2) tags.push(`<span class="onl-tag streak">RACHA x${p.streak}</span>`);
        const disc = p.disc === 1 ? '<span class="onl-disc d1" title="Ficha 1"></span>' : p.disc === 2 ? '<span class="onl-disc d2" title="Ficha 2"></span>' : '';
        const gain = (p.lastGain || 0) > 0 ? `<span class="onl-gain">+${PV.fmt(p.lastGain)}</span>` : '';
        return `<div class="onl-player ${isMe ? 'is-me' : ''} ${off ? 'is-off' : ''} ${(p.isTurn && !endedInfo) ? 'is-turn' : ''}">
          <span class="onl-pava">${PV.avatar(isMe ? null : { ...(p.equipped || {}), avatar: p.avatar || 'astro' })}</span>
          <span class="onl-pinfo"><b>${disc}${PV.esc(p.name || 'JUGADOR')}</b><span class="onl-ptags">${tags.join('')}</span></span>
          <span class="onl-pscore">${gain}<b>${PV.fmt(p.score || 0)}</b><em>${PV.esc(p.scoreLabel || 'pts')}</em></span>
        </div>`;
      }).join('');
    }

    /* ---------------- state ingestion ---------------- */
    function ingestState(next, version) {
      if (destroyed || !next || typeof next !== 'object') return;
      if (version != null && version < lastVersion) return;
      if (version != null) lastVersion = version;
      state = next;
      renderPlayers();
      if (view && typeof view.update === 'function') {
        try { view.update(state, null); } catch (e) { console.error('[online view update]', e); }
      }
    }

    function applyEvent(payload, ended) {
      if (destroyed || !payload) return;
      if (payload.roomCode && payload.roomCode !== roomCode) return;
      if (payload.matchId && payload.matchId !== matchId) return;
      if (typeof payload.serverNow === 'number') offset = payload.serverNow - Date.now();
      if (!ended) {
        if (endedInfo) return;
        if (payload.state) ingestState(payload.state, payload.version);
        return;
      }
      endedInfo = payload;
      if (payload.state) ingestState(payload.state, null);
      renderEnded(payload);
      if (!payload.aborted && PV.progression) PV.progression.refresh().catch(() => {});
    }

    /* ---------------- end overlay ---------------- */
    function renderEnded(ev) {
      if (destroyed || !overlayEl) return;
      const results = Array.isArray(ev.results) ? ev.results : [];
      const reasonText = PV.RESULT_REASONS[ev.reason] || '';
      if (ev.aborted) {
        overlayEl.hidden = false;
        overlayEl.innerHTML = `<div class="onl-result-card">
          <div class="onl-result-head">
            <div class="onl-result-kicker">PARTIDA CANCELADA</div>
            <div class="onl-result-title">SIN RESULTADOS</div>
            <div class="onl-result-sub">${PV.esc(reasonText || 'La partida no llegó a terminar.')}</div>
          </div>
          <div class="onl-result-note">${PV.icon('clock', 12)} Volviendo al lobby de la sala…</div>
        </div>`;
        ctx.sfx('click');
        return;
      }
      const mine = results.find(r => r.userId === meId) || null;
      const winAchievement = { stop: 'stop_win', trivia: 'trivia_win', connect4: 'connect4_win' }[gameId];
      if (mine && mine.outcome === 'win' && winAchievement) PV.unlock(winAchievement);
      let title = 'PARTIDA TERMINADA';
      if (mine && mine.outcome === 'win') title = '¡VICTORIA!';
      else if (mine && mine.outcome === 'draw') title = 'EMPATE';
      else if (mine && mine.outcome === 'dnf') title = 'PARTIDA ABANDONADA';
      else if (mine && mine.outcome === 'loss') title = 'FIN DE LA PARTIDA';
      overlayEl.hidden = false;
      overlayEl.innerHTML = `<div class="onl-result-card ${mine && mine.outcome === 'win' ? 'holo-border holo-sheen' : ''}">
        <div class="onl-result-head">
          <div class="onl-result-kicker">${PV.esc(game.title || gameId)} · RESULTADOS OFICIALES</div>
          <div class="onl-result-title">${title}</div>
          ${reasonText ? `<div class="onl-result-sub">${PV.esc(reasonText)}</div>` : ''}
        </div>
        ${PV.renderResultsRows(results, meId)}
        <div class="onl-result-note">${PV.icon('clock', 12)} La sala vuelve al lobby: prepárate para la revancha.</div>
      </div>`;
      if (mine && mine.outcome === 'win') ctx.sfx('win');
      else if (mine && (mine.outcome === 'draw' || mine.outcome === 'dnf')) ctx.sfx('click');
      else ctx.sfx('lose');
    }

    /* ---------------- socket wiring ---------------- */
    const onState = p => applyEvent(p, false);
    const onEnded = p => applyEvent(p, true);
    const onEvent = p => {
      if (destroyed || !p || !view || typeof view.event !== 'function') return;
      if (p.roomCode && p.roomCode !== roomCode) return;
      if (p.matchId && p.matchId !== matchId) return;
      try { view.event(p); } catch (e) { console.error('[online view event]', e); }
    };
    if (socket && typeof socket.on === 'function') {
      socket.on('game:state', onState);
      socket.on('game:ended', onEnded);
      socket.on('game:event', onEvent);
    }
    const detach = () => {
      if (socket && typeof socket.off === 'function') {
        socket.off('game:state', onState);
        socket.off('game:ended', onEnded);
        socket.off('game:event', onEvent);
      }
    };

    /* ---------------- boot: load the game view module on demand ---------------- */
    PV.loadOnlineGame(gameId).then(ok => {
      if (destroyed) return;
      const factory = ok && window.PV_ONLINE_GAMES && window.PV_ONLINE_GAMES[gameId];
      if (typeof factory !== 'function') {
        loadingError = 'No se pudo cargar el minijuego online.';
        mountEl.innerHTML = `<div class="onl-error">${PV.icon('close', 22)}<span>NO SE PUDO CARGAR EL MINIJUEGO ONLINE</span></div>`;
        return;
      }
      try {
        view = factory(ctx) || null;
      } catch (e) {
        console.error('[online view init]', e);
        loadingError = 'No se pudo iniciar el minijuego online.';
        mountEl.innerHTML = `<div class="onl-error">${PV.icon('close', 22)}<span>NO SE PUDO INICIAR EL MINIJUEGO ONLINE</span></div>`;
        return;
      }
      if (destroyed) return;
      if (state) {
        renderPlayers();
        try { if (view && typeof view.update === 'function') view.update(state, null); } catch (e) { console.error('[online view update]', e); }
      }
      if (endedInfo) renderEnded(endedInfo);
      else sync();
    }).catch(e => {
      if (destroyed) return;
      console.error('[online load]', e);
      loadingError = 'No se pudo cargar el minijuego online.';
      mountEl.innerHTML = `<div class="onl-error">${PV.icon('close', 22)}<span>NO SE PUDO CARGAR EL MINIJUEGO ONLINE</span></div>`;
    });

    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        detach();
        if (view && typeof view.destroy === 'function') {
          try { view.destroy(); } catch (e) { console.error('[online view destroy]', e); }
        }
        view = null;
        try { host.innerHTML = ''; } catch (e) { /* host may be gone */ }
      }
    };
  };

  /* =====================================================================
     SHARED DRAWING PAD (online drawing views: Dibuja y Adivina, Teléfono)
     Draws on a <canvas> in normalized 0–1000 coordinates using the same
     [x1,y1,x2,y2,color,width] segments the server validates. It is only a
     capture surface: rules, persistence and undo authority stay on the server.
     - onBatch(batch, { append }): batches of ≤40 segments as they are drawn
       (append=false starts a new stroke, true extends it).
     - onUndo / onClear: optional hooks; without them the pad edits locally.
     - reload(lines): replace local drawing with an authoritative flat list.
     ===================================================================== */
  const DPAD_LIMIT = 320, DPAD_BATCH = 40;
  const DPAD_WIDTHS = [2, 5, 10];
  const DPAD_PALETTE = ['#f4f7ff', '#0a0c1c', '#ff5c7a', '#ffb347', '#ffe93c', '#9dff3c', '#22e6ff', '#9d4dff'];

  PV.DPAD_MAX_LINES = DPAD_LIMIT;

  PV.createDrawPad = function (root, options) {
    const opts = options || {};
    const palette = Array.isArray(opts.colors) && opts.colors.length >= 8 ? opts.colors.slice(0, 8) : DPAD_PALETTE.slice();
    const widths = Array.isArray(opts.widths) && opts.widths.length ? opts.widths.slice(0, 4) : DPAD_WIDTHS.slice();
    const maxLines = Math.min(Number(opts.maxLines) || DPAD_LIMIT, DPAD_LIMIT);
    const batchSize = Math.max(1, Math.min(Number(opts.batchSize) || DPAD_BATCH, DPAD_BATCH));
    const showToolbar = opts.toolbar !== false;
    let color = Math.min(1, palette.length - 1);
    let width = widths[Math.min(1, widths.length - 1)];
    let strokes = [];
    let lineCount = 0;
    let current = null;
    let activePointer = null;
    let lastPt = null;
    let pendingBatch = [];
    let batchTimer = 0;
    let firstFlush = true;
    let enabled = opts.disabled !== true;
    let limitNotified = false;
    let destroyed = false;

    root.innerHTML = `<div class="dpad">
      ${showToolbar ? `<div class="dpad-tools">
        <div class="dpad-colors" role="group" aria-label="Colores">${palette.map((c, i) => `<button class="dpad-swatch${i === color ? ' on' : ''}" type="button" data-dpad-color="${i}" style="--sw:${PV.esc(c)}" aria-label="Color ${i + 1}" aria-pressed="${i === color}"></button>`).join('')}</div>
        <div class="dpad-widths" role="group" aria-label="Grosor">${widths.map(w => `<button class="dpad-width${w === width ? ' on' : ''}" type="button" data-dpad-width="${w}" aria-label="Grosor ${w}" aria-pressed="${w === width}"><i style="width:${Math.min(16, Math.max(5, w * 1.5))}px;height:${Math.min(16, Math.max(5, w * 1.5))}px"></i></button>`).join('')}</div>
        <div class="dpad-actions">
          <button class="dpad-btn" type="button" data-dpad-undo>${PV.icon('left', 11)} DESHACER</button>
          <button class="dpad-btn" type="button" data-dpad-clear>${PV.icon('close', 11)} BORRAR</button>
        </div>
      </div>` : ''}
      <div class="dpad-stage"><canvas class="dpad-canvas" aria-label="Lienzo de dibujo"></canvas></div>
    </div>`;
    const canvas = root.querySelector('.dpad-canvas');
    const wrap = root.querySelector('.dpad');
    const c2d = canvas.getContext('2d');

    function emitChange() {
      if (opts.onChange) { try { opts.onChange(); } catch (e) { console.error('[drawpad change]', e); } }
    }
    function emitLimit() {
      if (limitNotified) return;
      limitNotified = true;
      if (opts.onLimit) { try { opts.onLimit(maxLines); } catch (e) { console.error('[drawpad limit]', e); } }
    }
    function pixelRatio() {
      const dpr = window.devicePixelRatio || 1;
      return document.body.classList.contains('perf-mode') ? 1 : Math.min(dpr, 2);
    }
    function ensureSize() {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      if (!W || !H) return null;
      const dpr = pixelRatio();
      const pw = Math.max(1, Math.round(W * dpr)), ph = Math.max(1, Math.round(H * dpr));
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { W, H };
    }
    function drawSeg(seg) {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      if (!W || !H) return;
      const k = Math.min(W, H) / 1000;
      c2d.lineCap = 'round';
      c2d.lineJoin = 'round';
      c2d.strokeStyle = palette[seg[4]] || '#fff';
      c2d.lineWidth = Math.max(1.2, seg[5] * k * 2.4);
      c2d.beginPath();
      c2d.moveTo(seg[0] / 1000 * W, seg[1] / 1000 * H);
      c2d.lineTo(seg[2] / 1000 * W, seg[3] / 1000 * H);
      c2d.stroke();
    }
    function redraw() {
      if (destroyed || !c2d) return;
      const size = ensureSize();
      if (!size) return;
      c2d.clearRect(0, 0, size.W, size.H);
      for (const s of strokes) for (const seg of s) drawSeg(seg);
    }
    function flat() {
      const out = [];
      for (const s of strokes) for (const seg of s) out.push(seg.slice());
      return out;
    }
    function roundCoord(v) { return Math.max(0, Math.min(1000, Math.round(v))); }
    function toNorm(e) {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return { x: 0, y: 0 };
      return { x: roundCoord((e.clientX - r.left) / r.width * 1000), y: roundCoord((e.clientY - r.top) / r.height * 1000) };
    }
    function flushBatch() {
      if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
      if (!pendingBatch.length) return;
      const batch = pendingBatch.map(seg => seg.slice());
      const append = !firstFlush;
      pendingBatch = [];
      firstFlush = false;
      if (opts.onBatch) {
        try { opts.onBatch(batch, { append }); } catch (e) { console.error('[drawpad batch]', e); }
      }
    }
    function scheduleFlush() {
      if (batchTimer || !pendingBatch.length) return;
      batchTimer = setTimeout(() => { batchTimer = 0; flushBatch(); }, 140);
    }
    function addSegment(a, b) {
      if (!current) return false;
      if (lineCount >= maxLines) { emitLimit(); return false; }
      const seg = [a.x, a.y, b.x, b.y, color, width];
      current.push(seg);
      lineCount++;
      pendingBatch.push(seg);
      drawSeg(seg);
      if (pendingBatch.length >= batchSize) flushBatch();
      else scheduleFlush();
      if (lineCount >= maxLines) emitLimit();
      emitChange();
      return true;
    }

    function onDown(e) {
      if (!enabled || destroyed || activePointer != null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      ensureSize();
      flushBatch(); // leftover batches from the previous stroke keep append=true
      activePointer = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      firstFlush = true;
      current = [];
      strokes.push(current);
      lastPt = toNorm(e);
    }
    function onMove(e) {
      if (activePointer !== e.pointerId || !current) return;
      e.preventDefault();
      const pt = toNorm(e);
      if (pt.x === lastPt.x && pt.y === lastPt.y) return;
      addSegment(lastPt, pt);
      lastPt = pt;
    }
    function onUp(e) {
      if (activePointer !== e.pointerId) return;
      if (current && current.length === 0 && lastPt) {
        /* Click/tap without dragging draws a small dot. */
        const a = lastPt;
        const b = { x: a.x >= 997 ? 997 : Math.min(1000, a.x + 3), y: a.y };
        addSegment(a, b);
      }
      activePointer = null;
      current = null;
      lastPt = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      flushBatch();
    }

    function popStroke() {
      if (activePointer != null || !strokes.length) return false;
      const removed = strokes.pop();
      lineCount = Math.max(0, lineCount - removed.length);
      limitNotified = false;
      redraw();
      emitChange();
      return true;
    }
    function clearLocal() {
      if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
      pendingBatch = [];
      if (activePointer != null) { activePointer = null; current = null; lastPt = null; }
      strokes = [];
      lineCount = 0;
      limitNotified = false;
      redraw();
      emitChange();
    }
    function reload(lines) {
      if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
      pendingBatch = [];
      activePointer = null;
      current = null;
      lastPt = null;
      firstFlush = true;
      strokes = [];
      lineCount = 0;
      limitNotified = false;
      const src = Array.isArray(lines) ? lines : [];
      for (const raw of src) {
        if (!Array.isArray(raw) || raw.length !== 6) continue;
        if (lineCount >= maxLines) break;
        strokes.push([raw.slice()]);
        lineCount++;
      }
      redraw();
    }
    function matches(lines) {
      const a = flat();
      const b = Array.isArray(lines) ? lines : [];
      if (a.length !== b.length) return false;
      const sa = JSON.stringify(a), sb = JSON.stringify(b);
      return sa === sb;
    }
    function setEnabled(on) {
      enabled = !!on && !destroyed;
      if (!enabled && activePointer != null) {
        if (current && current.length === 0) strokes.pop();
        activePointer = null;
        current = null;
        lastPt = null;
        flushBatch();
      }
      for (const node of [root, wrap]) {
        if (!node) continue;
        node.classList.toggle('is-disabled', !enabled);
        node.classList.toggle('is-readonly', !enabled);
      }
      canvas.setAttribute('aria-disabled', String(!enabled));
      const t = root.querySelector('.dpad-tools');
      if (t) t.hidden = !enabled;
      root.querySelectorAll('.dpad-tools button').forEach(b => { b.disabled = !enabled; });
    }
    function onRootClick(e) {
      const sw = e.target.closest('[data-dpad-color]');
      if (sw) {
        if (!enabled) return;
        color = Math.max(0, Math.min(palette.length - 1, Number(sw.dataset.dpadColor) || 0));
        root.querySelectorAll('[data-dpad-color]').forEach(b => {
          const on = Number(b.dataset.dpadColor) === color;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        return;
      }
      const wb = e.target.closest('[data-dpad-width]');
      if (wb) {
        if (!enabled) return;
        width = widths.includes(Number(wb.dataset.dpadWidth)) ? Number(wb.dataset.dpadWidth) : width;
        root.querySelectorAll('[data-dpad-width]').forEach(b => {
          const on = Number(b.dataset.dpadWidth) === width;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        return;
      }
      if (e.target.closest('[data-dpad-undo]')) {
        if (!enabled || activePointer != null) return;
        flushBatch();
        if (opts.onUndo) opts.onUndo(api);
        else popStroke();
        return;
      }
      if (e.target.closest('[data-dpad-clear]')) {
        if (!enabled || activePointer != null) return;
        flushBatch();
        if (opts.onClear) opts.onClear(api);
        else clearLocal();
      }
    }

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    root.addEventListener('click', onRootClick);
    let ro = null;
    const onWinResize = () => redraw();
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => { if (!destroyed) redraw(); });
      ro.observe(canvas);
    } else {
      window.addEventListener('resize', onWinResize);
    }

    const api = {
      flat, reload, matches, popStroke, clearLocal, setEnabled, redraw,
      isDrawing() { return activePointer != null; },
      hasPending() { return activePointer != null || pendingBatch.length > 0 || batchTimer !== 0; },
      count() { return lineCount; },
      enabled() { return enabled; },
      maxLines,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
        if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } }
        window.removeEventListener('resize', onWinResize);
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
        root.removeEventListener('click', onRootClick);
        strokes = []; pendingBatch = []; current = null;
      }
    };
    setEnabled(enabled);
    return api;
  };

  PV.createAdvancedDrawPad = function (root, options) {
    const opts = options || {};
    const palette = Array.isArray(opts.colors) && opts.colors.length ? opts.colors.slice() : DPAD_PALETTE.slice();
    const maxLines = Math.min(Number(opts.maxLines) || DPAD_LIMIT, DPAD_LIMIT);
    let destroyed = false, enabled = opts.disabled !== true, activePointer = null;
    let tool = 'pencil', colorIndex = Math.min(1, palette.length - 1), width = 5, start = null, last = null;
    let strokes = [], redo = [], customHex = null;
    let recent = [], favorites = [];
    try { recent = JSON.parse(localStorage.getItem('pv-draw-recent') || '[]').slice(0, 6); favorites = JSON.parse(localStorage.getItem('pv-draw-favorites') || '[]').slice(0, 8); } catch (e) {}

    root.innerHTML = `<div class="dpad adpad">
      <div class="adpad-tools">
        <div class="adpad-toolrow" role="toolbar" aria-label="Herramientas">
          ${[['pencil','Lápiz'],['line','Línea'],['rect','Rectángulo'],['square','Cuadrado'],['circle','Círculo'],['oval','Óvalo'],['eraser','Borrador'],['fill','Relleno']].map(v =>
            `<button type="button" class="adpad-tool${v[0] === tool ? ' on' : ''}" data-ad-tool="${v[0]}" title="${v[1]}">${v[1]}</button>`).join('')}
        </div>
        <div class="adpad-controls">
          <label class="adpad-width">Grosor <input data-ad-width type="range" min="1" max="24" value="${width}" aria-label="Grosor"><b data-ad-width-val>${width}</b><i data-ad-preview></i></label>
          <div class="adpad-colors" aria-label="Paleta">${palette.map((c,i) => `<button type="button" class="dpad-swatch ${i === colorIndex ? 'on' : ''}" data-ad-color="${i}" style="--sw:${PV.esc(c)}" aria-label="Color ${i+1}"></button>`).join('')}
            <label class="adpad-custom" title="Color personalizado"><input type="color" data-ad-custom value="#22e6ff" aria-label="Color personalizado"></label>
          </div>
        </div>
        <div class="adpad-lists"><span>Recientes</span><div data-ad-recent></div><span>Favoritos</span><div data-ad-favorites></div></div>
        <div class="adpad-actions">
          <span class="adpad-status" data-ad-status>PINCEL · <i></i> · 5</span>
          <button type="button" class="dpad-btn" data-ad-undo>Deshacer</button>
          <button type="button" class="dpad-btn" data-ad-redo disabled>Rehacer</button>
          <button type="button" class="dpad-btn" data-ad-clear>Limpiar</button>
        </div>
      </div>
      <div class="dpad-stage"><canvas class="dpad-canvas" aria-label="Lienzo de dibujo avanzado"></canvas></div>
    </div>`;
    const canvas = root.querySelector('canvas'), wrap = root.querySelector('.dpad');
    const ctx = canvas.getContext('2d');

    function size() {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(r.width*dpr), h = Math.round(r.height*dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width=w; canvas.height=h; }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      return { w:r.width,h:r.height };
    }
    function norm(e) {
      const r=canvas.getBoundingClientRect();
      return {x:Math.max(0,Math.min(1000,Math.round((e.clientX-r.left)/r.width*1000))), y:Math.max(0,Math.min(1000,Math.round((e.clientY-r.top)/r.height*1000)))};
    }
    function colorOf(seg) { return palette[seg[4]] || '#fff'; }
    function drawSeg(seg) {
      const r=canvas.getBoundingClientRect(); if(!r.width) return;
      ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round'; ctx.strokeStyle=colorOf(seg); ctx.lineWidth=Math.max(1,seg[5]*Math.min(r.width,r.height)/1000*2.4);
      ctx.beginPath(); ctx.moveTo(seg[0]/1000*r.width,seg[1]/1000*r.height); ctx.lineTo(seg[2]/1000*r.width,seg[3]/1000*r.height); ctx.stroke(); ctx.restore();
    }
    function redraw(preview) {
      if(destroyed) return;
      const s=size(); if(!s) return;
      ctx.clearRect(0,0,s.w,s.h); ctx.fillStyle='#f6f2ea'; ctx.fillRect(0,0,s.w,s.h);
      for(const stroke of strokes) for(const seg of stroke) drawSeg(seg);
      if(preview) drawSeg(preview);
    }
    function flatCount(){ return strokes.reduce((n,s)=>n+s.length,0); }
    let pendingSegments = [], flushTimer = 0, sentStroke = false;
    function emitBatch(batch, append = false) {
      if (!opts.onBatch) return;
      for (let i = 0; i < batch.length; i += 40) opts.onBatch(batch.slice(i, i + 40), { append: append || i > 0 });
    }
    function flushSegments() {
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = 0; }
      if (!pendingSegments.length) return;
      const batch = pendingSegments; pendingSegments = [];
      emitBatch(batch, sentStroke); sentStroke = true;
    }
    function addStroke(batch) {
      if(!batch.length) return;
      if(flatCount()+batch.length>maxLines){ if(opts.onLimit) opts.onLimit(maxLines); return; }
      strokes.push(batch.map(x=>x.slice())); redo=[]; emitBatch(batch); redraw();
      root.querySelector('[data-ad-redo]').disabled=true;
    }
    function seg(a,b,c=width) { return [a.x,a.y,b.x,b.y,colorIndex,c]; }
    function shapeSegments(a,b) {
      const out=[];
      if(tool==='line') out.push(seg(a,b));
      if(tool==='rect'||tool==='square') {
        let bx=b.x, by=b.y;
        if(tool==='square'){const d=Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y)); bx=a.x+(b.x>=a.x?d:-d); by=a.y+(b.y>=a.y?d:-d);}
        out.push(seg(a,{x:bx,y:a.y}),seg({x:bx,y:a.y},{x:bx,y:by}),seg({x:bx,y:by},{x:a.x,y:by}),seg({x:a.x,y:by},a));
      }
      if(tool==='circle'||tool==='oval') {
        const cx=(a.x+b.x)/2, cy=(a.y+b.y)/2, rx=Math.abs(b.x-a.x)/2, ry=tool==='circle'?rx:Math.abs(b.y-a.y)/2;
        for(let i=0;i<32;i++){const p=i/32*Math.PI*2,n=(i+1)/32*Math.PI*2;out.push([Math.round(cx+Math.cos(p)*rx),Math.round(cy+Math.sin(p)*ry),Math.round(cx+Math.cos(n)*rx),Math.round(cy+Math.sin(n)*ry),colorIndex,width]);}
      }
      return out;
    }
    function updateStatus(){
      const names={pencil:'LÁPIZ',line:'LÍNEA',rect:'RECTÁNGULO',square:'CUADRADO',circle:'CÍRCULO',oval:'ÓVALO',eraser:'BORRADOR',fill:'RELLENO'};
      root.querySelector('[data-ad-status]').innerHTML=`${names[tool]} · <i style="background:${customHex||palette[colorIndex]}"></i> · ${width}`;
      root.querySelector('[data-ad-width-val]').textContent=width;
      const prev=root.querySelector('[data-ad-preview]'); prev.style.height=Math.min(24,Math.max(3,width))+'px'; prev.style.background=tool==='eraser'?'#fff':(customHex||palette[colorIndex]);
    }
    function storeList(key,value){ try{localStorage.setItem(key,JSON.stringify(value.slice(0,8)));}catch(e){} }
    function renderLists(){
      const rr=root.querySelector('[data-ad-recent]'), ff=root.querySelector('[data-ad-favorites]');
      rr.innerHTML=recent.map(c=>`<button type="button" data-ad-pick="${PV.esc(c)}" style="background:${PV.esc(c)}" aria-label="${PV.esc(c)}"></button>`).join('');
      ff.innerHTML=favorites.map(c=>`<button type="button" data-ad-pick="${PV.esc(c)}" style="background:${PV.esc(c)}" aria-label="${PV.esc(c)}"></button>`).join('');
    }
    function setCustom(hex){
      customHex=hex; let best=0,bv=Infinity;
      const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
      const a=rgb(hex);
      palette.forEach((p,i)=>{const b=rgb(p),d=a.reduce((n,v,k)=>n+(v-b[k])**2,n=0);if(d<bv){bv=d;best=i;}});
      colorIndex=best;
      customHex=palette[best];
      root.querySelectorAll('[data-ad-color]').forEach(b=>b.classList.toggle('on',Number(b.dataset.adColor)==best));
      recent=[customHex,...recent.filter(c=>c!==customHex)].slice(0,6); storeList('pv-draw-recent',recent); renderLists(); updateStatus();
    }
    function nearestPick(hex){customHex=hex; setCustom(hex);}
    function floodFill(pt){
      const W=160,H=120,off=document.createElement('canvas'); off.width=W;off.height=H; const o=off.getContext('2d');
      o.fillStyle='#f6f2ea';o.fillRect(0,0,W,H);
      for(const stroke of strokes) for(const segm of stroke){o.strokeStyle=colorOf(segm);o.lineWidth=Math.max(.5,segm[5]*.18);o.beginPath();o.moveTo(segm[0]/1000*W,segm[1]/1000*H);o.lineTo(segm[2]/1000*W,segm[3]/1000*H);o.stroke();}
      const img=o.getImageData(0,0,W,H),d=img.data,sx=Math.max(0,Math.min(W-1,Math.round(pt.x/1000*W))),sy=Math.max(0,Math.min(H-1,Math.round(pt.y/1000*H)));
      const idx=(sy*W+sx)*4,target=[d[idx],d[idx+1],d[idx+2],d[idx+3]], fill=[...palette[colorIndex].match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)?.slice(1).map(v=>parseInt(v,16))||[248,248,242],255];
      if(target.every((v,i)=>v===fill[i])) return;
      const seen=new Uint8Array(W*H),q=[[sx,sy]];
      while(q.length){
        const p=q.pop(),x=p[0],y=p[1],i=(y*W+x)*4;
        if(seen[y*W+x] || Math.abs(d[i]-target[0])+Math.abs(d[i+1]-target[1])+Math.abs(d[i+2]-target[2])+Math.abs(d[i+3]-target[3])>30) continue;
        seen[y*W+x]=1;
        d[i]=fill[0];d[i+1]=fill[1];d[i+2]=fill[2];d[i+3]=255;
        [[1,0],[-1,0],[0,1],[0,-1]].forEach(v=>{const nx=x+v[0],ny=y+v[1];if(nx>=0&&ny>=0&&nx<W&&ny<H&&!seen[ny*W+nx])q.push([nx,ny]);});
      }
      o.putImageData(img,0,0);o.drawImage(off,0,0);
      const runs=[];
      for(let y=0;y<H;y++){let x=0;while(x<W){while(x<W&&seen[y*W+x])x++;if(x>=W)break;const start=x;while(x<W&&!seen[y*W+x])x++;} }
      // Build runs from painted pixels directly so fills of enclosed areas remain bounded.
      for(let y=0;y<H;y++){
        let start=-1;
        for(let x=0;x<=W;x++){const p=x<W&&seen[y*W+x]===1; if(p&&start<0)start=x;if((!p||x===W)&&start>=0){runs.push([start,y,x-1,y]);start=-1;}}
      }
      let selected=runs;
      if(runs.length>maxLines){selected=runs.filter((_,i)=>i%Math.ceil(runs.length/maxLines)==0).slice(0,maxLines);}
      const batch=selected.map(r=>[Math.round(r[0]/W*1000),Math.round(r[1]/H*1000),Math.round(r[2]/W*1000),Math.round(r[3]/H*1000),colorIndex,2]);
      addStroke(batch); redraw();
    }

    canvas.addEventListener('pointerdown',e=>{if(!enabled||activePointer!=null)return;if(e.pointerType==='mouse'&&e.button!==0)return;e.preventPreventDefault?.();e.preventDefault();activePointer=e.pointerId;try{canvas.setPointerCapture(e.pointerId);}catch(x){}
      const p=norm(e);start=p;last=p;
      if(tool==='fill'){floodFill(p);activePointer=null;return;}
      if(tool==='eraser'||tool==='pencil') { strokes.push([]); sentStroke = false; }
    });
    function move(e){if(activePointer!==e.pointerId||!start)return;e.preventDefault();const p=norm(e);
      if(tool==='eraser'||tool==='pencil'){
        const cur=strokes[strokes.length-1]; if(!cur)return;
        if(flatCount() >= maxLines) { flushSegments(); if(opts.onLimit) opts.onLimit(maxLines); return; }
        const s=[last.x,last.y,p.x,p.y,tool==='eraser'?0:colorIndex,width];
        cur.push(s); pendingSegments.push(s); last=p; drawSeg(s);
        if(pendingSegments.length>=40) flushSegments();
        else if(!flushTimer) flushTimer=setTimeout(flushSegments,140);
        return;
      }
      const preview = tool==='line' ? seg(start,p) : (shapeSegments(start,p)[0] || null);
      redraw(preview);
    }
    canvas.addEventListener('pointermove',move);
    function up(e){if(activePointer!==e.pointerId)return;activePointer=null;const p=norm(e);
      if(tool==='pencil'||tool==='eraser'){
        const cur=strokes[strokes.length-1];
        if(!cur || !cur.length) {
          if(cur) strokes.pop();
          if(flatCount()<maxLines) {
            const dot=[p.x,p.y,Math.min(1000,p.x+3),p.y,tool==='eraser'?0:colorIndex,width];
            strokes.push([dot]); pendingSegments.push(dot);
          }
        }
        redo=[]; flushSegments();
      }
      else if(tool==='line'||tool==='rect'||tool==='square'||tool==='circle'||tool==='oval'){const batch=shapeSegments(start,p);addStroke(batch);}
      start=null;last=null;redraw();
      try{canvas.releasePointerCapture(e.pointerId);}catch(x){}
    }
    canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);

    root.addEventListener('click',e=>{
      const tb=e.target.closest('[data-ad-tool]');if(tb){tool=tb.dataset.adTool;root.querySelectorAll('[data-ad-tool]').forEach(b=>b.classList.toggle('on',b===tb));updateStatus();return;}
      const cb=e.target.closest('[data-ad-color]');if(cb){colorIndex=Number(cb.dataset.adColor);customHex=null;root.querySelectorAll('[data-ad-color]').forEach(b=>b.classList.toggle('on',b===cb));updateStatus();return;}
      const pick=e.target.closest('[data-ad-pick]');if(pick){nearestPick(pick.dataset.adPick);return;}
      if(e.target.closest('[data-ad-undo]')){
        if(!strokes.length)return;const removed=strokes.pop();redo.push(removed);root.querySelector('[data-ad-redo]').disabled=false;
        if(opts.onUndo) opts.onUndo(api); redraw();return;
      }
      if(e.target.closest('[data-ad-redo]')){
        if(!redo.length)return;const restored=redo.pop();strokes.push(restored);root.querySelector('[data-ad-redo]').disabled=!redo.length;
        emitBatch(restored); redraw();return;
      }
      if(e.target.closest('[data-ad-clear]')){
        if(!strokes.length||!confirm('¿Limpiar todo el lienzo?'))return;redo=strokes.slice();strokes=[];root.querySelector('[data-ad-redo]').disabled=false;if(opts.onClear)opts.onClear(api);redraw();
      }
    });
    root.querySelector('[data-ad-width]').addEventListener('input',e=>{width=Number(e.target.value);updateStatus();});
    root.querySelector('[data-ad-custom]').addEventListener('input',e=>setCustom(e.target.value));
    root.querySelector('[data-ad-favorites]').addEventListener('dblclick',()=>{}); // reserved: favorites are toggled in the custom control
    root.querySelector('[data-ad-custom]').addEventListener('change',e=>{const c=e.target.value;if(!favorites.includes(c)){favorites=[c,...favorites].slice(0,8);storeList('pv-draw-favorites',favorites);}renderLists();});
    function onKey(e){if(!enabled||e.target.matches('input'))return;const k=e.key.toLowerCase();const map={p:'pencil',l:'line',r:'rect',s:'square',c:'circle',o:'oval',e:'eraser',f:'fill'};if(map[k]){tool=map[k];root.querySelectorAll('[data-ad-tool]').forEach(b=>b.classList.toggle('on',b.dataset.adTool===tool));updateStatus();}if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();root.querySelector('[data-ad-undo]').click();}if((e.ctrlKey||e.metaKey)&&k==='y'){e.preventDefault();root.querySelector('[data-ad-redo]').click();}}
    document.addEventListener('keydown',onKey);
    const onResize=()=>redraw();
    let ro=typeof ResizeObserver==='function'?new ResizeObserver(onResize):null;if(ro)ro.observe(canvas);else window.addEventListener('resize',onResize);

    const api={flat(){return strokes.flat().map(s=>s.slice());},reload(lines){strokes=[];(lines||[]).forEach(s=>Array.isArray(s)&&s.length===6&&strokes.push([s.slice()]));redraw();},matches(lines){return JSON.stringify(api.flat())===JSON.stringify(lines||[]);},popStroke(){if(!strokes.length)return false;strokes.pop();redraw();return true;},clearLocal(){strokes=[];redraw();},setEnabled(on){enabled=!!on;wrap.classList.toggle('is-disabled',!enabled);root.querySelectorAll('button,input').forEach(b=>b.disabled=!enabled);},isAdvanced(){return true;},isDrawing(){return activePointer!=null;},hasPending(){return activePointer!=null;},destroy(){if(destroyed)return;destroyed=true;document.removeEventListener('keydown',onKey);if(ro)ro.disconnect();},count(){return flatCount();}};
    const destroyPad=api.destroy;
    api.destroy=()=>{if(flushTimer)clearTimeout(flushTimer);pendingSegments=[];window.removeEventListener('resize',onResize);destroyPad();};
    renderLists();updateStatus();setTimeout(redraw,0);return api;
  };
})();

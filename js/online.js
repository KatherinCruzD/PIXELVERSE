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
    rounds_complete: 'Se completaron las 5 rondas.',
    not_enough_players: 'La partida terminó porque faltaban jugadores.',
    questions_complete: 'Se respondieron las 10 preguntas.',
    connect4_win: 'Cuatro en línea.',
    board_full: 'El tablero se llenó sin una línea de cuatro.',
    opponent_left: 'Tu rival abandonó la partida.',
    abandoned: 'Todos los jugadores abandonaron la partida.',
    start_failed: 'No se pudo iniciar la partida.',
    unknown_game: 'Minijuego desconocido.'
  };

  /* Online views are plain scripts loaded on demand (like solo minigames). This
     registry expands progressively as each game group is implemented. */
  PV.ONLINE_MODULES = { stop: true, trivia: true, connect4: true };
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
        <span class="onl-ava">${PV.sprite(r.avatar || 'robot')}</span>
        <span class="onl-rinfo"><b>${PV.esc(r.name || 'JUGADOR')}</b><span class="onl-rtags">${badges.join('')}</span></span>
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
        if (p.bastaPressed) tags.push('<span class="onl-tag basta">¡BASTA!</span>');
        if (p.isTurn && !endedInfo) tags.push('<span class="onl-tag turn">SU TURNO</span>');
        if (p.ready && !p.left) tags.push('<span class="onl-tag ok">LISTO</span>');
        if (p.submitted) tags.push('<span class="onl-tag ok">ENVIADO</span>');
        if (p.answered) tags.push('<span class="onl-tag ok">RESPONDIÓ</span>');
        if ((p.streak || 0) >= 2) tags.push(`<span class="onl-tag streak">RACHA x${p.streak}</span>`);
        const disc = p.disc === 1 ? '<span class="onl-disc d1" title="Ficha 1"></span>' : p.disc === 2 ? '<span class="onl-disc d2" title="Ficha 2"></span>' : '';
        const gain = (p.lastGain || 0) > 0 ? `<span class="onl-gain">+${PV.fmt(p.lastGain)}</span>` : '';
        return `<div class="onl-player ${isMe ? 'is-me' : ''} ${off ? 'is-off' : ''} ${(p.isTurn && !endedInfo) ? 'is-turn' : ''}">
          <span class="onl-pava">${PV.sprite(p.avatar || 'robot')}</span>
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
      let title = 'PARTIDA TERMINADA';
      if (mine && mine.outcome === 'win') title = '¡VICTORIA!';
      else if (mine && mine.outcome === 'draw') title = 'EMPATE';
      else if (mine && mine.outcome === 'dnf') title = 'PARTIDA ABANDONADA';
      else if (mine && mine.outcome === 'loss') title = 'FIN DE LA PARTIDA';
      overlayEl.hidden = false;
      overlayEl.innerHTML = `<div class="onl-result-card">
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
})();

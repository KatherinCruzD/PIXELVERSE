/* PIXELVERSE — online rooms UI (overrides the placeholder PV.views.rooms / PV.views.room).
   Talks to the authoritative server through PV.net (cookie session + Socket.IO).
   The browser only sends intents (create/join/ready/…); every room change is
   validated server-side and reflected back as a 'room:state' snapshot. */
(function () {
  'use strict';
  const PV = window.PV, D = PV.D, V = PV.views, net = PV.net;
  const icon = PV.icon, esc = PV.esc, $ = PV.$;

  const SESSION_PREFIX = 'pv_room_session_v1_';
  const ERRORS = {
    offline: 'Sin conexión con el servidor. Inténtalo de nuevo.',
    timeout: 'El servidor tardó demasiado en responder.',
    network: 'No se pudo conectar con el servidor.',
    rate_limited: 'Demasiadas acciones seguidas; espera un momento.',
    bad_code: 'Código inválido: usa 6 caracteres (sin 0, O, 1 ni I).',
    room_not_found: 'La sala no existe o se cerró.',
    room_full: 'La sala está llena.',
    kicked: 'Has sido expulsado de esta sala.',
    match_in_progress: 'La partida ya comenzó; espera a la próxima.',
    not_host: 'Solo el anfitrión puede hacer eso.',
    not_in_room: 'No estás en esta sala.',
    invalid_state: 'La sala cambió de estado; espera un momento.',
    no_game_selected: 'Elige un minijuego antes de iniciar.',
    not_enough_players: 'Se necesitan al menos 2 jugadores.',
    not_all_ready: 'Todos los jugadores deben estar listos.',
    players_disconnected: 'Hay jugadores desconectados; espera a que vuelvan.',
    invalid_game: 'Minijuego inválido.',
    invalid_max_players: 'Número de jugadores inválido para este minijuego.',
    too_many_players: 'Demasiados jugadores para este minijuego.',
    unsupported_game: 'Ese minijuego todavía no tiene modo online.',
    match_finished: 'La partida ya terminó.',
    no_active_game: 'No hay ninguna partida activa en esta sala.',
    stale_match: 'La partida cambió; espera un momento.',
    not_your_turn: 'Todavía no es tu turno.',
    invalid_column: 'Columna no válida.',
    column_full: 'Esa columna está llena.',
    wrong_phase: 'La fase actual no permite esa acción.',
    stale_question: 'Esa pregunta ya no está activa.',
    already_answered: 'Ya respondiste esta pregunta.',
    invalid_option: 'Opción no válida.',
    basta_called: 'La ronda ya está cerrada.',
    invalid_flag: 'No puedes impugnar esa respuesta.',
    empty_answer: 'Esa respuesta está vacía.',
    already_invalid: 'Esa respuesta ya no se puede impugnar.',
    left_match: 'Has abandonado esta partida.',
    start_failed: 'No se pudo iniciar la partida.',
    invalid_action: 'Acción no válida.',
    not_in_match: 'No participas en la partida activa.',
    cannot_kick_self: 'No puedes expulsarte a ti mismo.',
    rejoin_failed: 'No se pudo recuperar tu lugar en la sala.',
    stale_connection: 'Tu sesión de sala se abrió en otra pestaña.',
    unauthorized: 'Sesión no válida; vuelve a intentarlo.'
  };
  const errText = err => (err && (ERRORS[err.code] || err.message)) || 'Error inesperado';
  const toastErr = err => PV.toast({ title: 'NO SE PUDO COMPLETAR', msg: errText(err), icon: 'close', color: '#ff5c7a', duration: 3800 });
  const toastOk = (title, msg, ic, color) => PV.toast({ title, msg, icon: ic || 'check', color: color || 'var(--a3)' });

  /* ---------------- helpers ---------------- */
  function normalizeCode(raw) { return String(raw == null ? '' : raw).trim().toUpperCase(); }
  function validCode(code) { return /^[A-HJ-NP-Z2-9]{6}$/.test(code); }
  function inviteLink(code) {
    const cfg = window.PV_CONFIG || {};
    if (cfg.INVITE_MODE === 'backend' && cfg.API_URL) {
      return String(cfg.API_URL).replace(/\/+$/, '') + '/r/' + code;
    }
    if (cfg.INVITE_MODE === 'backend') {
      return location.origin + '/r/' + code;
    }
    return location.origin + '/#/room/' + code;
  }

  function saveSession(code, token) {
    try { sessionStorage.setItem(SESSION_PREFIX + code, JSON.stringify({ token })); } catch (e) { /* private mode */ }
  }
  function loadSession(code) {
    try {
      const raw = sessionStorage.getItem(SESSION_PREFIX + code);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data.token === 'string' && data.token ? data : null;
    } catch (e) { return null; }
  }
  function clearSession(code) {
    try { sessionStorage.removeItem(SESSION_PREFIX + code); } catch (e) { /* ignore */ }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fall through to legacy path */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function connChip(status) {
    const map = {
      connected: ['on', 'EN LÍNEA', 'wifi'],
      connecting: ['wait', 'CONECTANDO…', 'clock'],
      waking: ['wait', 'DESPERTANDO SERVIDOR…', 'clock'],
      disconnected: ['warn', 'RECONECTANDO…', 'wifi'],
      error: ['warn', 'SIN CONEXIÓN', 'wifi'],
      idle: ['wait', 'CONECTANDO…', 'clock']
    };
    const [cls, label, ic] = map[status] || map.idle;
    return `<span class="rm-conn ${cls}">${icon(ic, 12)} ${label}</span>`;
  }

  function gameTitle(id) {
    const g = id ? PV.gameById(id) : null;
    return g ? g.title : 'Sin minijuego';
  }

  /* Per-game capacity. Legacy games without explicit limits keep 2–8. */
  function gameLimits(gameId) {
    const g = gameId ? PV.gameById(gameId) : null;
    const min = Math.max(2, Number(g && g.minPlayers) || 2);
    const max = Math.max(min, Math.min(12, Number(g && g.maxPlayers) || 8));
    return { min, max };
  }
  function clampMax(gameId, n) {
    const l = gameLimits(gameId);
    const v = Math.round(Number(n) || 4);
    return Math.max(l.min, Math.min(l.max, v));
  }
  function maxOptionsHTML(gameId, current) {
    const l = gameLimits(gameId);
    const sel = clampMax(gameId, current);
    const out = [];
    for (let n = l.min; n <= l.max; n++) out.push(`<option value="${n}" ${n === sel ? 'selected' : ''}>${n === 1 ? '1 jugador' : n + ' jugadores'}</option>`);
    return out.join('');
  }
  function sortedGames() {
    return D.GAMES.slice().sort((a, b) => Number(!!b.online) - Number(!!a.online));
  }
  function gameOptionLabel(g) {
    return esc(g.title) + (g.online ? ' · ONLINE' : ' · SOLO SESIÓN');
  }
  function isOnlineRoom(r) {
    return !!(r && r.state === 'in_game' && r.match && PV.hasOnlineMode(r.gameId));
  }

  /* =====================================================================
     ROOMS HUB (#/rooms)
     ===================================================================== */
  function lobbyListHTML(rooms, loaded) {
    if (!loaded) return `<div class="rm-lobby-msg">${icon('clock', 15)} CARGANDO SALAS PÚBLICAS…</div>`;
    if (!rooms.length) return `<div class="rm-lobby-msg">${icon('users', 15)}<div><b>NO HAY SALAS PÚBLICAS ABIERTAS</b><span>Crea la tuya y comparte el código o el enlace.</span></div></div>`;
    return `<div class="rm-lobby">${rooms.map(r => {
      const canJoin = r.state === 'lobby';
      const g = r.gameId ? PV.gameById(r.gameId) : null;
      return `<div class="rm-lobby-row" style="--g1:${g ? g.color : '#2AD4E8'}">
        <div class="row" style="gap:12px;align-items:center;min-width:0">
          ${g ? `<span class="pop-thumb" style="width:62px;height:40px">${PV.cover(g)}</span>` : ''}
          <div class="rm-lobby-info">
            <b>${esc(g ? g.title : 'Sin minijuego')}</b>
            <span>Sala <code>${esc(r.code)}</code> · Anfitrión: ${esc(r.hostName || '—')}</span>
          </div>
        </div>
        <div class="rm-lobby-meta">
          <span class="rm-tag ${canJoin ? 'ready' : 'ingame'}">${canJoin ? 'EN LOBBY' : 'EN PARTIDA'}</span>
          <span class="rm-lobby-players">${icon('users', 12)} ${r.connected}/${r.maxPlayers}</span>
          <button class="btn btn-primary btn-sm" type="button" data-join-code="${esc(r.code)}" ${canJoin ? '' : 'disabled'}>${icon('door', 12)} ${canJoin ? 'UNIRSE' : 'EN CURSO'}</button>
        </div>
      </div>`;
    }).join('')}</div>`;
  }

  function roomsHTML(pref) {
    const onlineGames = D.GAMES.filter(g => PV.hasOnlineMode(g.id));
    const onlineNames = onlineGames.map(g => `<b>${esc(g.title)}</b>`).join(', ');
    const games = sortedGames();
    if (!PV.gameById(pref.gameId)) pref.gameId = (onlineGames[0] || D.GAMES[0]).id;
    return `
      <div class="page-head">
        <div>
          <div class="eyebrow"><span class="dot"></span> MULTIJUGADOR</div>
          <h1 class="page-title">SALAS <em>ONLINE</em></h1>
          <p class="page-sub">Crea una sala, comparte el código o el enlace y juega con amigos en tiempo real.</p>
        </div>
        <div class="row"><span id="rooms-conn">${connChip(net.status)}</span><a class="btn btn-ghost btn-sm" href="#/home">${icon('home', 13)} INICIO</a></div>
      </div>
      <div class="rm-note rm-note-top">${icon('shield', 16)}<span><b>PARTIDAS ONLINE REALES:</b> ${onlineNames || 'ningún minijuego todavía'}. El servidor valida jugadas, tiempos, puntuaciones y resultados. Los minijuegos marcados «SOLO SESIÓN» aún no tienen modo online: al iniciar solo se sincroniza la sesión de partida de la sala y se juegan en solitario.</span></div>
      <div class="rooms-grid">
        <div class="rooms-col">
          <section class="panel rm-panel">
            <div class="panel-title">${icon('plus', 16)} CREAR SALA</div>
            <form id="rm-create-form" class="rm-form" novalidate>
              <div class="rm-field">
                <label for="rm-game">MINIJUEGO</label>
                <div id="rm-game-preview" class="rm-game-preview"></div>
                <div class="select"><select id="rm-game">${games.map(g => `<option value="${g.id}" ${g.id === pref.gameId ? 'selected' : ''}>${gameOptionLabel(g)}</option>`).join('')}</select></div>
                <p class="rm-hint" id="rm-game-hint"></p>
              </div>
              <div class="rm-form-row">
                <div class="rm-field">
                  <label for="rm-vis">VISIBILIDAD</label>
                  <div class="select"><select id="rm-vis">
                    <option value="private" ${pref.isPublic ? '' : 'selected'}>PRIVADA (código/enlace)</option>
                    <option value="public" ${pref.isPublic ? 'selected' : ''}>PÚBLICA (listado)</option>
                  </select></div>
                </div>
                <div class="rm-field">
                  <label for="rm-max">JUGADORES</label>
                  <div class="select"><select id="rm-max">${maxOptionsHTML(pref.gameId, pref.maxPlayers)}</select></div>
                </div>
              </div>
              <button class="btn btn-primary" type="submit" id="rm-create-btn">${icon('users', 14)} CREAR SALA</button>
            </form>
          </section>
          <section class="panel rm-panel">
            <div class="panel-title">${icon('door', 16)} UNIRSE POR CÓDIGO</div>
            <form id="rm-join-form" class="rm-join" novalidate>
              <input id="rm-code" class="rm-code-input" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="ABC234" aria-label="Código de sala">
              <button class="btn btn-primary" type="submit" id="rm-join-btn">${icon('door', 14)} UNIRSE</button>
            </form>
            <p class="rm-hint">Introduce el código de 6 caracteres que te compartió el anfitrión.</p>
          </section>
        </div>
        <section class="panel rm-panel">
          <div class="panel-title">${icon('users', 16)} SALAS PÚBLICAS <span class="rm-count" id="rm-lobby-count"></span></div>
          <div id="rm-lobby-list">${lobbyListHTML([], false)}</div>
        </section>
      </div>`;
  }

  V.rooms = function () {
    const firstOnline = D.GAMES.find(g => PV.hasOnlineMode(g.id));
    const pref = V._roomsPrefs || (V._roomsPrefs = { gameId: (firstOnline || D.GAMES[0]).id, isPublic: false, maxPlayers: 4 });
    return { html: roomsHTML(pref), init: () => initRooms(pref) };
  };

  function initRooms(pref) {
    const connEl = $('#rooms-conn'), listEl = $('#rm-lobby-list'), countEl = $('#rm-lobby-count');
    const createForm = $('#rm-create-form'), joinForm = $('#rm-join-form'), codeInput = $('#rm-code');
    const gameSel = $('#rm-game'), maxSel = $('#rm-max'), gameHint = $('#rm-game-hint');
    let alive = true, busy = false, rooms = [], lobbyLoaded = false, socket = null;

    function refreshCreateGame() {
      if (!gameSel || !maxSel) return;
      const g = PV.gameById(gameSel.value);
      const previewEl = $('#rm-game-preview');
      if (previewEl && g) {
        previewEl.style.setProperty('--g1', g.color || '#2AD4E8');
        previewEl.innerHTML = `<span class="rm-game-preview-art">${PV.cover(g)}</span>
          <span class="rm-game-preview-info"><b>${esc(g.title)}</b><small>${esc(g.badge || '')} · ${PV.hasOnlineMode(g.id) ? 'Online autoritativo' : 'Solo sesión de sala'}</small></span>`;
      }
      maxSel.innerHTML = maxOptionsHTML(gameSel.value, Number(maxSel.value) || pref.maxPlayers);
      if (gameHint) {
        gameHint.textContent = g
          ? (PV.hasOnlineMode(g.id)
            ? 'Modo online real · ' + (g.minPlayers === g.maxPlayers ? g.minPlayers : g.minPlayers + '–' + g.maxPlayers) + ' jugadores.'
            : 'Sin modo online todavía: la sala solo sincroniza la sesión de partida; el minijuego se juega en solitario.')
          : '';
      }
    }
    if (gameSel) {
      gameSel.addEventListener('change', () => {
        pref.gameId = gameSel.value;
        refreshCreateGame();
      });
      refreshCreateGame();
    }

    const setConn = status => { if (alive && connEl) connEl.innerHTML = connChip(status); };
    const unsubStatus = net.onStatus(setConn);
    PV.onCleanup(() => {
      alive = false;
      unsubStatus();
      if (socket) socket.off('lobby:update', onLobby);
    });

    function onLobby(data) {
      if (!alive) return;
      rooms = (data && Array.isArray(data.rooms)) ? data.rooms : [];
      lobbyLoaded = true;
      renderLobby();
    }
    function renderLobby() {
      if (!alive) return;
      listEl.innerHTML = lobbyListHTML(rooms, lobbyLoaded);
      countEl.textContent = rooms.length ? String(rooms.length) : '';
    }
    async function refreshLobby() {
      try {
        const out = await net.request('lobby:list', {});
        if (!alive) return;
        rooms = Array.isArray(out.rooms) ? out.rooms : [];
      } catch (err) { /* keep previous list; connection chip already reflects status */ }
      if (!alive) return;
      lobbyLoaded = true;
      renderLobby();
    }

    async function goJoin(rawCode, btn) {
      const code = normalizeCode(rawCode);
      if (!validCode(code)) { toastErr({ code: 'bad_code' }); return; }
      if (busy) return;
      busy = true;
      if (btn) btn.disabled = true;
      try {
        await net.ready();
        const out = await net.request('room:join', { code });
        saveSession(out.room.code, out.token);
        PV.sfx('win');
        location.hash = '#/room/' + out.room.code;
      } catch (err) {
        if (alive) { toastErr(err); if (btn) btn.disabled = false; busy = false; }
      }
    }

    createForm.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      pref.gameId = $('#rm-game').value;
      pref.isPublic = $('#rm-vis').value === 'public';
      pref.maxPlayers = clampMax(pref.gameId, Number($('#rm-max').value) || 4);
      busy = true;
      const btn = $('#rm-create-btn');
      if (btn) btn.disabled = true;
      try {
        await net.ready();
        const out = await net.request('room:create', { gameId: pref.gameId, isPublic: pref.isPublic, maxPlayers: pref.maxPlayers });
        saveSession(out.room.code, out.token);
        PV.sfx('win');
        location.hash = '#/room/' + out.room.code;
      } catch (err) {
        if (alive) { toastErr(err); if (btn) btn.disabled = false; busy = false; }
      }
    });

    codeInput.addEventListener('input', () => {
      const v = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (codeInput.value !== v) codeInput.value = v;
    });
    joinForm.addEventListener('submit', e => {
      e.preventDefault();
      goJoin(codeInput.value, $('#rm-join-btn'));
    });
    listEl.addEventListener('click', e => {
      const b = e.target.closest('[data-join-code]');
      if (!b || b.disabled) return;
      PV.sfx('click');
      goJoin(b.dataset.joinCode, b);
    });

    (async () => {
      try {
        const sock = await net.ready();
        if (!alive) return;
        socket = sock;
        socket.on('lobby:update', onLobby);
        refreshLobby();
      } catch (err) {
        if (!alive) return;
        lobbyLoaded = true;
        listEl.innerHTML = `<div class="rm-lobby-msg rm-lobby-err">${icon('wifi', 15)}<div><b>SIN CONEXIÓN CON EL SERVIDOR</b><span>No se pudo cargar el listado de salas. Comprueba que el servidor esté encendido y vuelve a intentarlo.</span></div></div>`;
      }
    })();
  }

  /* =====================================================================
     ROOM VIEW (#/room/CODE)
     ===================================================================== */
  function roomShellHTML(code) {
    return `
      <div class="page-head">
        <div>
          <div class="eyebrow"><span class="dot"></span> SALA MULTIJUGADOR</div>
          <h1 class="page-title">SALA <em>${esc(code)}</em></h1>
          <p class="page-sub" id="rm-room-sub">Conectando con la sala…</p>
        </div>
        <div class="row"><span id="rm-room-conn">${connChip(net.status)}</span><a class="btn btn-ghost btn-sm" href="#/rooms">${icon('left', 12)} SALAS</a></div>
      </div>
      <div id="rm-room-root"><div class="panel rm-loading">${icon('clock', 16)} CARGANDO SALA…</div></div>`;
  }

  function deadHTML(kind) {
    const map = {
      not_found: ['search', 'SALA NO ENCONTRADA', 'La sala no existe, se cerró o el servidor gratuito se reinició tras estar inactivo.'],
      kicked: ['lock', 'TE EXPULSARON DE LA SALA', 'El anfitrión te sacó de esta sala. Puedes crear otra o unirte a una distinta.'],
      closed: ['door', 'SALA CERRADA', 'La sala se cerró porque el anfitrión salió o quedó inactiva.'],
      offline: ['wifi', 'SIN CONEXIÓN CON EL SERVIDOR', 'No se pudo contactar con el servidor. Comprueba tu conexión e inténtalo de nuevo.']
    };
    const [ic, title, text] = map[kind] || map.not_found;
    return `<section class="panel rm-prompt">
      <div class="rm-prompt-ico">${icon(ic, 34)}</div>
      <h2 class="rm-prompt-title">${title}</h2>
      <p class="rm-prompt-text">${text}</p>
      <div class="row rm-prompt-actions">
        <a class="btn btn-primary" href="#/rooms">${icon('users', 14)} IR A SALAS</a>
        <a class="btn btn-ghost" href="#/home">${icon('home', 13)} INICIO</a>
      </div>
    </section>`;
  }

  V.room = function (rawCode) {
    const code = normalizeCode(rawCode);
    if (!validCode(code)) return { html: deadHTML('not_found'), init: () => {} };
    return { html: roomShellHTML(code), init: () => initRoom(code) };
  };

  /* Honest panel with the selected game's rules, mode and limits (lobby). */
  function rulesPanelHTML(r) {
    const g = r && r.gameId ? PV.gameById(r.gameId) : null;
    if (!g) return '';
    const online = PV.hasOnlineMode(g.id);
    const rules = Array.isArray(g.rules) && g.rules.length
      ? `<ol class="rules-list">${g.rules.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`
      : '<p class="rm-hint">Este minijuego todavía no tiene reglas detalladas en el catálogo.</p>';
    const modeLine = online
      ? `Modo online real: ${g.minPlayers === g.maxPlayers ? g.minPlayers : g.minPlayers + '–' + g.maxPlayers} jugadores. El servidor valida las reglas, los tiempos, las puntuaciones y los resultados.`
      : 'Este minijuego aún no tiene modo online: la sala solo sincroniza la sesión de partida (inicio y fin). Puedes jugarlo en solitario desde su ficha.';
    return `<section class="panel rm-panel rm-rules-panel">
      <div class="panel-title">${icon('shield', 16)} CÓMO SE JUEGA
        <span class="rm-mode-pill ${online ? 'on' : 'off'}">${online ? 'ONLINE' : 'SOLO SESIÓN'}</span></div>
      ${rules}
      ${g.tip ? `<p class="rm-rules-tip">${icon('spark', 12)} <b>Consejo:</b> ${esc(g.tip)}</p>` : ''}
      <p class="rm-hint">${modeLine}</p>
    </section>`;
  }

  /* Official results of the last finished/aborted match (shown in the lobby). */
  function lastMatchHTML(r, me) {
    const lm = r && r.lastMatch;
    if (!lm) return '';
    const g = lm.gameId ? PV.gameById(lm.gameId) : null;
    const title = g ? g.title : gameTitle(lm.gameId);
    const when = lm.finishedAt ? new Date(lm.finishedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
    const head = `<div class="panel-title">${icon('trophy', 16)} RESULTADOS DE LA ÚLTIMA PARTIDA
      <span class="rm-count">${esc(title)}${when ? ' · ' + esc(when) : ''}</span></div>`;
    if (lm.status === 'aborted' || !Array.isArray(lm.results) || !lm.results.length) {
      const aborted = lm.status === 'aborted';
      const why = aborted
        ? (lm.reason === 'host_ended' ? ' La canceló el anfitrión.' : ' La partida no llegó a terminar.')
        : '';
      return `<section class="panel rm-panel onl-lastmatch is-aborted">
        ${head}
        <div class="rm-last-aborted">${icon('flag', 14)} ${aborted ? 'Partida cancelada sin resultados.' : 'Sesión de partida finalizada sin resultados.'}${why} La sala ya está en el lobby: pulsa «ESTOY LISTO» para empezar otra.</div>
      </section>`;
    }
    return `<section class="panel rm-panel onl-lastmatch" style="--g1:${g ? g.color : '#22e6ff'};--g2:${g ? g.color2 : '#ff2bd6'}">
      ${head}
      ${PV.renderResultsRows(lm.results, me.id)}
      <p class="rm-hint">La sala ya está en el lobby: pulsa «ESTOY LISTO» y que el anfitrión inicie la revancha.</p>
    </section>`;
  }

  /* Full-width shell for an authoritative online match. The generic controller
     (PV.mountOnlineGame) mounts the game view inside #rm-online-mount. */
  function onlineRoomHTML(r, isHost) {
    const g = PV.gameById(r.gameId) || { title: r.gameTitle || r.gameId, color: '#22e6ff', color2: '#ff2bd6' };
    const started = r.match && r.match.startedAt
      ? new Date(r.match.startedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
    const connected = r.players.filter(p => p.connected).length;
    return `<div class="onl-wrap" style="--g1:${g.color || '#22e6ff'};--g2:${g.color2 || '#ff2bd6'}">
      <div class="onl-top">
        <div class="onl-top-info">
          <div class="onl-eyebrow"><span class="dot"></span> PARTIDA ONLINE · SALA ${esc(r.code)}</div>
          <h2 class="onl-title">${esc(g.title)}</h2>
          <div class="onl-room-line">
            <button class="onl-code" type="button" data-rm="copy-code" title="Copiar código de sala">${icon('copy', 12)} ${esc(r.code)}</button>
            <span class="onl-meta" data-onl-room-conn>${icon('users', 12)} ${connected}/${r.players.length} conectados</span>
            ${started ? `<span class="onl-meta">${icon('play', 11)} inicio ${esc(started)}</span>` : ''}
          </div>
        </div>
        <div class="onl-top-actions">
          ${isHost ? `<button class="btn btn-ghost btn-sm" type="button" data-rm="end">${icon('flag', 12)} CANCELAR PARTIDA</button>` : ''}
          <button class="btn btn-ghost btn-sm" type="button" data-rm="leave">${icon('door', 12)} SALIR</button>
        </div>
      </div>
      <div id="rm-online-mount" class="onl-mount-box"><div class="onl-loading">${icon('clock', 16)} PREPARANDO PARTIDA…</div></div>
    </div>`;
  }

  function playerRowHTML(p, r, me, isHost) {
    const isMe = p.userId === me.id;
    const tags = [];
    if (p.isHost) tags.push(`<span class="rm-tag host">${icon('crown', 11)} ANFITRIÓN</span>`);
    if (isMe) tags.push('<span class="rm-tag me">TÚ</span>');
    if (!p.connected) tags.push('<span class="rm-tag off">DESCONECTADO</span>');
    else if (r.state === 'lobby') {
      if (p.ready) tags.push(`<span class="rm-tag ready">${icon('check', 11)} LISTO</span>`);
      else tags.push('<span class="rm-tag wait">ESPERANDO</span>');
    } else tags.push(`<span class="rm-tag ingame">${icon('play', 10)} EN PARTIDA</span>`);
    const canKick = isHost && !isMe && r.state === 'lobby';
    return `<div class="rm-player ${p.connected ? '' : 'is-off'} ${isMe ? 'is-me' : ''}">
      <span class="rm-ava" style="padding:0">${PV.avatar(isMe ? null : { ...(p.equipped || {}), avatar: p.avatar || 'astro', frame: p.equipped?.frame || 'default' })}</span>
      <div class="rm-pinfo"><b>${esc(p.name)}</b><div class="rm-tags">${tags.join('')}</div></div>
      ${canKick ? `<button class="icon-btn rm-kick" type="button" data-rm="kick" data-user="${esc(p.userId)}" title="Expulsar jugador" aria-label="Expulsar a ${esc(p.name)}">${icon('close', 14)}</button>` : ''}
    </div>`;
  }

  function actionsHTML(r, isHost, meP) {
    const connected = r.players.filter(p => p.connected).length;
    const everyoneReady = r.players.length >= r.minPlayers && connected === r.players.length && r.players.every(p => p.ready);
    let reason = '';
    if (!r.gameId) reason = 'Elige un minijuego en los ajustes de la sala.';
    else if (r.players.length < r.minPlayers) reason = 'Faltan jugadores: mínimo ' + r.minPlayers + '.';
    else if (connected < r.players.length) reason = 'Hay jugadores desconectados; espera a que vuelvan o expúlsalos.';
    else if (!everyoneReady) reason = 'Todos los jugadores deben pulsar «ESTOY LISTO».';
    const canStart = isHost && !reason;

    const readyBtn = `<button class="btn ${meP && meP.ready ? 'btn-ghost' : 'btn-primary'}" type="button" data-rm="ready" data-ready="${meP && meP.ready ? '0' : '1'}">${icon(meP && meP.ready ? 'close' : 'check', 14)} ${meP && meP.ready ? 'CANCELAR LISTO' : 'ESTOY LISTO'}</button>`;

    if (r.state === 'in_game') {
      const started = r.match && r.match.startedAt ? new Date(r.match.startedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
      return `
        <div class="rm-live">${icon('play', 14)} <b>PARTIDA EN CURSO</b>${r.gameTitle ? ' · ' + esc(r.gameTitle) : ''}${started ? ' · desde ' + esc(started) : ''}</div>
        <div class="rm-note">${icon('shield', 15)}<span><b>El modo online jugable todavía no está integrado.</b> Esta es la sesión de partida sincronizada de la sala: al finalizarla todos vuelven al lobby. Mientras tanto, el minijuego se puede jugar en solitario.</span></div>
        <div class="rm-actions">
          ${isHost ? `<button class="btn btn-primary" type="button" data-rm="end">${icon('flag', 14)} FINALIZAR PARTIDA</button>` : '<p class="rm-wait">Esperando a que el anfitrión finalice la partida…</p>'}
          ${r.gameId ? `<a class="btn btn-ghost" href="#/play/${esc(r.gameId)}">${icon('play', 12)} JUGAR EN SOLITARIO</a>` : ''}
        </div>`;
    }

    const online = !!r.gameId && PV.hasOnlineMode(r.gameId);
    const lobbyNote = online
      ? `<b>Modo online real.</b> Al iniciar, todos entran en la partida con reglas, tiempos y resultados validados por el servidor. Hacen falta al menos <b>${r.minPlayers}</b> jugadores listos y conectados.`
      : `<b>Este minijuego aún no tiene modo online.</b> «Iniciar partida» abre una sesión sincronizada de la sala (inicio y fin); el minijuego se juega en solitario mientras esperas. Su modo online llegará en próximas actualizaciones.`;
    return `
      <div class="rm-ready-row">
        <div class="rm-ready-state">${meP && meP.ready ? `${icon('check', 14)} Estás <b>listo</b>` : `${icon('clock', 14)} Aún no estás listo`}</div>
        ${readyBtn}
      </div>
      <div class="rm-note">${icon('shield', 15)}<span>${lobbyNote}</span></div>
      <div class="rm-actions">
        ${isHost
          ? `<button class="btn btn-primary" type="button" data-rm="start" ${canStart ? '' : 'disabled'}>${icon('play', 14)} ${online ? 'INICIAR PARTIDA' : 'INICIAR SESIÓN'}</button>
             <span class="rm-hint">${canStart ? 'Todo listo: puedes iniciar la partida.' : esc(reason)}</span>`
          : `<p class="rm-wait">${icon('clock', 13)} Esperando a que el anfitrión inicie la partida…</p>`}
      </div>`;
  }

  function settingsHTML(r, isHost) {
    const canEdit = isHost && r.state === 'lobby';
    const gameOpts = D.GAMES.map(g => `<option value="${g.id}" ${g.id === r.gameId ? 'selected' : ''}>${esc(g.title)}</option>`).join('');
    return `
      <div class="rm-field">
        <label for="rm-room-game">MINIJUEGO</label>
        <div class="select"><select id="rm-room-game" data-rm="game" ${canEdit ? '' : 'disabled'}>${r.gameId ? '' : '<option value="" selected>SIN MINIJUEGO</option>'}${gameOpts}</select></div>
        <p class="rm-hint">${canEdit ? 'Si lo cambias, todos vuelven a «esperando».' : (isHost ? 'Se puede cambiar en el lobby, no durante la partida.' : 'Solo el anfitrión puede cambiarlo.')}</p>
      </div>
      <div class="rm-field">
        <span class="rm-label">VISIBILIDAD</span>
        <div class="rm-vis-row">
          <span>${r.isPublic ? 'Sala pública: aparece en el listado de salas.' : 'Sala privada: solo se entra con código o enlace.'}</span>
          ${canEdit ? `<button class="btn btn-ghost btn-sm" type="button" data-rm="vis" data-public="${r.isPublic ? '0' : '1'}">${icon('lock', 12)} ${r.isPublic ? 'HACER PRIVADA' : 'HACER PÚBLICA'}</button>` : ''}
        </div>
      </div>`;
  }

  function initRoom(code) {
    const root = $('#rm-room-root'), subEl = $('#rm-room-sub'), connEl = $('#rm-room-conn');
    let alive = true, socket = null, room = null, me = null;
    let joined = false, dead = null, busy = false, needsRejoin = false, promptBusy = false;
    let onlineHandle = null, onlineKey = '';

    const handlers = [];
    function on(sock, ev, fn) { sock.on(ev, fn); handlers.push([ev, fn]); }
    const setConn = status => { if (alive && connEl) connEl.innerHTML = connChip(status); };
    const unsubStatus = net.onStatus(setConn);
    PV.onCleanup(() => {
      alive = false;
      destroyOnline();
      unsubStatus();
      if (socket) for (const [ev, fn] of handlers) socket.off(ev, fn);
    });

    /* ---------- authoritative online match controller ---------- */
    function destroyOnline() {
      if (onlineHandle) {
        try { onlineHandle.destroy(); } catch (e) { console.error('[online destroy]', e); }
        onlineHandle = null;
      }
      onlineKey = '';
    }
    function mountOnline(r) {
      const mountEl = $('#rm-online-mount');
      if (!mountEl || !r || !r.match) return;
      try {
        onlineHandle = PV.mountOnlineGame({
          host: mountEl,
          gameId: r.gameId,
          roomCode: r.code,
          matchId: r.match.id,
          me: net.user,
          socket,
          isHost: r.hostId === net.user.id,
          game: PV.gameById(r.gameId)
        });
      } catch (err) {
        console.error('[online mount]', err);
        mountEl.innerHTML = `<div class="onl-error">${icon('close', 22)}<span>NO SE PUDO INICIAR EL MINIJUEGO ONLINE</span></div>`;
      }
    }
    function updateOnlineShell(r) {
      const meta = root.querySelector('[data-onl-room-conn]');
      if (meta) meta.innerHTML = `${icon('users', 12)} ${r.players.filter(p => p.connected).length}/${r.players.length} conectados`;
    }

    /* ---------- rendering ---------- */
    function renderDead() {
      if (subEl) subEl.textContent = 'Sala no disponible.';
      root.innerHTML = deadHTML(dead || 'not_found');
    }

    function renderPrompt() {
      if (subEl) subEl.textContent = 'Invitación a la sala ' + code;
      const who = me ? esc(me.name) : 'invitado';
      root.innerHTML = `<section class="panel rm-prompt">
        <div class="rm-prompt-ico">${icon('door', 34)}</div>
        <h2 class="rm-prompt-title">UNIRSE A LA SALA ${esc(code)}</h2>
        <p class="rm-prompt-text">Vas a entrar como <b>${who}</b>. Si la partida ya comenzó, tendrás que esperar a la siguiente.</p>
        <div class="row rm-prompt-actions">
          <button class="btn btn-primary" type="button" data-rm="join" ${promptBusy ? 'disabled' : ''}>${icon('door', 14)} ${promptBusy ? 'ENTRANDO…' : 'UNIRSE A LA SALA'}</button>
          <a class="btn btn-ghost" href="#/rooms">${icon('left', 12)} VOLVER A SALAS</a>
        </div>
      </section>`;
    }

    function renderRoom() {
      const r = room;
      if (!r) return;
      const meP = r.players.find(p => p.userId === me.id) || null;
      const isHost = r.hostId === me.id;
      const invite = inviteLink(r.code);

      /* Online game with a server-authoritative engine: full-width match shell.
         Keep the mounted controller alive across room snapshots unless the match
         or the host role really changed. */
      if (isOnlineRoom(r)) {
        const key = [r.match.id, r.gameId, isHost ? 'h' : 'g', r.code].join('|');
        if (key !== onlineKey || !root.querySelector('#rm-online-mount')) {
          destroyOnline();
          if (subEl) subEl.textContent = 'Partida online en curso · ' + (r.isPublic ? 'Sala pública' : 'Sala privada') + ' · ' + (isHost ? 'Eres el anfitrión' : 'Eres jugador');
          root.innerHTML = onlineRoomHTML(r, isHost);
          onlineKey = key;
          mountOnline(r);
        } else {
          updateOnlineShell(r);
        }
        return;
      }
      destroyOnline();

      if (subEl) subEl.textContent = (r.isPublic ? 'Sala pública' : 'Sala privada') + ' · ' + (r.state === 'in_game' ? 'Partida en curso' : 'Esperando jugadores') + ' · ' + (isHost ? 'Eres el anfitrión' : 'Eres jugador');
      root.innerHTML = `
        <div class="rooms-grid">
          <div class="rooms-col">
            ${lastMatchHTML(r, me)}
            <section class="panel rm-panel">
              <div class="panel-title">${icon('users', 16)} JUGADORES <span class="rm-count">${r.players.length}/${r.maxPlayers}</span>
                <span class="rm-state ${r.state === 'in_game' ? 'ingame' : 'lobby'}">${r.state === 'in_game' ? icon('play', 11) + ' PARTIDA EN CURSO' : icon('clock', 11) + ' EN LOBBY'}</span></div>
              <div class="rm-players">${r.players.map(p => playerRowHTML(p, r, me, isHost)).join('')}</div>
              ${r.state === 'lobby' && r.players.length < r.maxPlayers ? `<div class="rm-empty-slot">${icon('plus', 14)}<span>Quedan plazas libres. Comparte el código <b>${esc(r.code)}</b> o el enlace de invitación.</span></div>` : ''}
            </section>
            <section class="panel rm-panel">
              <div class="panel-title">${icon('spark', 16)} ${r.state === 'in_game' ? 'PARTIDA' : 'LISTOS PARA JUGAR'}</div>
              ${actionsHTML(r, isHost, meP)}
            </section>
          </div>
          <div class="rooms-col">
            <section class="panel rm-panel">
              <div class="panel-title">${icon('copy', 16)} INVITAR</div>
              <div class="rm-code-box"><span class="rm-code-label">CÓDIGO DE SALA</span><b class="rm-code-big">${esc(r.code)}</b></div>
              <div class="rm-invite-actions">
                <button class="btn btn-primary btn-sm" type="button" data-rm="copy-code">${icon('copy', 12)} COPIAR CÓDIGO</button>
                <button class="btn btn-ghost btn-sm" type="button" data-rm="copy-link">${icon('copy', 12)} COPIAR ENLACE</button>
              </div>
              <p class="rm-hint">Comparte el código o este enlace: <code class="rm-link">${esc(invite)}</code></p>
            </section>
            <section class="panel rm-panel">
              <div class="panel-title">${icon('gear', 16)} AJUSTES DE LA SALA</div>
              ${settingsHTML(r, isHost)}
              <p class="rm-hint">Máximo ${r.maxPlayers} jugadores · mínimo ${r.minPlayers} para iniciar.</p>
            </section>
            ${rulesPanelHTML(r)}
            <section class="panel rm-panel rm-danger-panel">
              <button class="btn btn-danger btn-block" type="button" data-rm="leave">${icon('door', 14)} SALIR DE LA SALA</button>
            </section>
          </div>
        </div>`;
    }

    function render() {
      if (!alive) return;
      if (dead) { destroyOnline(); return renderDead(); }
      if (joined && room) return renderRoom();
      destroyOnline();
      return renderPrompt();
    }

    /* ---------- server actions (with stale-version retry) ---------- */
    async function act(event, payload) {
      if (busy || !room || !joined) return null;
      busy = true;
      try {
        let out;
        try {
          out = await net.request(event, { ...(payload || {}), expectedVersion: room.version });
        } catch (err) {
          if (err.code === 'stale_state' && err.room) {
            /* Someone else changed the room first: adopt the fresh snapshot and retry once. */
            if (!alive) return null;
            room = err.room;
            render();
            out = await net.request(event, { ...(payload || {}), expectedVersion: room.version });
          } else throw err;
        }
        if (!alive) return out;
        if (out.room) { room = out.room; joined = true; }
        render();
        return out;
      } catch (err) {
        if (!alive) return null;
        toastErr(err);
        if (err.code === 'not_in_room' || err.code === 'stale_connection') {
          joined = false; room = null; dead = null;
          const sess = loadSession(code);
          if (!sess || err.code === 'not_in_room') clearSession(code);
          render();
        } else if (err.code === 'stale_state' && err.room) { room = err.room; render(); }
        return null;
      } finally { busy = false; }
    }

    async function doJoin() {
      if (promptBusy) return;
      promptBusy = true;
      renderPrompt();
      try {
        await net.ready();
        const out = await net.request('room:join', { code });
        if (!alive) return;
        saveSession(code, out.token);
        room = out.room; joined = true; dead = null;
        PV.sfx('win');
        render();
      } catch (err) {
        if (!alive) return;
        if (err.code === 'room_not_found' || err.code === 'kicked') {
          clearSession(code);
          dead = err.code === 'kicked' ? 'kicked' : 'not_found';
          renderDead();
        } else toastErr(err);
      } finally {
        promptBusy = false;
        if (alive && !joined && !dead) renderPrompt();
      }
    }

    async function doLeave() {
      try { await net.request('room:leave', {}); } catch (e) { /* leaving anyway */ }
      clearSession(code);
      joined = false; room = null;
      if (alive) location.hash = '#/rooms';
    }

    async function copyInvite(text, title) {
      const ok = await copyText(text);
      if (ok) toastOk(title, text, 'copy', 'var(--a3)');
      else PV.toast({ title: 'COPIA MANUAL', msg: text, icon: 'copy', color: '#ffe93c', duration: 5200 });
    }

    /* ---------- socket events ---------- */
    function bindSocket(sock) {
      socket = sock;
      on(sock, 'room:state', snap => {
        if (!snap || snap.code !== code) return;
        room = snap; joined = true; dead = null;
        render();
      });
      on(sock, 'room:kicked', data => {
        if (!data || data.code !== code) return;
        clearSession(code); joined = false; room = null; dead = 'kicked';
        render();
      });
      on(sock, 'room:closed', data => {
        if (!data || data.code !== code) return;
        clearSession(code); joined = false; room = null; dead = 'closed';
        render();
      });
      on(sock, 'match:aborted', data => {
        if (!data || data.code !== code) return;
        toastOk('PARTIDA CANCELADA', 'Un jugador se desconectó; la sala vuelve al lobby.', 'clock', 'var(--a4)');
      });
      on(sock, 'disconnect', reason => {
        if (reason === 'io client disconnect') return;
        if (joined) needsRejoin = true;
      });
      on(sock, 'connect', async () => {
        if (!alive || !needsRejoin) return;
        needsRejoin = false;
        const sess = loadSession(code);
        if (!sess) return;
        try {
          const out = await net.request('room:rejoin', { code, token: sess.token });
          if (!alive) return;
          room = out.room; joined = true; dead = null;
          render();
          toastOk('RECONECTADO', 'Has vuelto a la sala ' + code, 'wifi', 'var(--a3)');
        } catch (err) {
          if (!alive) return;
          if (err.code === 'room_not_found') { clearSession(code); room = null; joined = false; dead = 'not_found'; render(); }
          else if (err.code === 'rejoin_failed' || err.code === 'kicked') { clearSession(code); room = null; joined = false; dead = err.code === 'kicked' ? 'kicked' : null; render(); }
          else toastErr(err);
        }
      });
    }

    /* ---------- delegated UI events ---------- */
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-rm]');
      if (!b || b.disabled) return;
      const a = b.dataset.rm;
      if (a === 'join') { PV.sfx('click'); doJoin(); return; }
      if (!room || !joined) return;
      PV.sfx('click');
      if (a === 'ready') act('room:ready', { ready: b.dataset.ready === '1' });
      else if (a === 'start') act('room:start', {});
      else if (a === 'end') act('room:end', {});
      else if (a === 'vis') act('room:setPublic', { isPublic: b.dataset.public === '1' });
      else if (a === 'kick') {
        const uid = b.dataset.user;
        const p = room.players.find(x => x.userId === uid);
        if (!p) return;
        PV.confirm({
          title: '¿EXPULSAR JUGADOR?',
          body: '¿Expulsar a <b>' + esc(p.name) + '</b> de la sala? No podrá volver a entrar en esta sala.',
          confirmLabel: 'EXPULSAR', danger: true,
          onConfirm: () => { act('room:kick', { userId: uid }); }
        });
      } else if (a === 'copy-code') copyInvite(room.code, 'CÓDIGO COPIADO');
      else if (a === 'copy-link') copyInvite(inviteLink(room.code), 'ENLACE COPIADO');
      else if (a === 'leave') {
        const isHost = room.hostId === me.id;
        if (room.state === 'in_game' && room.match) {
          const online = PV.hasOnlineMode(room.gameId);
          PV.confirm({
            title: online ? '¿ABANDONAR LA PARTIDA?' : '¿SALIR DE LA SESIÓN?',
            body: online
              ? 'Si abandonas ahora tu resultado será <b>DNF</b> (0 pts) y el resto de jugadores seguirá jugando sin ti. Para una revancha tendrás que volver a unirte a la sala.'
              : 'La sesión de partida sincronizada se cancelará y la sala volverá al lobby. El minijuego no tiene modo online todavía.',
            confirmLabel: online ? 'ABANDONAR' : 'SALIR', danger: true,
            onConfirm: () => { doLeave(); }
          });
        } else if (isHost && room.players.length > 1 && room.state === 'lobby') {
          PV.confirm({
            title: '¿SALIR DE LA SALA?',
            body: 'Eres el anfitrión: si sales, el anfitrión pasará a otro jugador.',
            confirmLabel: 'SALIR', danger: true,
            onConfirm: () => { doLeave(); }
          });
        } else doLeave();
      }
    });
    root.addEventListener('change', e => {
      const sel = e.target.closest('[data-rm="game"]');
      if (!sel || sel.disabled) return;
      act('room:selectGame', { gameId: sel.value });
    });

    /* ---------- boot ---------- */
    (async () => {
      setConn(net.status);
      try { await net.ready(); }
      catch (err) {
        if (!alive) return;
        dead = 'offline';
        renderDead();
        return;
      }
      if (!alive) return;
      me = net.user;
      bindSocket(net.socket);
      const sess = loadSession(code);
      if (sess && sess.token) {
        try {
          const out = await net.request('room:rejoin', { code, token: sess.token });
          if (!alive) return;
          room = out.room; joined = true; dead = null;
          render();
          return;
        } catch (err) {
          if (!alive) return;
          if (err.code === 'rejoin_failed' || err.code === 'kicked') {
            clearSession(code);
            if (err.code === 'kicked') { dead = 'kicked'; renderDead(); return; }
          } else if (err.code === 'room_not_found') {
            clearSession(code); dead = 'not_found'; renderDead(); return;
          } else if (err.code === 'offline' || err.code === 'timeout') {
            dead = 'offline'; renderDead(); return;
          }
          /* Token was rotated elsewhere or invalid: fall through to the join prompt. */
        }
      }
      if (!alive) return;
      renderPrompt();
    })();
  }
})();

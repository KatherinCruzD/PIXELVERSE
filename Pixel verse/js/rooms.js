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
    out_of_range: 'Acércate más para atrapar.',
    not_seeker: 'Solo el Buscador puede atrapar.',
    already_caught: 'Ese jugador ya fue atrapado.',
    level_not_ready: 'El nivel todavía no ha terminado.',
    already_at_exit: 'Ya estás esperando en el portal de salida.',
    empty_message: 'Escribe un mensaje.',
    invalid_vehicle: 'Vehículo no compatible con el modo actual.',
    invalid_team: 'Equipo no válido (elige Azul o Rojo).',
    invalid_signal: 'Señal rápida no válida.',
    cannot_kick_self: 'No puedes expulsarte a ti mismo.',
    rejoin_failed: 'No se pudo recuperar tu lugar en la sala.',
    stale_connection: 'Tu sesión de sala se abrió en otra pestaña.',
    unauthorized: 'Sesión no válida; vuelve a intentarlo.',
    auth_required: 'Inicia sesión o crea tu perfil para entrar a las salas.'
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
              <div class="rm-field" id="rm-stop-mode-wrap" ${pref.gameId === 'stop' ? '' : 'hidden'}>
                <label for="rm-stop-mode">MODALIDAD DE STOP</label>
                <div class="select"><select id="rm-stop-mode">
                  <option value="classic" ${(pref.stopMode || 'classic') === 'classic' ? 'selected' : ''}>Modo Clásico (7 categorías fijas)</option>
                  <option value="random" ${pref.stopMode === 'random' ? 'selected' : ''}>Modo Random (categorías creativas rotativas)</option>
                </select></div>
                <p class="rm-hint">Clásico: Nombre, Apellido, Ciudad, Cosa, Animal, Fruta y Color. Random: banco creativo sin repetir.</p>
              </div>
              <div class="rm-field" id="rm-tp-opts-wrap" ${pref.gameId === 'telephone' ? '' : 'hidden'}>
                <label for="rm-tp-mode">MODO DE TELÉFONO ILUSTRADO</label>
                <div class="select"><select id="rm-tp-mode">
                  <option value="normal" ${(pref.telephoneMode || 'normal') === 'normal' ? 'selected' : ''}>Normal (frase libre + dibujar/adivinar)</option>
                  <option value="imitation" ${pref.telephoneMode === 'imitation' ? 'selected' : ''}>Imitación (copia cada vez más rápido)</option>
                  <option value="animation" ${pref.telephoneMode === 'animation' ? 'selected' : ''}>Animación (onion skin + bucle)</option>
                  <option value="icebreaker" ${pref.telephoneMode === 'icebreaker' ? 'selected' : ''}>Rompehielos (pregunta inicial)</option>
                  <option value="exquisite" ${pref.telephoneMode === 'exquisite' ? 'selected' : ''}>Cadáver Exquisito (por secciones)</option>
                  <option value="complement" ${pref.telephoneMode === 'complement' ? 'selected' : ''}>Complementar (mismo lienzo)</option>
                  <option value="masterpiece" ${pref.telephoneMode === 'masterpiece' ? 'selected' : ''}>Obra Maestra (sin límite de tiempo)</option>
                  <option value="story" ${pref.telephoneMode === 'story' ? 'selected' : ''}>Historia (relato encadenado)</option>
                  <option value="missing" ${pref.telephoneMode === 'missing' ? 'selected' : ''}>Falta una parte (zona borrada)</option>
                </select></div>
                <div class="rm-form-row" style="margin-top:8px">
                  <div class="rm-field">
                    <label for="rm-tp-speed">TIEMPO POR TURNO</label>
                    <div class="select"><select id="rm-tp-speed">
                      <option value="fast" ${pref.telephoneSpeed === 'fast' ? 'selected' : ''}>Rápido</option>
                      <option value="normal" ${(pref.telephoneSpeed || 'normal') === 'normal' ? 'selected' : ''}>Normal</option>
                      <option value="slow" ${pref.telephoneSpeed === 'slow' ? 'selected' : ''}>Lento</option>
                      <option value="unlimited" ${pref.telephoneSpeed === 'unlimited' ? 'selected' : ''}>Sin límite</option>
                    </select></div>
                  </div>
                  <div class="rm-field">
                    <label for="rm-tp-rounds">TURNOS</label>
                    <div class="select"><select id="rm-tp-rounds">
                      <option value="0" ${!pref.telephoneRounds ? 'selected' : ''}>Auto (según jugadores)</option>
                      <option value="3" ${pref.telephoneRounds === 3 ? 'selected' : ''}>3 turnos</option>
                      <option value="4" ${pref.telephoneRounds === 4 ? 'selected' : ''}>4 turnos</option>
                      <option value="5" ${pref.telephoneRounds === 5 ? 'selected' : ''}>5 turnos</option>
                      <option value="6" ${pref.telephoneRounds === 6 ? 'selected' : ''}>6 turnos</option>
                    </select></div>
                  </div>
                </div>
              </div>
              <div class="rm-field" id="rm-hs-opts-wrap" ${pref.gameId === 'hideseek' ? '' : 'hidden'}>
                <div class="rm-form-row">
                  <div class="rm-field">
                    <label for="rm-hs-hide">TIEMPO DE ESCONDITE</label>
                    <div class="select"><select id="rm-hs-hide">
                      <option value="20" ${Number(pref.hideTimeSec) === 20 ? 'selected' : ''}>20 s</option>
                      <option value="25" ${(!pref.hideTimeSec || Number(pref.hideTimeSec) === 25) ? 'selected' : ''}>25 s</option>
                      <option value="30" ${Number(pref.hideTimeSec) === 30 ? 'selected' : ''}>30 s</option>
                    </select></div>
                  </div>
                  <div class="rm-field">
                    <label for="rm-hs-seek">TIEMPO DE BÚSQUEDA</label>
                    <div class="select"><select id="rm-hs-seek">
                      <option value="120" ${Number(pref.seekTimeSec) === 120 ? 'selected' : ''}>2 min (120 s)</option>
                      <option value="150" ${(!pref.seekTimeSec || Number(pref.seekTimeSec) === 150) ? 'selected' : ''}>2:30 min (150 s)</option>
                      <option value="180" ${Number(pref.seekTimeSec) === 180 ? 'selected' : ''}>3 min (180 s)</option>
                    </select></div>
                  </div>
                </div>
                <p class="rm-hint">2–8 jugadores reales en el parque voxel 3D (sin bots).</p>
              </div>
              <div class="rm-field" id="rm-lq-opts-wrap" ${pref.gameId === 'superpixel' ? '' : 'hidden'}>
                <div class="rm-form-row">
                  <div class="rm-field">
                    <label for="rm-lq-world">MUNDO INICIAL</label>
                    <div class="select"><select id="rm-lq-world">
                      <option value="1" ${(!pref.luminaWorld || Number(pref.luminaWorld) === 1) ? 'selected' : ''}>1 · Praderas Luminosas</option>
                      <option value="2" ${Number(pref.luminaWorld) === 2 ? 'selected' : ''}>2 · Cuevas Cristalinas</option>
                      <option value="3" ${Number(pref.luminaWorld) === 3 ? 'selected' : ''}>3 · Reino de las Nubes</option>
                      <option value="4" ${Number(pref.luminaWorld) === 4 ? 'selected' : ''}>4 · Tierras Volcánicas</option>
                      <option value="5" ${Number(pref.luminaWorld) === 5 ? 'selected' : ''}>5 · Fortaleza Mecánica</option>
                    </select></div>
                  </div>
                  <div class="rm-field">
                    <label for="rm-lq-level">NIVEL INICIAL</label>
                    <div class="select"><select id="rm-lq-level">
                      <option value="1" ${(!pref.luminaLevel || Number(pref.luminaLevel) === 1) ? 'selected' : ''}>1 · Inicio del mundo</option>
                      <option value="2" ${Number(pref.luminaLevel) === 2 ? 'selected' : ''}>2 · Exploración</option>
                      <option value="3" ${Number(pref.luminaLevel) === 3 ? 'selected' : ''}>3 · Desafío</option>
                      <option value="4" ${Number(pref.luminaLevel) === 4 ? 'selected' : ''}>4 · Nivel de Jefe</option>
                    </select></div>
                  </div>
                </div>
                <p class="rm-hint">Cooperativo online de 2 jugadores: Anfitrión = Astra, Compañero = Moss.</p>
              </div>
              <div class="rm-field" id="rm-mb-opts-wrap" ${pref.gameId === 'mariobros' ? '' : 'hidden'}>
                <div class="rm-field">
                  <label for="rm-mb-level">NIVEL INICIAL (SUPER MARIO BROS)</label>
                  <div class="select"><select id="rm-mb-level">
                    <option value="1" ${(!pref.marioLevel || Number(pref.marioLevel) === 1) ? 'selected' : ''}>1-1 · Pradera Clásica</option>
                    <option value="2" ${Number(pref.marioLevel) === 2 ? 'selected' : ''}>1-2 · Subterráneo Azul</option>
                    <option value="3" ${Number(pref.marioLevel) === 3 ? 'selected' : ''}>1-3 · Puentes en las Alturas</option>
                    <option value="4" ${Number(pref.marioLevel) === 4 ? 'selected' : ''}>1-4 · Castillo de Lava</option>
                  </select></div>
                </div>
                <p class="rm-hint">Cooperativo 2P: Anfitrión = Mario, Compañero = Luigi.</p>
              </div>
              <div class="rm-field" id="rm-pz-opts-wrap" ${pref.gameId === 'puzzles' ? '' : 'hidden'}>
                <div class="rm-form-row">
                  <div class="rm-field">
                    <label for="rm-pz-mode">MODO</label>
                    <div class="select"><select id="rm-pz-mode">
                      <option value="coop" ${(!pref.puzzleMode || pref.puzzleMode === 'coop') ? 'selected' : ''}>Cooperativo (mismo tablero)</option>
                      <option value="competitive" ${pref.puzzleMode === 'competitive' ? 'selected' : ''}>Carrera Competitiva</option>
                    </select></div>
                  </div>
                  <div class="rm-field">
                    <label for="rm-pz-pieces">PIEZAS</label>
                    <div class="select"><select id="rm-pz-pieces">
                      ${[12, 24, 48, 100, 200, 300, 500].map(n => `<option value="${n}" ${(Number(pref.puzzlePieces) || 24) === n ? 'selected' : ''}>${n} piezas</option>`).join('')}
                    </select></div>
                  </div>
                </div>
                <p class="rm-hint">2–8 jugadores. En sala privada también podrás subir tu propia imagen.</p>
              </div>
              <div class="rm-field" id="rm-pk-opts-wrap" ${pref.gameId === 'pixelkart' ? '' : 'hidden'}>
                <div class="rm-form-row">
                  <div class="rm-field">
                    <label for="rm-pk-track">CIRCUITO</label>
                    <div class="select"><select id="rm-pk-track">
                      <option value="forest" ${(!pref.kartTrack || pref.kartTrack === 'forest') ? 'selected' : ''}>Forest Rush (Fácil)</option>
                      <option value="cyber" ${pref.kartTrack === 'cyber' ? 'selected' : ''}>Cyber City (Media)</option>
                      <option value="desert" ${pref.kartTrack === 'desert' ? 'selected' : ''}>Desert Storm (Media)</option>
                      <option value="sky" ${pref.kartTrack === 'sky' ? 'selected' : ''}>Sky Circuit (Difícil)</option>
                    </select></div>
                  </div>
                  <div class="rm-field">
                    <label for="rm-pk-mode">MODO</label>
                    <div class="select"><select id="rm-pk-mode">
                      <option value="standard" ${(!pref.kartMode || pref.kartMode === 'standard') ? 'selected' : ''}>Karts Clásicos</option>
                      <option value="neon" ${pref.kartMode === 'neon' ? 'selected' : ''}>Neon Drift (Antigravedad)</option>
                    </select></div>
                  </div>
                </div>
                <div class="rm-field" style="margin-top:8px">
                  <label for="rm-pk-laps">VUELTAS</label>
                  <div class="select"><select id="rm-pk-laps">
                    <option value="2" ${Number(pref.kartLaps) === 2 ? 'selected' : ''}>2 vueltas</option>
                    <option value="3" ${(!pref.kartLaps || Number(pref.kartLaps) === 3) ? 'selected' : ''}>3 vueltas</option>
                    <option value="5" ${Number(pref.kartLaps) === 5 ? 'selected' : ''}>5 vueltas</option>
                  </select></div>
                </div>
                <p class="rm-hint">2–8 jugadores en tiempo real. Cada jugador elige su vehículo en el lobby de la sala.</p>
              </div>
              <div class="rm-field" id="rm-ps-opts-wrap" ${pref.gameId === 'pixelsoccer' ? '' : 'hidden'}>
                <div class="rm-form-row">
                  <div class="rm-field">
                    <label for="rm-ps-stadium">ESTADIO</label>
                    <div class="select"><select id="rm-ps-stadium">
                      <option value="arena" ${(!pref.soccerStadium || pref.soccerStadium === 'arena') ? 'selected' : ''}>Pixel Arena</option>
                      <option value="neon" ${pref.soccerStadium === 'neon' ? 'selected' : ''}>Neon Stadium</option>
                      <option value="tropical" ${pref.soccerStadium === 'tropical' ? 'selected' : ''}>Tropical Field</option>
                      <option value="sky" ${pref.soccerStadium === 'sky' ? 'selected' : ''}>Sky Dome</option>
                    </select></div>
                  </div>
                  <div class="rm-field">
                    <label for="rm-ps-format">FORMATO</label>
                    <div class="select"><select id="rm-ps-format">
                      <option value="1v1" ${(!pref.soccerFormat || pref.soccerFormat === '1v1') ? 'selected' : ''}>1 vs 1 (2 jugadores)</option>
                      <option value="2v2" ${pref.soccerFormat === '2v2' ? 'selected' : ''}>2 vs 2 (4 jugadores)</option>
                    </select></div>
                  </div>
                </div>
                <div class="rm-field" style="margin-top:8px">
                  <label for="rm-ps-dur">DURACIÓN</label>
                  <div class="select"><select id="rm-ps-dur">
                    <option value="120" ${Number(pref.soccerDuration) === 120 ? 'selected' : ''}>2 minutos</option>
                    <option value="180" ${(!pref.soccerDuration || Number(pref.soccerDuration) === 180) ? 'selected' : ''}>3 minutos</option>
                    <option value="300" ${Number(pref.soccerDuration) === 300 ? 'selected' : ''}>5 minutos</option>
                  </select></div>
                </div>
                <p class="rm-hint">1v1 con apoyo de IA o 2v2 con control independiente y señales rápidas. Elige equipo (Azul o Rojo) en la sala.</p>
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
    const pref = V._roomsPrefs || (V._roomsPrefs = { gameId: (firstOnline || D.GAMES[0]).id, isPublic: false, maxPlayers: 4, stopMode: 'classic' });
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
      const stopModeWrap = $('#rm-stop-mode-wrap');
      if (stopModeWrap) stopModeWrap.hidden = gameSel.value !== 'stop';
      const tpOptsWrap = $('#rm-tp-opts-wrap');
      if (tpOptsWrap) tpOptsWrap.hidden = gameSel.value !== 'telephone';
      const hsOptsWrap = $('#rm-hs-opts-wrap');
      if (hsOptsWrap) hsOptsWrap.hidden = gameSel.value !== 'hideseek';
      const lqOptsWrap = $('#rm-lq-opts-wrap');
      if (lqOptsWrap) lqOptsWrap.hidden = gameSel.value !== 'superpixel';
      const mbOptsWrap = $('#rm-mb-opts-wrap');
      if (mbOptsWrap) mbOptsWrap.hidden = gameSel.value !== 'mariobros';
      const pzOptsWrap = $('#rm-pz-opts-wrap');
      if (pzOptsWrap) pzOptsWrap.hidden = gameSel.value !== 'puzzles';
      const pkOptsWrap = $('#rm-pk-opts-wrap');
      if (pkOptsWrap) pkOptsWrap.hidden = gameSel.value !== 'pixelkart';
      const psOptsWrap = $('#rm-ps-opts-wrap');
      if (psOptsWrap) psOptsWrap.hidden = gameSel.value !== 'pixelsoccer';
      if (gameSel.value === 'pixelsoccer') {
        const psFmt = $('#rm-ps-format');
        if (psFmt && maxSel) maxSel.value = psFmt.value === '2v2' ? '4' : '2';
      }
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
      const psFmtSel = $('#rm-ps-format');
      if (psFmtSel) {
        psFmtSel.addEventListener('change', () => {
          pref.soccerFormat = psFmtSel.value === '2v2' ? '2v2' : '1v1';
          if (gameSel.value === 'pixelsoccer' && maxSel) {
            maxSel.value = pref.soccerFormat === '2v2' ? '4' : '2';
          }
        });
      }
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
      const stopModeSel = $('#rm-stop-mode');
      pref.stopMode = stopModeSel ? stopModeSel.value : (pref.stopMode || 'classic');
      pref.telephoneMode = ($('#rm-tp-mode') || {}).value || pref.telephoneMode || 'normal';
      pref.telephoneSpeed = ($('#rm-tp-speed') || {}).value || pref.telephoneSpeed || 'normal';
      pref.telephoneRounds = Number(($('#rm-tp-rounds') || {}).value || 0);
      pref.hideTimeSec = Number(($('#rm-hs-hide') || {}).value || 25);
      pref.seekTimeSec = Number(($('#rm-hs-seek') || {}).value || 150);
      pref.luminaWorld = Number(($('#rm-lq-world') || {}).value || 1);
      pref.luminaLevel = Number(($('#rm-lq-level') || {}).value || 1);
      pref.marioLevel = Number(($('#rm-mb-level') || {}).value || 1);
      pref.puzzleMode = ($('#rm-pz-mode') || {}).value === 'competitive' ? 'competitive' : 'coop';
      pref.puzzlePieces = Number(($('#rm-pz-pieces') || {}).value || 24);
      pref.kartTrack = ($('#rm-pk-track') || {}).value || 'forest';
      pref.kartMode = ($('#rm-pk-mode') || {}).value === 'neon' ? 'neon' : 'standard';
      pref.kartLaps = Number(($('#rm-pk-laps') || {}).value || 3);
      pref.soccerStadium = ($('#rm-ps-stadium') || {}).value || 'arena';
      pref.soccerFormat = ($('#rm-ps-format') || {}).value === '2v2' ? '2v2' : '1v1';
      pref.soccerDuration = Number(($('#rm-ps-dur') || {}).value || 180);
      busy = true;
      const btn = $('#rm-create-btn');
      if (btn) btn.disabled = true;
      try {
        await net.ready();
        const gameOptions = pref.gameId === 'stop'
          ? { stopMode: pref.stopMode }
          : (pref.gameId === 'telephone'
            ? { telephoneMode: pref.telephoneMode, telephoneSpeed: pref.telephoneSpeed, telephoneRounds: pref.telephoneRounds }
            : (pref.gameId === 'hideseek'
              ? { hideTimeSec: pref.hideTimeSec, seekTimeSec: pref.seekTimeSec }
              : (pref.gameId === 'superpixel'
                ? { luminaWorld: pref.luminaWorld, luminaLevel: pref.luminaLevel }
                : (pref.gameId === 'mariobros'
                  ? { marioLevel: pref.marioLevel }
                  : (pref.gameId === 'puzzles'
                    ? { puzzleMode: pref.puzzleMode, puzzlePieces: pref.puzzlePieces }
                    : (pref.gameId === 'pixelkart'
                      ? { kartTrack: pref.kartTrack, kartMode: pref.kartMode, kartLaps: pref.kartLaps }
                      : (pref.gameId === 'pixelsoccer'
                        ? { soccerStadium: pref.soccerStadium, soccerFormat: pref.soccerFormat, soccerDuration: pref.soccerDuration }
                        : {})))))));
        const out = await net.request('room:create', { gameId: pref.gameId, isPublic: pref.isPublic, maxPlayers: pref.maxPlayers, gameOptions });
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

    async function connectLobby() {
      try {
        const sock = await net.ready();
        if (!alive) return;
        socket = sock;
        socket.off('lobby:update', onLobby);
        socket.on('lobby:update', onLobby);
        refreshLobby();
      } catch (err) {
        if (!alive) return;
        lobbyLoaded = true;
        if (err && err.code === 'auth_required') {
          listEl.innerHTML = `<div class="rm-lobby-msg">${icon('user', 15)}<div><b>Inicia sesión o crea tu perfil</b><span>Necesitas una cuenta o perfil para crear o unirte a salas online.</span><div style="margin-top:10px"><button class="btn btn-primary btn-sm" type="button" data-action="open-auth">Entrar / Crear perfil</button></div></div></div>`;
        } else {
          listEl.innerHTML = `<div class="rm-lobby-msg rm-lobby-err">${icon('wifi', 15)}<div><b>SIN CONEXIÓN CON EL SERVIDOR</b><span>No se pudo cargar el listado de salas. Comprueba que el servidor esté encendido y vuelve a intentarlo.</span></div></div>`;
        }
      }
    }
    const onAuthReady = () => { if (alive && !socket) connectLobby(); };
    window.addEventListener('pv:progression-ready', onAuthReady);
    PV.onCleanup(() => window.removeEventListener('pv:progression-ready', onAuthReady));
    connectLobby();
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

  const KART_VEH_LABELS = {
    turbo_bolt: 'TURBO BOLT', apex_gt: 'APEX GT', drift_fox: 'DRIFT FOX', titan_4x4: 'TITAN 4X4',
    hyper_pulse: 'HYPER PULSE', void_glider: 'VOID GLIDER'
  };
  const KART_VEH_BY_MODE = {
    standard: ['turbo_bolt', 'apex_gt', 'drift_fox', 'titan_4x4'],
    neon: ['hyper_pulse', 'void_glider']
  };

  function playerRowHTML(p, r, me, isHost) {
    const isMe = p.userId === me.id;
    const tags = [];
    if (p.isHost) tags.push(`<span class="rm-tag host">${icon('crown', 11)} ANFITRIÓN</span>`);
    if (isMe) tags.push('<span class="rm-tag me">TÚ</span>');
    if (r.gameId === 'pixelkart' && p.kartVehicle) {
      tags.push(`<span class="rm-tag pk-veh-tag-inline">${esc(KART_VEH_LABELS[p.kartVehicle] || p.kartVehicle)}</span>`);
    }
    if (r.gameId === 'pixelsoccer') {
      const isB = p.soccerTeam === 'B';
      tags.push(`<span class="rm-tag ${isB ? 'ps-team-tag-b' : 'ps-team-tag-a'}">${isB ? 'ROJO' : 'AZUL'}</span>`);
    }
    if (!p.connected) tags.push('<span class="rm-tag off">DESCONECTADO</span>');
    else if (r.state === 'lobby') {
      if (p.ready) tags.push(`<span class="rm-tag ready">${icon('check', 11)} LISTO</span>`);
      else tags.push('<span class="rm-tag wait">ESPERANDO</span>');
    } else tags.push(`<span class="rm-tag ingame">${icon('play', 10)} EN PARTIDA</span>`);
    const canKick = isHost && !isMe && r.state === 'lobby';
    return `<div class="rm-player ${p.connected ? '' : 'is-off'} ${isMe ? 'is-me' : ''}">
      <span class="rm-ava" style="padding:0">${PV.avatar(isMe ? null : { ...(p.equipped || {}), avatar: p.avatar || 'astro', frame: p.equipped?.frame || 'default' })}</span>
      <div class="rm-pinfo"><b>${PV.styledName ? PV.styledName(p.name, isMe ? PV.state.cosmetics : p.equipped) : esc(p.name)}</b><div class="rm-tags">${tags.join('')}</div></div>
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

  function finishScreenHTML(r, me) {
    const lm = r && r.lastMatch;
    if (!lm || lm.status === 'aborted' || !Array.isArray(lm.results) || !lm.results.length) return '';
    const g = lm.gameId ? PV.gameById(lm.gameId) : null;
    const title = g ? g.title : gameTitle(lm.gameId);
    const winners = lm.results.filter(x => x.outcome === 'win');
    const draws = lm.results.filter(x => x.outcome === 'draw');
    const mine = lm.results.find(x => x.userId === me.id) || null;
    let headline = '¡Partida terminada!';
    if (winners.length === 1) headline = winners[0].userId === me.id ? '¡Ganaste la partida!' : `¡Ganó ${esc(winners[0].name)}!`;
    else if (winners.length > 1) headline = mine && mine.outcome === 'win' ? '¡Tu equipo ganó la partida!' : '¡Victoria en equipo!';
    else if (draws.length > 0) headline = '¡Empate en el primer puesto!';
    const reasonText = (PV.RESULT_REASONS && PV.RESULT_REASONS[lm.reason]) || '';
    const mineTag = mine
      ? (mine.outcome === 'win' ? 'Victoria registrada en tu perfil.' : (mine.outcome === 'draw' ? 'Empate registrado en tu perfil.' : 'Partida registrada en tu perfil.'))
      : '';
    return `<section class="panel rm-finish-hero" style="--g1:${g ? g.color : '#2AD4E8'};--g2:${g ? g.color2 : '#9E7BFF'}">
      <div class="rm-finish-head">
        <div class="eyebrow"><span class="dot"></span> ${esc(title)} · Resultados finales</div>
        <h2 class="rm-finish-title">${headline}</h2>
        ${reasonText ? `<p class="rm-finish-sub">${esc(reasonText)}${mineTag ? ' · ' + esc(mineTag) : ''}</p>` : (mineTag ? `<p class="rm-finish-sub">${esc(mineTag)}</p>` : '')}
      </div>
      ${PV.renderMatchPodium ? PV.renderMatchPodium(lm.results, me.id) : ''}
      ${PV.renderResultsRows(lm.results, me.id)}
      <div class="rm-finish-actions">
        ${lm.gameId === 'telephone' && PV._lastTelephoneAlbums && PV._lastTelephoneAlbums.matchId === lm.id
          ? `<button class="btn btn-ghost" type="button" data-rm="view-albums">${icon('palette', 14)} Ver / Descargar álbumes</button>` : ''}
        <button class="btn btn-primary" type="button" data-rm="play-again">${icon('restart', 14)} Volver a jugar (Listo)</button>
        <button class="btn btn-ghost" type="button" data-rm="close-results">${icon('users', 14)} Volver a la sala</button>
        <button class="btn btn-danger btn-sm" type="button" data-rm="leave">${icon('door', 13)} Salir</button>
      </div>
    </section>`;
  }

  function settingsHTML(r, isHost, meP) {
    const canEdit = isHost && r.state === 'lobby';
    const gameOpts = D.GAMES.map(g => `<option value="${g.id}" ${g.id === r.gameId ? 'selected' : ''}>${esc(g.title)}</option>`).join('');
    const stopMode = (r.gameOptions && r.gameOptions.stopMode) === 'random' ? 'random' : 'classic';
    const stopModeHTML = r.gameId === 'stop'
      ? `<div class="rm-field">
          <label for="rm-room-stopmode">MODALIDAD DE STOP</label>
          <div class="select"><select id="rm-room-stopmode" data-rm="stop-mode" ${canEdit ? '' : 'disabled'}>
            <option value="classic" ${stopMode === 'classic' ? 'selected' : ''}>Modo Clásico (7 categorías fijas)</option>
            <option value="random" ${stopMode === 'random' ? 'selected' : ''}>Modo Random (categorías creativas rotativas)</option>
          </select></div>
          <p class="rm-hint">${stopMode === 'random' ? 'Banco creativo rotativo sin repetir categorías.' : 'Categorías fijas: Nombre, Apellido, Ciudad, Cosa, Animal, Fruta y Color.'}</p>
        </div>`
      : '';
    const tpOpts = r.gameOptions || {};
    const tpMode = tpOpts.telephoneMode || 'normal';
    const tpSpeed = tpOpts.telephoneSpeed || 'normal';
    const tpRounds = Number(tpOpts.telephoneRounds) || 0;
    const tpModeHTML = r.gameId === 'telephone'
      ? `<div class="rm-field">
          <label for="rm-room-tpmode">MODO DE TELÉFONO ILUSTRADO</label>
          <div class="select"><select id="rm-room-tpmode" data-rm="tp-mode" ${canEdit ? '' : 'disabled'}>
            <option value="normal" ${tpMode === 'normal' ? 'selected' : ''}>Normal (frase libre + dibujar/adivinar)</option>
            <option value="imitation" ${tpMode === 'imitation' ? 'selected' : ''}>Imitación (copia cada vez más rápido)</option>
            <option value="animation" ${tpMode === 'animation' ? 'selected' : ''}>Animación (onion skin + bucle)</option>
            <option value="icebreaker" ${tpMode === 'icebreaker' ? 'selected' : ''}>Rompehielos (pregunta inicial)</option>
            <option value="exquisite" ${tpMode === 'exquisite' ? 'selected' : ''}>Cadáver Exquisito (por secciones)</option>
            <option value="complement" ${tpMode === 'complement' ? 'selected' : ''}>Complementar (mismo lienzo)</option>
            <option value="masterpiece" ${tpMode === 'masterpiece' ? 'selected' : ''}>Obra Maestra (sin límite de tiempo)</option>
            <option value="story" ${tpMode === 'story' ? 'selected' : ''}>Historia (relato encadenado)</option>
            <option value="missing" ${tpMode === 'missing' ? 'selected' : ''}>Falta una parte (zona borrada)</option>
          </select></div>
        </div>
        <div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-tpspeed">TIEMPO</label>
            <div class="select"><select id="rm-room-tpspeed" data-rm="tp-speed" ${canEdit ? '' : 'disabled'}>
              <option value="fast" ${tpSpeed === 'fast' ? 'selected' : ''}>Rápido</option>
              <option value="normal" ${tpSpeed === 'normal' ? 'selected' : ''}>Normal</option>
              <option value="slow" ${tpSpeed === 'slow' ? 'selected' : ''}>Lento</option>
              <option value="unlimited" ${tpSpeed === 'unlimited' ? 'selected' : ''}>Sin límite</option>
            </select></div>
          </div>
          <div class="rm-field">
            <label for="rm-room-tprounds">TURNOS</label>
            <div class="select"><select id="rm-room-tprounds" data-rm="tp-rounds" ${canEdit ? '' : 'disabled'}>
              <option value="0" ${!tpRounds ? 'selected' : ''}>Auto</option>
              <option value="3" ${tpRounds === 3 ? 'selected' : ''}>3 turnos</option>
              <option value="4" ${tpRounds === 4 ? 'selected' : ''}>4 turnos</option>
              <option value="5" ${tpRounds === 5 ? 'selected' : ''}>5 turnos</option>
              <option value="6" ${tpRounds === 6 ? 'selected' : ''}>6 turnos</option>
            </select></div>
          </div>
        </div>`
      : '';
    const hideTimeSec = Number(tpOpts.hideTimeSec) || 25;
    const seekTimeSec = Number(tpOpts.seekTimeSec) || 150;
    const hsModeHTML = r.gameId === 'hideseek'
      ? `<div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-hshide">ESCONDITE</label>
            <div class="select"><select id="rm-room-hshide" data-rm="hs-hide" ${canEdit ? '' : 'disabled'}>
              <option value="20" ${hideTimeSec === 20 ? 'selected' : ''}>20 s</option>
              <option value="25" ${hideTimeSec === 25 ? 'selected' : ''}>25 s</option>
              <option value="30" ${hideTimeSec === 30 ? 'selected' : ''}>30 s</option>
            </select></div>
          </div>
          <div class="rm-field">
            <label for="rm-room-hsseek">BÚSQUEDA</label>
            <div class="select"><select id="rm-room-hsseek" data-rm="hs-seek" ${canEdit ? '' : 'disabled'}>
              <option value="120" ${seekTimeSec === 120 ? 'selected' : ''}>120 s</option>
              <option value="150" ${seekTimeSec === 150 ? 'selected' : ''}>150 s</option>
              <option value="180" ${seekTimeSec === 180 ? 'selected' : ''}>180 s</option>
            </select></div>
          </div>
        </div>`
      : '';
    const lqWorld = Math.max(1, Math.min(5, Number(tpOpts.luminaWorld) || 1));
    const lqLevel = Math.max(1, Math.min(4, Number(tpOpts.luminaLevel) || 1));
    const lqModeHTML = r.gameId === 'superpixel'
      ? `<div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-lqworld">MUNDO INICIAL</label>
            <div class="select"><select id="rm-room-lqworld" data-rm="lq-world" ${canEdit ? '' : 'disabled'}>
              <option value="1" ${lqWorld === 1 ? 'selected' : ''}>1 · Praderas Luminosas</option>
              <option value="2" ${lqWorld === 2 ? 'selected' : ''}>2 · Cuevas Cristalinas</option>
              <option value="3" ${lqWorld === 3 ? 'selected' : ''}>3 · Reino de las Nubes</option>
              <option value="4" ${lqWorld === 4 ? 'selected' : ''}>4 · Tierras Volcánicas</option>
              <option value="5" ${lqWorld === 5 ? 'selected' : ''}>5 · Fortaleza Mecánica</option>
            </select></div>
          </div>
          <div class="rm-field">
            <label for="rm-room-lqlevel">NIVEL INICIAL</label>
            <div class="select"><select id="rm-room-lqlevel" data-rm="lq-level" ${canEdit ? '' : 'disabled'}>
              <option value="1" ${lqLevel === 1 ? 'selected' : ''}>1 · Inicio</option>
              <option value="2" ${lqLevel === 2 ? 'selected' : ''}>2 · Exploración</option>
              <option value="3" ${lqLevel === 3 ? 'selected' : ''}>3 · Desafío</option>
              <option value="4" ${lqLevel === 4 ? 'selected' : ''}>4 · Jefe</option>
            </select></div>
          </div>
        </div>
        <p class="rm-hint">Cooperativo 2P: Anfitrión = Astra, Compañero = Moss.</p>`
      : '';
    const mbLevel = Math.max(1, Math.min(4, Number(tpOpts.marioLevel) || 1));
    const mbModeHTML = r.gameId === 'mariobros'
      ? `<div class="rm-field">
          <label for="rm-room-mblevel">NIVEL INICIAL (SUPER MARIO BROS)</label>
          <div class="select"><select id="rm-room-mblevel" data-rm="mb-level" ${canEdit ? '' : 'disabled'}>
            <option value="1" ${mbLevel === 1 ? 'selected' : ''}>1-1 · Pradera Clásica</option>
            <option value="2" ${mbLevel === 2 ? 'selected' : ''}>1-2 · Subterráneo Azul</option>
            <option value="3" ${mbLevel === 3 ? 'selected' : ''}>1-3 · Puentes en las Alturas</option>
            <option value="4" ${mbLevel === 4 ? 'selected' : ''}>1-4 · Castillo de Lava</option>
          </select></div>
        </div>
        <p class="rm-hint">Cooperativo 2P: Anfitrión = Mario, Compañero = Luigi.</p>`
      : '';
    const pzMode = tpOpts.puzzleMode === 'competitive' ? 'competitive' : 'coop';
    const pzPieces = [12, 24, 48, 100, 200, 300, 500].includes(Number(tpOpts.puzzlePieces)) ? Number(tpOpts.puzzlePieces) : 24;
    const pzImgId = tpOpts.puzzleImageId || 'animales_fox';
    const pzRot = !!tpOpts.puzzleRotation;
    const pzHasCustom = !!tpOpts.puzzleCustomImage;
    const pzCatOpts = [
      ['animales_fox', 'Animales · Zorro de Oro'], ['animales_reef', 'Animales · Arrecife Coral'],
      ['naturaleza_sakura', 'Naturaleza · Cerezos'], ['naturaleza_waterfall', 'Naturaleza · Cascada'],
      ['paisajes_aurora', 'Paisajes · Aurora'], ['paisajes_sunset', 'Paisajes · Dunas'],
      ['ciudades_neon', 'Ciudades · Metrópolis Neón'], ['ciudades_canal', 'Ciudades · Canales'],
      ['arquitectura_dome', 'Arquitectura · Cúpula'], ['arquitectura_bridge', 'Arquitectura · Puente'],
      ['espacio_nebula', 'Espacio · Nebulosa'], ['espacio_rocket', 'Espacio · Cohete'],
      ['arte_bauhaus', 'Arte · Mosaico Pop'], ['arte_wave', 'Arte · Ola de Cristal'],
      ['comida_ramen', 'Comida · Ramen'], ['comida_donuts', 'Comida · Donas'],
      ['deportes_stadium', 'Deportes · Estadio'], ['deportes_basket', 'Deportes · Cancha'],
      ['videojuegos_arcade', 'Videojuegos · Arcade'], ['videojuegos_blocks', 'Videojuegos · Bloques'],
      ['fantasia_castle', 'Fantasía · Castillo'], ['fantasia_portal', 'Fantasía · Bosque Mágico'],
      ['lugares_pyramids', 'Lugares · Pirámides'], ['lugares_fuji', 'Lugares · Monte Fuji']
    ].map(([id, lbl]) => `<option value="${id}" ${pzImgId === id ? 'selected' : ''}>${lbl}</option>`).join('');
    const pzModeHTML = r.gameId === 'puzzles'
      ? `<div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-pzmode">MODO PUZZLE</label>
            <div class="select"><select id="rm-room-pzmode" data-rm="pz-mode" ${canEdit ? '' : 'disabled'}>
              <option value="coop" ${pzMode === 'coop' ? 'selected' : ''}>Cooperativo (mismo tablero)</option>
              <option value="competitive" ${pzMode === 'competitive' ? 'selected' : ''}>Carrera Competitiva</option>
            </select></div>
          </div>
          <div class="rm-field">
            <label for="rm-room-pzpieces">PIEZAS</label>
            <div class="select"><select id="rm-room-pzpieces" data-rm="pz-pieces" ${canEdit ? '' : 'disabled'}>
              ${[12, 24, 48, 100, 200, 300, 500].map(n => `<option value="${n}" ${pzPieces === n ? 'selected' : ''}>${n} piezas</option>`).join('')}
            </select></div>
          </div>
        </div>
        <div class="rm-field">
          <label for="rm-room-pzimg">IMAGEN DEL CATÁLOGO</label>
          <div class="select"><select id="rm-room-pzimg" data-rm="pz-img" ${canEdit ? '' : 'disabled'}>${pzCatOpts}</select></div>
        </div>
        <div class="rm-vis-row" style="flex-wrap:wrap;gap:8px">
          <label class="pz-chk"><input type="checkbox" data-rm="pz-rot" ${pzRot ? 'checked' : ''} ${canEdit ? '' : 'disabled'}> Permitir rotación</label>
          ${!r.isPublic && canEdit
            ? `<button class="btn btn-ghost btn-sm" type="button" data-rm="pz-upload">＋ ${pzHasCustom ? 'Cambiar imagen propia' : 'Subir mi imagen'}</button>
               ${pzHasCustom ? '<button class="btn btn-ghost btn-sm" type="button" data-rm="pz-clear-img">Quitar imagen propia</button>' : ''}`
            : `<span class="rm-hint">${r.isPublic ? 'Las imágenes propias solo están disponibles en salas privadas.' : (pzHasCustom ? 'Imagen personalizada cargada en memoria.' : '')}</span>`}
        </div>`
      : '';
    const pkTrack = tpOpts.kartTrack || 'forest';
    const pkMode = tpOpts.kartMode === 'neon' ? 'neon' : 'standard';
    const pkLaps = [2, 3, 5].includes(Number(tpOpts.kartLaps)) ? Number(tpOpts.kartLaps) : 3;
    const pkVehList = KART_VEH_BY_MODE[pkMode] || KART_VEH_BY_MODE.standard;
    const pkMyVeh = (meP && pkVehList.includes(meP.kartVehicle)) ? meP.kartVehicle : pkVehList[0];
    const pkModeHTML = r.gameId === 'pixelkart'
      ? `<div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-pktrack">CIRCUITO</label>
            <div class="select"><select id="rm-room-pktrack" data-rm="pk-track" ${canEdit ? '' : 'disabled'}>
              <option value="forest" ${pkTrack === 'forest' ? 'selected' : ''}>Forest Rush</option>
              <option value="cyber" ${pkTrack === 'cyber' ? 'selected' : ''}>Cyber City</option>
              <option value="desert" ${pkTrack === 'desert' ? 'selected' : ''}>Desert Storm</option>
              <option value="sky" ${pkTrack === 'sky' ? 'selected' : ''}>Sky Circuit</option>
            </select></div>
          </div>
          <div class="rm-field">
            <label for="rm-room-pkmode">MODO</label>
            <div class="select"><select id="rm-room-pkmode" data-rm="pk-mode" ${canEdit ? '' : 'disabled'}>
              <option value="standard" ${pkMode === 'standard' ? 'selected' : ''}>Karts Clásicos</option>
              <option value="neon" ${pkMode === 'neon' ? 'selected' : ''}>Neon Drift</option>
            </select></div>
          </div>
        </div>
        <div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-pklaps">VUELTAS</label>
            <div class="select"><select id="rm-room-pklaps" data-rm="pk-laps" ${canEdit ? '' : 'disabled'}>
              <option value="2" ${pkLaps === 2 ? 'selected' : ''}>2 vueltas</option>
              <option value="3" ${pkLaps === 3 ? 'selected' : ''}>3 vueltas</option>
              <option value="5" ${pkLaps === 5 ? 'selected' : ''}>5 vueltas</option>
            </select></div>
          </div>
          <div class="rm-field pk-veh-picker">
            <label for="rm-room-pkveh">TU VEHÍCULO</label>
            <div class="select"><select id="rm-room-pkveh" data-rm="pk-vehicle" ${r.state === 'lobby' ? '' : 'disabled'}>
              ${pkVehList.map(id => `<option value="${id}" ${pkMyVeh === id ? 'selected' : ''}>${esc(KART_VEH_LABELS[id] || id)}</option>`).join('')}
            </select></div>
          </div>
        </div>
        <p class="rm-hint">${pkMode === 'neon' ? 'Neon Drift: naves antigravedad con combos de derrape.' : 'Karts Clásicos: 4 karts equilibrados, velocidad, derrape y estabilidad.'}</p>`
      : '';
    const psStadium = tpOpts.soccerStadium || 'arena';
    const psFormat = tpOpts.soccerFormat === '2v2' ? '2v2' : '1v1';
    const psDur = [120, 180, 300].includes(Number(tpOpts.soccerDuration)) ? Number(tpOpts.soccerDuration) : 180;
    const psMyTeam = meP && meP.soccerTeam === 'B' ? 'B' : 'A';
    const psCountA = r.players.filter(p => p.soccerTeam !== 'B').length;
    const psCountB = r.players.filter(p => p.soccerTeam === 'B').length;
    const psModeHTML = r.gameId === 'pixelsoccer'
      ? `<div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-psstadium">ESTADIO</label>
            <div class="select"><select id="rm-room-psstadium" data-rm="ps-stadium" ${canEdit ? '' : 'disabled'}>
              <option value="arena" ${psStadium === 'arena' ? 'selected' : ''}>Pixel Arena</option>
              <option value="neon" ${psStadium === 'neon' ? 'selected' : ''}>Neon Stadium</option>
              <option value="tropical" ${psStadium === 'tropical' ? 'selected' : ''}>Tropical Field</option>
              <option value="sky" ${psStadium === 'sky' ? 'selected' : ''}>Sky Dome</option>
            </select></div>
          </div>
          <div class="rm-field">
            <label for="rm-room-psformat">FORMATO</label>
            <div class="select"><select id="rm-room-psformat" data-rm="ps-format" ${canEdit ? '' : 'disabled'}>
              <option value="1v1" ${psFormat === '1v1' ? 'selected' : ''}>1 vs 1</option>
              <option value="2v2" ${psFormat === '2v2' ? 'selected' : ''}>2 vs 2</option>
            </select></div>
          </div>
        </div>
        <div class="rm-form-row">
          <div class="rm-field">
            <label for="rm-room-psdur">DURACIÓN</label>
            <div class="select"><select id="rm-room-psdur" data-rm="ps-dur" ${canEdit ? '' : 'disabled'}>
              <option value="120" ${psDur === 120 ? 'selected' : ''}>2 min</option>
              <option value="180" ${psDur === 180 ? 'selected' : ''}>3 min</option>
              <option value="300" ${psDur === 300 ? 'selected' : ''}>5 min</option>
            </select></div>
          </div>
          <div class="rm-field">
            <label for="rm-room-psteam">TU EQUIPO</label>
            <div class="select"><select id="rm-room-psteam" data-rm="ps-team" ${r.state === 'lobby' ? '' : 'disabled'}>
              <option value="A" ${psMyTeam === 'A' ? 'selected' : ''}>Equipo A (Azul)</option>
              <option value="B" ${psMyTeam === 'B' ? 'selected' : ''}>Equipo B (Rojo)</option>
            </select></div>
          </div>
        </div>
        <div class="rm-vis-row" style="gap:8px;flex-wrap:wrap">
          <span class="ps-team-summary"><b class="ps-team-tag-a">AZUL: ${psCountA}</b> · <b class="ps-team-tag-b">ROJO: ${psCountB}</b></span>
          ${canEdit ? `<button class="btn btn-ghost btn-sm" type="button" data-rm="ps-balance">⚖ Balancear equipos</button>` : ''}
        </div>`
      : '';
    return `
      <div class="rm-field">
        <label for="rm-room-game">MINIJUEGO</label>
        <div class="select"><select id="rm-room-game" data-rm="game" ${canEdit ? '' : 'disabled'}>${r.gameId ? '' : '<option value="" selected>SIN MINIJUEGO</option>'}${gameOpts}</select></div>
        <p class="rm-hint">${canEdit ? 'Si lo cambias, todos vuelven a «esperando».' : (isHost ? 'Se puede cambiar en el lobby, no durante la partida.' : 'Solo el anfitrión puede cambiarlo.')}</p>
      </div>
      ${stopModeHTML}
      ${tpModeHTML}
      ${hsModeHTML}
      ${lqModeHTML}
      ${mbModeHTML}
      ${pzModeHTML}
      ${pkModeHTML}
      ${psModeHTML}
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
    let dismissedMatchId = null, refreshedMatchId = null, initialLastMatchCaptured = false;
    let chatMessages = [];

    function chatListHTML() {
      if (!chatMessages.length) {
        return '<div class="rm-chat-empty">Saluda o coordina con tu grupo aquí.</div>';
      }
      return chatMessages.map(m => {
        const isMe = me && m.userId === me.id;
        const specTag = m.channel === 'spectator' ? '<span class="rm-chat-tag">ESP</span>' : '';
        return `<div class="rm-chat-msg ${isMe ? 'is-me' : ''} ${m.channel === 'spectator' ? 'is-spec' : ''}"><b>${esc(m.name || 'JUGADOR')}${specTag}:</b> <span>${esc(m.text || '')}</span></div>`;
      }).join('');
    }
    function refreshChatDOM() {
      const log = root.querySelector('[data-rm-chat-log]');
      if (!log) return;
      log.innerHTML = chatListHTML();
      log.scrollTop = log.scrollHeight;
    }
    async function loadChatHistory() {
      try {
        const out = await net.request('room:chatHistory', {});
        if (!alive || !out || !Array.isArray(out.messages)) return;
        chatMessages = out.messages.slice(-40);
        refreshChatDOM();
      } catch (e) { /* chat history is optional */ }
    }

    const handlers = [];
    function on(sock, ev, fn) { sock.on(ev, fn); handlers.push([ev, fn]); }
    const setConn = status => { if (alive && connEl) connEl.innerHTML = connChip(status); };
    const unsubStatus = net.onStatus(setConn);
    const onProfileUpdated = e => {
      if (!alive || !e || !e.detail) return;
      if (me && me.id === e.detail.id) {
        me = { ...me, ...e.detail };
        render();
      }
    };
    window.addEventListener('pv:profile-updated', onProfileUpdated);
    PV.onCleanup(() => {
      alive = false;
      destroyOnline();
      unsubStatus();
      window.removeEventListener('pv:profile-updated', onProfileUpdated);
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

      if (r.lastMatch && r.lastMatch.id) {
        if (!initialLastMatchCaptured) {
          initialLastMatchCaptured = true;
          refreshedMatchId = r.lastMatch.id;
        } else if (r.state === 'lobby' && r.lastMatch.status === 'finished' && Array.isArray(r.lastMatch.results) && r.lastMatch.results.length && r.lastMatch.id !== refreshedMatchId) {
          refreshedMatchId = r.lastMatch.id;
          dismissedMatchId = null;
          if (PV.progression && PV.progression.authenticated) {
            setTimeout(() => { if (alive && PV.progression) PV.progression.refresh().catch(() => {}); }, 450);
          }
        }
      } else {
        initialLastMatchCaptured = true;
      }

      const showFinishScreen = r.state === 'lobby' && r.lastMatch && r.lastMatch.status === 'finished'
        && Array.isArray(r.lastMatch.results) && r.lastMatch.results.length
        && r.lastMatch.id !== dismissedMatchId && r.lastMatch.id === refreshedMatchId && initialLastMatchCaptured
        && !!(r.lastMatch.finishedAt && Date.now() - r.lastMatch.finishedAt < 600000);

      if (showFinishScreen) {
        if (subEl) subEl.textContent = 'Partida finalizada · ' + (isHost ? 'Eres el anfitrión' : 'Eres jugador');
        root.innerHTML = finishScreenHTML(r, me);
        return;
      }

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
            <section class="panel rm-panel rm-chat-panel">
              <div class="panel-title">${icon('users', 16)} CHAT DE SALA</div>
              <div class="rm-chat-log" data-rm-chat-log>${chatListHTML()}</div>
              <form class="rm-chat-form" data-rm-chat-form>
                <input type="text" maxlength="180" autocomplete="off" placeholder="Escribe un mensaje…" aria-label="Mensaje de chat">
                <button class="btn btn-primary btn-sm" type="submit">Enviar</button>
              </form>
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
              ${settingsHTML(r, isHost, meP)}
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
        chatMessages = [];
        loadChatHistory();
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
      on(sock, 'room:chat', msg => {
        if (!alive || !msg || typeof msg.text !== 'string') return;
        if (chatMessages.some(x => x.id && msg.id && x.id === msg.id)) return;
        chatMessages.push(msg);
        if (chatMessages.length > 40) chatMessages.splice(0, chatMessages.length - 40);
        refreshChatDOM();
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
          loadChatHistory();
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
      if (a === 'view-albums') {
        if (PV.openTelephoneAlbumsModal && PV._lastTelephoneAlbums) PV.openTelephoneAlbumsModal(PV._lastTelephoneAlbums);
        return;
      }
      if (a === 'close-results') {
        if (room && room.lastMatch && room.lastMatch.id) dismissedMatchId = room.lastMatch.id;
        render();
        return;
      }
      if (a === 'play-again') {
        if (room && room.lastMatch && room.lastMatch.id) dismissedMatchId = room.lastMatch.id;
        act('room:ready', { ready: true });
        return;
      }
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
      else if (a === 'pz-upload') {
        if (!room || room.isPublic) return;
        PV.loadGame('puzzles').then(ok => {
          if (!ok || !window.PV_PUZZLES) return;
          window.PV_PUZZLES.openCustomImageModal({
            allowPieces: false,
            onConfirm: ({ dataUrl }) => {
              act('room:setGameOptions', { gameOptions: { puzzleCustomImage: dataUrl } });
            }
          });
        });
      } else if (a === 'pz-clear-img') {
        act('room:setGameOptions', { gameOptions: { puzzleCustomImage: null } });
      } else if (a === 'ps-balance') {
        act('room:balanceTeams', {});
      }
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
      if (sel && !sel.disabled) { act('room:selectGame', { gameId: sel.value }); return; }
      const modeSel = e.target.closest('[data-rm="stop-mode"]');
      if (modeSel && !modeSel.disabled) { act('room:setGameOptions', { gameOptions: { stopMode: modeSel.value } }); return; }
      const tpMode = e.target.closest('[data-rm="tp-mode"]');
      if (tpMode && !tpMode.disabled) { act('room:setGameOptions', { gameOptions: { telephoneMode: tpMode.value } }); return; }
      const tpSpeed = e.target.closest('[data-rm="tp-speed"]');
      if (tpSpeed && !tpSpeed.disabled) { act('room:setGameOptions', { gameOptions: { telephoneSpeed: tpSpeed.value } }); return; }
      const tpRounds = e.target.closest('[data-rm="tp-rounds"]');
      if (tpRounds && !tpRounds.disabled) { act('room:setGameOptions', { gameOptions: { telephoneRounds: Number(tpRounds.value) || 0 } }); return; }
      const hsHide = e.target.closest('[data-rm="hs-hide"]');
      if (hsHide && !hsHide.disabled) { act('room:setGameOptions', { gameOptions: { hideTimeSec: Number(hsHide.value) || 25 } }); return; }
      const hsSeek = e.target.closest('[data-rm="hs-seek"]');
      if (hsSeek && !hsSeek.disabled) { act('room:setGameOptions', { gameOptions: { seekTimeSec: Number(hsSeek.value) || 150 } }); return; }
      const lqWorld = e.target.closest('[data-rm="lq-world"]');
      if (lqWorld && !lqWorld.disabled) { act('room:setGameOptions', { gameOptions: { luminaWorld: Number(lqWorld.value) || 1 } }); return; }
      const lqLevel = e.target.closest('[data-rm="lq-level"]');
      if (lqLevel && !lqLevel.disabled) { act('room:setGameOptions', { gameOptions: { luminaLevel: Number(lqLevel.value) || 1 } }); return; }
      const pzMode = e.target.closest('[data-rm="pz-mode"]');
      if (pzMode && !pzMode.disabled) { act('room:setGameOptions', { gameOptions: { puzzleMode: pzMode.value } }); return; }
      const pzPieces = e.target.closest('[data-rm="pz-pieces"]');
      if (pzPieces && !pzPieces.disabled) { act('room:setGameOptions', { gameOptions: { puzzlePieces: Number(pzPieces.value) || 24 } }); return; }
      const pzImg = e.target.closest('[data-rm="pz-img"]');
      if (pzImg && !pzImg.disabled) { act('room:setGameOptions', { gameOptions: { puzzleImageId: pzImg.value, puzzleCustomImage: null } }); return; }
      const pzRot = e.target.closest('[data-rm="pz-rot"]');
      if (pzRot && !pzRot.disabled) { act('room:setGameOptions', { gameOptions: { puzzleRotation: !!pzRot.checked } }); return; }
      const mbLevel = e.target.closest('[data-rm="mb-level"]');
      if (mbLevel && !mbLevel.disabled) { act('room:setGameOptions', { gameOptions: { marioLevel: Number(mbLevel.value) || 1 } }); return; }
      const pkTrack = e.target.closest('[data-rm="pk-track"]');
      if (pkTrack && !pkTrack.disabled) { act('room:setGameOptions', { gameOptions: { kartTrack: pkTrack.value } }); return; }
      const pkMode = e.target.closest('[data-rm="pk-mode"]');
      if (pkMode && !pkMode.disabled) { act('room:setGameOptions', { gameOptions: { kartMode: pkMode.value } }); return; }
      const pkLaps = e.target.closest('[data-rm="pk-laps"]');
      if (pkLaps && !pkLaps.disabled) { act('room:setGameOptions', { gameOptions: { kartLaps: Number(pkLaps.value) || 3 } }); return; }
      const pkVeh = e.target.closest('[data-rm="pk-vehicle"]');
      if (pkVeh && !pkVeh.disabled) { act('room:setVehicle', { vehicleId: pkVeh.value }); return; }
      const psStadium = e.target.closest('[data-rm="ps-stadium"]');
      if (psStadium && !psStadium.disabled) { act('room:setGameOptions', { gameOptions: { soccerStadium: psStadium.value } }); return; }
      const psFormat = e.target.closest('[data-rm="ps-format"]');
      if (psFormat && !psFormat.disabled) { act('room:setGameOptions', { gameOptions: { soccerFormat: psFormat.value } }); return; }
      const psDur = e.target.closest('[data-rm="ps-dur"]');
      if (psDur && !psDur.disabled) { act('room:setGameOptions', { gameOptions: { soccerDuration: Number(psDur.value) || 180 } }); return; }
      const psTeam = e.target.closest('[data-rm="ps-team"]');
      if (psTeam && !psTeam.disabled) { act('room:setTeam', { team: psTeam.value }); }
    });
    root.addEventListener('submit', async e => {
      const form = e.target.closest('[data-rm-chat-form]');
      if (!form) return;
      e.preventDefault();
      const input = form.querySelector('input');
      const text = input ? input.value.trim() : '';
      if (!text || !joined || !room) return;
      input.value = '';
      try {
        await net.request('room:chat', { text });
      } catch (err) {
        toastErr(err);
      }
    });

    /* ---------- boot ---------- */
    async function bootRoom() {
      setConn(net.status);
      try { await net.ready(); }
      catch (err) {
        if (!alive) return;
        if (err && err.code === 'auth_required') {
          if (subEl) subEl.textContent = 'Inicia sesión para entrar a la sala ' + code;
          root.innerHTML = `<section class="panel rm-prompt">
            <div class="rm-prompt-ico">${icon('user', 34)}</div>
            <h2 class="rm-prompt-title">Inicia sesión para unirte a ${esc(code)}</h2>
            <p class="rm-prompt-text">Crea tu perfil con tu nombre o inicia sesión con tu cuenta para entrar en la sala.</p>
            <div class="row rm-prompt-actions">
              <button class="btn btn-primary" type="button" data-action="open-auth">${icon('user', 14)} Iniciar sesión o crear perfil</button>
              <a class="btn btn-ghost" href="#/rooms">${icon('left', 12)} Volver a salas</a>
            </div>
          </section>`;
          return;
        }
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
          loadChatHistory();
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
    }
    const onRoomAuthReady = () => { if (alive && !socket && !dead) bootRoom(); };
    window.addEventListener('pv:progression-ready', onRoomAuthReady);
    PV.onCleanup(() => window.removeEventListener('pv:progression-ready', onRoomAuthReady));
    bootRoom();
  }
})();

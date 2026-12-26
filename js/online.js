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
    abandoned: 'Todos los jugadores abandonaron la partida.',
    start_failed: 'No se pudo iniciar la partida.',
    unknown_game: 'Minijuego desconocido.'
  };

  /* Online views are plain scripts loaded on demand (like solo minigames). This
     registry expands progressively as each game group is implemented. */
  PV.ONLINE_MODULES = { stop: true, trivia: true, connect4: true, drawguess: true, telephone: true, impostor: true };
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
        if (p.hit && !endedInfo) tags.push('<span class="onl-tag ok">¡ACERTÓ!</span>');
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
    let color = 0;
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
})();

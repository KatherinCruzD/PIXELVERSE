/* PIXELVERSE — online view: IMPOSTOR (server-authoritative engine) */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon, fmt = PV.fmt;

  function clock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s >= 60) { const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }
    return String(s);
  }
  function activeOf(s) {
    return (s.players || []).filter(p => !p.left);
  }
  function playerOf(s, id) {
    return (s.players || []).find(p => p.userId === id) || null;
  }
  function nameOf(s, id) {
    const p = playerOf(s, id);
    return p ? p.name : 'JUGADOR';
  }
  function avatarOf(s, id) {
    const p = playerOf(s, id);
    return (p && p.avatar) || 'robot';
  }

  PV.registerOnlineGame('impostor', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = `<div class="onl-im">
      <div class="onl-im-head">
        <div class="onl-round-pill" data-im-phase-pill>FASE <b data-im-phase-label>—</b></div>
        <div class="onl-im-cat" data-im-cat hidden></div>
        <div class="onl-timer" data-im-timer-wrap><span>TIEMPO</span><b data-im-timer>—</b></div>
      </div>
      <div class="onl-stop-phase" data-im-phase></div>
      <div data-im-body><div class="onl-loading">${icon('clock', 16)} REPARTIENDO ROLES…</div></div>
    </div>`;
    const q = sel => el.querySelector(sel);
    const phaseLabelEl = q('[data-im-phase-label]');
    const catEl = q('[data-im-cat]');
    const timerEl = q('[data-im-timer]'), timerWrap = q('[data-im-timer-wrap]'), phaseEl = q('[data-im-phase]');
    const body = q('[data-im-body]');

    let state = null, bodyKey = '', destroyed = false;
    let clueTurnKey = '';
    let draftText = '', clueError = '', pendingClue = false;
    let pendingVote = null, pendingReady = false;
    let lastClueCount = -1;

    /* ---------------- shared role card ---------------- */
    function roleCardHTML(s, compact) {
      const you = s.you || {};
      if (you.isImpostor) {
        return `<div class="onl-im-role is-impostor${compact ? ' is-compact' : ''}">
          <div class="onl-im-role-kicker">${icon('skull', 14)} ERES EL IMPOSTOR</div>
          <div class="onl-im-role-word">
            <span>SOLO CONOCES LA CATEGORÍA</span>
            <b>${esc(you.category || '—')}</b>
            <em>${compact ? 'Disimula y sobrevive a la votación.' : 'No sabes cuál es la palabra secreta.'}</em>
          </div>
          ${compact ? '' : `<p class="onl-phase-note">Escucha las pistas de la tripulación, da una pista creíble cuando te toque y haz que voten a otro. Si sobrevives a la votación, ganas <b>+1.000 pts</b>.</p>`}
        </div>`;
      }
      const word = you.word || (s.reveal && s.reveal.secretWord) || '—';
      return `<div class="onl-im-role is-crew${compact ? ' is-compact' : ''}">
        <div class="onl-im-role-kicker">${icon('shield', 14)} ERES DE LA TRIPULACIÓN</div>
        <div class="onl-im-role-word">
          <span>LA PALABRA SECRETA</span>
          <b>${esc(word)}</b>
          <em>${esc(you.category || '—')}</em>
        </div>
        ${compact ? '' : `<p class="onl-phase-note">Da pistas que ayuden a los demás sin decir la palabra. Escucha, observa y vota al impostor: si lo expulsas, ganas <b>+500 pts</b> (<b>+100</b> extra si votaste por él).</p>`}
      </div>`;
    }

    /* ---------------- clues feed ---------------- */
    function cluesFeedHTML(s, emptyText) {
      const clues = Array.isArray(s.clues) ? s.clues : [];
      if (!clues.length) return `<div class="onl-im-feed-empty">${esc(emptyText || 'Aún no hay pistas.')}</div>`;
      return clues.map((c, i) => `<div class="onl-im-clue ${c.userId === ctx.me ? 'is-me' : ''} ${c.auto ? 'is-auto' : ''}">
        <span class="onl-im-clue-num">${i + 1}</span>
        <span class="onl-ava" style="padding:0">${PV.avatar(c.userId === ctx.me ? null : { avatar: avatarOf(s, c.userId) || c.avatar || 'astro' })}</span>
        <div class="onl-im-clue-main">
          <b>${esc(c.name || 'JUGADOR')}${c.userId === ctx.me ? ' <i>TÚ</i>' : ''}</b>
          <span>${esc(c.text || '')}</span>
        </div>
        ${c.auto ? '<span class="onl-tag dnf">SIN PISTA</span>' : ''}
      </div>`).join('');
    }

    /* =========================================================
       CLUES PHASE
       ========================================================= */
    function buildClues(s) {
      body.innerHTML = `<div class="onl-im-clues">
        <div data-im-role></div>
        <div class="onl-im-feed-wrap">
          <div class="onl-im-feed-title">${icon('spark', 13)} PISTAS DE LA TRIPULACIÓN <span data-im-clue-count></span></div>
          <div class="onl-im-feed" data-im-feed></div>
        </div>
        <div data-im-turnbox></div>
      </div>`;
      clueTurnKey = '';
      lastClueCount = -1;
      updateClues(s);
    }

    function turnBoxHTML(s) {
      const you = s.you || {};
      if (you.left) {
        return `<div class="onl-im-turn is-wait"><div class="onl-im-turn-kicker">${icon('door', 13)} ABANDONASTE LA PARTIDA</div><p class="onl-phase-note">Puedes seguir mirando la ronda, pero ya no participas en las pistas ni en la votación.</p></div>`;
      }
      if (you.isTurn) {
        return `<div class="onl-im-turn is-mine">
          <div class="onl-im-turn-kicker">${icon('spark', 13)} ES TU TURNO · 25 s</div>
          <div class="onl-im-turn-row">
            <input class="onl-dg-input onl-im-input" data-im-clue-input type="text" maxlength="60" placeholder="Escribe una pista sin decir la palabra…" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" aria-label="Tu pista" value="${esc(draftText)}">
            <button class="btn btn-primary" type="button" data-im-clue-btn>${icon('check', 15)} ENVIAR PISTA</button>
          </div>
          <div class="onl-dg-feedback" data-im-feedback hidden></div>
          <p class="onl-phase-note">No puedes escribir la palabra secreta ni su raíz. Si se agota el tiempo, se registrará <b>«SIN PISTA»</b> en tu nombre y pasará el turno.</p>
        </div>`;
      }
      if (you.submitted) {
        return `<div class="onl-im-turn is-wait"><div class="onl-im-turn-kicker">${icon('check', 13)} TU PISTA ESTÁ ENVIADA</div><p class="onl-phase-note">Esperando al siguiente jugador… Cuando todos den su pista (o se agote su turno) empieza la votación secreta.</p></div>`;
      }
      return `<div class="onl-im-turn is-wait">
        <div class="onl-im-turn-kicker">${icon('clock', 13)} TURNO DE <b>${esc(s.turnName || 'JUGADOR')}</b></div>
        <p class="onl-phase-note">Está pensando su pista. Si no responde en 25 segundos se registrará <b>«SIN PISTA»</b> y pasará el turno.</p>
      </div>`;
    }

    function paintClueControls(s) {
      const inp = body.querySelector('[data-im-clue-input]');
      const btn = body.querySelector('[data-im-clue-btn]');
      const fb = body.querySelector('[data-im-feedback]');
      const you = s.you || {};
      if (btn) {
        btn.disabled = pendingClue || !you.isTurn || !!you.submitted;
        btn.innerHTML = pendingClue ? icon('clock', 15) + ' ENVIANDO…' : icon('check', 15) + ' ENVIAR PISTA';
      }
      if (inp) {
        inp.disabled = pendingClue || !you.isTurn || !!you.submitted;
        if (inp.value !== draftText) inp.value = draftText;
      }
      if (fb) {
        const show = !!clueError && !pendingClue && !!(you.isTurn && !you.submitted);
        fb.hidden = !show;
        fb.className = 'onl-dg-feedback bad';
        fb.innerHTML = show ? `${icon('close', 14)} ${esc(clueError)}` : '';
      }
    }

    function updateClues(s) {
      const roleEl = body.querySelector('[data-im-role]');
      if (roleEl) roleEl.innerHTML = roleCardHTML(s, false);
      const feed = body.querySelector('[data-im-feed]');
      const countEl = body.querySelector('[data-im-clue-count]');
      const clues = Array.isArray(s.clues) ? s.clues : [];
      const total = activeOf(s).length || (s.players || []).length || 0;
      if (countEl) countEl.textContent = `${clues.length}/${total}`;
      const key = `${s.turnId || ''}|${s.you && s.you.isTurn ? 1 : 0}|${s.you && s.you.submitted ? 1 : 0}|${s.you && s.you.left ? 1 : 0}`;
      if (key !== clueTurnKey) {
        clueTurnKey = key;
        const you = s.you || {};
        if (!you.isTurn || you.submitted) { draftText = ''; clueError = ''; }
        const box = body.querySelector('[data-im-turnbox]');
        if (box) box.innerHTML = turnBoxHTML(s);
        if (you.isTurn && !you.submitted) {
          const inp = body.querySelector('[data-im-clue-input]');
          if (inp) { try { inp.focus(); } catch (e) { /* ignore */ } }
        }
      }
      if (feed) {
        const empty = s.turnId
          ? `Aún no hay pistas. Turno de ${nameOf(s, s.turnId)}.`
          : 'Aún no hay pistas.';
        const atBottom = clues.length !== lastClueCount;
        feed.innerHTML = cluesFeedHTML(s, empty);
        if (atBottom) { feed.scrollTop = feed.scrollHeight; lastClueCount = clues.length; }
      }
      paintClueControls(s);
    }

    async function doClue() {
      if (destroyed || pendingClue || !state || state.phase !== 'clues') return;
      const you = state.you || {};
      if (!you.isTurn || you.submitted) return;
      const inp = body.querySelector('[data-im-clue-input]');
      const text = (inp ? inp.value : draftText).trim();
      if (!text) {
        clueError = 'Escribe una pista válida antes de enviar.';
        paintClueControls(state);
        if (inp) inp.focus();
        return;
      }
      draftText = inp ? inp.value : draftText;
      pendingClue = true;
      clueError = '';
      paintClueControls(state);
      const r = await ctx.action('clue', { text }, { silent: true });
      if (destroyed) return;
      pendingClue = false;
      if (r.ok) {
        draftText = '';
        clueError = '';
      } else if (r.error === 'not_your_turn' || r.error === 'wrong_phase') {
        draftText = '';
      } else {
        clueError = r.message || 'El servidor rechazó la pista.';
        if (r.error === 'offline' || r.error === 'destroyed' || r.error === 'unknown') {
          ctx.toast('SIN CONEXIÓN', 'No se pudo enviar la pista; inténtalo de nuevo.', 'wifi', '#ff5c7a');
        }
      }
      if (!state) return;
      if (state.phase === 'clues') {
        updateClues(state);
        if (!pendingClue && state.you && state.you.isTurn && !state.you.submitted) {
          const inp2 = body.querySelector('[data-im-clue-input]');
          if (inp2) { try { inp2.focus(); } catch (e) { /* ignore */ } }
        }
      }
    }

    /* =========================================================
       VOTING PHASE
       ========================================================= */
    function buildVoting(s) {
      body.innerHTML = `<div class="onl-im-voting">
        <div data-im-vote-role></div>
        <div class="onl-im-vote-box">
          <div class="onl-im-vote-head">
            <div class="onl-im-vote-kicker">${icon('users', 14)} ¿QUIÉN ES EL IMPOSTOR?</div>
            <p class="onl-phase-note">Elige a un jugador (no puedes votarte a ti mismo). Tu voto es secreto hasta el resultado y puedes cambiarlo mientras no vote todo el mundo.</p>
          </div>
          <div class="onl-im-vote-grid" data-im-vote-grid></div>
          <div class="onl-im-vote-status" data-im-vote-status></div>
        </div>
        <div class="onl-im-feed-wrap">
          <div class="onl-im-feed-title">${icon('spark', 13)} PISTAS DE LA RONDA</div>
          <div class="onl-im-feed" data-im-vote-feed></div>
        </div>
      </div>`;
      const roleEl = body.querySelector('[data-im-vote-role]');
      if (roleEl) roleEl.innerHTML = roleCardHTML(s, true);
      const feed = body.querySelector('[data-im-vote-feed]');
      if (feed) feed.innerHTML = cluesFeedHTML(s, 'No hubo pistas.');
      updateVotes(s);
    }

    function updateVotes(s) {
      const grid = body.querySelector('[data-im-vote-grid]');
      const statusEl = body.querySelector('[data-im-vote-status]');
      if (!grid) return;
      const you = s.you || {};
      const candidates = activeOf(s).filter(p => p.userId !== ctx.me);
      const locked = !!you.left || pendingVote != null;
      if (!candidates.length) {
        grid.innerHTML = `<div class="onl-im-feed-empty">No hay otros jugadores activos a los que votar.</div>`;
      } else {
        grid.innerHTML = candidates.map(p => {
          const selected = you.vote === p.userId;
          const pending = pendingVote === p.userId;
          return `<button class="onl-im-vote${selected ? ' is-selected' : ''}${pending ? ' is-pending' : ''}" type="button" data-im-vote="${esc(p.userId)}" ${locked ? 'disabled' : ''} aria-pressed="${selected}">
            <span class="onl-ava" style="padding:0">${PV.avatar({ avatar: p.avatar || 'astro', frame: selected ? 'coral' : 'default' })}</span>
            <b>${esc(p.name || 'JUGADOR')}</b>
            ${p.userId === ctx.me ? '<span class="onl-tag turn">TÚ</span>' : ''}
            ${selected ? `<span class="onl-tag ok">${pending ? 'ENVIANDO…' : icon('check', 10) + ' TU VOTO'}</span>` : ''}
          </button>`;
        }).join('');
      }
      if (statusEl) {
        const active = activeOf(s);
        const cast = active.filter(p => p.submitted).length;
        let mine;
        if (you.left) mine = `<span class="onl-im-vote-mine is-off">${icon('door', 12)} Abandonaste la partida: no puedes votar.</span>`;
        else if (you.vote) mine = `<span class="onl-im-vote-mine is-cast">${icon('check', 12)} Has votado por <b>${esc(nameOf(s, you.vote))}</b>. Puedes cambiar tu voto antes de que termine la votación.</span>`;
        else mine = `<span class="onl-im-vote-mine">${icon('clock', 12)} Aún no has votado. Elige a quién expulsar.</span>`;
        statusEl.innerHTML = `${mine}<span class="onl-im-vote-count">${icon('users', 12)} Votos emitidos: <b>${cast}/${active.length}</b></span>`;
      }
    }

    async function doVote(targetId) {
      if (destroyed || pendingVote != null || !state || state.phase !== 'voting') return;
      const you = state.you || {};
      if (you.left) return;
      if (!targetId || targetId === ctx.me) return;
      const target = playerOf(state, targetId);
      if (!target || target.left) return;
      pendingVote = targetId;
      updateVotes(state);
      const r = await ctx.action('vote', { targetId }, { silent: true });
      if (destroyed) return;
      pendingVote = null;
      if (!state || state.phase !== 'voting') return;
      if (!r.ok) {
        ctx.toast('VOTO RECHAZADO', r.message || 'No se pudo registrar tu voto.', 'close', '#ff5c7a');
      }
      updateVotes(state);
    }

    /* =========================================================
       RESULT PHASE
       ========================================================= */
    function bannerOf(rev) {
      if (rev.winner === 'crew') {
        if (rev.impostorLeft) return { win: true, title: 'EL IMPOSTOR ABANDONÓ', sub: 'La tripulación gana: el impostor se fue antes de terminar la partida.' };
        return { win: true, title: '¡LA TRIPULACIÓN GANA!', sub: 'La tripulación votó al impostor y lo expulsó de la partida.' };
      }
      if (rev.tie) return { win: false, title: 'EL IMPOSTOR GANA', sub: 'La votación terminó en empate: nadie fue expulsado y el impostor sobrevive.' };
      if (rev.noVotes) return { win: false, title: 'EL IMPOSTOR GANA', sub: 'Nadie votó a tiempo: el impostor sobrevive.' };
      return { win: false, title: 'EL IMPOSTOR GANA', sub: 'La tripulación no acertó: el impostor sobrevive.' };
    }

    function buildResult(s) {
      const rev = s.reveal || {};
      const you = s.you || {};
      const banner = bannerOf(rev);
      const impostorId = rev.impostorId;
      const ejectedId = rev.ejectedId || null;
      const counts = Array.isArray(rev.counts) ? rev.counts : [];
      const votes = Array.isArray(rev.votes) ? rev.votes : [];
      const iAmImpostor = !!you.isImpostor;
      const iWon = !!you.win;
      const personal = iWon
        ? `<b>${icon('trophy', 14)} ¡Ganaste!</b> Tu rol era <em>${iAmImpostor ? 'IMPOSTOR' : 'TRIPULACIÓN'}</em> y sumas <b>+${fmt(you.gain || 0)} pts</b>.`
        : `<b>${icon('close', 14)} Esta vez no.</b> Tu rol era <em>${iAmImpostor ? 'IMPOSTOR' : 'TRIPULACIÓN'}</em> y no sumas puntos en esta ronda.`;
      const countsHTML = counts.length
        ? counts.map(c => {
            const voters = votes.filter(v => v.targetId === c.targetId);
            const isImp = c.targetId === impostorId;
            const ejected = ejectedId && c.targetId === ejectedId;
            const votersHTML = voters.length
              ? voters.map(v => `<span class="onl-im-voter${v.userId === ctx.me ? ' is-me' : ''}">${esc(v.name || 'JUGADOR')}</span>`).join('')
              : '<em class="onl-im-no-voters">Nadie le votó</em>';
            return `<div class="onl-im-count${isImp ? ' is-impostor' : ''}${ejected ? ' is-ejected' : ''}">
              <div class="onl-im-count-head">
                <span class="onl-ava" style="padding:0">${PV.avatar(c.targetId === ctx.me ? null : { avatar: c.avatar || avatarOf(s, c.targetId) || 'astro', frame: isImp ? 'coral' : 'default' })}</span>
                <b>${esc(c.name || nameOf(s, c.targetId))}</b>
                ${isImp ? '<span class="onl-tag dnf">IMPOSTOR</span>' : ''}
                ${ejected ? `<span class="onl-tag turn">${icon('door', 10)} EXPULSADO</span>` : ''}
                <span class="onl-im-count-num">${fmt(c.count || 0)} ${(c.count || 0) === 1 ? 'voto' : 'votos'}</span>
              </div>
              <div class="onl-im-count-voters">${votersHTML}</div>
            </div>`;
          }).join('')
        : '<div class="onl-im-feed-empty">Sin votos.</div>';
      const scores = (s.players || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0) || String(a.name).localeCompare(String(b.name)));
      const scoresHTML = scores.map(p => `<div class="onl-im-score-row${p.userId === ctx.me ? ' is-me' : ''}${p.left ? ' is-off' : ''}">
        <span class="onl-ava" style="padding:0">${PV.avatar(p.userId === ctx.me ? null : { avatar: p.avatar || 'astro', frame: p.userId === impostorId ? 'coral' : 'default' })}</span>
        <b>${esc(p.name || 'JUGADOR')}${p.userId === ctx.me ? ' <i>TÚ</i>' : ''}</b>
        ${p.userId === impostorId ? '<span class="onl-tag dnf">IMPOSTOR</span>' : '<span class="onl-tag">TRIPULACIÓN</span>'}
        ${p.left ? '<span class="onl-tag dnf">ABANDONÓ</span>' : ''}
        <em class="${(p.score || 0) > 0 ? 'plus' : ''}">+${fmt(p.score || 0)}</em>
      </div>`).join('');
      body.innerHTML = `<div class="onl-im-result">
        <div class="onl-im-banner ${banner.win ? 'is-crew' : 'is-impostor'}">
          <div class="onl-im-banner-title">${banner.title}</div>
          <p class="onl-im-banner-sub">${esc(banner.sub)}</p>
        </div>
        <div class="onl-im-personal ${iWon ? 'is-win' : 'is-loss'}">${personal}</div>
        <div class="onl-im-secret">
          <div class="onl-im-secret-card">
            <span>LA PALABRA SECRETA ERA</span>
            <b>${esc(rev.secretWord || '—')}</b>
            <em>${esc(rev.category || '—')}</em>
          </div>
          <div class="onl-im-secret-card is-impostor">
            <span>EL IMPOSTOR ERA</span>
            <b>${esc(rev.impostorName || '—')}</b>
            <em>${rev.impostorLeft ? 'Abandonó la partida' : (ejectedId && ejectedId === impostorId ? 'Expulsado por votación' : (rev.noVotes ? 'Nadie votó' : 'Sobrevivió a la votación'))}</em>
          </div>
        </div>
        <div class="onl-im-breakdown">
          <div class="onl-im-section">
            <div class="onl-im-section-title">${icon('users', 13)} VOTOS Y ACUSACIONES</div>
            <div class="onl-im-counts">${countsHTML}</div>
          </div>
          <div class="onl-im-section">
            <div class="onl-im-section-title">${icon('trophy', 13)} PUNTUACIÓN DE LA RONDA</div>
            <div class="onl-im-scores">${scoresHTML}</div>
            <p class="onl-phase-note">Tripulación: <b>+500 pts</b> si descubre al impostor (<b>+100</b> extra si votó por él). Impostor: <b>+1.000 pts</b> si sobrevive. Si el impostor abandona, la tripulación gana; si quedan menos de 3 jugadores activos, gana el impostor.</p>
          </div>
        </div>
        <div class="onl-tp-reveal-foot">
          <button class="btn btn-primary" type="button" data-im-ready>${icon('check', 15)} ESTOY LISTO</button>
          <span class="onl-im-readyline" data-im-readyline></span>
          <span class="onl-tp-steps-note">Cuando todos los conectados pulsen «Estoy listo» o se agote el tiempo, verás la clasificación oficial.</span>
        </div>
      </div>`;
      syncResult(s);
    }

    function syncResult(s) {
      const btn = body.querySelector('[data-im-ready]');
      const line = body.querySelector('[data-im-readyline]');
      const you = s.you || {};
      const active = activeOf(s);
      const readyCount = active.filter(p => p.ready).length;
      if (btn) {
        btn.disabled = !!you.ready || !!you.left || pendingReady;
        btn.innerHTML = pendingReady
          ? icon('clock', 15) + ' ENVIANDO…'
          : you.ready ? icon('check', 15) + ' LISTO · ESPERANDO' : icon('check', 15) + ' ESTOY LISTO';
      }
      if (line) line.innerHTML = `${icon('users', 12)} Listos: <b>${readyCount}/${active.length}</b>`;
    }

    async function doReady() {
      if (destroyed || pendingReady || !state || state.phase !== 'result') return;
      if (state.you && state.you.ready) return;
      pendingReady = true;
      syncResult(state);
      const r = await ctx.action('ready_result', {}, { silent: true });
      if (destroyed) return;
      pendingReady = false;
      if (!r.ok && state && state.phase === 'result') {
        ctx.toast('NO SE PUDO MARCAR LISTO', r.message || 'Inténtalo de nuevo.', 'close', '#ff5c7a');
      }
      if (state && state.phase === 'result') syncResult(state);
    }

    /* =========================================================
       STATE → UI
       ========================================================= */
    function killBody() {
      bodyKey = '';
      clueTurnKey = '';
      draftText = '';
      clueError = '';
      pendingClue = false;
      pendingVote = null;
      pendingReady = false;
      lastClueCount = -1;
    }

    function update(s) {
      if (destroyed || !s) return;
      state = s;
      const phase = s.phase;
      const you = s.you || {};
      phaseLabelEl.textContent = phase === 'clues' ? 'PISTAS' : phase === 'voting' ? 'VOTACIÓN' : phase === 'result' ? 'RESULTADO' : '—';
      const cat = (s.reveal && s.reveal.category) || you.category || '';
      catEl.hidden = !cat;
      catEl.textContent = cat;
      phaseEl.textContent = phase === 'clues'
        ? (you.isTurn ? 'TU TURNO · da una pista sin decir la palabra' : (s.turnId ? 'TURNO DE ' + (s.turnName || 'JUGADOR') + ' · 25 s' : 'PISTAS · 25 s por turno'))
        : phase === 'voting'
          ? 'VOTACIÓN SECRETA · 30 s · nadie verá tu voto hasta el final'
          : phase === 'result'
            ? 'RESULTADO · descubre al impostor y la palabra'
            : '';
      const key = phase || '';
      if (key !== bodyKey) {
        killBody();
        bodyKey = key;
        if (phase === 'clues') buildClues(s);
        else if (phase === 'voting') buildVoting(s);
        else if (phase === 'result') buildResult(s);
      } else if (phase === 'clues') {
        updateClues(s);
      } else if (phase === 'voting') {
        updateVotes(s);
      } else if (phase === 'result') {
        syncResult(s);
      }
      updateTimer();
    }

    function updateTimer() {
      if (destroyed || !state) return;
      const ms = ctx.remaining(state.endsAt);
      timerEl.textContent = clock(ms);
      timerWrap.classList.toggle('warn', ms <= 5000 && ms > 0);
    }

    /* =========================================================
       EVENTS
       ========================================================= */
    function onBodyClick(e) {
      if (e.target.closest('[data-im-clue-btn]')) { doClue(); return; }
      const voteBtn = e.target.closest('[data-im-vote]');
      if (voteBtn) { doVote(voteBtn.dataset.imVote); return; }
      if (e.target.closest('[data-im-ready]')) doReady();
    }
    function onBodyKey(e) {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest('[data-im-clue-input]')) {
        e.preventDefault();
        doClue();
      }
    }
    function onBodyInput(e) {
      const inp = e.target.closest('[data-im-clue-input]');
      if (!inp) return;
      draftText = inp.value;
      if (clueError) {
        clueError = '';
        if (state) paintClueControls(state);
      }
    }
    body.addEventListener('click', onBodyClick);
    body.addEventListener('keydown', onBodyKey);
    body.addEventListener('input', onBodyInput);
    const tick = setInterval(updateTimer, 200);

    return {
      update,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        clearInterval(tick);
        body.removeEventListener('click', onBodyClick);
        body.removeEventListener('keydown', onBodyKey);
        body.removeEventListener('input', onBodyInput);
        killBody();
      }
    };
  });
})();

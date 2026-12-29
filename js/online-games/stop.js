/* PIXELVERSE — online view: STOP / BASTA (server-authoritative engine).
   Modes: Clásico (7 fixed categories) & Random (rotating creative bank).
   Validation: player voting (Válida / Inválida) with NO forced timer;
   the host explicitly advances categories, rounds, and finish. */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon;
  const PHASE_LABEL = {
    writing: 'ESCRIBIENDO · completa las categorías',
    closing: 'CIERRE · quedan unos segundos tras el ¡BASTA!',
    validation: 'REVISIÓN Y VOTACIÓN · vota si cada palabra es Válida o Inválida',
    round_result: 'RESULTADOS DE LA RONDA · esperando al anfitrión'
  };
  const REASON = {
    rejected: 'Invalidada por votos',
    flagged: 'Invalidada por votos',
    duplicate: 'Repetida (0 pts)',
    empty: 'Vacía',
    ok: 'Válida'
  };

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  }
  function startsWithLetter(text, letter) {
    const w = norm(text);
    return w.length >= 2 && !!letter && w[0] === String(letter).toUpperCase();
  }
  function clock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s >= 60) { const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }
    return String(s);
  }

  PV.registerOnlineGame('stop', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = `<div class="onl-stop">
      <div class="onl-stop-head">
        <div class="onl-round-pill">RONDA <b data-round>—</b>/<span data-total>5</span></div>
        <span class="rm-mode-pill on" data-mode-pill>CLÁSICO</span>
        <div class="onl-letter-box"><span>LETRA</span><b data-letter>?</b></div>
        <div class="onl-timer" data-timer-wrap><span>TIEMPO</span><b data-timer>—</b></div>
      </div>
      <div class="onl-stop-phase" data-phase></div>
      <div class="stop-wheel" data-wheel hidden></div>
      <div data-body><div class="onl-loading">${icon('clock', 16)} ESPERANDO LA RONDA…</div></div>
    </div>`;
    const q = sel => el.querySelector(sel);
    const roundEl = q('[data-round]'), totalEl = q('[data-total]'), letterEl = q('[data-letter]');
    const modePillEl = q('[data-mode-pill]');
    const timerEl = q('[data-timer]'), timerWrap = q('[data-timer-wrap]'), phaseEl = q('[data-phase]'), body = q('[data-body]');

    let state = null, bodyKey = '', saveTimer = 0, saveDirty = false;
    let localAnswers = [];
    let pendingBasta = false, pendingAction = false, destroyed = false;
    let viewMode = 'category'; // 'category' | 'table'

    function stopTimer() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; } }

    async function flushAnswers(silent) {
      if (destroyed || !state || !saveDirty) return;
      if (!(state.phase === 'writing' || state.phase === 'closing')) { saveDirty = false; stopTimer(); return; }
      saveDirty = false;
      stopTimer();
      const r = await ctx.action('set_answers', { answers: localAnswers.slice() }, { silent: silent !== false });
      if (!r.ok && (r.error === 'offline' || r.error === 'timeout')) saveDirty = true;
    }

    async function doBasta() {
      if (destroyed || pendingBasta || !state || state.phase !== 'writing') return;
      pendingBasta = true;
      saveDirty = false; stopTimer();
      syncWriting(state);
      await ctx.action('set_answers', { answers: localAnswers.slice() }, { silent: true });
      const r = await ctx.action('basta', {});
      pendingBasta = false;
      if (destroyed) return;
      if (!r.ok && state && state.phase === 'writing') syncWriting(state);
    }

    async function runAction(type, payload) {
      if (destroyed || pendingAction) return;
      pendingAction = true;
      try {
        await ctx.action(type, payload || {});
      } finally {
        pendingAction = false;
      }
    }

    /* ---------------- writing / closing ---------------- */
    function buildWriting(s) {
      const src = s.you && Array.isArray(s.you.answers) ? s.you.answers : [];
      const cats = s.categories || [];
      localAnswers = cats.map((_, i) => String(src[i] == null ? '' : src[i]));
      body.innerHTML = `<div class="onl-stop-form">
        ${cats.map((c, i) => `<div class="onl-stop-row">
          <label for="stop-ans-${i}"><i>${i + 1}</i><span>${esc(c)}</span></label>
          <input id="stop-ans-${i}" class="onl-stop-input" type="text" data-answer-cat="${i}" value="${esc(localAnswers[i])}"
            maxlength="32" placeholder="Empieza por «${esc(s.letter || '')}»…" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false">
        </div>`).join('')}
        <div class="onl-stop-actions">
          <button class="btn btn-basta" type="button" data-basta>${icon('flag', 16)} ¡BASTA!</button>
          <span class="onl-stop-saved" data-valid-count></span>
        </div>
        <p class="onl-phase-note" data-basta-note></p>
      </div>`;
    }

    function syncWriting(s) {
      const closing = s.phase === 'closing';
      const inputs = Array.from(body.querySelectorAll('[data-answer-cat]'));
      const left = !!(s.you && s.you.left);
      inputs.forEach((inp, i) => {
        if (document.activeElement !== inp && inp.value !== localAnswers[i]) inp.value = localAnswers[i];
        inp.classList.toggle('ok', startsWithLetter(localAnswers[i], s.letter));
        inp.disabled = left;
      });
      const cnt = localAnswers.filter(a => startsWithLetter(a, s.letter)).length;
      const badge = body.querySelector('[data-valid-count]');
      if (badge) {
        badge.textContent = cnt + '/' + localAnswers.length + ' con la letra ' + (s.letter || '') + (cnt === localAnswers.length && cnt > 0 ? ' · ¡+20 pts bonus!' : '');
        badge.classList.toggle('on', cnt === localAnswers.length && cnt > 0);
      }
      const btn = body.querySelector('[data-basta]');
      const note = body.querySelector('[data-basta-note]');
      const mine = !!(s.you && s.you.bastaPressed);
      if (btn) {
        btn.disabled = pendingBasta || closing || left;
        btn.innerHTML = closing
          ? (mine ? icon('check', 16) + ' ¡BASTA! PULSADO' : icon('clock', 16) + ' CIERRE EN CURSO')
          : (pendingBasta ? icon('clock', 16) + ' ENVIANDO…' : icon('flag', 16) + ' ¡BASTA!');
      }
      if (note) {
        if (closing) {
          note.innerHTML = mine
            ? 'Has cerrado la ronda: termina de completar tus respuestas antes de que acabe el tiempo.'
            : `<b>${esc(s.bastaName || 'Un jugador')}</b> pulsó ¡BASTA! Termina de escribir tus respuestas antes de que acabe el tiempo.`;
        } else {
          note.innerHTML = 'Al terminar la escritura pasarán a <b>Revisión por votación</b> sin límite de tiempo: el anfitrión avanzará cada categoría cuando terminen de votar.';
        }
      }
    }

    /* ---------------- validation (voting, no forced timer) ---------------- */
    function voteInfoOf(s, userId, cat) {
      const list = s.votes && s.votes[userId];
      return (list && list[cat]) || { valid: 0, invalid: 0, totalVoters: 0, rejected: false, isDuplicate: false, duplicateCount: 0, myVote: null, letterMismatch: false };
    }

    function categoryVoteHTML(s, catIdx) {
      const cats = s.categories || [];
      const catName = cats[catIdx] || '';
      const subs = Array.isArray(s.submissions) ? s.submissions : [];
      const iLeft = !!(s.you && s.you.left);
      const cards = subs.map(sub => {
        const isMe = sub.userId === ctx.me;
        const ans = (sub.answers && sub.answers[catIdx]) || '';
        const info = voteInfoOf(s, sub.userId, catIdx);
        const canVote = !isMe && !sub.left && !!ans && !iLeft && !info.isDuplicate;
        const statusLabel = !ans
          ? 'Vacía (0 pts)'
          : (info.isDuplicate
              ? `Repetida (0 pts)`
              : (info.rejected ? 'Se rechazará (0 pts)' : 'Aprobada por ahora'));
        const statusCls = !ans ? 'empty' : ((info.rejected || info.isDuplicate) ? 'bad' : 'ok');
        return `<div class="stop-vote-card ${isMe ? 'is-me' : ''} ${statusCls}">
          <div class="stop-vote-who">
            <span class="onl-ava">${PV.avatar({ avatar: sub.avatar || 'astro' })}</span>
            <div class="stop-vote-meta">
              <b>${esc(sub.name || 'JUGADOR')} ${isMe ? '<span class="rm-tag me">TÚ</span>' : ''}${sub.userId === s.bastaBy ? ' <span class="onl-tag basta">¡BASTA!</span>' : ''}</b>
              <span class="stop-vote-ans">${esc(ans || '— Sin respuesta —')}</span>
              ${ans && info.isDuplicate ? `<span class="stop-vote-warn">⛔ Repetida (0 pts) · ×${info.duplicateCount || 2}</span>` : ''}
              ${ans && !info.isDuplicate && info.letterMismatch ? `<span class="stop-vote-warn">⚠ No empieza por «${esc(s.letter || '')}»</span>` : ''}
            </div>
          </div>
          <div class="stop-vote-side">
            <div class="stop-vote-tally">
              <span class="stop-v-ok">✓ ${info.valid}</span>
              <span class="stop-v-bad">✕ ${info.invalid}</span>
              <em class="stop-v-status ${statusCls}">${statusLabel}</em>
            </div>
            ${canVote ? `<div class="stop-vote-btns">
              <button type="button" class="stop-vote-btn is-valid ${info.myVote === 'valid' ? 'active' : ''}" data-vote-user="${esc(sub.userId)}" data-vote-cat="${catIdx}" data-vote-val="${info.myVote === 'valid' ? '' : 'valid'}">✓ Válida</button>
              <button type="button" class="stop-vote-btn is-invalid ${info.myVote === 'invalid' ? 'active' : ''}" data-vote-user="${esc(sub.userId)}" data-vote-cat="${catIdx}" data-vote-val="${info.myVote === 'invalid' ? '' : 'invalid'}">✕ Inválida</button>
            </div>` : (isMe && ans ? '<span class="muted" style="font-size:11.5px">Tu respuesta</span>' : '')}
          </div>
        </div>`;
      }).join('');

      return `<div class="stop-cat-banner">
        <span>CATEGORÍA ${catIdx + 1} DE ${cats.length}</span>
        <b>${esc(catName)}</b>
      </div>
      <div class="stop-vote-list">${cards}</div>`;
    }

    function tableVoteHTML(s) {
      const cats = s.categories || [];
      const subs = Array.isArray(s.submissions) ? s.submissions : [];
      const iLeft = !!(s.you && s.you.left);
      const rows = subs.map(sub => {
        const isMe = sub.userId === ctx.me;
        return `<tr class="${isMe ? 'is-me' : ''} ${sub.left ? 'is-left' : ''}">
          <td class="who"><span class="onl-stop-who"><b>${esc(sub.name || 'JUGADOR')}</b>${isMe ? '<span class="rm-tag me">TÚ</span>' : ''}${sub.userId === s.bastaBy ? '<span class="onl-tag basta">¡BASTA!</span>' : ''}</span></td>
          ${cats.map((_, cat) => {
            const ans = (sub.answers && sub.answers[cat]) || '';
            const info = voteInfoOf(s, sub.userId, cat);
            const canVote = !isMe && !sub.left && !!ans && !iLeft && !info.isDuplicate;
            const cls = ['cell', ans ? '' : 'empty', (info.rejected || info.isDuplicate) ? 'rejected' : (info.valid > info.invalid ? 'good' : '')].join(' ');
            return `<td class="${cls}">
              <span class="onl-stop-ans">${esc(ans || '—')}</span>
              ${ans && info.isDuplicate ? `<span class="stop-vote-warn">⛔ Repetida (0 pts)</span>` : ''}
              ${ans && !info.isDuplicate && info.letterMismatch ? `<span class="stop-vote-warn">⚠ Letra</span>` : ''}
              ${ans ? `<span class="onl-stop-flagmeta">${info.isDuplicate ? 'Auto-invalidada' : `✓ ${info.valid} · ✕ ${info.invalid}${info.rejected ? ' · Inválida' : ''}`}</span>` : ''}
              ${canVote ? `<div class="stop-vote-btns mini">
                <button type="button" class="stop-vote-btn is-valid ${info.myVote === 'valid' ? 'active' : ''}" data-vote-user="${esc(sub.userId)}" data-vote-cat="${cat}" data-vote-val="${info.myVote === 'valid' ? '' : 'valid'}" aria-label="Válida">✓</button>
                <button type="button" class="stop-vote-btn is-invalid ${info.myVote === 'invalid' ? 'active' : ''}" data-vote-user="${esc(sub.userId)}" data-vote-cat="${cat}" data-vote-val="${info.myVote === 'invalid' ? '' : 'invalid'}" aria-label="Inválida">✕</button>
              </div>` : ''}
            </td>`;
          }).join('')}
        </tr>`;
      }).join('');
      return `<div class="onl-stop-table-wrap" data-validation-wrap>
        <table class="onl-stop-table">
          <thead><tr><th class="who">JUGADOR</th>${cats.map((c, i) => `<th>${i + 1}. ${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    }

    function renderValidation(s) {
      const prev = body.querySelector('[data-validation-wrap]');
      const sl = prev ? prev.scrollLeft : 0;
      const cats = s.categories || [];
      const catIdx = Math.max(0, Math.min(cats.length - 1, Number(s.reviewCategory) || 0));
      const isHost = !!s.isHost;
      const active = (s.players || []).filter(p => !p.left);
      const readyCount = active.filter(p => p.ready).length;
      const ready = !!(s.you && s.you.ready);
      const left = !!(s.you && s.you.left);

      const tabs = `<div class="stop-cat-tabs" role="tablist" aria-label="Categorías en revisión">
        ${cats.map((c, i) => `<button type="button" class="chip ${i === catIdx ? 'active' : ''}" ${isHost ? `data-set-cat="${i}"` : 'disabled'}>${i + 1}. ${esc(c)}</button>`).join('')}
        <button type="button" class="btn btn-ghost btn-sm" style="margin-left:auto" data-toggle-view>${viewMode === 'category' ? 'Ver tabla completa' : 'Por categoría'}</button>
      </div>`;

      const hostControls = isHost
        ? `<div class="stop-host-bar">
            <button type="button" class="btn btn-ghost btn-sm" data-host-act="prev_category" ${catIdx === 0 ? 'disabled' : ''}>← Anterior</button>
            ${catIdx < cats.length - 1
              ? `<button type="button" class="btn btn-primary btn-sm" data-host-act="next_category">Siguiente categoría →</button>`
              : `<button type="button" class="btn btn-primary btn-sm" data-host-act="finish_validation">Calcular puntos de la ronda →</button>`}
            ${catIdx < cats.length - 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-host-act="finish_validation">Cerrar votación ahora</button>` : ''}
          </div>`
        : `<p class="onl-phase-note">Esperando a que el anfitrión (<b>${esc(s.hostName || 'Anfitrión')}</b>) avance a la siguiente categoría o calcule los puntos.</p>`;

      body.innerHTML = `${tabs}
        ${viewMode === 'category' ? categoryVoteHTML(s, catIdx) : tableVoteHTML(s)}
        <div class="onl-stop-readyline">${icon('users', 12)} Terminaron de votar: <b>${readyCount}/${active.length}</b> · Sin límite de tiempo: el anfitrión avanza cuando estén listos.</div>
        <div class="onl-stop-valfoot">
          <p class="onl-phase-note"><b>Reglas STOP 2.0:</b> si una palabra recibe más votos <b>✕ Inválida</b> que <b>✓ Válida</b> vale <b>0 pts</b>. Si es aprobada: <b>100 pts única</b>, <b>0 pts repetida</b> (invalidada automáticamente).</p>
          <button class="btn ${ready ? 'btn-ghost' : 'btn-primary'} btn-sm" type="button" data-stop-ready ${ready || left ? 'disabled' : ''}>${ready ? icon('check', 14) + ' Listo' : icon('check', 14) + ' Terminé de votar'}</button>
        </div>
        ${hostControls}`;

      const wrap = body.querySelector('[data-validation-wrap]');
      if (wrap) wrap.scrollLeft = sl;
    }

    /* ---------------- round result (no forced timer) ---------------- */
    function renderRoundResult(s) {
      const lr = s.lastRound;
      if (!lr) { body.innerHTML = `<div class="onl-loading">${icon('clock', 16)} CALCULANDO RESULTADOS…</div>`; return; }
      const cats = lr.categories || [];
      const totals = new Map((s.players || []).map(p => [p.userId, p.score || 0]));
      const rows = (lr.rows || []).map(row => {
        const isMe = row.userId === ctx.me;
        const tags = [];
        if (isMe) tags.push('<span class="rm-tag me">TÚ</span>');
        if (row.left) tags.push('<span class="onl-tag dnf">ABANDONÓ</span>');
        if (row.bastaBonus > 0) tags.push(`<span class="onl-tag basta">+${row.bastaBonus} BASTA</span>`);
        return `<tr class="${isMe ? 'is-me' : ''} ${row.left ? 'is-left' : ''}">
          <td class="who"><span class="onl-stop-who"><b>${esc(row.name || 'JUGADOR')}</b>${tags.join('')}</span></td>
          ${cats.map((_, cat) => {
            const c = row.cells && row.cells[cat];
            if (!c) return '<td class="cell empty"><span class="onl-stop-ans">—</span></td>';
            const isDup = c.duplicate || c.reason === 'duplicate';
            const cls = c.points >= 100 ? 'good' : (isDup ? 'bad' : (c.points > 0 ? 'half' : 'bad'));
            const label = isDup
              ? `Repetida (0 pts)${c.count > 1 ? ` ×${c.count}` : ''}`
              : (c.valid ? 'Única' : (REASON[c.reason] || 'Inválida'));
            return `<td class="cell ${cls}"><span class="onl-stop-ans">${esc(c.answer || '—')}</span><span class="onl-stop-pts">${c.points > 0 ? '+' + c.points : '0'} · ${esc(label)}</span></td>`;
          }).join('')}
          <td class="pts"><b>+${PV.fmt(row.roundScore || 0)}</b><span>Total ${PV.fmt(totals.get(row.userId) || 0)}</span></td>
        </tr>`;
      }).join('');
      const isLast = (s.round || 0) >= (s.totalRounds || 5);
      const bonus = s.bastaBonus
        ? `<div class="onl-stop-bonus">${icon('star', 13)} Bonus ¡BASTA!: <b>${esc(s.bastaBonus.name)}</b> +${s.bastaBonus.points} pts por tener todas las respuestas aprobadas.</div>`
        : '';
      const hostBar = s.isHost
        ? `<div class="stop-host-bar">
            <button type="button" class="btn btn-primary" data-host-act="next_round">${isLast ? icon('trophy', 15) + ' Ver podio final →' : icon('play', 14) + ' Siguiente ronda →'}</button>
            ${!isLast ? `<button type="button" class="btn btn-ghost btn-sm" data-host-act="end_match">${icon('flag', 13)} Finalizar partida</button>` : ''}
          </div>`
        : `<p class="onl-phase-note">${isLast ? `Esperando a que el anfitrión (<b>${esc(s.hostName || 'Anfitrión')}</b>) muestre el podio final.` : `Esperando a que el anfitrión (<b>${esc(s.hostName || 'Anfitrión')}</b>) inicie la siguiente ronda.`}</p>`;

      body.innerHTML = `<div class="onl-stop-table-wrap">
        <table class="onl-stop-table">
          <thead><tr><th class="who">JUGADOR</th>${cats.map(c => `<th>${esc(c)}</th>`).join('')}<th style="text-align:right">RONDA</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${bonus}
      ${hostBar}`;
    }

    /* ---------------- state → UI ---------------- */
    function update(s) {
      if (destroyed || !s) return;
      state = s;
      roundEl.textContent = s.round != null ? String(s.round) : '—';
      totalEl.textContent = s.totalRounds != null ? String(s.totalRounds) : '5';
      letterEl.textContent = s.letter || '?';
      if (modePillEl) modePillEl.textContent = s.stopMode === 'random' ? 'MODO RANDOM' : 'MODO CLÁSICO';
      phaseEl.textContent = PHASE_LABEL[s.phase] || '';

      const wheel = q('[data-wheel]');
      const wheelKey = s.wheel ? s.round + ':' + s.wheel.options.join('|') : '';
      if (wheel && wheel.dataset.key !== wheelKey) {
        wheel.dataset.key = wheelKey;
        wheel.hidden = !s.wheel;
        if (s.wheel) {
          const n = s.wheel.options.length, angle = 360 - (s.wheel.selected + .5) * 360 / n;
          const colors = ['#22d9e8', '#9e7bff', '#ff6b9d', '#ffc857', '#5ce6a0', '#ff7f50'];
          const slices = s.wheel.options.map((_, i) => colors[i % colors.length] + ' ' + i * 360 / n + 'deg ' + (i + 1) * 360 / n + 'deg');
          wheel.innerHTML = '<span class="stop-wheel-disc" aria-hidden="true" style="--slices:conic-gradient(' + slices.join(',') +
            ');--angle:' + (1080 + angle) + 'deg"></span><span>Categoría destacada · <b>' + esc(s.wheel.options[s.wheel.selected]) + '</b></span>';
        }
      }

      const live = s.phase === 'writing' || s.phase === 'closing';
      const key = live ? ('live:' + s.round + ':' + s.letter + ':' + (s.categories || []).join('|')) : (s.phase + ':' + s.round);
      if (key !== bodyKey) {
        bodyKey = key;
        saveDirty = false; stopTimer();
        pendingBasta = false;
        if (live) buildWriting(s);
      }
      if (live) syncWriting(s);
      else if (s.phase === 'validation') renderValidation(s);
      else renderRoundResult(s);
      updateTimer();
    }

    function updateTimer() {
      if (destroyed || !state) return;
      if (state.endsAt == null) {
        timerEl.textContent = '∞';
        timerWrap.classList.remove('warn');
        timerWrap.classList.add('reveal');
        return;
      }
      timerWrap.classList.remove('reveal');
      const ms = ctx.remaining(state.endsAt);
      timerEl.textContent = clock(ms);
      timerWrap.classList.toggle('warn', ms <= 5000 && ms > 0);
    }

    /* ---------------- events ---------------- */
    body.addEventListener('input', e => {
      const inp = e.target.closest('[data-answer-cat]');
      if (!inp || !state) return;
      const i = Number(inp.dataset.answerCat);
      localAnswers[i] = inp.value;
      inp.classList.toggle('ok', startsWithLetter(inp.value, state.letter));
      const cnt = localAnswers.filter(a => startsWithLetter(a, state.letter)).length;
      const badge = body.querySelector('[data-valid-count]');
      if (badge) {
        badge.textContent = cnt + '/' + localAnswers.length + ' con la letra ' + (state.letter || '') + (cnt === localAnswers.length && cnt > 0 ? ' · ¡+20 pts bonus!' : '');
        badge.classList.toggle('on', cnt === localAnswers.length && cnt > 0);
      }
      saveDirty = true;
      stopTimer();
      saveTimer = setTimeout(() => { saveTimer = 0; flushAnswers(true); }, 550);
    });
    body.addEventListener('focusout', e => {
      if (e.target.closest('[data-answer-cat]')) flushAnswers(true);
    });
    body.addEventListener('keydown', e => {
      const inp = e.target.closest('[data-answer-cat]');
      if (!inp || e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (Number(inp.dataset.answerCat) === localAnswers.length - 1) {
        flushAnswers(true);
        const b = body.querySelector('[data-basta]');
        if (b && !b.disabled) b.focus();
      } else {
        const next = body.querySelector('[data-answer-cat="' + (Number(inp.dataset.answerCat) + 1) + '"]');
        if (next) next.focus();
      }
    });
    body.addEventListener('click', e => {
      const basta = e.target.closest('[data-basta]');
      if (basta) { doBasta(); return; }
      const toggleView = e.target.closest('[data-toggle-view]');
      if (toggleView && state && state.phase === 'validation') {
        viewMode = viewMode === 'category' ? 'table' : 'category';
        renderValidation(state);
        return;
      }
      const setCat = e.target.closest('[data-set-cat]');
      if (setCat && !setCat.disabled) {
        runAction('set_category', { cat: Number(setCat.dataset.setCat) });
        return;
      }
      const voteBtn = e.target.closest('[data-vote-user]');
      if (voteBtn && !voteBtn.disabled) {
        const val = voteBtn.dataset.voteVal === '' ? null : voteBtn.dataset.voteVal;
        ctx.sfx('click');
        runAction('vote', { targetId: voteBtn.dataset.voteUser, cat: Number(voteBtn.dataset.voteCat), vote: val });
        return;
      }
      const hostAct = e.target.closest('[data-host-act]');
      if (hostAct && !hostAct.disabled) {
        ctx.sfx('click');
        runAction(hostAct.dataset.hostAct, {});
        return;
      }
      const ready = e.target.closest('[data-stop-ready]');
      if (ready && !ready.disabled) {
        ctx.sfx('click');
        runAction('ready_validation', {});
      }
    });

    const tick = setInterval(updateTimer, 200);

    return {
      update,
      destroy() {
        destroyed = true;
        clearInterval(tick);
        stopTimer();
      }
    };
  });
})();

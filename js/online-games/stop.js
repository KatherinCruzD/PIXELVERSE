/* PIXELVERSE — online view: STOP / BASTA (server-authoritative engine) */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon;
  const PHASE_LABEL = {
    writing: 'ESCRIBIENDO · completa las categorías',
    closing: 'CIERRE · quedan unos segundos tras el ¡BASTA!',
    validation: 'VALIDACIÓN · impugna las respuestas dudosas',
    round_result: 'RESULTADOS DE LA RONDA'
  };
  const REASON = { flagged: 'Impugnada', empty: 'Vacía', short: 'Muy corta', letter: 'No empieza por la letra', ok: 'Válida' };

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  }
  function validAnswer(text, letter) {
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
        <div class="onl-letter-box"><span>LETRA</span><b data-letter>?</b></div>
        <div class="onl-timer" data-timer-wrap><span>TIEMPO</span><b data-timer>—</b></div>
      </div>
      <div class="onl-stop-phase" data-phase></div>
      <div class="stop-wheel" data-wheel hidden></div>
      <div data-body><div class="onl-loading">${icon('clock', 16)} ESPERANDO LA RONDA…</div></div>
    </div>`;
    const q = sel => el.querySelector(sel);
    const roundEl = q('[data-round]'), totalEl = q('[data-total]'), letterEl = q('[data-letter]');
    const timerEl = q('[data-timer]'), timerWrap = q('[data-timer-wrap]'), phaseEl = q('[data-phase]'), body = q('[data-body]');

    let state = null, bodyKey = '', saveTimer = 0, saveDirty = false;
    let localAnswers = ['', '', '', '', ''];
    let pendingBasta = false, pendingFlag = '', destroyed = false;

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

    async function doFlag(btn) {
      if (destroyed || pendingFlag || !state || state.phase !== 'validation') return;
      const targetId = btn.dataset.flagUser, cat = Number(btn.dataset.flagCat);
      pendingFlag = targetId + ':' + cat;
      btn.disabled = true;
      btn.textContent = 'ENVIANDO…';
      const r = await ctx.action('flag', { targetId, cat }, { silent: true });
      pendingFlag = '';
      if (!r.ok && r.error && r.error !== 'already_invalid' && r.error !== 'empty_answer' && r.error !== 'wrong_phase') {
        ctx.toast('NO SE PUDO IMPUGNAR', r.message || 'Inténtalo de nuevo.', 'close', '#ff5c7a');
      }
      if (!destroyed && state && state.phase === 'validation') renderValidation(state);
    }

    async function doReady(btn) {
      if (destroyed || !state || state.phase !== 'validation' || (state.you && state.you.ready)) return;
      btn.disabled = true;
      const r = await ctx.action('ready_validation', {});
      if (!r.ok && !destroyed && state && state.phase === 'validation') {
        const b = body.querySelector('[data-stop-ready]');
        if (b && !(state.you && state.you.ready)) b.disabled = false;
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
        inp.classList.toggle('ok', validAnswer(localAnswers[i], s.letter));
        inp.disabled = left;
      });
      const cnt = localAnswers.filter(a => validAnswer(a, s.letter)).length;
      const badge = body.querySelector('[data-valid-count]');
      if (badge) {
        badge.textContent = cnt + '/' + localAnswers.length + ' válidas' + (cnt === localAnswers.length ? ' · ¡+20 pts de bonus!' : '');
        badge.classList.toggle('on', cnt === localAnswers.length);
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
          note.innerHTML = 'Escribe una respuesta por categoría (mínimo 2 letras, debe empezar por la letra). Enter pasa a la siguiente. Pulsa <b>¡BASTA!</b> para cerrar la ronda; si nadie lo hace, se cierra sola al agotarse el tiempo.';
        }
      }
    }

    /* ---------------- validation ---------------- */
    function validationHTML(s) {
      const cats = s.categories || [];
      const threshold = s.flagThreshold || 1;
      const myFlags = new Set(((s.you && s.you.flags) || []).map(f => f.targetId + ':' + f.cat));
      const subs = Array.isArray(s.submissions) ? s.submissions : [];
      const active = (s.players || []).filter(p => !p.left);
      const readyCount = active.filter(p => p.ready).length;
      const rows = subs.map(sub => {
        const isMe = sub.userId === ctx.me;
        const counts = (s.flagCounts && s.flagCounts[sub.userId]) || [];
        const whoTags = [];
        if (isMe) whoTags.push('<span class="rm-tag me">TÚ</span>');
        if (sub.left) whoTags.push('<span class="onl-tag dnf">ABANDONÓ</span>');
        else if (sub.connected === false) whoTags.push('<span class="rm-tag off">DESCONECTADO</span>');
        if (sub.ready && !sub.left) whoTags.push('<span class="onl-tag ok">LISTO</span>');
        if (sub.userId === s.bastaBy) whoTags.push('<span class="onl-tag basta">¡BASTA!</span>');
        return `<tr class="${isMe ? 'is-me' : ''} ${sub.left ? 'is-left' : ''}">
          <td class="who"><span class="onl-stop-who"><b>${esc(sub.name || 'JUGADOR')}</b>${whoTags.join('')}</span></td>
          ${cats.map((_, cat) => {
            const ans = (sub.answers && sub.answers[cat]) || '';
            const cnt = counts[cat] || 0;
            const flaggedByMe = myFlags.has(sub.userId + ':' + cat);
            const danger = cnt >= threshold;
            const canFlag = !isMe && !sub.left && !!ans && !flaggedByMe && !(s.you && s.you.left);
            const pending = pendingFlag === sub.userId + ':' + cat;
            const cls = ['cell', ans ? '' : 'empty', danger ? 'rejected' : (cnt > 0 ? 'flagged' : '')].join(' ');
            return `<td class="${cls}">
              <span class="onl-stop-ans">${esc(ans || '—')}</span>
              ${cnt > 0 ? `<span class="onl-stop-flagmeta">⚑ ${cnt}/${threshold} impugnaciones</span>` : ''}
              ${canFlag ? `<button class="onl-flag-btn" type="button" data-flag-user="${esc(sub.userId)}" data-flag-cat="${cat}" ${pending ? 'disabled' : ''}>${pending ? 'ENVIANDO…' : '⚑ IMPUGNAR'}</button>` : ''}
              ${flaggedByMe ? '<span class="onl-flagged-tag">IMPUGNADA POR TI</span>' : ''}
              ${danger ? '<span class="onl-flag-threat">SE RECHAZARÁ</span>' : ''}
            </td>`;
          }).join('')}
        </tr>`;
      }).join('');
      const ready = !!(s.you && s.you.ready);
      const left = !!(s.you && s.you.left);
      return `<div class="onl-stop-table-wrap" data-validation-wrap>
        <table class="onl-stop-table">
          <thead><tr><th class="who">JUGADOR</th>${cats.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${rows || '<tr><td colspan="6" class="empty">Sin respuestas.</td></tr>'}</tbody>
        </table>
      </div>
      <div class="onl-stop-readyline">${icon('users', 12)} Listos: <b>${readyCount}/${active.length}</b> · Cuando todos los conectados estén listos, la ronda se corrige al instante.</div>
      <div class="onl-stop-valfoot">
        <p class="onl-phase-note"><b>Impugna las respuestas dudosas:</b> una respuesta se rechaza si la impugnan al menos <b>${threshold}</b> de los demás jugadores (la mitad + 1).</p>
        <button class="btn ${ready ? 'btn-ghost' : 'btn-primary'}" type="button" data-stop-ready ${ready || left || (s.you && s.you.ready) ? 'disabled' : ''}>${ready ? icon('check', 14) + ' LISTO' : icon('check', 14) + ' ESTOY LISTO'}</button>
      </div>`;
    }

    function renderValidation(s) {
      const prev = body.querySelector('[data-validation-wrap]');
      const sl = prev ? prev.scrollLeft : 0;
      body.innerHTML = validationHTML(s);
      const wrap = body.querySelector('[data-validation-wrap]');
      if (wrap) wrap.scrollLeft = sl;
    }

    /* ---------------- round result ---------------- */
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
            const cls = c.points >= 100 ? 'good' : c.points > 0 ? 'half' : 'bad';
            const label = c.valid ? (c.count > 1 ? `Repetida ×${c.count}` : 'Única') : (REASON[c.reason] || 'Inválida');
            return `<td class="cell ${cls}"><span class="onl-stop-ans">${esc(c.answer || '—')}</span><span class="onl-stop-pts">+${c.points} · ${esc(label)}</span></td>`;
          }).join('')}
          <td class="pts"><b>+${PV.fmt(row.roundScore || 0)}</b><span>Total ${PV.fmt(totals.get(row.userId) || 0)}</span></td>
        </tr>`;
      }).join('');
      const isLast = (s.round || 0) >= (s.totalRounds || 5);
      const bonus = s.bastaBonus
        ? `<div class="onl-stop-bonus">${icon('star', 13)} Bonus ¡BASTA!: <b>${esc(s.bastaBonus.name)}</b> +${s.bastaBonus.points} pts por tener las 5 respuestas válidas.</div>`
        : '';
      body.innerHTML = `<div class="onl-stop-table-wrap">
        <table class="onl-stop-table">
          <thead><tr><th class="who">JUGADOR</th>${cats.map(c => `<th>${esc(c)}</th>`).join('')}<th style="text-align:right">RONDA</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${bonus}
      <p class="onl-phase-note">${isLast ? 'Era la última ronda: en unos segundos verás la clasificación final.' : 'La siguiente ronda empieza automáticamente en unos segundos.'}</p>`;
    }

    /* ---------------- state → UI ---------------- */
    function update(s) {
      if (destroyed || !s) return;
      state = s;
      roundEl.textContent = s.round != null ? String(s.round) : '—';
      totalEl.textContent = s.totalRounds != null ? String(s.totalRounds) : '5';
      letterEl.textContent = s.letter || '?';
      phaseEl.textContent = PHASE_LABEL[s.phase] || '';
      const wheel = q('[data-wheel]');
      const wheelKey = s.wheel ? s.round + ':' + s.wheel.options.join('|') : '';
      if (wheel.dataset.key !== wheelKey) {
        wheel.dataset.key = wheelKey;
        wheel.hidden = !s.wheel;
        if (s.wheel) {
          const n = s.wheel.options.length, angle = 360 - (s.wheel.selected + .5) * 360 / n;
          const colors = ['#22d9e8','#9e7bff','#ff6b9d','#ffc857','#5ce6a0','#ff7f50'];
          const slices = s.wheel.options.map((_, i) => colors[i % colors.length] + ' ' + i * 360/n + 'deg ' + (i+1) * 360/n + 'deg');
          wheel.innerHTML = '<span class="stop-wheel-disc" aria-hidden="true" style="--slices:conic-gradient(' + slices.join(',') +
            ');--angle:' + (1080 + angle) + 'deg"></span><span>Ruleta · <b>' + esc(s.wheel.options[s.wheel.selected]) + '</b></span>';
        }
      }
      const live = s.phase === 'writing' || s.phase === 'closing';
      const key = live ? ('live:' + s.round + ':' + s.letter + ':' + (s.categories || []).join('|')) : (s.phase + ':' + s.round);
      if (key !== bodyKey) {
        bodyKey = key;
        saveDirty = false; stopTimer();
        pendingBasta = false; pendingFlag = '';
        if (live) buildWriting(s);
      }
      if (live) syncWriting(s);
      else if (s.phase === 'validation') renderValidation(s);
      else renderRoundResult(s);
      updateTimer();
    }

    function updateTimer() {
      if (destroyed || !state) return;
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
      inp.classList.toggle('ok', validAnswer(inp.value, state.letter));
      const cnt = localAnswers.filter(a => validAnswer(a, state.letter)).length;
      const badge = body.querySelector('[data-valid-count]');
      if (badge) {
        badge.textContent = cnt + '/' + localAnswers.length + ' válidas' + (cnt === localAnswers.length ? ' · ¡+20 pts de bonus!' : '');
        badge.classList.toggle('on', cnt === localAnswers.length);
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
      const flag = e.target.closest('[data-flag-user]');
      if (flag) { doFlag(flag); return; }
      const ready = e.target.closest('[data-stop-ready]');
      if (ready) doReady(ready);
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

/* PIXELVERSE — online view: TRIVIA ARENA (server-authoritative engine) */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon;
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

  PV.registerOnlineGame('trivia', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = `<div class="onl-trivia">
      <div class="onl-tr-head">
        <div class="onl-round-pill">PREGUNTA <b data-tr-index>—</b>/<span data-tr-total>10</span></div>
        <div class="onl-cat-pill" data-tr-cat></div>
        <div class="onl-timer" data-tr-timer-wrap><span>TIEMPO</span><b data-tr-timer>—</b></div>
      </div>
      <div class="onl-tr-progress"><div class="onl-tr-progress-bar" data-tr-bar></div></div>
      <div class="onl-question" data-tr-question>Preparando la primera pregunta…</div>
      <div class="onl-options" data-tr-options></div>
      <div class="onl-tr-reveal" data-tr-reveal hidden></div>
      <p class="onl-phase-note" data-tr-note>Responde antes de que se acabe el tiempo. Cuanto más rápido aciertes, más puntos; las rachas multiplican la puntuación.</p>
    </div>`;
    const q = sel => el.querySelector(sel);
    const idxEl = q('[data-tr-index]'), totalEl = q('[data-tr-total]'), catEl = q('[data-tr-cat]');
    const timerEl = q('[data-tr-timer]'), timerWrap = q('[data-tr-timer-wrap]');
    const barEl = q('[data-tr-bar]'), questionEl = q('[data-tr-question]');
    const optionsEl = q('[data-tr-options]'), revealEl = q('[data-tr-reveal]'), noteEl = q('[data-tr-note]');

    let state = null;
    let builtIndex = -1, builtPhase = '';
    let pending = false, destroyed = false;

    function clock(ms) {
      return String(Math.max(0, Math.ceil(ms / 1000)));
    }

    function optionButtons(s) {
      const opts = (s.question && s.question.options) || [];
      optionsEl.innerHTML = opts.map((text, i) => `<button class="onl-opt" type="button" data-opt="${i}">
        <span class="onl-opt-key">${LETTERS[i] || (i + 1)}</span>
        <span class="onl-opt-text">${esc(text)}</span>
        <span class="onl-opt-count" data-opt-count="${i}"></span>
      </button>`).join('');
    }

    function paintQuestion(s) {
      const buttons = Array.from(optionsEl.querySelectorAll('[data-opt]'));
      const selected = s.you ? s.you.selected : null;
      const answered = !!(s.you && s.you.answered);
      buttons.forEach((btn, i) => {
        btn.classList.toggle('selected', selected === i);
        btn.disabled = answered || pending || !!(s.you && s.you.left);
        btn.classList.remove('correct', 'wrong', 'dim');
        const cnt = btn.querySelector('[data-opt-count]');
        if (cnt) cnt.textContent = '';
      });
      revealEl.hidden = true;
      revealEl.innerHTML = '';
      const left = !!(s.you && s.you.left);
      noteEl.innerHTML = left
        ? 'Has abandonado la partida; observas como espectador.'
        : answered
          ? 'Respuesta enviada. Esperando a los demás jugadores o a que acabe el tiempo…'
          : 'Pulsa una opción o usa las teclas <b>1–4</b> / <b>A–D</b>. Cuanto más rápido aciertes, más puntos; las rachas multiplican la puntuación.';
    }

    function paintReveal(s) {
      const buttons = Array.from(optionsEl.querySelectorAll('[data-opt]'));
      const correct = s.correctIndex;
      const selected = s.you ? s.you.selected : null;
      const dist = Array.isArray(s.distribution) ? s.distribution : [];
      buttons.forEach((btn, i) => {
        btn.disabled = true;
        btn.classList.remove('selected');
        btn.classList.toggle('correct', i === correct);
        btn.classList.toggle('wrong', i === selected && i !== correct);
        btn.classList.toggle('dim', i !== correct && i !== selected);
        const cnt = btn.querySelector('[data-opt-count]');
        if (cnt) {
          const n = dist[i] || 0;
          cnt.textContent = n > 0 ? `${n} ${n === 1 ? 'voto' : 'votos'}` : '';
          cnt.classList.toggle('some', n > 0);
        }
      });
      const results = Array.isArray(s.results) ? s.results : [];
      const chips = results.map(r => {
        const isMe = r.userId === ctx.me;
        return `<span class="onl-tr-chip ${r.correct ? 'good' : 'bad'} ${isMe ? 'is-me' : ''}">
          <b>${esc(r.name || 'JUGADOR')}</b>
          <em>${r.correct ? `✓ +${PV.fmt(r.gain)}${r.streak >= 2 ? ` · racha x${r.streak}` : ''}` : (r.option == null ? '✗ sin respuesta' : '✗ falló')}</em>
        </span>`;
      }).join('');
      const me = s.you || {};
      const mineGain = me.lastGain != null ? me.lastGain : 0;
      const mineOk = !!me.lastCorrect;
      revealEl.hidden = false;
      revealEl.innerHTML = `<div class="onl-tr-answer">
          <span class="onl-tr-answer-tag">${icon('check', 13)} RESPUESTA CORRECTA</span>
          <b>${esc(s.correctText || '')}</b>
        </div>
        <div class="onl-tr-gain ${mineOk ? 'plus' : 'zero'}">${mineOk ? `+${PV.fmt(mineGain)} pts` : (me.selected == null ? 'Sin respuesta · 0 pts' : 'Respuesta incorrecta · 0 pts')}</div>
        <div class="onl-tr-results">${chips}</div>`;
      const isLast = (s.index + 1) >= (s.totalQuestions || 10);
      noteEl.innerHTML = isLast
        ? 'Era la última pregunta: en unos segundos verás la clasificación final.'
        : 'Siguiente pregunta en unos segundos…';
    }

    function update(s) {
      if (destroyed || !s) return;
      state = s;
      const total = s.totalQuestions || 10;
      idxEl.textContent = String((s.index || 0) + 1);
      totalEl.textContent = String(total);
      catEl.textContent = (s.question && s.question.cat) || '';
      barEl.style.width = Math.round(((s.index + (s.phase === 'reveal' ? 1 : 0)) / total) * 100) + '%';

      const key = s.index + ':' + s.phase;
      if (key !== builtIndex + ':' + builtPhase) {
        builtIndex = s.index;
        builtPhase = s.phase;
        pending = false;
      }
      /* Rebuild the question block only when the question itself changes. */
      if (optionsEl.dataset.index !== String(s.index)) {
        optionsEl.dataset.index = String(s.index);
        questionEl.textContent = (s.question && s.question.q) || '';
        optionButtons(s);
        builtPhase = '';
      }
      if (s.phase === 'reveal') paintReveal(s);
      else paintQuestion(s);
      builtPhase = s.phase;
      updateTimer();
    }

    function updateTimer() {
      if (destroyed || !state) return;
      const ms = ctx.remaining(state.endsAt);
      timerEl.textContent = clock(ms);
      timerWrap.classList.toggle('warn', state.phase === 'question' && ms <= 5000 && ms > 0);
      timerWrap.classList.toggle('reveal', state.phase === 'reveal');
    }

    async function answer(option) {
      if (destroyed || pending || !state || state.phase !== 'question') return;
      if (state.you && (state.you.answered || state.you.left)) return;
      const qIndex = state.index;
      const btn = optionsEl.querySelector('[data-opt="' + option + '"]');
      if (!btn || btn.disabled) return;
      pending = true;
      const buttons = Array.from(optionsEl.querySelectorAll('[data-opt]'));
      buttons.forEach(b => { b.disabled = true; });
      btn.classList.add('selected');
      const r = await ctx.action('answer', { qIndex, option }, { silent: true });
      pending = false;
      if (destroyed) return;
      if (!r.ok) {
        if (r.error && r.error !== 'offline') ctx.toast('RESPUESTA NO VÁLIDA', r.message || 'No se pudo registrar tu respuesta.', 'close', '#ff5c7a');
        if (state && state.phase === 'question') paintQuestion(state);
      }
    }

    optionsEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-opt]');
      if (btn) answer(Number(btn.dataset.opt));
    });
    function onKey(e) {
      if (destroyed || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const k = e.key;
      let opt = -1;
      if (/^[1-6]$/.test(k)) opt = Number(k) - 1;
      else if (/^[a-fA-F]$/.test(k)) opt = k.toUpperCase().charCodeAt(0) - 65;
      if (opt < 0) return;
      e.preventDefault();
      answer(opt);
    }
    document.addEventListener('keydown', onKey);
    const tick = setInterval(updateTimer, 200);

    return {
      update,
      destroy() {
        destroyed = true;
        clearInterval(tick);
        document.removeEventListener('keydown', onKey);
      }
    };
  });
})();

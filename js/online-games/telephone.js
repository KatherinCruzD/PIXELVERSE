/* PIXELVERSE — online view: TELÉFONO ILUSTRADO (server-authoritative engine) */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon, fmt = PV.fmt;
  const PALETTE = ['#f4f7ff', '#0a0c1c', '#ff5c7a', '#ffb347', '#ffe93c', '#9dff3c', '#22e6ff', '#9d4dff'];
  const DRAFT_EVERY_MS = 900;

  function clock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s >= 60) { const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }
    return String(s);
  }

  PV.registerOnlineGame('telephone', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = `<div class="onl-tp">
      <div class="onl-tp-head">
        <div class="onl-round-pill">PASO <b data-tp-step>—</b>/<span data-tp-total>—</span></div>
        <div class="onl-tp-kind" data-tp-kind>—</div>
        <div class="onl-timer" data-tp-timer-wrap><span>TIEMPO</span><b data-tp-timer>—</b></div>
      </div>
      <div class="onl-stop-phase" data-tp-phase></div>
      <div data-tp-body><div class="onl-loading">${icon('clock', 16)} PREPARANDO LA CADENA…</div></div>
    </div>`;
    const q = sel => el.querySelector(sel);
    const stepEl = q('[data-tp-step]'), totalEl = q('[data-tp-total]'), kindEl = q('[data-tp-kind]');
    const timerEl = q('[data-tp-timer]'), timerWrap = q('[data-tp-timer-wrap]'), phaseEl = q('[data-tp-phase]');
    const body = q('[data-tp-body]');

    let state = null, bodyKey = '', destroyed = false, gen = 0;
    let activePad = null;
    let staticPads = [];
    let drawingDraftTimer = 0, draftDirty = false, draftInFlight = false, lastDraftSent = null;
    let pendingSubmit = false, pendingSubmitGuess = false, pendingReady = false;
    let guessInput = null, guessBtn = null, sentEl = null;
    let guessDraftTimer = 0;

    function killBody() {
      gen++;
      if (drawingDraftTimer) { clearInterval(drawingDraftTimer); drawingDraftTimer = 0; }
      if (guessDraftTimer) { clearTimeout(guessDraftTimer); guessDraftTimer = 0; }
      if (activePad) { try { activePad.destroy(); } catch (e) { /* ignore */ } activePad = null; }
      for (const p of staticPads) { try { p.destroy(); } catch (e) { /* ignore */ } }
      staticPads = [];
      draftDirty = false; draftInFlight = false; lastDraftSent = null;
      pendingSubmit = false; pendingSubmitGuess = false; pendingReady = false;
      guessInput = null; guessBtn = null; sentEl = null;
    }

    /* ---------------- drawing step ---------------- */
    async function syncDraft(myGen) {
      if (destroyed || draftInFlight || myGen !== gen || !state || state.phase !== 'drawing' || !activePad) return;
      if (!draftDirty) return;
      if (state.you && (state.you.submitted || state.you.left)) return;
      const lines = activePad.flat();
      const sig = JSON.stringify(lines);
      if (sig === lastDraftSent) { draftDirty = false; return; }
      draftInFlight = true;
      const r = await ctx.action('draft_drawing', { lines, replace: true }, { silent: true });
      if (destroyed || myGen !== gen) return;
      draftInFlight = false;
      if (r.ok) {
        lastDraftSent = sig;
        if (activePad && JSON.stringify(activePad.flat()) === sig) draftDirty = false;
      }
    }

    async function doSubmitDrawing() {
      if (destroyed || pendingSubmit || !state || state.phase !== 'drawing' || !activePad) return;
      if (state.you && state.you.submitted) return;
      const myGen = gen;
      pendingSubmit = true;
      syncDrawing(state);
      const lines = activePad.flat();
      const r = await ctx.action('submit_drawing', { lines, replace: true });
      if (destroyed || myGen !== gen) return;
      pendingSubmit = false;
      if (r.ok) {
        draftDirty = false;
        lastDraftSent = JSON.stringify(lines);
        if (activePad) activePad.setEnabled(false);
      }
      if (state && state.phase === 'drawing') syncDrawing(state);
    }

    function buildDrawing(s) {
      const input = (s.you && s.you.input) || {};
      const lines = Array.isArray(s.you && s.you.workLines) ? s.you.workLines : [];
      const isPrompt = input.type === 'prompt';
      const kicker = isPrompt ? 'DIBUJA ESTA IDEA' : 'ALGUIEN ESCRIBIÓ ESTO';
      const title = isPrompt ? (input.text || '—') : '«' + (input.text || '—') + '»';
      const help = isPrompt
        ? 'Dibuja el reto lo mejor que puedas. El siguiente jugador verá tu dibujo y tendrá que adivinar qué es.'
        : 'Dibuja lo que creas que significa esa respuesta: el siguiente jugador verá tu dibujo y escribirá qué ve.';
      body.innerHTML = `<div class="onl-tp-drawing">
        <div class="onl-tp-challenge">
          <div class="onl-dg-kicker">${icon('palette', 14)} ${kicker}</div>
          <b class="onl-tp-challenge-text">${esc(title)}</b>
          <p class="onl-phase-note">${help}</p>
        </div>
        <div data-tp-pad class="onl-tp-pad"></div>
        <div class="onl-tp-submit-row">
          <button class="btn btn-primary" type="button" data-tp-submit>${icon('check', 15)} ENVIAR DIBUJO</button>
          <span class="onl-tp-hint" data-tp-hint></span>
        </div>
        <p class="onl-phase-note">Tu borrador se guarda automáticamente: si se acaba el tiempo, se enviará lo último guardado (o un dibujo en blanco). Puedes deshacer o borrar antes de enviar.</p>
      </div>`;
      activePad = PV.createDrawPad(body.querySelector('[data-tp-pad]'), {
        colors: PALETTE, disabled: false,
        onChange: () => { draftDirty = true; },
        onLimit: () => ctx.toast('LIENZO LLENO', 'Llegaste al máximo de 320 trazos. Deshaz o borra para seguir dibujando.', 'palette', '#ffe93c')
      });
      activePad.reload(lines);
      lastDraftSent = JSON.stringify(lines);
      draftDirty = false; draftInFlight = false;
      const myGen = gen;
      drawingDraftTimer = setInterval(() => { syncDraft(myGen); }, DRAFT_EVERY_MS);
      syncDrawing(s);
    }

    function syncDrawing(s) {
      if (!activePad) return;
      const submitted = !!(s.you && s.you.submitted);
      const left = !!(s.you && s.you.left);
      const live = state && state.phase === 'drawing';
      activePad.setEnabled(live && !submitted && !left);
      const btn = body.querySelector('[data-tp-submit]');
      const hint = body.querySelector('[data-tp-hint]');
      if (btn) {
        btn.disabled = !live || submitted || left || pendingSubmit;
        btn.innerHTML = pendingSubmit
          ? icon('clock', 15) + ' ENVIANDO…'
          : submitted ? icon('check', 15) + ' ENVIADO · ESPERANDO' : icon('check', 15) + ' ENVIAR DIBUJO';
      }
      if (hint) {
        hint.textContent = submitted
          ? 'Tu dibujo está enviado. El paso avanza cuando todos envíen o se acabe el tiempo.'
          : 'Se envía cuando pulses el botón o al agotarse el tiempo (se usa el último borrador guardado).';
      }
    }

    function onPadInput() { draftDirty = true; }

    /* ---------------- guessing step ---------------- */
    function buildGuessing(s) {
      const input = (s.you && s.you.input) || {};
      const draft = s.you && typeof s.you.draftText === 'string' ? s.you.draftText : '';
      body.innerHTML = `<div class="onl-tp-guessing">
        <div class="onl-tp-challenge">
          <div class="onl-dg-kicker">${icon('search', 14)} ¿QUÉ ES ESTE DIBUJO?</div>
          <p class="onl-phase-note">Escribe qué crees que quería decir quien dibujó. Cuanto más se parezca tu respuesta a la idea original, más puntos ganas.</p>
        </div>
        ${input.blank
          ? `<div class="onl-tp-blank">${icon('palette', 15)} El dibujo anterior quedó en blanco. Escribe una respuesta igualmente: si no coincide con la idea original, sumarás la base.</div>`
          : `<div data-tp-view class="onl-tp-view"></div>`}
        <div class="onl-tp-answer-row">
          <input class="onl-dg-input onl-tp-input" data-tp-guess-input type="text" maxlength="60" placeholder="¿Qué es? Escribe tu respuesta…" value="${esc(draft)}" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" aria-label="Tu respuesta">
          <button class="btn btn-primary" type="button" data-tp-guess-btn>${icon('check', 15)} ENVIAR RESPUESTA</button>
        </div>
        <div class="onl-dg-feedback" data-tp-sent hidden></div>
        <p class="onl-phase-note">Puntuación: <b>+100</b> por una respuesta válida, <b>+300</b> si es muy parecida a la idea original y <b>+600</b> si es exacta. En blanco: 0 pts.</p>
      </div>`;
      const viewEl = body.querySelector('[data-tp-view]');
      if (viewEl) {
        const pad = PV.createDrawPad(viewEl, { colors: PALETTE, disabled: true, toolbar: false });
        pad.reload(input.lines || []);
        staticPads.push(pad);
      }
      guessInput = body.querySelector('[data-tp-guess-input]');
      guessBtn = body.querySelector('[data-tp-guess-btn]');
      sentEl = body.querySelector('[data-tp-sent]');
      syncGuessing(s);
    }

    function syncGuessing(s) {
      const submitted = !!(s.you && s.you.submitted);
      const left = !!(s.you && s.you.left);
      const text = s.you && typeof s.you.draftText === 'string' ? s.you.draftText : '';
      if (guessInput) {
        if (document.activeElement !== guessInput) guessInput.value = text;
        guessInput.disabled = submitted || left || pendingSubmitGuess;
      }
      if (guessBtn) {
        guessBtn.disabled = submitted || left || pendingSubmitGuess;
        guessBtn.innerHTML = pendingSubmitGuess
          ? icon('clock', 15) + ' ENVIANDO…'
          : submitted ? icon('check', 15) + ' ENVIADA' : icon('check', 15) + ' ENVIAR RESPUESTA';
      }
      if (sentEl) {
        sentEl.hidden = !submitted;
        sentEl.className = 'onl-dg-feedback ok';
        sentEl.innerHTML = submitted
          ? `${icon('check', 14)} Respuesta enviada: «${esc(text)}». Esperando a los demás…`
          : '';
      }
    }

    function flushGuessDraft() {
      if (guessDraftTimer) { clearTimeout(guessDraftTimer); guessDraftTimer = 0; }
      if (destroyed || !state || state.phase !== 'guessing' || !guessInput) return;
      if (state.you && (state.you.submitted || state.you.left)) return;
      ctx.action('draft_guess', { text: guessInput.value.slice(0, 60) }, { silent: true });
    }

    async function doSubmitGuess() {
      if (destroyed || pendingSubmitGuess || !state || state.phase !== 'guessing' || !guessInput) return;
      if (state.you && (state.you.submitted || state.you.left)) return;
      const text = guessInput.value.trim();
      if (!text) { guessInput.focus(); return; }
      if (guessDraftTimer) { clearTimeout(guessDraftTimer); guessDraftTimer = 0; }
      const myGen = gen;
      pendingSubmitGuess = true;
      syncGuessing(state);
      const r = await ctx.action('guess', { text });
      if (destroyed || myGen !== gen) return;
      pendingSubmitGuess = false;
      if (state && state.phase === 'guessing') syncGuessing(state);
    }

    /* ---------------- reveal ---------------- */
    function pointsBadge(points, item) {
      const cls = points >= 300 ? 'hot' : points > 0 ? 'ok' : 'zero';
      const label = item && item.type === 'guess'
        ? (item.exact ? 'EXACTA' : item.close ? 'MUY CERCA' : (item.blank ? 'EN BLANCO' : 'BASE'))
        : (points > 0 ? 'DIBUJO' : 'EN BLANCO');
      return `<span class="onl-tp-pts ${cls}">${item && item.type === 'guess' && !item.blank ? `<i>${label}</i>` : `<i>${label}</i>`}+${fmt(points || 0)}</span>`;
    }

    function renderItem(item) {
      if (item.type === 'prompt') {
        return `<div class="onl-tp-item is-prompt">
          <span class="onl-tp-item-kicker">RETO INICIAL</span>
          <b class="onl-tp-item-text">${esc(item.text || '')}</b>
          <span class="onl-tp-item-by">${icon('user', 11)} ${esc(item.name || '')}</span>
        </div>`;
      }
      if (item.type === 'drawing') {
        return `<div class="onl-tp-item is-drawing">
          <span class="onl-tp-item-kicker">${item.blank ? 'DIBUJO · EN BLANCO' : 'DIBUJO'}</span>
          <div class="onl-tp-item-canvas" data-tp-chain-pad></div>
          <span class="onl-tp-item-by">${icon('palette', 11)} ${esc(item.name || '')} ${pointsBadge(item.points, item)}</span>
        </div>`;
      }
      return `<div class="onl-tp-item is-guess">
        <span class="onl-tp-item-kicker">RESPUESTA${item.exact ? ' · ¡EXACTA!' : item.close ? ' · ¡MUY CERCA!' : ''}</span>
        <b class="onl-tp-item-text">${item.blank ? '— (en blanco)' : '«' + esc(item.text || '') + '»'}</b>
        <span class="onl-tp-item-by">${icon('user', 11)} ${esc(item.name || '')} ${pointsBadge(item.points, item)}</span>
      </div>`;
    }

    function buildReveal(s) {
      const chains = Array.isArray(s.chains) ? s.chains : [];
      body.innerHTML = `<div class="onl-tp-reveal">
        <div class="onl-tp-reveal-head">
          <div>
            <div class="onl-dg-kicker">${icon('spark', 14)} CADENAS COMPLETAS</div>
            <p class="onl-phase-note">Cada cadena empezó con un reto, pasó por las manos de todos y terminó transformada. Estos son todos los pasos en orden.</p>
          </div>
          <button class="btn btn-primary" type="button" data-tp-ready>${icon('check', 15)} ESTOY LISTO</button>
        </div>
        <div class="onl-tp-chains">
          ${chains.map(chain => `<section class="onl-tp-chain">
            <header class="onl-tp-chain-head">
              <span class="onl-ava" style="padding:0">${PV.avatar({ avatar: chain.originAvatar || 'astro' })}</span>
              <b>CADENA DE ${esc(chain.originName || 'JUGADOR')}</b>
              <span class="onl-tp-chain-count">${chain.items.length} PASOS</span>
            </header>
            <div class="onl-tp-chain-items">${chain.items.map(renderItem).join('')}</div>
          </section>`).join('')}
        </div>
        <div class="onl-tp-reveal-foot">
          <span class="onl-tp-readyline" data-tp-readyline></span>
          <span class="onl-tp-steps-note">Cuando todos los conectados pulsen «Estoy listo» o se agote el tiempo, verás la clasificación oficial.</span>
        </div>
      </div>`;
      /* Create the read-only canvases in the same order the placeholders were rendered. */
      const holders = body.querySelectorAll('[data-tp-chain-pad]');
      let k = 0;
      for (const chain of chains) {
        for (const item of chain.items || []) {
          if (item.type !== 'drawing') continue;
          const holder = holders[k++];
          if (!holder) continue;
          const pad = PV.createDrawPad(holder, { colors: PALETTE, disabled: true, toolbar: false });
          pad.reload(item.blank ? [] : (item.lines || []));
          staticPads.push(pad);
        }
      }
      syncReveal(s);
    }

    function syncReveal(s) {
      const btn = body.querySelector('[data-tp-ready]');
      const line = body.querySelector('[data-tp-readyline]');
      const ready = !!(s.you && s.you.ready);
      const left = !!(s.you && s.you.left);
      const active = (s.players || []).filter(p => !p.left);
      const readyCount = active.filter(p => p.ready).length;
      if (btn) {
        btn.disabled = ready || left || pendingReady;
        btn.innerHTML = pendingReady
          ? icon('clock', 15) + ' ENVIANDO…'
          : ready ? icon('check', 15) + ' LISTO · ESPERANDO' : icon('check', 15) + ' ESTOY LISTO';
      }
      if (line) line.innerHTML = `${icon('users', 12)} Listos: <b>${readyCount}/${active.length}</b>`;
    }

    async function doReadyReveal() {
      if (destroyed || pendingReady || !state || state.phase !== 'reveal') return;
      if (state.you && state.you.ready) return;
      const myGen = gen;
      pendingReady = true;
      syncReveal(state);
      const r = await ctx.action('ready_reveal', {});
      if (destroyed || myGen !== gen) return;
      pendingReady = false;
      if (state && state.phase === 'reveal') syncReveal(state);
    }

    /* ---------------- state → UI ---------------- */
    function update(s) {
      if (destroyed || !s) return;
      state = s;
      const phase = s.phase;
      stepEl.textContent = s.displayStep != null ? String(s.displayStep) : (s.step != null ? String(s.step + 1) : '—');
      totalEl.textContent = s.totalSteps != null ? String(s.totalSteps) : '—';
      kindEl.textContent = phase === 'drawing' ? 'DIBUJANDO' : phase === 'guessing' ? 'ADIVINANDO' : 'RESULTADOS';
      kindEl.className = 'onl-tp-kind is-' + phase;
      phaseEl.textContent = phase === 'drawing'
        ? 'MIRA EL RETO Y DIBÚJALO · 60 s'
        : phase === 'guessing'
          ? 'MIRA EL DIBUJO Y ADIVINA QUÉ ES · 40 s'
          : 'CADENAS COMPLETAS · revisa cada paso';
      const key = phase === 'reveal' ? 'reveal' : (phase + ':' + s.step);
      if (key !== bodyKey) {
        killBody();
        bodyKey = key;
        if (phase === 'drawing') buildDrawing(s);
        else if (phase === 'guessing') buildGuessing(s);
        else if (phase === 'reveal') buildReveal(s);
      }
      if (phase === 'drawing') syncDrawing(s);
      else if (phase === 'guessing') syncGuessing(s);
      else if (phase === 'reveal') syncReveal(s);
      updateTimer();
    }

    function updateTimer() {
      if (destroyed || !state) return;
      const ms = ctx.remaining(state.endsAt);
      timerEl.textContent = clock(ms);
      timerWrap.classList.toggle('warn', ms <= 5000 && ms > 0);
    }

    /* ---------------- events ---------------- */
    function onBodyClick(e) {
      if (e.target.closest('[data-tp-submit]')) { doSubmitDrawing(); return; }
      if (e.target.closest('[data-tp-guess-btn]')) { doSubmitGuess(); return; }
      if (e.target.closest('[data-tp-ready]')) doReadyReveal();
    }
    function onBodyKey(e) {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest('[data-tp-guess-input]')) {
        e.preventDefault();
        doSubmitGuess();
      }
    }
    function onBodyInput(e) {
      const inp = e.target.closest('[data-tp-guess-input]');
      if (!inp) return;
      if (guessDraftTimer) clearTimeout(guessDraftTimer);
      guessDraftTimer = setTimeout(() => { guessDraftTimer = 0; flushGuessDraft(); }, 650);
    }
    function onBodyFocusOut(e) {
      if (e.target.closest('[data-tp-guess-input]')) flushGuessDraft();
    }
    body.addEventListener('click', onBodyClick);
    body.addEventListener('keydown', onBodyKey);
    body.addEventListener('input', onBodyInput);
    body.addEventListener('focusout', onBodyFocusOut);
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
        body.removeEventListener('focusout', onBodyFocusOut);
        killBody();
      }
    };
  });
})();

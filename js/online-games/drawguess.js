/* PIXELVERSE — online view: DIBUJA Y ADIVINA (server-authoritative engine) */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon, fmt = PV.fmt;
  const PALETTE = ['#f6f2ea', '#0a0c1c', '#ff5c7a', '#ffb347', '#ffe93c', '#9dff3c', '#22e6ff', '#9d4dff'];
  const SCORE_BASE = 300;

  function clock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s >= 60) { const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }
    return String(s);
  }
  function nameOf(s, id) {
    const p = (s.players || []).find(x => x.userId === id);
    return p ? p.name : 'JUGADOR';
  }
  function avatarOf(s, id) {
    const p = (s.players || []).find(x => x.userId === id);
    return (p && p.avatar) || 'robot';
  }

  PV.registerOnlineGame('drawguess', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = `<div class="onl-dg">
      <div class="onl-dg-head">
        <div class="onl-round-pill">RONDA <b data-dg-round>—</b>/<span data-dg-total>—</span></div>
        <div class="onl-cat-pill" data-dg-cat hidden></div>
        <div class="onl-timer" data-dg-timer-wrap><span>TIEMPO</span><b data-dg-timer>—</b></div>
      </div>
      <div class="onl-stop-phase" data-dg-phase></div>
      <div data-dg-body><div class="onl-loading">${icon('clock', 16)} PREPARANDO LA RONDA…</div></div>
    </div>`;
    const q = sel => el.querySelector(sel);
    const roundEl = q('[data-dg-round]'), totalEl = q('[data-dg-total]'), catEl = q('[data-dg-cat]');
    const timerEl = q('[data-dg-timer]'), timerWrap = q('[data-dg-timer-wrap]'), phaseEl = q('[data-dg-phase]');
    const body = q('[data-dg-body]');

    let state = null, bodyKey = '', destroyed = false;
    let drawPad = null, revealPad = null;
    let ops = [], pumping = false;
    let pendingChoice = -1, pendingGuess = false;
    let guessInput = null, guessBtn = null, guessFeedback = null;

    /* ---------------- drawing ops queue (drawer → server) ---------------- */
    function reconcile(force) {
      if (!state || state.phase !== 'drawing' || !drawPad) return;
      if (drawPad.isDrawing() || drawPad.hasPending() || ops.length || pumping) return;
      const isDrawer = !!(state.you && state.you.isDrawer);
      if (!isDrawer) {
        if (force || !drawPad.matches(state.lines)) drawPad.reload(state.lines);
        return;
      }
      if (force || !drawPad.matches(state.lines)) drawPad.reload(state.lines);
    }

    async function pumpOps() {
      if (pumping || destroyed) return;
      pumping = true;
      while (ops.length && !destroyed) {
        if (!state || state.phase !== 'drawing') { ops.length = 0; break; }
        const op = ops[0];
        const r = await ctx.action(op.type, op.payload, { silent: true });
        if (destroyed) { pumping = false; return; }
        if (r.ok) { ops.shift(); continue; }
        ops.length = 0;
        if (r.error !== 'wrong_phase' && r.error !== 'not_drawer') {
          ctx.toast('NO SE PUDO DIBUJAR', r.message || 'Inténtalo de nuevo.', 'close', '#ff5c7a');
        }
        break;
      }
      pumping = false;
      if (destroyed) return;
      if (ops.length) { pumpOps(); return; }
      reconcile(true);
    }
    function onPadBatch(batch, info) {
      if (!state || state.phase !== 'drawing' || !(state.you && state.you.isDrawer)) return;
      ops.push({ type: 'draw', payload: { lines: batch, append: !!info.append } });
      pumpOps();
    }
    function onPadUndo(pad) {
      if (!state || state.phase !== 'drawing') return;
      if (!pad.isAdvanced || !pad.isAdvanced()) pad.popStroke();
      ops.push({ type: 'undo', payload: {} });
      pumpOps();
    }
    function onPadClear(pad) {
      if (!state || state.phase !== 'drawing') return;
      if (!pad.isAdvanced || !pad.isAdvanced()) pad.clearLocal();
      ops.push({ type: 'clear', payload: {} });
      pumpOps();
    }
    function onPadLimit() {
      ctx.toast('LIENZO LLENO', 'Llegaste al máximo de 320 trazos. Deshaz o borra para seguir dibujando.', 'palette', '#ffe93c');
    }

    /* ---------------- choosing ---------------- */
    function buildChoosing(s) {
      const isDrawer = !!(s.you && s.you.isDrawer);
      if (isDrawer) {
        const choices = (s.you && s.you.choices) || [];
        body.innerHTML = `<div class="onl-dg-choosing">
          <div class="onl-dg-prompt-card">
            <div class="onl-dg-kicker">${icon('palette', 14)} ERES EL DIBUJANTE</div>
            <h3 class="onl-dg-prompt-title">ELIGE UNA PALABRA</h3>
            <p class="onl-phase-note">Tendrás <b>60 segundos</b> para dibujarla y que los demás la adivinen. Cada acierto te da <b>+150 pts</b>. Si no eliges a tiempo, se sortea la primera opción.</p>
          </div>
          <div class="onl-dg-choices">${choices.map((c, i) => `<button class="onl-dg-choice" type="button" data-dg-choice="${i}">
            <span class="onl-dg-choice-key">${i + 1}</span>
            <b>${esc(c.word)}</b>
            <em>${esc(c.cat || '')}</em>
          </button>`).join('')}</div>
        </div>`;
      } else {
        body.innerHTML = `<div class="onl-dg-choosing onl-dg-waiting">
          <div class="onl-dg-prompt-card">
            <div class="onl-dg-kicker">${icon('clock', 14)} RONDA ${esc(String(s.round || 1))} DE ${esc(String(s.totalRounds || 1))}</div>
            <h3 class="onl-dg-prompt-title"><b>${esc(s.drawerName || 'EL DIBUJANTE')}</b> ESTÁ ELIGIENDO PALABRA…</h3>
            <p class="onl-phase-note">En cuanto elija, empezará a dibujar y tendrás <b>60 segundos</b> para adivinar. Acierta rápido: la velocidad suma hasta <b>+200 pts</b> extra.</p>
            <div class="onl-dg-dots" aria-hidden="true"><i></i><i></i><i></i></div>
          </div>
        </div>`;
      }
    }
    function syncChoosing(s) {
      if (!(s.you && s.you.isDrawer)) return;
      body.querySelectorAll('[data-dg-choice]').forEach(b => {
        const i = Number(b.dataset.dgChoice);
        b.disabled = pendingChoice >= 0 || !!(s.you && s.you.left);
        b.classList.toggle('picked', pendingChoice === i);
      });
    }
    async function doChoose(index) {
      if (destroyed || pendingChoice >= 0 || !state || state.phase !== 'choosing') return;
      if (!(state.you && state.you.isDrawer)) return;
      pendingChoice = index;
      syncChoosing(state);
      const r = await ctx.action('choose_word', { index });
      if (destroyed) return;
      if (!r.ok) {
        pendingChoice = -1;
        if (state && state.phase === 'choosing') syncChoosing(state);
      }
    }

    /* ---------------- drawing ---------------- */
    function buildDrawing(s) {
      const isDrawer = !!(s.you && s.you.isDrawer);
      if (isDrawer) {
        body.innerHTML = `<div class="onl-dg-drawing">
          <div class="onl-dg-target">
            <div class="onl-dg-target-info"><span>DIBUJA ESTA PALABRA</span><b>${esc(s.word || '')}</b></div>
            <div class="onl-dg-target-hint">${icon('lock', 12)} Solo tú ves la palabra. Los demás solo ven tus trazos.</div>
          </div>
          <div data-dg-pad class="onl-dg-pad"></div>
          <p class="onl-phase-note">Dibuja con el ratón o el dedo. Los demás ven tus trazos en tiempo real mientras escriben sus respuestas.</p>
        </div>`;
        drawPad = PV.createAdvancedDrawPad(body.querySelector('[data-dg-pad]'), {
          colors: PALETTE, disabled: false,
          onBatch: onPadBatch, onUndo: onPadUndo, onClear: onPadClear, onLimit: onPadLimit
        });
        drawPad.reload(s.lines || []);
      } else {
        body.innerHTML = `<div class="onl-dg-drawing onl-dg-guess-view">
          <div class="onl-dg-target onl-dg-guess-target">
            <div class="onl-dg-target-info"><span>ADIVINA QUÉ ESTÁ DIBUJANDO</span><b>${esc(s.drawerName || 'EL DIBUJANTE')}</b></div>
            <div class="onl-dg-target-hint">${icon('clock', 12)} +300 pts base y hasta +200 pts de velocidad. Puedes intentarlo varias veces.</div>
          </div>
          <div data-dg-pad class="onl-dg-pad"></div>
          <div class="onl-dg-guess-row">
            <input class="onl-dg-input" data-dg-guess-input type="text" maxlength="40" placeholder="Escribe tu respuesta…" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" aria-label="Tu respuesta">
            <button class="btn btn-primary" type="button" data-dg-guess-btn>${icon('spark', 15)} ADIVINAR</button>
          </div>
          <div class="onl-dg-feedback" data-dg-feedback hidden></div>
        </div>`;
        drawPad = PV.createDrawPad(body.querySelector('[data-dg-pad]'), { colors: PALETTE, disabled: true, toolbar: false });
        drawPad.reload(s.lines || []);
        guessInput = body.querySelector('[data-dg-guess-input]');
        guessBtn = body.querySelector('[data-dg-guess-btn]');
        guessFeedback = body.querySelector('[data-dg-feedback]');
      }
    }
    function syncDrawing(s) {
      if (!drawPad) return;
      const isDrawer = !!(s.you && s.you.isDrawer);
      drawPad.setEnabled(isDrawer);
      if (isDrawer) return;
      const hit = !!(s.you && s.you.hit);
      const last = s.you && s.you.lastGuess;
      const canGuess = !hit && !(s.you && s.you.left);
      if (guessInput) {
        guessInput.disabled = !canGuess || pendingGuess;
        guessInput.placeholder = hit ? '¡Ya acertaste esta ronda!' : 'Escribe tu respuesta…';
      }
      if (guessBtn) {
        guessBtn.disabled = !canGuess || pendingGuess;
        guessBtn.innerHTML = pendingGuess
          ? icon('clock', 15) + ' ENVIANDO…'
          : (hit ? icon('check', 15) + ' ¡ACERTASTE!' : icon('spark', 15) + ' ADIVINAR');
      }
      if (guessFeedback) {
        if (hit) {
          guessFeedback.hidden = false;
          guessFeedback.className = 'onl-dg-feedback ok';
          guessFeedback.innerHTML = `${icon('check', 14)} ¡CORRECTO! Has acertado esta ronda.${s.you.gain ? ` <b>+${fmt(s.you.gain)} pts</b>` : ''}`;
        } else if (last) {
          guessFeedback.hidden = false;
          guessFeedback.className = 'onl-dg-feedback bad';
          guessFeedback.innerHTML = `${icon('close', 14)} «${esc(last.text)}» no es la palabra. ¡Sigue intentando!`;
        } else {
          guessFeedback.hidden = true;
          guessFeedback.innerHTML = '';
        }
      }
      if (hit && guessInput && document.activeElement === guessInput) guessInput.blur();
    }
    async function doGuess() {
      if (destroyed || pendingGuess || !state || state.phase !== 'drawing') return;
      if (state.you && (state.you.isDrawer || state.you.hit)) return;
      const text = guessInput ? guessInput.value.trim() : '';
      if (!text) { if (guessInput) guessInput.focus(); return; }
      pendingGuess = true;
      syncDrawing(state);
      const r = await ctx.action('guess', { text });
      pendingGuess = false;
      if (destroyed) return;
      if (r.ok && guessInput) guessInput.value = '';
      if (state && state.phase === 'drawing') {
        syncDrawing(state);
        if (r.ok && guessInput && !(state.you && state.you.hit)) guessInput.focus();
      }
    }

    /* ---------------- reveal ---------------- */
    function buildReveal(s) {
      const lr = s.lastRound || { word: s.word, category: s.category, hits: [], gains: [], lines: s.lines || [], round: s.round };
      const hits = lr.hits || [];
      const gains = lr.gains || [];
      const totalRounds = s.totalRounds || 1;
      const isLast = (s.round || 1) >= totalRounds;
      const drawerLeft = !!lr.drawerLeft;
      const stateText = hits.length
        ? (drawerLeft ? 'El dibujante abandonó la ronda.' : (lr.endedEarly ? '¡Todos los adivinadores acertaron!' : 'Se acabó el tiempo de dibujo.'))
        : (drawerLeft ? 'El dibujante abandonó la ronda.' : 'Nadie adivinó la palabra a tiempo.');
      body.innerHTML = `<div class="onl-dg-reveal">
        <div class="onl-dg-reveal-head">
          <div class="onl-dg-reveal-word">
            <span>LA PALABRA ERA</span>
            <b>${esc(lr.word || '—')}</b>
            <em>${esc(lr.category || '')}</em>
          </div>
          <div class="onl-dg-reveal-summary">
            <b>${hits.length ? icon('check', 14) + ' ' + hits.length + (hits.length === 1 ? ' ACIERTO' : ' ACIERTOS') : icon('clock', 14) + ' SIN ACIERTOS'}</b>
            <span>${esc(stateText)}</span>
            <small>Dibujó <b>${esc(lr.drawerName || nameOf(s, lr.drawerId))}</b> · Ronda ${esc(String(lr.round || s.round || 1))} de ${esc(String(totalRounds))}</small>
          </div>
        </div>
        <div class="onl-dg-reveal-grid">
          <div class="onl-dg-reveal-art"><div data-dg-reveal-pad class="onl-dg-pad"></div></div>
          <div class="onl-dg-reveal-side">
            <div class="onl-dg-gains">
              <div class="onl-dg-gains-title">${icon('trophy', 13)} PUNTOS DE LA RONDA</div>
              ${gains.map(g => {
                const didHit = hits.some(h => h.userId === g.userId);
                return `<div class="onl-dg-gain-row ${g.userId === ctx.me ? 'is-me' : ''}">
                  <span class="onl-ava" style="padding:0">${PV.avatar(g.userId === ctx.me ? null : { avatar: avatarOf(s, g.userId) || 'astro' })}</span>
                  <b>${esc(g.name || 'JUGADOR')}</b>
                  ${didHit ? '<span class="onl-tag ok">¡ACERTÓ!</span>' : (g.userId === lr.drawerId ? '<span class="onl-tag turn">DIBUJÓ</span>' : '')}
                  <em class="${g.gain > 0 ? 'plus' : ''}">+${fmt(g.gain || 0)}</em>
                </div>`;
              }).join('')}
            </div>
            <div class="onl-dg-hits">${hits.map(h => `<span class="onl-dg-hit"><b>${esc(h.name || 'JUGADOR')}</b> +${fmt(h.gain || 0)} <em>(${fmt(SCORE_BASE)} + ${fmt(h.bonus || 0)} velocidad)</em></span>`).join('')}</div>
            <p class="onl-phase-note">El dibujante suma <b>+150 pts</b> por cada acierto. El resto de jugadores que no acertaron no suman puntos en esta ronda.</p>
          </div>
        </div>
        <div class="onl-dg-next">${icon('clock', 13)} ${isLast ? 'Última ronda: en unos segundos verás la clasificación final.' : 'La siguiente ronda empieza automáticamente en unos segundos.'}</div>
      </div>`;
      revealPad = PV.createDrawPad(body.querySelector('[data-dg-reveal-pad]'), { colors: PALETTE, disabled: true, toolbar: false });
      revealPad.reload(lr.lines || s.lines || []);
    }

    /* ---------------- state → UI ---------------- */
    function killBody() {
      if (drawPad) { try { drawPad.destroy(); } catch (e) { /* ignore */ } drawPad = null; }
      if (revealPad) { try { revealPad.destroy(); } catch (e) { /* ignore */ } revealPad = null; }
      ops = [];
      pendingChoice = -1;
      pendingGuess = false;
      guessInput = null;
      guessBtn = null;
      guessFeedback = null;
    }

    function update(s) {
      if (destroyed || !s) return;
      state = s;
      const phase = s.phase;
      roundEl.textContent = s.round != null ? String(s.round) : '—';
      totalEl.textContent = s.totalRounds != null ? String(s.totalRounds) : '—';
      let cat = '';
      if (phase === 'drawing' && s.you && s.you.isDrawer && s.category) cat = s.category;
      else if (phase === 'reveal' && s.category) cat = s.category;
      catEl.hidden = !cat;
      catEl.textContent = cat;
      phaseEl.textContent = phase === 'choosing'
        ? ((s.you && s.you.isDrawer) ? 'ELIGE TU PALABRA · 15 s' : (s.drawerName || 'EL DIBUJANTE') + ' ELIGE PALABRA · 15 s')
        : phase === 'drawing'
          ? ((s.you && s.you.isDrawer) ? 'DIBUJANDO · 60 s' : 'ADIVINA EL DIBUJO · 60 s')
          : phase === 'reveal' ? 'RESULTADO DE LA RONDA' : '';
      const key = phase + ':' + s.round;
      if (key !== bodyKey) {
        killBody();
        bodyKey = key;
        if (phase === 'choosing') buildChoosing(s);
        else if (phase === 'drawing') buildDrawing(s);
        else if (phase === 'reveal') buildReveal(s);
      }
      if (phase === 'choosing') syncChoosing(s);
      else if (phase === 'drawing') { syncDrawing(s); reconcile(false); }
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
      const choice = e.target.closest('[data-dg-choice]');
      if (choice) { doChoose(Number(choice.dataset.dgChoice)); return; }
      if (e.target.closest('[data-dg-guess-btn]')) doGuess();
    }
    function onBodyKey(e) {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest('[data-dg-guess-input]')) {
        e.preventDefault();
        doGuess();
      }
    }
    body.addEventListener('click', onBodyClick);
    body.addEventListener('keydown', onBodyKey);
    const tick = setInterval(updateTimer, 200);

    return {
      update,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        clearInterval(tick);
        body.removeEventListener('click', onBodyClick);
        body.removeEventListener('keydown', onBodyKey);
        killBody();
      }
    };
  });
})();

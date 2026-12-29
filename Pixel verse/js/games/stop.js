/* PIXELVERSE — minigame: stop (solo, loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'V'];
  const CATEGORIES = ['NOMBRE', 'APELLIDO', 'CIUDAD', 'COSA', 'ANIMAL', 'FRUTA', 'COLOR'];
  const ROUNDS = 5;
  const ROUND_MS = 45000;
  const SUMMARY_MS = 2200;
  const WIN_SCORE = 1800;

  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  function isValid(text, letter) {
    const w = norm(text);
    return w.length >= 2 && w[0] === letter;
  }
  function pickLetters() {
    const pool = LETTERS.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, ROUNDS);
  }

  GAMES.stop = function (container, api) {
    api.hud({ score: true, lives: false, time: true, combo: false, status: true });
    const esc = window.PV.esc;
    const icon = window.PV.icon;
    const letters = pickLetters();
    let round = 0;           // 0-based current round
    let total = 0;
    let remaining = ROUND_MS;
    let phase = 'writing';   // writing | summary | done
    let currentLetter = letters[0];
    let answers = CATEGORIES.map(() => '');
    let destroyed = false;
    let summaryTimer = 0;
    let lastTick = 0;
    let lastShownSec = -1;

    container.innerHTML = `<div class="solo-pad onl-stop solo-stop">
      <div class="onl-stop-head">
        <div class="onl-round-pill">RONDA <b data-s-round>1</b>/${ROUNDS}</div>
        <div class="onl-letter-box"><span>LETRA</span><b data-s-letter>${letters[0]}</b></div>
        <div class="onl-timer" data-s-timer-wrap><span>TIEMPO</span><b data-s-timer>30</b></div>
      </div>
      <div class="onl-stop-phase" data-s-phase>ESCRIBIENDO · completa las ${CATEGORIES.length} categorías</div>
      <div data-s-body></div>
    </div>`;
    const q = sel => container.querySelector(sel);
    const roundEl = q('[data-s-round]'), letterEl = q('[data-s-letter]');
    const timerEl = q('[data-s-timer]'), timerWrap = q('[data-s-timer-wrap]');
    const phaseEl = q('[data-s-phase]'), body = q('[data-s-body]');

    function validCount() {
      return answers.filter(a => isValid(a, currentLetter)).length;
    }

    function renderRound() {
      answers = CATEGORIES.map(() => '');
      phase = 'writing';
      remaining = ROUND_MS;
      lastShownSec = -1;
      roundEl.textContent = String(round + 1);
      letterEl.textContent = currentLetter;
      phaseEl.textContent = 'ESCRIBIENDO · completa las ' + CATEGORIES.length + ' categorías';
      body.innerHTML = `<div class="onl-stop-form">
        ${CATEGORIES.map((c, i) => `<div class="onl-stop-row">
          <label for="solo-stop-${i}"><i>${i + 1}</i><span>${esc(c)}</span></label>
          <input id="solo-stop-${i}" class="onl-stop-input" type="text" data-answer-cat="${i}" maxlength="32"
            placeholder="Empieza por «${esc(currentLetter)}»…" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false">
        </div>`).join('')}
        <div class="onl-stop-actions">
          <button class="btn btn-basta" type="button" data-s-finish>${icon('flag', 16)} ¡TERMINÉ!</button>
          <span class="onl-stop-saved" data-valid-count>0/${CATEGORIES.length} válidas</span>
        </div>
        <p class="onl-phase-note">Escribe una respuesta por categoría (mínimo 2 letras y debe empezar por la letra). <b>Enter</b> pasa a la siguiente; pulsa <b>¡TERMINÉ!</b> para cerrar la ronda. Cada respuesta válida suma 100 pts y todas válidas dan +20 pts extra.</p>
      </div>`;
      api.setStatus('RONDA ' + (round + 1) + '/' + ROUNDS + ' · LETRA ' + currentLetter);
      api.setTime(ROUND_MS / 1000);
      api.setScore(total);
      updateCount();
      const first = body.querySelector('[data-answer-cat="0"]');
      if (first && !api.paused && document.activeElement && document.activeElement.tagName !== 'INPUT') {
        /* no autofocus steal: user may be using keyboard shortcuts */
      }
    }

    function updateCount() {
      const cnt = validCount();
      const badge = body.querySelector('[data-valid-count]');
      if (badge) {
        badge.textContent = cnt + '/' + CATEGORIES.length + ' válidas' + (cnt === CATEGORIES.length ? ' · ¡+20 pts de bonus!' : '');
        badge.classList.toggle('on', cnt === CATEGORIES.length);
      }
      const btn = body.querySelector('[data-s-finish]');
      if (btn) btn.disabled = phase !== 'writing';
    }

    function finishRound() {
      if (destroyed || phase !== 'writing') return;
      const inputs = Array.from(body.querySelectorAll('[data-answer-cat]'));
      inputs.forEach((inp, i) => { answers[i] = inp.value; });
      const results = answers.map(a => ({ answer: a.trim(), valid: isValid(a, currentLetter) }));
      const validN = results.filter(r => r.valid).length;
      const gained = validN * 100 + (validN === CATEGORIES.length ? 20 : 0);
      total += gained;
      api.setScore(total);
      api.setTime(0);
      phase = 'summary';
      phaseEl.textContent = 'RESULTADO DE LA RONDA';
      const rows = results.map((r, i) => `<div class="solo-stop-res ${r.valid ? 'ok' : 'bad'}">
        <span class="solo-stop-res-cat">${esc(CATEGORIES[i])}</span>
        <span class="solo-stop-res-ans">${esc(r.answer || '—')}</span>
        <span class="solo-stop-res-pts">${r.valid ? '+100 · Válida' : (r.answer ? 'No válida' : 'Vacía')}</span>
      </div>`).join('');
      body.innerHTML = `<div class="solo-stop-summary">
        <div class="solo-stop-summary-rows">${rows}</div>
        <div class="solo-stop-summary-total">
          <span>RONDA ${round + 1} · LETRA ${esc(currentLetter)}</span>
          <b>+${gained} pts</b>
          ${validN === CATEGORIES.length ? '<em>¡+20 pts de bonus por todas válidas!</em>' : ''}
        </div>
        <p class="onl-phase-note">${round + 1 >= ROUNDS ? 'Última ronda: calculando tu resultado final…' : 'Siguiente ronda en un instante…'}</p>
      </div>`;
      api.beep(validN >= 3 ? 'coin' : 'click');
      summaryTimer = setTimeout(() => {
        summaryTimer = 0;
        if (destroyed) return;
        if (round + 1 >= ROUNDS) {
          phase = 'done';
          api.setStatus('FIN');
          api.end(total, { win: total >= WIN_SCORE, outcome: total >= WIN_SCORE ? 'win' : 'loss' });
          return;
        }
        round += 1;
        currentLetter = letters[round];
        renderRound();
      }, SUMMARY_MS);
    }

    /* ---------------- input events ---------------- */
    body.addEventListener('input', e => {
      const inp = e.target.closest('[data-answer-cat]');
      if (!inp || phase !== 'writing') return;
      const i = Number(inp.dataset.answerCat);
      answers[i] = inp.value;
      inp.classList.toggle('ok', isValid(inp.value, currentLetter));
      updateCount();
    });
    body.addEventListener('keydown', e => {
      const inp = e.target.closest('[data-answer-cat]');
      if (!inp || e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (phase !== 'writing') return;
      if (Number(inp.dataset.answerCat) === CATEGORIES.length - 1) {
        finishRound();
      } else {
        const next = body.querySelector('[data-answer-cat="' + (Number(inp.dataset.answerCat) + 1) + '"]');
        if (next) next.focus();
      }
    });
    body.addEventListener('click', e => {
      if (e.target.closest('[data-s-finish]')) finishRound();
    });

    /* ---------------- real-time tick (100 ms), respects pause ---------------- */
    const timer = setInterval(() => {
      if (destroyed) return;
      const now = performance.now();
      const dt = lastTick ? Math.min(250, now - lastTick) : 0;
      lastTick = now;
      if (phase !== 'writing' || api.paused) return;
      remaining = Math.max(0, remaining - dt);
      const sec = Math.ceil(remaining / 1000);
      if (sec !== lastShownSec) {
        lastShownSec = sec;
        api.setTime(sec);
        timerEl.textContent = String(sec);
        timerWrap.classList.toggle('warn', remaining <= 5000 && remaining > 0);
      }
      if (remaining <= 0) finishRound();
    }, 100);

    renderRound();

    return {
      destroy() {
        destroyed = true;
        clearInterval(timer);
        if (summaryTimer) { clearTimeout(summaryTimer); summaryTimer = 0; }
      }
    };
  };
})();

/* PIXELVERSE — minigame: trivia (solo, loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const TOTAL = 10;
  const QUESTION_MS = 15000;
  const REVEAL_MS = 1900;
  const TIMEOUT_REVEAL_MS = 2200;
  const WIN_CORRECT = 7;
  const KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

  function streakMultiplier(streak) {
    if (streak >= 5) return 1.5;
    if (streak >= 3) return 1.25;
    if (streak >= 2) return 1.1;
    return 1;
  }
  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  /* Same category-balanced selection and shuffled options as the online engine. */
  function selectQuestions(bank, count) {
    const list = Array.isArray(bank) ? bank : [];
    const byCat = new Map();
    for (const q of list) {
      if (!q || typeof q.q !== 'string' || !Array.isArray(q.options) || q.options.length < 2) continue;
      const cat = String(q.cat || 'General');
      if (!byCat.has(cat)) byCat.set(cat, []);
      byCat.get(cat).push(q);
    }
    const cats = shuffle(Array.from(byCat.keys()));
    const pools = new Map(cats.map(c => [c, shuffle(byCat.get(c))]));
    const picked = [];
    let guard = 0;
    while (picked.length < count && guard < 12) {
      for (const c of cats) {
        if (picked.length >= count) break;
        const pool = pools.get(c);
        if (pool.length) picked.push(pool.pop());
      }
      guard++;
    }
    return picked.map(q => {
      const correctText = q.options[q.correct];
      const order = shuffle(q.options.map((_, i) => i));
      return {
        cat: String(q.cat || 'General'),
        q: String(q.q),
        options: order.map(i => String(q.options[i])),
        correctIndex: order.indexOf(q.correct),
        correctText: String(correctText)
      };
    });
  }

  GAMES.trivia = function (container, api) {
    api.hud({ score: true, lives: false, time: true, combo: false, status: true });
    const esc = window.PV.esc, icon = window.PV.icon;
    let destroyed = false;
    let questions = [];
    let qi = 0;
    let score = 0;
    let streak = 0;
    let correctCount = 0;
    let phase = 'loading'; // loading | question | reveal | done
    let remaining = QUESTION_MS;
    let selected = null;
    let lastTick = 0;
    let lastShownSec = -1;
    let revealTimer = 0;

    container.innerHTML = `<div class="solo-pad onl-trivia solo-trivia"><div class="onl-loading">${icon('clock', 16)} CARGANDO PREGUNTAS…</div></div>`;

    function skeleton() {
      container.innerHTML = `<div class="solo-pad onl-trivia solo-trivia">
        <div class="onl-tr-head">
          <div class="onl-round-pill">PREGUNTA <b data-s-tr-index>1</b>/${TOTAL}</div>
          <div class="onl-cat-pill" data-s-tr-cat></div>
          <div class="onl-timer" data-s-tr-timer-wrap><span>TIEMPO</span><b data-s-tr-timer>15</b></div>
        </div>
        <div class="onl-tr-progress"><div class="onl-tr-progress-bar" data-s-tr-bar></div></div>
        <div class="onl-question" data-s-tr-question></div>
        <div class="onl-options" data-s-tr-options></div>
        <div class="onl-tr-reveal" data-s-tr-reveal hidden></div>
        <p class="onl-phase-note" data-s-tr-note>Responde antes de que se acabe el tiempo. Cuanto más rápido aciertes, más puntos; las rachas multiplican la puntuación (x1,1 desde 2; x1,25 desde 3; x1,5 desde 5).</p>
      </div>`;
    }
    const q = sel => container.querySelector(sel);

    function failLoad() {
      phase = 'error';
      container.innerHTML = `<div class="solo-pad onl-trivia solo-trivia"><div class="onl-error">${icon('close', 22)}<span>NO SE PUDO CARGAR EL BANCO DE PREGUNTAS. Comprueba la conexión y vuelve a intentarlo.</span></div></div>`;
    }

    function renderQuestion() {
      phase = 'question';
      remaining = QUESTION_MS;
      selected = null;
      lastShownSec = -1;
      const item = questions[qi];
      q('[data-s-tr-index]').textContent = String(qi + 1);
      q('[data-s-tr-cat]').textContent = item.cat;
      q('[data-s-tr-question]').textContent = item.q;
      q('[data-s-tr-options]').innerHTML = item.options.map((text, i) => `<button class="onl-opt" type="button" data-opt="${i}">
        <span class="onl-opt-key">${KEYS[i] || (i + 1)}</span>
        <span class="onl-opt-text">${esc(text)}</span>
        <span class="onl-opt-count"></span>
      </button>`).join('');
      const rev = q('[data-s-tr-reveal]');
      rev.hidden = true;
      rev.innerHTML = '';
      q('[data-s-tr-note]').innerHTML = 'Pulsa una opción o usa las teclas <b>1–4</b> / <b>A–D</b>. Si aciertas, suma 500 pts + hasta 500 de velocidad, multiplicado por tu racha.';
      q('[data-s-tr-timer-wrap]').classList.remove('warn', 'reveal');
      api.setStatus('PREGUNTA ' + (qi + 1) + '/' + TOTAL);
      api.setTime(QUESTION_MS / 1000);
      q('[data-s-tr-timer]').textContent = '15';
      q('[data-s-tr-bar]').style.width = Math.round((qi / TOTAL) * 100) + '%';
      api.setScore(score);
    }

    function renderReveal(timedOut) {
      phase = 'reveal';
      const item = questions[qi];
      const rev = q('[data-s-tr-reveal]');
      const correct = selected === item.correctIndex;
      const gain = item._lastGain || 0;
      const buttons = Array.from(container.querySelectorAll('[data-opt]'));
      buttons.forEach((btn, i) => {
        btn.disabled = true;
        btn.classList.remove('selected');
        btn.classList.toggle('correct', i === item.correctIndex);
        btn.classList.toggle('wrong', selected === i && i !== item.correctIndex);
        btn.classList.toggle('dim', i !== item.correctIndex && selected !== i);
      });
      rev.hidden = false;
      rev.innerHTML = `<div class="onl-tr-answer">
          <span class="onl-tr-answer-tag">${icon('check', 13)} RESPUESTA CORRECTA</span>
          <b>${esc(item.correctText)}</b>
        </div>
        <div class="onl-tr-gain ${correct ? 'plus' : 'zero'}">${correct ? `+${window.PV.fmt(gain)} pts · racha x${streak}${streak >= 2 ? ` · multiplicador x${streakMultiplier(streak)}` : ''}` : (timedOut ? 'Tiempo agotado · 0 pts' : 'Respuesta incorrecta · 0 pts')}</div>`;
      q('[data-s-tr-note]').textContent = qi + 1 >= TOTAL ? 'Calculando tu resultado final…' : 'Siguiente pregunta en un instante…';
      q('[data-s-tr-timer-wrap]').classList.add('reveal');
      q('[data-s-tr-timer-wrap]').classList.remove('warn');
      q('[data-s-tr-bar]').style.width = Math.round(((qi + 1) / TOTAL) * 100) + '%';
      api.setTime(0);
      api.setStatus('RESPUESTA');
      api.beep(correct ? 'coin' : 'bad');
      revealTimer = setTimeout(() => {
        revealTimer = 0;
        if (destroyed) return;
        if (qi + 1 >= TOTAL) {
          phase = 'done';
          api.setStatus('FIN');
          const win = correctCount >= WIN_CORRECT;
          api.end(score, { win, outcome: win ? 'win' : 'loss' });
          return;
        }
        qi += 1;
        renderQuestion();
      }, timedOut ? TIMEOUT_REVEAL_MS : REVEAL_MS);
    }

    function answer(option) {
      if (destroyed || phase !== 'question' || selected != null) return;
      const item = questions[qi];
      if (!Number.isInteger(option) || option < 0 || option >= item.options.length) return;
      selected = option;
      const buttons = Array.from(container.querySelectorAll('[data-opt]'));
      buttons.forEach(b => { b.disabled = true; });
      buttons[option].classList.add('selected');
      if (option === item.correctIndex) {
        streak += 1;
        correctCount += 1;
        const speed = Math.round((Math.max(0, Math.min(QUESTION_MS, remaining)) / QUESTION_MS) * 500);
        const gain = Math.round((500 + speed) * streakMultiplier(streak));
        item._lastGain = gain;
        score += gain;
        api.setScore(score);
      } else {
        streak = 0;
        item._lastGain = 0;
      }
      renderReveal(false);
    }

    container.addEventListener('click', e => {
      const btn = e.target.closest('[data-opt]');
      if (btn && !btn.disabled) answer(Number(btn.dataset.opt));
    });
    function onKey(e) {
      if (destroyed || phase !== 'question' || selected != null) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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

    const timer = setInterval(() => {
      if (destroyed || phase !== 'question' || api.paused) { lastTick = 0; return; }
      const now = performance.now();
      const dt = lastTick ? Math.min(250, now - lastTick) : 0;
      lastTick = now;
      remaining = Math.max(0, remaining - dt);
      const sec = Math.ceil(remaining / 1000);
      if (sec !== lastShownSec) {
        lastShownSec = sec;
        api.setTime(sec);
        const tEl = q('[data-s-tr-timer]');
        const wrap = q('[data-s-tr-timer-wrap]');
        if (tEl) tEl.textContent = String(sec);
        if (wrap) wrap.classList.toggle('warn', remaining <= 5000 && remaining > 0);
      }
      if (remaining <= 0) {
        streak = 0;
        selected = null;
        renderReveal(true);
      }
    }, 100);

    fetch('assets/data/trivia.json', { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(bank => {
        if (destroyed) return;
        const picked = selectQuestions(bank && bank.questions, TOTAL);
        if (!picked.length) { failLoad(); return; }
        questions = picked;
        skeleton();
        renderQuestion();
      })
      .catch(err => {
        console.error('[trivia solo]', err);
        if (!destroyed) failLoad();
      });

    return {
      destroy() {
        destroyed = true;
        clearInterval(timer);
        if (revealTimer) { clearTimeout(revealTimer); revealTimer = 0; }
        document.removeEventListener('keydown', onKey);
      }
    };
  };
})();

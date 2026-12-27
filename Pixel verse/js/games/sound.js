(function () {
  'use strict';
  const games = window.PV_GAMES = window.PV_GAMES || {};
  games.sound = function (container, api) {
    const bank = window.PV_SOUND_BANK.sounds;
    const questions = bank.slice().sort(() => Math.random() - .5).slice(0, 8).map(sound => {
      const options = [sound.name, ...bank.filter(s => s !== sound && s.category === sound.category).slice(0, 3).map(s => s.name)]
        .sort(() => Math.random() - .5);
      return { sound, options };
    });
    let index = 0, score = 0, phase = 'question', ends = 0, destroyed = false, remaining = 15000, last = performance.now();
    api.hud({ score: true, time: true, status: true });
    function render() {
      const q = questions[index];
      api.setStatus('RONDA ' + (index + 1) + '/8');
      container.innerHTML = '<div class="onl-trivia"><p>' + q.sound.category + '</p><button class="btn btn-primary" data-listen>▶ Escuchar</button>' +
        '<div class="onl-options">' + q.options.map((n, i) => '<button class="onl-opt" data-option="' + i + '">' + n + '</button>').join('') + '</div><p data-result aria-live="polite"></p></div>';
      phase = 'question'; remaining = 15000;
    }
    function reveal(option) {
      if (phase !== 'question') return;
      const q = questions[index], correct = q.options[option] === q.sound.name;
      if (correct) score += 500 + Math.floor(500 * remaining / 15000);
      api.setScore(score);
      phase = 'reveal'; remaining = 4000;
      container.querySelectorAll('[data-option]').forEach(b => { b.disabled = true; });
      container.querySelector('[data-result]').textContent = 'Respuesta: ' + q.sound.name + (correct ? ' · ¡Acierto!' : '');
    }
    async function click(e) {
      if (api.paused || destroyed) return;
      if (e.target.closest('[data-listen]')) {
        try { await window.PV_SOUND_PLAYER.play(questions[index].sound.voices); }
        catch (_) { container.querySelector('[data-result]').textContent = 'Audio no disponible.'; }
      }
      const b = e.target.closest('[data-option]');
      if (b) reveal(Number(b.dataset.option));
    }
    container.addEventListener('click', click);
    const keydown = e => {
      if (!api.paused && !destroyed && /^[1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) reveal(Number(e.key) - 1);
    };
    document.addEventListener('keydown', keydown);
    render();
    const timer = setInterval(() => {
      const now = performance.now(), delta = Math.min(250, now - last); last = now;
      if (api.paused || destroyed) return;
      remaining -= delta;
      api.setTime(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining > 0) return;
      if (phase === 'question') reveal(-1);
      else if (++index >= questions.length) { clearInterval(timer); api.end(score, { win: score >= 4000 }); }
      else render();
    }, 100);
    return { destroy() { destroyed = true; clearInterval(timer); container.removeEventListener('click', click); document.removeEventListener('keydown', keydown); window.PV_SOUND_PLAYER.stop(); } };
  };
})();

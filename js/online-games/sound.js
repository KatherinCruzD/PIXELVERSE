(function () {
  'use strict';
  const PV = window.PV;
  PV.registerOnlineGame('sound', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = '<div class="onl-trivia"><div data-head class="onl-tr-head"></div><p>Escucha el sonido y elige una opción.</p><button class="btn btn-primary" data-listen>▶ Escuchar</button><div class="onl-options" data-options></div><p data-result aria-live="polite"></p></div>';
    const head = el.querySelector('[data-head]'), options = el.querySelector('[data-options]'), result = el.querySelector('[data-result]');
    let state, key = '', pending = false;
    const timer = setInterval(() => {
      if (state) head.textContent = 'Ronda ' + (state.index + 1) + '/' + state.total + ' · ' + state.category + ' · ' + Math.ceil(ctx.remaining(state.endsAt) / 1000) + ' s';
    }, 200);
    const click = async e => {
      if (e.target.closest('[data-listen]') && state) {
        try { await window.PV_SOUND_PLAYER.play(state.voices); } catch (_) { result.textContent = 'Audio no disponible.'; }
      }
      const btn = e.target.closest('[data-option]');
      if (!btn || !state || pending || state.phase !== 'question' || state.you.selected !== null) return;
      pending = true;
      await ctx.action('answer', { index: state.index, option: Number(btn.dataset.option) });
      pending = false;
    };
    el.addEventListener('click', click);
    return {
      update(s) {
        const newQuestion = s.phase === 'question' && (!state || state.index !== s.index || state.phase !== 'question');
        state = s;
        if (newQuestion && window.PV_SOUND_PLAYER.isReady()) {
          window.PV_SOUND_PLAYER.play(s.voices).catch(() => {});
        }
        const next = s.index + ':' + s.phase + ':' + s.you.selected;
        if (next === key) return;
        key = next;
        head.textContent = 'Ronda ' + (s.index + 1) + '/' + s.total + ' · ' + s.category;
        options.innerHTML = s.options.map((name, i) => '<button class="onl-opt" data-option="' + i + '" ' +
          (s.phase !== 'question' || s.you.selected !== null ? 'disabled' : '') + '>' + PV.esc(name) + '</button>').join('');
        result.textContent = s.phase === 'reveal' ? 'Respuesta: ' + s.options[s.correct] + ' · +' + s.you.gain + ' puntos' :
          s.you.selected !== null ? 'Respuesta enviada.' : 'Elige antes de que termine la ronda.';
      },
      destroy() { clearInterval(timer); el.removeEventListener('click', click); window.PV_SOUND_PLAYER.stop(); }
    };
  });
})();

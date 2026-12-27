(function () {
  'use strict';
  const PV = window.PV;
  PV.registerOnlineGame('forbidden', function (ctx) {
    const el = ctx.mountEl;
    let state, key = '';
    el.innerHTML = '<div class="onl-trivia"><div data-head class="onl-tr-head"></div><div data-body></div><p data-note aria-live="polite"></p></div>';
    const head = el.querySelector('[data-head]'), body = el.querySelector('[data-body]'), note = el.querySelector('[data-note]');
    const timer = setInterval(() => {
      if (state) head.textContent = 'Turno ' + (state.index + 1) + '/' + state.total + ' · Equipo ' + (state.team + 1) + ' · ' + state.scores.join(' / ') + ' · ' + Math.ceil(ctx.remaining(state.endsAt) / 1000) + ' s';
    }, 200);
    const submit = async e => {
      e.preventDefault();
      const form = e.target;
      const input = form.querySelector('input');
      if (!input || !input.value.trim()) return;
      const response = await ctx.action(form.dataset.kind, { text: input.value });
      if (response.ok) input.value = '';
    };
    const click = e => {
      if (e.target.closest('[data-pass]')) ctx.action('pass');
    };
    body.addEventListener('submit', submit);
    body.addEventListener('click', click);
    return {
      update(s) {
        state = s;
        head.textContent = 'Turno ' + (s.index + 1) + '/' + s.total + ' · Equipo ' + (s.team + 1) + ' · ' + s.scores.join(' / ');
        const next = s.index + ':' + s.phase;
        if (key !== next) {
          key = next;
          const speaker = s.speaker === ctx.me, team = s.teams[s.team].includes(ctx.me);
          if (s.phase === 'reveal') body.innerHTML = '<h3>' + PV.esc(s.card[0]) + '</h3>';
          else if (speaker) body.innerHTML = '<h3>' + PV.esc(s.card[0]) + '</h3><p>Prohibidas: ' + s.card.slice(1).map(PV.esc).join(', ') +
            '</p><form data-kind="clue"><label>Tu pista <input maxlength="100" required></label><button class="btn">Enviar pista</button></form><button class="btn" data-pass>Pasar</button>';
          else if (team) body.innerHTML = '<form data-kind="guess"><label>Tu respuesta <input maxlength="50" required></label><button class="btn">Adivinar</button></form>';
          else body.innerHTML = '<p>Observa el turno del otro equipo.</p>';
        }
        note.textContent = s.phase === 'reveal' ? (s.outcome === 'correct' ? '¡Acierto! +100 puntos.' : 'Turno terminado.') :
          (s.clue ? 'Pista: ' + s.clue : 'Esperando la pista.');
      },
      destroy() { clearInterval(timer); body.removeEventListener('submit', submit); body.removeEventListener('click', click); }
    };
  });
})();

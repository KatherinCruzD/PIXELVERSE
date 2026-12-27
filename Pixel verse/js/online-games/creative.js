(function () {
  'use strict';
  const PV = window.PV;
  PV.registerOnlineGame('creative', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = '<div class="onl-trivia"><div class="onl-tr-head" data-head></div><h3 data-prompt></h3><div data-body></div><p data-note aria-live="polite"></p></div>';
    const head = el.querySelector('[data-head]'), prompt = el.querySelector('[data-prompt]');
    const body = el.querySelector('[data-body]'), note = el.querySelector('[data-note]');
    let state, key = '';
    const timer = setInterval(() => {
      if (state) head.textContent = 'Ronda ' + (state.index + 1) + '/' + state.total + ' · ' + Math.ceil(ctx.remaining(state.endsAt) / 1000) + ' s';
    }, 200);
    async function submit(e) {
      e.preventDefault();
      const input = body.querySelector('input');
      if (!input || !input.value.trim()) return;
      await ctx.action('write', { text: input.value });
    }
    async function click(e) {
      const vote = e.target.closest('[data-vote]'), flag = e.target.closest('[data-flag]');
      if (vote) await ctx.action('vote', { key: Number(vote.dataset.vote) });
      if (flag) await ctx.action('flag', { key: Number(flag.dataset.flag) });
    }
    body.addEventListener('submit', submit);
    body.addEventListener('click', click);
    return {
      update(s) {
        state = s;
        const next = s.index + ':' + s.phase + ':' + s.you.written + ':' + s.you.voted;
        if (next === key) return;
        key = next;
        prompt.textContent = s.prompt;
        if (s.phase === 'write') {
          if (s.you.written) body.innerHTML = '<p>Respuesta enviada. Espera a los demás.</p>';
          else if (!body.querySelector('form')) body.innerHTML = '<form><label>Tu respuesta familiar <input maxlength="120" required></label><button class="btn btn-primary">Enviar</button></form>';
        } else {
          body.innerHTML = s.entries.map(entry => '<article class="panel"><p>' + PV.esc(entry.text) + '</p>' +
            (s.phase === 'reveal' ? '<small>' + PV.esc(entry.author) + ' · ' + entry.votes + ' votos</small>' :
              entry.mine ? '<small>Tu respuesta</small>' : '<button class="btn" data-vote="' + entry.key + '" ' + (s.you.voted ? 'disabled' : '') +
                '>Votar</button> <button class="btn" data-flag="' + entry.key + '">Marcar</button>') + '</article>').join('');
        }
        note.textContent = s.phase === 'vote' ? 'Vota por una respuesta ajena. Puedes marcar contenido inapropiado.' :
          s.phase === 'reveal' ? 'Cada voto válido suma 100 puntos.' : 'Escribe una respuesta apta para jugar en familia.';
      },
      destroy() { clearInterval(timer); body.removeEventListener('submit', submit); body.removeEventListener('click', click); }
    };
  });
})();

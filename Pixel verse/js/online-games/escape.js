(function () {
  'use strict';
  const PV = window.PV;
  PV.registerOnlineGame('escape', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = '<div class="onl-trivia"><div data-head class="onl-tr-head"></div><div data-body></div><p data-note aria-live="polite"></p></div>';
    const head = el.querySelector('[data-head]'), body = el.querySelector('[data-body]'), note = el.querySelector('[data-note]');
    let state, key = '';
    const timer = setInterval(() => {
      if (state) head.textContent = (state.phase === 'setup' ? 'Preparación' : state.room.name + ' · Sala ' + (state.index + 1) + '/' + state.total) +
        ' · ' + Math.ceil(ctx.remaining(state.endsAt) / 1000) + ' s · ' + state.points + ' pts';
    }, 200);
    async function click(e) {
      const object = e.target.closest('[data-object]');
      if (object) await ctx.action('inspect', { object: Number(object.dataset.object) });
      if (e.target.closest('[data-hint]')) await ctx.action('hint');
    }
    async function submit(e) {
      e.preventDefault();
      const form = e.target;
      if (form.matches('[data-config]')) {
        await ctx.action('configure', { level: form.elements.level.value, mode: form.elements.mode.value });
      } else if (form.matches('[data-code]')) {
        const r = await ctx.action('code', { code: form.elements.code.value });
        if (r.ok) form.reset();
      }
    }
    body.addEventListener('click', click);
    body.addEventListener('submit', submit);
    return {
      update(s) {
        state = s;
        const next = s.phase + ':' + s.index + ':' + s.room.objects.map(o => o.found).join() + ':' + s.hintsLeft + ':' + s.host;
        if (key === next) return;
        key = next;
        if (s.phase === 'setup') {
          body.innerHTML = s.host === ctx.me ? '<form data-config><label>Dificultad <select name="level"><option value="easy">Fácil</option><option value="normal" selected>Normal</option><option value="hard">Difícil</option></select></label><label>Misión <select name="mode"><option value="cooperative">Cooperativa</option><option value="time">Contrarreloj</option></select></label><button class="btn btn-primary">Comenzar</button></form>' : '<p>El anfitrión elige la misión.</p>';
          return;
        }
        body.innerHTML = '<h3>' + PV.esc(s.room.name) + '</h3><div class="onl-options">' +
          s.room.objects.map((o, i) => '<article class="panel"><button class="btn" data-object="' + i + '" ' + (o.found ? 'disabled' : '') + '>' + PV.esc(o.name) + '</button><p>' + (o.clue ? PV.esc(o.clue) : 'Sin inspeccionar') + '</p></article>').join('') +
          '</div><form data-code><label>Código <input name="code" inputmode="numeric" pattern="[0-9]{3}" maxlength="3" required></label><button class="btn btn-primary" ' +
          (s.room.objects.every(o => o.found) ? '' : 'disabled') + '>Abrir mecanismo</button></form><button class="btn" data-hint ' +
          (s.hintsLeft ? '' : 'disabled') + '>Pista (' + s.hintsLeft + ')</button>';
        note.textContent = s.hint || 'El equipo comparte los objetos inspeccionados y los códigos.';
      },
      destroy() { clearInterval(timer); body.removeEventListener('click', click); body.removeEventListener('submit', submit); }
    };
  });
})();

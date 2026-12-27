/* Registration after play.js and online.js have initialized. */
(function () {
  'use strict';
  const PV = window.PV;
  PV.GAME_MODULES.push('sound');
  Object.assign(PV.ONLINE_MODULES, { sound: true, forbidden: true, creative: true, escape: true, obstacles: true });
  // Existing game views keep their own controls. This adds a shared mode selector.
  const labels = {
    classic: 'Clásico', blind: 'Dibujo a ciegas', limited: 'Dos colores y trazo fino',
    lightning: 'Rondas relámpago', infiltrator: 'Infiltrado con dos rondas de pistas',
    duel: 'Duelo de conocimientos', category: 'Por categoría', quick: 'Preguntas rápidas',
    story: 'Historia desastrosa', monster: 'Monstruo colectivo', chain: 'Aventura encadenada', chaos: 'Caos'
  };
  const register = PV.registerOnlineGame;
  PV.registerOnlineGame = function (id, factory) {
    register(id, function (ctx) {
      const view = factory(ctx);
      const bar = document.createElement('div');
      bar.className = 'panel';
      bar.hidden = true;
      ctx.mountEl.parentNode.insertBefore(bar, ctx.mountEl);
      let signature = '';
      const submit = async e => {
        e.preventDefault();
        const form = e.target;
        if (!form.matches('[data-variant]')) return;
        await ctx.action('select_mode', { mode: form.elements.mode.value, category: form.elements.category?.value,
          traditional: Array.from(form.querySelectorAll('[name=traditional]:checked'), x => x.value),
          count: form.elements.count?.value, difficulty: form.elements.difficulty?.value,
          mix: !!form.elements.mix?.checked, rotate: !!form.elements.rotate?.checked });
      };
      bar.addEventListener('submit', submit);
      return {
        update(s, payload) {
          if (view.update) view.update(s, payload);
          const v = s.variant;
          if (!v) return;
          bar.hidden = false;
          const next = JSON.stringify([v.mode, v.canSelect, v.modes]);
          if (next !== signature) {
            signature = next;
            if (v.canSelect) {
              bar.innerHTML = '<form class="row" data-variant><label>Modo <select name="mode">' +
                v.modes.map(m => '<option value="' + m + '">' + (id === 'stop' && m === 'classic' ? 'Normal' : labels[m]) + '</option>').join('') + '</select></label>' +
                (v.categories ? '<label>Categoría <select name="category">' + v.categories.map(c =>
                  '<option>' + PV.esc(c) + '</option>').join('') + '</select></label>' : '') +
                (id === 'stop' ? '<details><summary>Configurar categorías</summary><div class="row">' +
                  v.traditional.map(c => '<label><input type="checkbox" name="traditional" value="' + PV.esc(c) + '"' +
                    (['NOMBRE','ANIMAL','CIUDAD','COMIDA','OBJETO'].includes(c) ? ' checked' : '') + '> ' + PV.esc(c) + '</label>').join('') +
                  '</div><label>Cantidad caos <input name="count" type="number" min="3" max="10" value="5"></label>' +
                  '<label>Dificultad <select name="difficulty"><option value="mixto">Mixta</option><option value="facil">Fácil</option><option value="dificil">Difícil</option><option value="absurdo">Absurda</option><option value="creativo">Creativa</option></select></label>' +
                  '<label><input name="mix" type="checkbox"> Mezclar tradicionales</label><label><input name="rotate" type="checkbox" checked> Rotar por ronda</label></details>' : '') +
                '<button class="btn btn-primary btn-sm">Elegir modo</button></form>';
            } else bar.textContent = 'Modo · ' + (labels[v.mode] || v.mode);
          }
          if (id === 'drawguess' && v.mode === 'blind' && s.you?.isDrawer) {
            ctx.mountEl.querySelectorAll('[data-dg-pad] canvas').forEach(c => { c.style.opacity = '0'; });
          }
          if (id === 'impostor' && v.mode === 'infiltrator' && s.previousClues?.length && !v.canSelect) {
            let previous = bar.querySelector('[data-previous]');
            if (!previous) { previous = document.createElement('p'); previous.dataset.previous = ''; bar.appendChild(previous); }
            previous.textContent = 'Primera ronda · ' + s.previousClues.map(c => c.name + ': ' + c.text).join(' · ');
          }
        },
        event(p) { if (view.event) view.event(p); },
        destroy() {
          bar.removeEventListener('submit', submit);
          bar.remove();
          if (view.destroy) view.destroy();
        }
      };
    });
  };
})();

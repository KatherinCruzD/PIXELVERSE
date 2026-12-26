(function () {
  'use strict';
  const PV = window.PV;
  PV.registerOnlineGame('obstacles', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = '<div class="onl-trivia"><div class="onl-tr-head" data-head></div><canvas data-track width="800" height="300" style="width:100%;height:auto;touch-action:manipulation" aria-label="Recorrido de carrera"></canvas><div class="row"><button class="btn" data-move="-1">↑ Carril</button><button class="btn btn-primary" data-jump>Saltar</button><button class="btn" data-move="1">↓ Carril</button></div><p data-note aria-live="polite"></p></div>';
    const canvas = el.querySelector('[data-track]'), g = canvas.getContext('2d');
    const head = el.querySelector('[data-head]'), note = el.querySelector('[data-note]');
    let state, frame = 0, previous = new Map(), received = 0, destroyed = false;
    const colors = ['#2AD4E8','#FF6B9D','#FFC857','#7EE081','#9E7BFF','#FF6B5B','#82A8FF','#E0E8FF'];
    function draw() {
      if (destroyed) return;
      frame = requestAnimationFrame(draw);
      if (!state || !g) return;
      const scale = 730 / state.length, x = n => 36 + n * scale, y = lane => 58 + lane * 88;
      g.fillStyle = '#101528'; g.fillRect(0, 0, 800, 300);
      for (let lane = 0; lane < 3; lane++) {
        g.fillStyle = lane % 2 ? '#1B223B' : '#232B49';
        g.fillRect(25, y(lane) - 38, 755, 76);
      }
      g.fillStyle = '#FF6B5B';
      for (const o of state.track.obstacles) g.fillRect(x(o.x) - 5, y(o.lane) - 23, 10, 46);
      g.fillStyle = '#FFC857';
      for (const b of state.track.boosts) { g.beginPath(); g.arc(x(b.x), y(b.lane), 8, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#F4F6FF'; g.fillRect(x(state.length), 15, 4, 270);
      const blend = Math.min(1, (performance.now() - received) / 100);
      state.players.forEach((p, i) => {
        const prev = previous.get(p.userId) || p.x;
        const px = x(prev + (p.x - prev) * blend), py = y(p.lane) + ((i % 3) - 1) * 14 - (p.jumping ? 12 : 0);
        g.fillStyle = colors[i % colors.length]; g.beginPath(); g.arc(px, py, 9, 0, Math.PI * 2); g.fill();
        if (p.userId === ctx.me) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
      });
    }
    async function input(dir) {
      if (!state || state.phase !== 'race') return;
      if (dir === 0) await ctx.action('jump', {}, { silent: true });
      else await ctx.action('move', { dir }, { silent: true });
    }
    const click = e => {
      const move = e.target.closest('[data-move]');
      if (move) input(Number(move.dataset.move));
      else if (e.target.closest('[data-jump]')) input(0);
    };
    const key = e => {
      if (e.repeat || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      const dir = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1, Space: 0 }[e.code];
      if (dir !== undefined) { e.preventDefault(); input(dir); }
    };
    el.addEventListener('click', click);
    document.addEventListener('keydown', key);
    const timer = setInterval(() => {
      if (state) head.textContent = 'Carrera ' + (state.round + 1) + '/' + state.total + ' · ' + Math.ceil(ctx.remaining(state.endsAt) / 1000) + ' s';
    }, 200);
    frame = requestAnimationFrame(draw);
    return {
      update(s) {
        previous = new Map((state && state.round === s.round ? state.players : s.players).map(p => [p.userId, p.x]));
        state = s; received = performance.now();
        note.textContent = s.phase === 'reveal' ? 'Orden de llegada: ' + s.order.map(id => s.players.find(p => p.userId === id)?.name || '').join(', ') :
          'Flechas arriba y abajo para cambiar de carril. Espacio para saltar. Los círculos dorados dan velocidad.';
      },
      destroy() {
        destroyed = true; clearInterval(timer); cancelAnimationFrame(frame);
        el.removeEventListener('click', click); document.removeEventListener('keydown', key);
      }
    };
  });
})();

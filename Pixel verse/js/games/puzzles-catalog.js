/* PIXELVERSE — PIXEL PUZZLES catalog (12 categories, 24 original procedural illustrations).
   Zero external URLs or copyrighted images. Renders high-contrast scenes directly onto Canvas 2D. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PV_PUZZLES_CATALOG = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const CATEGORIES = [
    { id: 'animales', name: 'Animales', icon: '🐾', color: '#F59E0B' },
    { id: 'naturaleza', name: 'Naturaleza', icon: '🌿', color: '#22C55E' },
    { id: 'paisajes', name: 'Paisajes', icon: '🏔️', color: '#38BDF8' },
    { id: 'ciudades', name: 'Ciudades', icon: '🌆', color: '#A855F7' },
    { id: 'arquitectura', name: 'Arquitectura', icon: '🏛️', color: '#FB923C' },
    { id: 'espacio', name: 'Espacio', icon: '🚀', color: '#6366F1' },
    { id: 'arte', name: 'Arte e ilustraciones', icon: '🎨', color: '#EC4899' },
    { id: 'comida', name: 'Comida', icon: '🍜', color: '#EF4444' },
    { id: 'deportes', name: 'Deportes', icon: '⚽', color: '#10B981' },
    { id: 'videojuegos', name: 'Videojuegos', icon: '🎮', color: '#00E5FF' },
    { id: 'fantasia', name: 'Fantasía', icon: '🐉', color: '#C084FC' },
    { id: 'lugares', name: 'Lugares del mundo', icon: '🗺️', color: '#FACC15' }
  ];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function grad(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }

  function rgrad(ctx, x0, y0, r0, x1, y1, r1, stops) {
    const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
    for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }

  function drawStars(ctx, w, h, seed, count, maxY) {
    const rng = mulberry32(seed);
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < count; i++) {
      const x = rng() * w;
      const y = rng() * (maxY != null ? maxY : h);
      const r = 0.8 + rng() * 2.2;
      ctx.globalAlpha = 0.35 + rng() * 0.65;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMountains(ctx, w, h, baseY, peakY, col, seed, count) {
    const rng = mulberry32(seed);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, baseY);
    const step = w / count;
    for (let i = 0; i < count; i++) {
      const mx = i * step + step * (0.35 + rng() * 0.3);
      const my = peakY + rng() * (baseY - peakY) * 0.55;
      ctx.lineTo(mx, my);
      ctx.lineTo((i + 1) * step, baseY - rng() * 26);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  /* 24 detailed original scenes — 2 per category */
  const ITEMS = [
    /* --- 1. ANIMALES --- */
    {
      id: 'animales_fox', title: 'Zorro en Bosque de Oro', category: 'animales', difficulty: 'Fácil', recommendedPieces: 24,
      palette: ['#F97316', '#FDE047', '#1E3A5F'], description: 'Un zorro geométrico bajo luciérnagas y hojas otoñales.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#0F172A'], [0.5, '#1E3A5F'], [1, '#065F46']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = rgrad(ctx, w * 0.78, h * 0.2, 8, w * 0.78, h * 0.2, h * 0.32, [[0, '#FEF9C3'], [0.35, 'rgba(253,224,71,0.45)'], [1, 'rgba(253,224,71,0)']]);
        ctx.fillRect(0, 0, w, h);
        drawStars(ctx, w, h, 101, 45, h * 0.45);
        // Autumn trees
        const rng = mulberry32(12);
        for (let i = 0; i < 9; i++) {
          const tx = i * (w / 8.5) + rng() * 18;
          ctx.fillStyle = i % 2 ? '#14532D' : '#1E293B';
          ctx.fillRect(tx, h * 0.16, 22, h * 0.7);
          ctx.fillStyle = i % 3 === 0 ? '#F59E0B' : (i % 3 === 1 ? '#EA580C' : '#FACC15');
          ctx.beginPath(); ctx.arc(tx + 11, h * 0.2 + (i % 3) * 18, 44 + (i % 2) * 16, 0, Math.PI * 2); ctx.fill();
        }
        // Meadow floor
        ctx.fillStyle = grad(ctx, 0, h * 0.68, 0, h, [[0, '#15803D'], [1, '#052E16']]);
        ctx.fillRect(0, h * 0.7, w, h * 0.3);
        // Stylized Fox centered
        ctx.save(); ctx.translate(w * 0.48, h * 0.62);
        // Tail
        ctx.fillStyle = '#EA580C';
        ctx.beginPath(); ctx.ellipse(-78, 34, 62, 28, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath(); ctx.ellipse(-118, 20, 26, 16, -0.35, 0, Math.PI * 2); ctx.fill();
        // Body
        ctx.fillStyle = grad(ctx, -40, -20, 50, 80, [[0, '#FB923C'], [1, '#C2410C']]);
        ctx.beginPath(); ctx.ellipse(0, 32, 58, 44, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFF7ED';
        ctx.beginPath(); ctx.ellipse(18, 38, 28, 30, 0.2, 0, Math.PI * 2); ctx.fill();
        // Head & ears
        ctx.fillStyle = '#F97316';
        ctx.beginPath(); ctx.moveTo(-4, -56); ctx.lineTo(14, -108); ctx.lineTo(36, -56); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(42, -56); ctx.lineTo(66, -106); ctx.lineTo(78, -50); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath(); ctx.moveTo(8, -58); ctx.lineTo(16, -88); ctx.lineTo(28, -58); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(50, -56); ctx.lineTo(64, -86); ctx.lineTo(70, -52); ctx.closePath(); ctx.fill();
        ctx.fillStyle = grad(ctx, -20, -68, 90, 4, [[0, '#FB923C'], [1, '#EA580C']]);
        ctx.beginPath(); ctx.ellipse(38, -28, 48, 36, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFF7ED';
        ctx.beginPath(); ctx.moveTo(-10, -26); ctx.quadraticCurveTo(38, 18, 96, -20); ctx.quadraticCurveTo(50, 14, -10, -26); ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath(); ctx.arc(28, -32, 6, 0, Math.PI * 2); ctx.arc(58, -32, 6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(82, -20, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.arc(26, -34, 2.2, 0, Math.PI * 2); ctx.arc(56, -34, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        // Fireflies
        for (let i = 0; i < 20; i++) {
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath(); ctx.arc(rng() * w, h * 0.25 + rng() * h * 0.65, 2 + rng() * 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }
    },
    {
      id: 'animales_reef', title: 'Tortuga y Arrecife Coral', category: 'animales', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#06B6D4', '#10B981', '#FB7185'], description: 'Una tortuga marina nadando entre corales luminosos.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#38BDF8'], [0.45, '#0284C7'], [1, '#082F49']]);
        ctx.fillRect(0, 0, w, h);
        // Sun rays
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = 'rgba(224,242,254,0.12)';
          ctx.beginPath();
          ctx.moveTo(w * (0.1 + i * 0.16), 0);
          ctx.lineTo(w * (0.18 + i * 0.16), 0);
          ctx.lineTo(w * (0.04 + i * 0.18), h);
          ctx.lineTo(w * (-0.06 + i * 0.18), h);
          ctx.closePath(); ctx.fill();
        }
        // Corals at bottom
        const cols = ['#FB7185', '#F97316', '#A855F7', '#FACC15', '#34D399'];
        for (let i = 0; i < 14; i++) {
          ctx.fillStyle = cols[i % cols.length];
          const bx = i * (w / 12);
          ctx.beginPath(); ctx.ellipse(bx, h - 18, 34, 52 + (i % 3) * 28, (i % 2 ? 0.18 : -0.18), 0, Math.PI * 2); ctx.fill();
        }
        // Sea turtle
        ctx.save(); ctx.translate(w * 0.5, h * 0.44); ctx.rotate(-0.12);
        ctx.fillStyle = '#059669';
        ctx.beginPath(); ctx.ellipse(-56, 36, 48, 16, 0.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(38, -42, 42, 16, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(106, -4, 28, 20, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0F172A'; ctx.beginPath(); ctx.arc(116, -10, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = grad(ctx, -80, -56, 80, 56, [[0, '#34D399'], [0.55, '#047857'], [1, '#064E3B']]);
        ctx.beginPath(); ctx.ellipse(0, 0, 92, 58, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#A7F3D0'; ctx.lineWidth = 4;
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath(); ctx.arc(k * 28, 0, 20, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
        // Tropical fish & bubbles
        const rng = mulberry32(77);
        for (let i = 0; i < 24; i++) {
          ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(rng() * w, rng() * h * 0.78, 3 + rng() * 9, 0, Math.PI * 2); ctx.stroke();
        }
        for (let i = 0; i < 8; i++) {
          const fx = w * 0.1 + rng() * w * 0.8, fy = h * 0.18 + rng() * h * 0.5;
          ctx.fillStyle = cols[i % cols.length];
          ctx.beginPath(); ctx.ellipse(fx, fy, 16, 9, 0, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.moveTo(fx - 14, fy); ctx.lineTo(fx - 26, fy - 9); ctx.lineTo(fx - 26, fy + 9); ctx.closePath(); ctx.fill();
        }
      }
    },
    /* --- 2. NATURALEZA --- */
    {
      id: 'naturaleza_sakura', title: 'Sendero de Cerezos', category: 'naturaleza', difficulty: 'Fácil', recommendedPieces: 24,
      palette: ['#F9A8D4', '#38BDF8', '#22C55E'], description: 'Cerezos en flor sobre un puente curvo y agua cristalina.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h * 0.65, [[0, '#0EA5E9'], [0.6, '#BAE6FD'], [1, '#FCE7F3']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FEF08A'; ctx.beginPath(); ctx.arc(w * 0.76, h * 0.24, 48, 0, Math.PI * 2); ctx.fill();
        drawMountains(ctx, w, h, h * 0.6, h * 0.34, '#60A5FA', 22, 5);
        // Pond
        ctx.fillStyle = grad(ctx, 0, h * 0.62, 0, h, [[0, '#38BDF8'], [1, '#0369A1']]);
        ctx.fillRect(0, h * 0.62, w, h * 0.38);
        // Red arch bridge
        ctx.strokeStyle = '#BE123C'; ctx.lineWidth = 18;
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.88, h * 0.38, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
        ctx.strokeStyle = '#FFE4E6'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.84, h * 0.38, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
        // Sakura trees on sides
        [0.14, 0.86].forEach(px => {
          ctx.fillStyle = '#451A03'; ctx.fillRect(w * px - 18, h * 0.25, 36, h * 0.52);
          for (let j = 0; j < 7; j++) {
            ctx.fillStyle = j % 2 ? '#F472B6' : '#FBCFE8';
            ctx.beginPath(); ctx.arc(w * px + (j - 3) * 32, h * 0.2 + (j % 3) * 28, 54, 0, Math.PI * 2); ctx.fill();
          }
        });
        const rng = mulberry32(404);
        for (let i = 0; i < 42; i++) {
          ctx.fillStyle = i % 2 ? '#FCE7F3' : '#F472B6';
          ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 6, 3.5, rng() * Math.PI, 0, Math.PI * 2); ctx.fill();
        }
      }
    },
    {
      id: 'naturaleza_waterfall', title: 'Cascada Esmeralda', category: 'naturaleza', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#10B981', '#06B6D4', '#FEF08A'], description: 'Saltos de agua turquesa entre acantilados selváticos.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#38BDF8'], [0.4, '#6EE7B7'], [1, '#064E3B']]);
        ctx.fillRect(0, 0, w, h);
        // Cliffs
        ctx.fillStyle = '#334155'; ctx.fillRect(0, h * 0.22, w * 0.36, h * 0.6); ctx.fillRect(w * 0.64, h * 0.18, w * 0.36, h * 0.65);
        ctx.fillStyle = '#15803D'; ctx.fillRect(0, h * 0.2, w * 0.37, 26); ctx.fillRect(w * 0.63, h * 0.16, w * 0.37, 28);
        // Waterfall sheet
        ctx.fillStyle = grad(ctx, w * 0.36, h * 0.2, w * 0.64, h * 0.78, [[0, '#E0F2FE'], [0.5, '#22D3EE'], [1, '#0284C7']]);
        ctx.fillRect(w * 0.36, h * 0.2, w * 0.28, h * 0.62);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        for (let i = 0; i < 9; i++) ctx.fillRect(w * 0.38 + i * (w * 0.028), h * 0.2 + (i % 3) * 28, 7, h * 0.5);
        // Mist & rainbow
        ctx.fillStyle = rgrad(ctx, w * 0.5, h * 0.76, 12, w * 0.5, h * 0.76, w * 0.24, [[0, 'rgba(255,255,255,0.88)'], [1, 'rgba(255,255,255,0)']]);
        ctx.fillRect(0, h * 0.52, w, h * 0.48);
        ['#EF4444', '#F59E0B', '#FDE047', '#22C55E', '#3B82F6'].forEach((c, idx) => {
          ctx.strokeStyle = c; ctx.globalAlpha = 0.42; ctx.lineWidth = 7;
          ctx.beginPath(); ctx.arc(w * 0.5, h * 0.8, 120 + idx * 8, Math.PI, 0); ctx.stroke();
        });
        ctx.globalAlpha = 1;
        // Foreground leaves
        ctx.fillStyle = '#052E16';
        for (let i = 0; i < 12; i++) {
          ctx.beginPath(); ctx.ellipse(i * (w / 10), h - 8, 52, 24, (i % 2 ? 0.3 : -0.3), 0, Math.PI * 2); ctx.fill();
        }
      }
    },
    /* --- 3. PAISAJES --- */
    {
      id: 'paisajes_aurora', title: 'Aurora sobre el Lago', category: 'paisajes', difficulty: 'Media', recommendedPieces: 100,
      palette: ['#22C55E', '#00E5FF', '#6366F1'], description: 'Cortinas de aurora boreal reflejadas en un lago alpino.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#020617'], [0.55, '#1E1B4B'], [1, '#064E3B']]);
        ctx.fillRect(0, 0, w, h);
        drawStars(ctx, w, h, 303, 95, h * 0.55);
        // Aurora ribbons
        [['#22C55E', 0.22], ['#00E5FF', 0.32], ['#A855F7', 0.4]].forEach(([col, y]) => {
          ctx.strokeStyle = col; ctx.globalAlpha = 0.45; ctx.lineWidth = 42; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-20, h * y);
          ctx.bezierCurveTo(w * 0.28, h * (y - 0.16), w * 0.62, h * (y + 0.14), w + 20, h * (y - 0.08));
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
        drawMountains(ctx, w, h, h * 0.62, h * 0.38, '#0F172A', 99, 6);
        // Lake reflection
        ctx.fillStyle = grad(ctx, 0, h * 0.62, 0, h, [[0, '#0E7490'], [0.5, '#10B981'], [1, '#020617']]);
        ctx.fillRect(0, h * 0.62, w, h * 0.38);
        ctx.globalAlpha = 0.32;
        for (let i = 0; i < 16; i++) {
          ctx.fillStyle = i % 2 ? '#67E8F9' : '#4ADE80';
          ctx.fillRect(w * 0.08 + (i * 47) % (w * 0.8), h * 0.66 + (i * 15) % (h * 0.28), 90 + (i % 3) * 35, 5);
        }
        ctx.globalAlpha = 1;
      }
    },
    {
      id: 'paisajes_sunset', title: 'Desierto de Dunas Doradas', category: 'paisajes', difficulty: 'Fácil', recommendedPieces: 24,
      palette: ['#F97316', '#FACC15', '#9A3412'], description: 'Dunas esculpidas por el viento bajo un sol ardiente.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h * 0.62, [[0, '#4C1D95'], [0.35, '#DB2777'], [0.75, '#F97316'], [1, '#FDE047']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FEF9C3'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.44, h * 0.17, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#C2410C';
        ctx.beginPath(); ctx.moveTo(0, h * 0.58); ctx.quadraticCurveTo(w * 0.3, h * 0.42, w * 0.62, h * 0.62); ctx.lineTo(w, h * 0.52); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#EA580C';
        ctx.beginPath(); ctx.moveTo(0, h * 0.72); ctx.quadraticCurveTo(w * 0.48, h * 0.5, w, h * 0.74); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7C2D12';
        ctx.beginPath(); ctx.moveTo(0, h * 0.84); ctx.quadraticCurveTo(w * 0.25, h * 0.68, w * 0.7, h * 0.88); ctx.lineTo(w, h * 0.78); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
        // Distant silhouette palms
        ctx.fillStyle = '#451A03';
        [0.18, 0.24].forEach(x => {
          ctx.fillRect(w * x, h * 0.46, 6, 62);
          ctx.beginPath(); ctx.arc(w * x + 3, h * 0.46, 20, Math.PI, 0); ctx.fill();
        });
      }
    },
    /* --- 4. CIUDADES --- */
    {
      id: 'ciudades_neon', title: 'Metrópolis Neón', category: 'ciudades', difficulty: 'Difícil', recommendedPieces: 100,
      palette: ['#00E5FF', '#FF5E9C', '#1E1B4B'], description: 'Rascacielos futuristas reflejados en la lluvia nocturna.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#050816'], [0.55, '#1E1B4B'], [1, '#4C1D95']]);
        ctx.fillRect(0, 0, w, h);
        drawStars(ctx, w, h, 88, 70, h * 0.45);
        ctx.fillStyle = rgrad(ctx, w * 0.5, h * 0.48, 20, w * 0.5, h * 0.48, h * 0.42, [[0, '#FF5E9C'], [0.45, 'rgba(255,94,156,0.22)'], [1, 'rgba(255,94,156,0)']]);
        ctx.fillRect(0, 0, w, h);
        const rng = mulberry32(55);
        for (let i = 0; i < 16; i++) {
          const bw = 42 + rng() * 54;
          const bh = 110 + rng() * (h * 0.58);
          const bx = i * (w / 14) - 10;
          ctx.fillStyle = i % 2 ? '#0F172A' : '#111827';
          ctx.fillRect(bx, h * 0.72 - bh, bw, bh);
          const winCol = i % 3 === 0 ? '#00E5FF' : (i % 3 === 1 ? '#FDE047' : '#FF5E9C');
          ctx.fillStyle = winCol;
          for (let ry = h * 0.72 - bh + 12; ry < h * 0.7; ry += 16) {
            for (let rx = bx + 8; rx < bx + bw - 8; rx += 12) {
              if (rng() > 0.32) ctx.fillRect(rx, ry, 6, 8);
            }
          }
        }
        // Wet street reflection
        ctx.fillStyle = grad(ctx, 0, h * 0.72, 0, h, [[0, '#312E81'], [1, '#050816']]);
        ctx.fillRect(0, h * 0.72, w, h * 0.28);
        for (let i = 0; i < 26; i++) {
          ctx.fillStyle = i % 2 ? 'rgba(0,229,255,0.45)' : 'rgba(255,94,156,0.45)';
          ctx.fillRect(rng() * w, h * 0.74 + rng() * (h * 0.24), 18 + rng() * 64, 5);
        }
      }
    },
    {
      id: 'ciudades_canal', title: 'Canales de Color', category: 'ciudades', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#F472B6', '#FACC15', '#0EA5E9'], description: 'Casas vibrantes junto a un canal tranquilo al atardecer.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h * 0.55, [[0, '#0284C7'], [1, '#FDE68A']]);
        ctx.fillRect(0, 0, w, h);
        const houseCols = ['#FB7185', '#FBBF24', '#34D399', '#A78BFA', '#38BDF8', '#FB923C', '#EC4899'];
        const hw = w / houseCols.length;
        houseCols.forEach((col, i) => {
          const hh = h * (0.34 + (i % 3) * 0.06);
          ctx.fillStyle = col;
          ctx.fillRect(i * hw, h * 0.64 - hh, hw - 4, hh);
          ctx.fillStyle = '#1E293B';
          ctx.beginPath(); ctx.moveTo(i * hw - 2, h * 0.64 - hh); ctx.lineTo(i * hw + hw * 0.5, h * 0.64 - hh - 34); ctx.lineTo((i + 1) * hw - 2, h * 0.64 - hh); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#FEF9C3';
          for (let r = 0; r < 3; r++) {
            ctx.fillRect(i * hw + 14, h * 0.64 - hh + 20 + r * 36, 18, 22);
            ctx.fillRect(i * hw + hw - 36, h * 0.64 - hh + 20 + r * 36, 18, 22);
          }
        });
        ctx.fillStyle = grad(ctx, 0, h * 0.64, 0, h, [[0, '#0EA5E9'], [1, '#0C4A6E']]);
        ctx.fillRect(0, h * 0.64, w, h * 0.36);
        // Little wooden boat
        ctx.fillStyle = '#78350F';
        ctx.beginPath(); ctx.moveTo(w * 0.36, h * 0.8); ctx.lineTo(w * 0.64, h * 0.8); ctx.lineTo(w * 0.58, h * 0.87); ctx.lineTo(w * 0.42, h * 0.87); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#FDE047'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.78, 10, 0, Math.PI * 2); ctx.fill();
      }
    },
    /* --- 5. ARQUITECTURA --- */
    {
      id: 'arquitectura_dome', title: 'Cúpula Astral', category: 'arquitectura', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#F59E0B', '#F8FAFC', '#0EA5E9'], description: 'Bóveda clásica dorada iluminada por un óculo celeste.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#0C4A6E'], [0.45, '#E0F2FE'], [1, '#78350F']]);
        ctx.fillRect(0, 0, w, h);
        // Grand dome silhouette
        ctx.fillStyle = grad(ctx, w * 0.25, h * 0.2, w * 0.75, h * 0.68, [[0, '#FEF9C3'], [0.5, '#F59E0B'], [1, '#92400E']]);
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.62, w * 0.28, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#FFFFFF'; ctx.fillRect(w * 0.2, h * 0.62, w * 0.6, h * 0.38);
        // Classical arches & columns
        for (let i = 0; i < 6; i++) {
          const cx = w * 0.24 + i * (w * 0.1);
          ctx.fillStyle = '#CBD5E1'; ctx.fillRect(cx, h * 0.66, 22, h * 0.34);
          ctx.fillStyle = '#1E293B'; ctx.beginPath(); ctx.arc(cx + 38, h * 0.82, 18, Math.PI, 0); ctx.fillRect(cx + 20, h * 0.82, 36, h * 0.18); ctx.fill();
        }
        // Spire
        ctx.fillStyle = '#FACC15'; ctx.fillRect(w * 0.5 - 6, h * 0.14, 12, h * 0.18);
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.14, 14, 0, Math.PI * 2); ctx.fill();
      }
    },
    {
      id: 'arquitectura_bridge', title: 'Puente Colgante Carmesí', category: 'arquitectura', difficulty: 'Difícil', recommendedPieces: 100,
      palette: ['#EF4444', '#FDBA74', '#1E3A8A'], description: 'Cables tensados y torres rojas sobre la niebla costera.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#1E3A8A'], [0.48, '#F97316'], [0.75, '#FDE68A'], [1, '#0F172A']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FEF9C3'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.48, 52, 0, Math.PI * 2); ctx.fill();
        // Water
        ctx.fillStyle = grad(ctx, 0, h * 0.68, 0, h, [[0, '#0284C7'], [1, '#0C4A6E']]);
        ctx.fillRect(0, h * 0.68, w, h * 0.32);
        // Towers
        const t1 = w * 0.24, t2 = w * 0.76;
        ctx.fillStyle = '#DC2626';
        [t1, t2].forEach(tx => {
          ctx.fillRect(tx - 16, h * 0.16, 12, h * 0.6);
          ctx.fillRect(tx + 4, h * 0.16, 12, h * 0.6);
          ctx.fillRect(tx - 18, h * 0.24, 36, 10);
          ctx.fillRect(tx - 18, h * 0.38, 36, 10);
        });
        // Main suspension cables
        ctx.strokeStyle = '#B91C1C'; ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, h * 0.54); ctx.quadraticCurveTo(t1 * 0.5, h * 0.44, t1, h * 0.17);
        ctx.quadraticCurveTo(w * 0.5, h * 0.64, t2, h * 0.17);
        ctx.quadraticCurveTo(t2 + (w - t2) * 0.5, h * 0.44, w, h * 0.54);
        ctx.stroke();
        // Deck
        ctx.fillStyle = '#991B1B'; ctx.fillRect(0, h * 0.56, w, 16);
      }
    },
    /* --- 6. ESPACIO --- */
    {
      id: 'espacio_nebula', title: 'Nebulosa Prisma', category: 'espacio', difficulty: 'Media', recommendedPieces: 100,
      palette: ['#6366F1', '#EC4899', '#22D3EE'], description: 'Un planeta anillado flotando frente a una nebulosa brillante.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, w, h, [[0, '#020617'], [0.45, '#312E81'], [0.75, '#701A75'], [1, '#083344']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = rgrad(ctx, w * 0.32, h * 0.35, 10, w * 0.32, h * 0.35, w * 0.4, [[0, 'rgba(34,211,238,0.55)'], [1, 'rgba(34,211,238,0)']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = rgrad(ctx, w * 0.72, h * 0.62, 10, w * 0.72, h * 0.62, w * 0.38, [[0, 'rgba(236,72,153,0.55)'], [1, 'rgba(236,72,153,0)']]);
        ctx.fillRect(0, 0, w, h);
        drawStars(ctx, w, h, 777, 150, h);
        // Back ring
        ctx.save(); ctx.translate(w * 0.5, h * 0.5); ctx.rotate(-0.26);
        ctx.strokeStyle = 'rgba(253,224,71,0.75)'; ctx.lineWidth = 22;
        ctx.beginPath(); ctx.ellipse(0, 0, 175, 42, 0, Math.PI, Math.PI * 2); ctx.stroke();
        // Planet
        ctx.fillStyle = rgrad(ctx, -36, -36, 12, 0, 0, 108, [[0, '#67E8F9'], [0.55, '#6366F1'], [1, '#0F172A']]);
        ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.fill();
        // Front ring
        ctx.strokeStyle = 'rgba(253,224,71,0.92)'; ctx.lineWidth = 22;
        ctx.beginPath(); ctx.ellipse(0, 0, 175, 42, 0, 0, Math.PI); ctx.stroke();
        ctx.restore();
        // Little moon
        ctx.fillStyle = rgrad(ctx, w * 0.18, h * 0.24, 4, w * 0.18, h * 0.24, 28, [[0, '#FFFFFF'], [1, '#94A3B8']]);
        ctx.beginPath(); ctx.arc(w * 0.18, h * 0.24, 24, 0, Math.PI * 2); ctx.fill();
      }
    },
    {
      id: 'espacio_rocket', title: 'Despegue hacia Marte', category: 'espacio', difficulty: 'Fácil', recommendedPieces: 24,
      palette: ['#F97316', '#EF4444', '#0EA5E9'], description: 'Un cohete retro despegando entre estrellas y nubes cálidas.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#090D1F'], [0.5, '#1D4ED8'], [1, '#F97316']]);
        ctx.fillRect(0, 0, w, h);
        drawStars(ctx, w, h, 202, 85, h * 0.6);
        // Flame plume
        ctx.fillStyle = rgrad(ctx, w * 0.5, h * 0.72, 10, w * 0.5, h * 0.85, 130, [[0, '#FEF9C3'], [0.4, '#F97316'], [1, 'rgba(239,68,68,0)']]);
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.78, 120, 0, Math.PI * 2); ctx.fill();
        // Smoke clouds
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        for (let i = -4; i <= 4; i++) {
          ctx.beginPath(); ctx.arc(w * 0.5 + i * 56, h * 0.92 + Math.abs(i) * 4, 48 + (i % 2) * 14, 0, Math.PI * 2); ctx.fill();
        }
        // Rocket
        ctx.save(); ctx.translate(w * 0.5, h * 0.44);
        ctx.fillStyle = '#EF4444';
        ctx.beginPath(); ctx.moveTo(-36, 46); ctx.lineTo(-72, 104); ctx.lineTo(-22, 92); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(36, 46); ctx.lineTo(72, 104); ctx.lineTo(22, 92); ctx.closePath(); ctx.fill();
        ctx.fillStyle = grad(ctx, -40, 0, 40, 0, [[0, '#FFFFFF'], [0.7, '#E2E8F0'], [1, '#94A3B8']]);
        ctx.beginPath(); ctx.ellipse(0, 12, 40, 100, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath(); ctx.moveTo(0, -108); ctx.quadraticCurveTo(32, -74, 34, -44); ctx.lineTo(-34, -44); ctx.quadraticCurveTo(-32, -74, 0, -108); ctx.fill();
        ctx.fillStyle = '#0EA5E9'; ctx.strokeStyle = '#FACC15'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(0, -8, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    },
    /* --- 7. ARTE E ILUSTRACIONES --- */
    {
      id: 'arte_bauhaus', title: 'Mosaico Geométrico Pop', category: 'arte', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#EC4899', '#FACC15', '#06B6D4'], description: 'Composición vibrante de formas abstractas y contrastes.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = '#FEF3C7'; ctx.fillRect(0, 0, w, h);
        const cols = ['#0EA5E9', '#EC4899', '#FACC15', '#1E293B', '#10B981', '#F97316', '#8B5CF6'];
        const cw = w / 4, ch = h / 3;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            const x = c * cw, y = r * ch, idx = r * 4 + c;
            ctx.fillStyle = cols[(idx * 3) % cols.length];
            ctx.fillRect(x, y, cw, ch);
            ctx.fillStyle = cols[(idx * 3 + 2) % cols.length];
            if (idx % 3 === 0) { ctx.beginPath(); ctx.arc(x + cw * 0.5, y + ch * 0.5, Math.min(cw, ch) * 0.36, 0, Math.PI * 2); ctx.fill(); }
            else if (idx % 3 === 1) { ctx.beginPath(); ctx.moveTo(x, y + ch); ctx.lineTo(x + cw, y); ctx.lineTo(x + cw, y + ch); ctx.closePath(); ctx.fill(); }
            else { ctx.beginPath(); ctx.arc(x, y + ch, Math.min(cw, ch) * 0.72, -Math.PI * 0.5, 0); ctx.lineTo(x, y + ch); ctx.closePath(); ctx.fill(); }
          }
        }
      }
    },
    {
      id: 'arte_wave', title: 'Ola de Cristal y Sol', category: 'arte', difficulty: 'Difícil', recommendedPieces: 100,
      palette: ['#1D4ED8', '#22D3EE', '#FDE047'], description: 'Inspiración oriental en olas estilizadas y sol naciente.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#FEF3C7'], [0.6, '#FDBA74'], [1, '#1E3A8A']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#EF4444'; ctx.beginPath(); ctx.arc(w * 0.68, h * 0.32, 74, 0, Math.PI * 2); ctx.fill();
        ['#1E3A8A', '#0284C7', '#06B6D4', '#E0F2FE'].forEach((c, idx) => {
          ctx.fillStyle = c;
          ctx.beginPath(); ctx.moveTo(0, h);
          for (let x = 0; x <= w + 40; x += 40) {
            ctx.lineTo(x, h * (0.48 + idx * 0.1) + Math.sin(x * 0.015 + idx * 1.1) * 42);
          }
          ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
        });
      }
    },
    /* --- 8. COMIDA --- */
    {
      id: 'comida_ramen', title: 'Tazón de Ramen Estelar', category: 'comida', difficulty: 'Fácil', recommendedPieces: 24,
      palette: ['#EF4444', '#FACC15', '#FB923C'], description: 'Ramen colorido con huevo, naruto y palillos sobre mantel.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, w, h, [[0, '#7F1D1D'], [1, '#F59E0B']]);
        ctx.fillRect(0, 0, w, h);
        // Striped mat
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        for (let i = 0; i < 12; i++) ctx.fillRect(i * (w / 6), 0, 28, h);
        // Bowl
        ctx.fillStyle = '#0F172A'; ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.58, 185, 130, 0, 0, Math.PI); ctx.fill();
        ctx.fillStyle = '#DC2626'; ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.5, 186, 86, 0, 0, Math.PI * 2); ctx.fill();
        // Broth
        ctx.fillStyle = '#F59E0B'; ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.5, 166, 72, 0, 0, Math.PI * 2); ctx.fill();
        // Noodles
        ctx.strokeStyle = '#FEF08A'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        for (let i = 0; i < 8; i++) {
          ctx.beginPath(); ctx.moveTo(w * 0.34, h * 0.44 + i * 10); ctx.quadraticCurveTo(w * 0.5, h * 0.38 + i * 11, w * 0.66, h * 0.45 + i * 9); ctx.stroke();
        }
        // Egg halves
        ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(w * 0.42, h * 0.44, 34, 24, -0.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#F97316'; ctx.beginPath(); ctx.arc(w * 0.42, h * 0.44, 14, 0, Math.PI * 2); ctx.fill();
        // Naruto swirl
        ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(w * 0.6, h * 0.47, 22, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#EC4899'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(w * 0.6, h * 0.47, 10, 0, Math.PI * 1.6); ctx.stroke();
        // Scallions
        ctx.fillStyle = '#22C55E';
        for (let i = 0; i < 10; i++) { ctx.beginPath(); ctx.arc(w * 0.44 + i * 18, h * 0.56 + (i % 2) * 14, 7, 0, Math.PI * 2); ctx.fill(); }
        // Chopsticks
        ctx.strokeStyle = '#78350F'; ctx.lineWidth = 10;
        ctx.beginPath(); ctx.moveTo(w * 0.54, h * 0.24); ctx.lineTo(w * 0.88, h * 0.14); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.55, h * 0.3); ctx.lineTo(w * 0.9, h * 0.22); ctx.stroke();
      }
    },
    {
      id: 'comida_donuts', title: 'Fiesta de Donas Glaseadas', category: 'comida', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#F472B6', '#38BDF8', '#FACC15'], description: 'Donas coloridas con chispas arcoíris sobre fondo pastel.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, w, h, [[0, '#FCE7F3'], [0.5, '#E0F2FE'], [1, '#FEF9C3']]);
        ctx.fillRect(0, 0, w, h);
        const donuts = [
          [0.24, 0.34, '#EC4899'], [0.54, 0.3, '#0EA5E9'], [0.78, 0.46, '#A855F7'],
          [0.28, 0.72, '#FACC15'], [0.6, 0.7, '#22C55E']
        ];
        const spCols = ['#FFFFFF', '#FDE047', '#00E5FF', '#FF5E9C', '#4ADE80'];
        donuts.forEach(([px, py, glaze], idx) => {
          const x = w * px, y = h * py, r = 68;
          ctx.fillStyle = '#D97706'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = glaze; ctx.beginPath(); ctx.arc(x, y, r - 6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FCE7F3'; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2 + idx;
            ctx.fillStyle = spCols[i % spCols.length];
            ctx.save(); ctx.translate(x + Math.cos(a) * 42, y + Math.sin(a) * 42); ctx.rotate(a);
            ctx.fillRect(-6, -2.5, 12, 5); ctx.restore();
          }
        });
      }
    },
    /* --- 9. DEPORTES --- */
    {
      id: 'deportes_stadium', title: 'Estadio bajo Reflectores', category: 'deportes', difficulty: 'Fácil', recommendedPieces: 24,
      palette: ['#22C55E', '#FACC15', '#0F172A'], description: 'Balón de fútbol en el centro del campo iluminado de noche.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h * 0.52, [[0, '#020617'], [1, '#1E3A8A']]);
        ctx.fillRect(0, 0, w, h);
        // Stadium light cones
        [[0.16, 0.14], [0.84, 0.14]].forEach(([lx, ly]) => {
          ctx.fillStyle = rgrad(ctx, w * lx, h * ly, 8, w * lx, h * ly, h * 0.55, [[0, 'rgba(254,249,199,0.75)'], [1, 'rgba(254,249,199,0)']]);
          ctx.fillRect(0, 0, w, h);
        });
        // Pitch stripes
        for (let i = 0; i < 10; i++) {
          ctx.fillStyle = i % 2 ? '#16A34A' : '#15803D';
          ctx.fillRect(i * (w / 10), h * 0.5, w / 10 + 1, h * 0.5);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.72, 160, 44, 0, 0, Math.PI * 2); ctx.stroke();
        // Soccer ball
        ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.58, 68, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.58, 22, 0, Math.PI * 2); ctx.fill();
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 - Math.PI * 0.5;
          ctx.beginPath(); ctx.arc(w * 0.5 + Math.cos(a) * 52, h * 0.58 + Math.sin(a) * 52, 13, 0, Math.PI * 2); ctx.fill();
        }
      }
    },
    {
      id: 'deportes_basket', title: 'Cancha Urbana al Atardecer', category: 'deportes', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#F97316', '#38BDF8', '#A855F7'], description: 'Aro de baloncesto y balón contra un cielo vibrante.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#312E81'], [0.45, '#EC4899'], [0.85, '#F97316'], [1, '#FACC15']]);
        ctx.fillRect(0, 0, w, h);
        // Backboard & hoop
        ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 5;
        ctx.fillRect(w * 0.34, h * 0.14, w * 0.32, h * 0.28); ctx.strokeRect(w * 0.34, h * 0.14, w * 0.32, h * 0.28);
        ctx.strokeStyle = '#EF4444'; ctx.lineWidth = 5; ctx.strokeRect(w * 0.44, h * 0.26, w * 0.12, h * 0.14);
        ctx.strokeStyle = '#F97316'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.44, 52, 12, 0, 0, Math.PI * 2); ctx.stroke();
        // Net
        ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2.5;
        for (let i = -4; i <= 4; i++) {
          ctx.beginPath(); ctx.moveTo(w * 0.5 + i * 11, h * 0.45); ctx.lineTo(w * 0.5 + i * 6, h * 0.6); ctx.stroke();
        }
        // Basketball flying up
        ctx.fillStyle = '#EA580C'; ctx.strokeStyle = '#1C1917'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.72, 54, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.5 - 54, h * 0.72); ctx.lineTo(w * 0.5 + 54, h * 0.72); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.5, h * 0.72 - 54); ctx.lineTo(w * 0.5, h * 0.72 + 54); ctx.stroke();
      }
    },
    /* --- 10. VIDEOJUEGOS --- */
    {
      id: 'videojuegos_arcade', title: 'Salón Retro Pixelverse', category: 'videojuegos', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#00E5FF', '#A855F7', '#FF5E9C'], description: 'Máquina arcade brillante, mando neón y cuadrícula synthwave.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#070B19'], [0.5, '#2E1065'], [1, '#083344']]);
        ctx.fillRect(0, 0, w, h);
        // Synthwave grid floor
        ctx.strokeStyle = 'rgba(0,229,255,0.45)'; ctx.lineWidth = 2;
        for (let i = 0; i <= 12; i++) {
          ctx.beginPath(); ctx.moveTo(w * 0.5 + (i - 6) * 28, h * 0.62); ctx.lineTo(w * 0.5 + (i - 6) * 140, h); ctx.stroke();
        }
        for (let y = h * 0.64; y < h; y += 26) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
        // Neon sun
        ctx.fillStyle = grad(ctx, 0, h * 0.16, 0, h * 0.54, [[0, '#FDE047'], [0.5, '#FF5E9C'], [1, '#A855F7']]);
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.42, 108, 0, Math.PI * 2); ctx.fill();
        // Controller foreground
        ctx.save(); ctx.translate(w * 0.5, h * 0.64);
        ctx.fillStyle = '#0F172A'; ctx.strokeStyle = '#00E5FF'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-140, -56, 280, 112, 46) : ctx.rect(-140, -56, 280, 112); ctx.fill(); ctx.stroke();
        // D-pad
        ctx.fillStyle = '#F8FAFC'; ctx.fillRect(-86, -12, 52, 20); ctx.fillRect(-70, -28, 20, 52);
        // Action buttons
        [['#EF4444', 78, -14], ['#FACC15', 56, 8], ['#22C55E', 100, 8], ['#3B82F6', 78, 30]].forEach(([c, bx, by]) => {
          ctx.fillStyle = c; ctx.beginPath(); ctx.arc(bx, by, 12, 0, Math.PI * 2); ctx.fill();
        });
        ctx.restore();
      }
    },
    {
      id: 'videojuegos_blocks', title: 'Torre de Bloques Lumina', category: 'videojuegos', difficulty: 'Fácil', recommendedPieces: 12,
      palette: ['#22D3EE', '#FACC15', '#4ADE80'], description: 'Bloques geométricos coloridos encajando en cascada.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, w, h, [[0, '#0F172A'], [1, '#1E1B4B']]);
        ctx.fillRect(0, 0, w, h);
        const palette = ['#22D3EE', '#FACC15', '#F472B6', '#4ADE80', '#FB923C', '#A78BFA'];
        const sz = Math.floor(Math.min(w / 10, h / 6));
        const ox = (w - sz * 10) * 0.5;
        for (let r = 0; r < 6; r++) {
          for (let c = 0; c < 10; c++) {
            if (r < 2 && (c < 3 || c > 6)) continue;
            ctx.fillStyle = palette[(r * 3 + c) % palette.length];
            ctx.fillRect(ox + c * sz + 2, r * sz + 2, sz - 4, sz - 4);
            ctx.fillStyle = 'rgba(255,255,255,0.38)';
            ctx.fillRect(ox + c * sz + 5, r * sz + 5, sz - 10, 8);
          }
        }
      }
    },
    /* --- 11. FANTASÍA --- */
    {
      id: 'fantasia_castle', title: 'Castillo sobre las Nubes', category: 'fantasia', difficulty: 'Difícil', recommendedPieces: 200,
      palette: ['#C084FC', '#FDE047', '#38BDF8'], description: 'Torres encantadas flotando entre nubes pastel y dragón.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#1E1B4B'], [0.45, '#7E22CE'], [0.85, '#F472B6'], [1, '#FDE68A']]);
        ctx.fillRect(0, 0, w, h);
        drawStars(ctx, w, h, 909, 110, h * 0.65);
        // Giant moon
        ctx.fillStyle = '#FEF9C3'; ctx.beginPath(); ctx.arc(w * 0.24, h * 0.26, 62, 0, Math.PI * 2); ctx.fill();
        // Castle towers
        const towers = [[0.36, 0.34, 48], [0.46, 0.22, 62], [0.57, 0.3, 52], [0.66, 0.42, 42]];
        towers.forEach(([px, py, tw]) => {
          ctx.fillStyle = '#E2E8F0'; ctx.fillRect(w * px - tw * 0.5, h * py, tw, h * (0.72 - py));
          ctx.fillStyle = '#6D28D9';
          ctx.beginPath(); ctx.moveTo(w * px - tw * 0.65, h * py); ctx.lineTo(w * px, h * py - 58); ctx.lineTo(w * px + tw * 0.65, h * py); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#FACC15'; ctx.fillRect(w * px - 6, h * py + 24, 12, 18);
        });
        // Cloud base
        ctx.fillStyle = '#FFFFFF';
        for (let i = 0; i < 9; i++) {
          ctx.beginPath(); ctx.arc(w * 0.22 + i * 52, h * 0.76 + (i % 2) * 16, 48 + (i % 3) * 12, 0, Math.PI * 2); ctx.fill();
        }
      }
    },
    {
      id: 'fantasia_portal', title: 'Bosque de Setas Mágicas', category: 'fantasia', difficulty: 'Media', recommendedPieces: 48,
      palette: ['#A855F7', '#22D3EE', '#4ADE80'], description: 'Setas bioluminiscentes alrededor de un portal estelar.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h, [[0, '#060B1E'], [0.6, '#1E1B4B'], [1, '#064E3B']]);
        ctx.fillRect(0, 0, w, h);
        // Magic portal center
        ctx.fillStyle = rgrad(ctx, w * 0.5, h * 0.45, 14, w * 0.5, h * 0.45, 125, [[0, '#FFFFFF'], [0.35, '#22D3EE'], [0.7, '#A855F7'], [1, 'rgba(168,85,247,0)']]);
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.45, 125, 0, Math.PI * 2); ctx.fill();
        // Glowing mushrooms
        [[0.2, 0.72, 62, '#EC4899'], [0.34, 0.78, 44, '#00E5FF'], [0.72, 0.76, 56, '#A855F7'], [0.85, 0.72, 42, '#FACC15']].forEach(([px, py, rad, col]) => {
          ctx.fillStyle = '#E2E8F0'; ctx.fillRect(w * px - rad * 0.2, h * py - 10, rad * 0.4, h * 0.3);
          ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(w * px, h * py - 10, rad, rad * 0.55, 0, Math.PI, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath(); ctx.arc(w * px - rad * 0.3, h * py - 24, 6, 0, Math.PI * 2); ctx.arc(w * px + rad * 0.25, h * py - 30, 5, 0, Math.PI * 2); ctx.fill();
        });
      }
    },
    /* --- 12. LUGARES DEL MUNDO --- */
    {
      id: 'lugares_pyramids', title: 'Pirámides al Ocaso', category: 'lugares', difficulty: 'Fácil', recommendedPieces: 24,
      palette: ['#FACC15', '#F97316', '#3B82F6'], description: 'Las tres pirámides clásicas bañadas por luz dorada.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h * 0.7, [[0, '#1D4ED8'], [0.55, '#F59E0B'], [1, '#FDE68A']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FEF9C3'; ctx.beginPath(); ctx.arc(w * 0.72, h * 0.3, 56, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#D97706'; ctx.fillRect(0, h * 0.68, w, h * 0.32);
        [[0.26, 0.7, 130, 140], [0.52, 0.72, 175, 195], [0.76, 0.74, 110, 115]].forEach(([px, py, hw, hh]) => {
          ctx.fillStyle = '#FBBF24'; ctx.beginPath(); ctx.moveTo(w * px, h * py - hh); ctx.lineTo(w * px - hw, h * py); ctx.lineTo(w * px, h * py); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#B45309'; ctx.beginPath(); ctx.moveTo(w * px, h * py - hh); ctx.lineTo(w * px + hw, h * py); ctx.lineTo(w * px, h * py); ctx.closePath(); ctx.fill();
        });
      }
    },
    {
      id: 'lugares_fuji', title: 'Monte Fuji y Lago Espejo', category: 'lugares', difficulty: 'Media', recommendedPieces: 100,
      palette: ['#38BDF8', '#F472B6', '#F8FAFC'], description: 'Cumbre nevada reflejada sobre un lago sereno al alba.',
      renderToCanvas(ctx, w, h) {
        ctx.fillStyle = grad(ctx, 0, 0, 0, h * 0.62, [[0, '#0284C7'], [0.65, '#BAE6FD'], [1, '#FBCFE8']]);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FEF08A'; ctx.beginPath(); ctx.arc(w * 0.22, h * 0.24, 42, 0, Math.PI * 2); ctx.fill();
        // Fuji mountain
        ctx.fillStyle = '#334155';
        ctx.beginPath(); ctx.moveTo(w * 0.14, h * 0.64); ctx.lineTo(w * 0.44, h * 0.24); ctx.lineTo(w * 0.56, h * 0.24); ctx.lineTo(w * 0.86, h * 0.64); ctx.closePath(); ctx.fill();
        // Snow cap
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath(); ctx.moveTo(w * 0.36, h * 0.36); ctx.lineTo(w * 0.44, h * 0.24); ctx.lineTo(w * 0.56, h * 0.24); ctx.lineTo(w * 0.64, h * 0.36); ctx.lineTo(w * 0.55, h * 0.34); ctx.lineTo(w * 0.5, h * 0.4); ctx.lineTo(w * 0.44, h * 0.34); ctx.closePath(); ctx.fill();
        // Lake reflection
        ctx.fillStyle = grad(ctx, 0, h * 0.64, 0, h, [[0, '#7DD3FC'], [1, '#0369A1']]);
        ctx.fillRect(0, h * 0.64, w, h * 0.36);
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath(); ctx.moveTo(w * 0.36, h * 0.82); ctx.lineTo(w * 0.5, h * 0.96); ctx.lineTo(w * 0.64, h * 0.82); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  ];

  const thumbCache = new Map();

  function byId(id) {
    return ITEMS.find(it => it.id === id) || ITEMS[0];
  }

  function filter(opts) {
    const o = opts || {};
    const cat = o.category && o.category !== 'all' ? String(o.category) : null;
    const q = String(o.query || '').trim().toLowerCase();
    return ITEMS.filter(it => {
      if (cat && it.category !== cat) return false;
      if (!q) return true;
      return it.title.toLowerCase().includes(q)
        || it.description.toLowerCase().includes(q)
        || it.category.toLowerCase().includes(q);
    });
  }

  function renderPuzzleImage(item, canvas, w, h) {
    if (!item || !canvas || typeof canvas.getContext !== 'function') return null;
    const cw = Math.max(64, w || canvas.width || 960);
    const ch = Math.max(48, h || canvas.height || 640);
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    item.renderToCanvas(ctx, cw, ch);
    ctx.restore();
    return canvas;
  }

  function thumbnailDataUrl(item) {
    if (!item) return '';
    if (thumbCache.has(item.id)) return thumbCache.get(item.id);
    if (typeof document === 'undefined' || !document.createElement) return '';
    try {
      const cv = document.createElement('canvas');
      renderPuzzleImage(item, cv, 320, 213);
      const url = cv.toDataURL('image/webp', 0.82);
      thumbCache.set(item.id, url);
      return url;
    } catch (_) {
      return '';
    }
  }

  return {
    CATEGORIES,
    ITEMS,
    byId,
    filter,
    renderPuzzleImage,
    thumbnailDataUrl
  };
});

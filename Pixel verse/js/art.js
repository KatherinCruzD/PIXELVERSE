/* PIXELVERSE — pixel art helpers (SVG + canvas) */
(function () {
  'use strict';
  const D = window.PV_DATA;

  function runs(row) {
    const out = [];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === '.') { x++; continue; }
      let n = 1;
      while (x + n < row.length && row[x + n] === ch) n++;
      out.push([x, ch, n]);
      x += n;
    }
    return out;
  }

  function icon(name, size, cls) {
    const map = D.ICONS[name];
    if (!map) return '';
    size = size || 18;
    let rects = '';
    map.forEach((row, y) => {
      runs(row).forEach(([x, , n]) => {
        rects += `<rect x="${x}" y="${y}" width="${n}" height="1"/>`;
      });
    });
    return `<svg class="icon ${cls || ''}" width="${size}" height="${size}" viewBox="0 0 8 8" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  }

  function spriteSVG(key, opts) {
    opts = opts || {};
    const s = D.SPRITES[key];
    if (!s) return '';
    const pal = {};
    Object.keys(s.palette).forEach(k => { pal[k] = opts.color || s.palette[k]; });
    let rects = '';
    s.map.forEach((row, y) => {
      runs(row).forEach(([x, ch, n]) => {
        if (!pal[ch]) return;
        rects += `<rect x="${x}" y="${y}" width="${n}" height="1" fill="${pal[ch]}"/>`;
      });
    });
    return `<svg class="pixel-sprite ${opts.class || ''}" viewBox="0 0 16 16" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  }

  function drawSprite(ctx, key, x, y, scale, alpha) {
    const s = D.SPRITES[key];
    if (!s) return;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    s.map.forEach((row, ry) => {
      runs(row).forEach(([rx, ch, n]) => {
        const col = s.palette[ch];
        if (!col) return;
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(x + rx * scale), Math.round(y + ry * scale), Math.ceil(n * scale), Math.ceil(scale));
      });
    });
    ctx.restore();
  }

  window.PV_ART = { icon, spriteSVG, drawSprite };
})();

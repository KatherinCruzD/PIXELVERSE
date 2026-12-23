/* PIXELVERSE — pixel art helpers (SVG + canvas) with caches */
(function () {
  'use strict';
  const D = window.PV_DATA;

  /* Opt-1 / Opt-2: measure cache effectiveness (runs() only executes on cache misses). */
  const stats = { runs: 0, svgBuilds: 0, spriteCanvasBuilds: 0 };

  function runs(row) {
    stats.runs++;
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

  /* Opt-2: cache the generated SVG markup string (icons and sprites repeat a lot). */
  const iconCache = new Map();
  const spriteSvgCache = new Map();

  function icon(name, size, cls) {
    size = size || 18;
    cls = cls || '';
    const key = name + '|' + size + '|' + cls;
    const cached = iconCache.get(key);
    if (cached != null) return cached;
    const map = D.ICONS[name];
    if (!map) return '';
    let rects = '';
    map.forEach((row, y) => {
      runs(row).forEach(([x, , n]) => {
        rects += `<rect x="${x}" y="${y}" width="${n}" height="1"/>`;
      });
    });
    stats.svgBuilds++;
    const svg = `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 8 8" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
    iconCache.set(key, svg);
    return svg;
  }

  function spriteSVG(key, opts) {
    opts = opts || {};
    const cacheKey = key + '|' + (opts.color || '') + '|' + (opts.class || '');
    const cached = spriteSvgCache.get(cacheKey);
    if (cached != null) return cached;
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
    stats.svgBuilds++;
    const svg = `<svg class="pixel-sprite ${opts.class || ''}" viewBox="0 0 16 16" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
    spriteSvgCache.set(cacheKey, svg);
    return svg;
  }

  /* Opt-1: each sprite is rasterized once into a 16×16 offscreen canvas and blitted
     with drawImage() (nearest-neighbour), avoiding runs() + dozens of fillRect per frame. */
  const spriteCanvasCache = new Map();

  function spriteCanvas(key) {
    let cv = spriteCanvasCache.get(key);
    if (cv !== undefined) return cv;
    const s = D.SPRITES[key];
    if (!s) { spriteCanvasCache.set(key, null); return null; }
    cv = document.createElement('canvas');
    cv.width = 16; cv.height = 16;
    const g = cv.getContext('2d');
    s.map.forEach((row, ry) => {
      runs(row).forEach(([rx, ch, n]) => {
        const col = s.palette[ch];
        if (!col) return;
        g.fillStyle = col;
        g.fillRect(rx, ry, n, 1);
      });
    });
    stats.spriteCanvasBuilds++;
    spriteCanvasCache.set(key, cv);
    return cv;
  }

  function drawSprite(ctx, key, x, y, scale, alpha) {
    const cv = spriteCanvas(key);
    if (!cv) return;
    const size = Math.ceil(16 * scale);
    const prevAlpha = ctx.globalAlpha;
    ctx.imageSmoothingEnabled = false;
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.drawImage(cv, Math.round(x), Math.round(y), size, size);
    if (alpha != null) ctx.globalAlpha = prevAlpha;
  }

  window.PV_ART = { icon, spriteSVG, drawSprite, stats, _caches: { iconCache, spriteSvgCache, spriteCanvasCache } };
})();

/* =========================================================
   PIXELVERSE — Pixel UI kit ("Voxel Cosmos")
   Pure presentation helpers: return HTML strings only.
   No state, no network, no sockets, no routing.
   Components: PixelBackground, Navbar (styled via CSS), PixelCard,
   PixelButton, PixelBadge, PixelModal (styles PV.modal), HeroStage.
   ========================================================= */
(function () {
  'use strict';
  const PV = window.PV = window.PV || {};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- PixelBackground: stars + constellations + floating voxels ---------- */
  function pixelBackground() {
    const cubes = [
      ['6%', '72%', 0], ['93%', '66%', 1], ['14%', '20%', 2], ['82%', '12%', 1], ['48%', '88%', 0]
    ].map(c => `<i class="px-cube px-cube-${c[2]}" style="left:${c[0]};top:${c[1]};animation-delay:${-c[2] * 2.1}s"></i>`).join('');
    return `
      <div class="px-stars px-stars-a"></div>
      <div class="px-stars px-stars-b"></div>
      <div class="px-stars px-stars-c"></div>
      <svg class="px-constellation px-const-1" viewBox="0 0 120 90" aria-hidden="true"><path d="M8 70 L34 48 L58 56 L88 22 L108 30"/><g><rect x="6" y="68" width="4" height="4"/><rect x="32" y="46" width="4" height="4"/><rect x="56" y="54" width="4" height="4"/><rect x="86" y="20" width="4" height="4"/><rect x="106" y="28" width="4" height="4"/></g></svg>
      <svg class="px-constellation px-const-2" viewBox="0 0 120 90" aria-hidden="true"><path d="M10 20 L40 34 L52 66 L92 74 L72 40 L40 34"/><g><rect x="8" y="18" width="4" height="4"/><rect x="38" y="32" width="4" height="4"/><rect x="50" y="64" width="4" height="4"/><rect x="90" y="72" width="4" height="4"/><rect x="70" y="38" width="4" height="4"/></g></svg>
      ${cubes}`;
  }
  PV.mountPixelBackground = function () {
    const host = document.getElementById('pixel-bg');
    if (host && !host.firstChild) host.innerHTML = pixelBackground();
  };

  /* ---------- PixelButton / PixelBadge / PixelCard ---------- */
  function pixelButton(o) {
    o = o || {};
    const tag = o.href ? 'a' : 'button';
    const attrs = [
      o.href ? `href="${esc(o.href)}"` : 'type="button"',
      `class="btn ${o.variant === 'ghost' ? 'btn-ghost' : o.variant === 'coral' ? 'btn-coral' : 'btn-primary'} pixel-btn${o.cls ? ' ' + esc(o.cls) : ''}"`,
      o.attrs || ''
    ].join(' ');
    return `<${tag} ${attrs}>${o.html || esc(o.label)}</${tag}>`;
  }
  function pixelBadge(label, tone) {
    return `<span class="pixel-badge pb-${esc(tone || 'aqua')}">${esc(label)}</span>`;
  }
  function pixelCard(html, o) {
    o = o || {};
    return `<div class="pixel-card${o.cls ? ' ' + esc(o.cls) : ''}"${o.attrs ? ' ' + o.attrs : ''}>${html}</div>`;
  }

  /* ---------- Pixel art (16x16 grids -> crisp SVG rects) ---------- */
  function art(rows, pal, px) {
    px = px || 8;
    let out = '';
    rows.forEach((row, y) => {
      const r = (row + row.slice(-1).repeat(16)).slice(0, 16);
      let x = 0;
      while (x < 16) {
        const ch = r[x]; let n = 1;
        while (x + n < 16 && r[x + n] === ch) n++;
        if (pal[ch]) out += `<rect x="${x * px}" y="${y * px}" width="${n * px}" height="${px}" fill="${pal[ch]}"/>`;
        x += n;
      }
    });
    return `<svg viewBox="0 0 ${16 * px} ${16 * px}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${out}</svg>`;
  }
  const ART = {
    moon: art([
      'aaaaaaaaaaaaaaaa', 'aaaaaaaaaawaaaaa', 'aaaaaayyyyaaaaaa', 'aaaaayyyYyaaawaa',
      'aaaayyyYaaaaaaaa', 'aaaayyYaaaaaaaaa', 'aaayyyYaaaaaaaaa', 'aaayyyYaaaaawaaa',
      'aaayyyYaaaaaaaaa', 'aaayyyyYaaaaaaaa', 'aaaayyyyYaaaaaaa', 'aaaayyyyyYYYaaaa',
      'aaaaayyyyyyYaaaa', 'aaaaaaYYYYYaaaaa', 'ppppppppppppoppp', 'qqqqqqqqqqqqqqqq'
    ], { a: '#25205a', y: '#f6e7a6', Y: '#d4bc72', w: '#ffffff', p: '#4a3a96', o: '#6b58c4', q: '#33297a' }),
    banana: art([
      'aaaaaaaaaaaaaaaa', 'aarraaaaaaaaaagg', 'aaraaaaaaaaaaaag', 'aaaaaaaaabbaaaaa',
      'aaaaaaaabyybaaaa', 'aaaaaaaabyyYbaaa', 'aaaaaaabyyyYbaaa', 'aaaaaabyyyyYbaaa',
      'aaaaabyyyyyYbaaa', 'aaabbyyyyyYbaaaa', 'aabyyyyyyYYbaaaa', 'aabyyyyYYbbaaaaa',
      'aaabYYYbbaaaaaaa', 'aaaabbbaaaaaagaa', 'aaaaaaaaaaaagggg', 'aaaaaaaaaaaaagaa'
    ], { a: '#2b2150', b: '#7a5418', y: '#ffd93b', Y: '#e5a91c', r: '#ff6b8f', g: '#3fd16a' }),
    boat: art([
      'cccccccccccccccc', 'cwwwccccccccwwcc', 'wwwwwcccccwwwwwc', 'ccccccmrcccccccc',
      'cccccmrrrccccccc', 'ccccmrrrrrcccccc', 'cccmrrrrrrrccccc', 'cccmrrrrrrrrcccc',
      'ccccmccccccccccc', 'cooooooooooooocc', 'coOooooooooOoocc', 'sSOOOOOOOOOOSsss',
      'ssSsssSsssSsssSs', 'SsssSsssSsssSsss', 'sSsSsSsSsSsSsSsS', 'SSSSSSSSSSSSSSSS'
    ], { c: '#a9dcff', w: '#ffffff', m: '#6b4423', r: '#e8504a', o: '#f6a02d', O: '#b8691a', s: '#3a8fd6', S: '#2a6bb0' })
  };
  const frame = (svg, n) => `<div class="ps-frame ps-frame-${n}"><span class="ps-clip"></span><div class="ps-art">${svg}</div><span class="ps-line"></span><span class="ps-line ps-line-s"></span></div>`;

  /* ---------- Hero stage: isometric platforms + energy lines ---------- */
  const PLATFORM = `
    <svg class="ps-platform" viewBox="0 0 640 400" aria-hidden="true" focusable="false" shape-rendering="crispEdges">
      <g class="ps-energy">
        <path d="M24 250 H96 V262 H168"/><path d="M616 232 H548 V244 H492"/>
        <path d="M232 330 H280 V346 H340 V330 H400"/><path d="M200 214 H252 V226"/><path d="M440 214 H388 V226"/>
      </g>
      <g class="ps-base">
        <path d="M320 150 L584 270 L584 304 L440 374 L320 332 L200 374 L56 304 L56 270 Z" fill="#111a30"/>
        <path d="M320 150 L584 270 L320 392 L56 270 Z" fill="#1a2440"/>
        <path d="M56 270 L56 304 L200 374 L320 392 L320 356 L200 338 Z" fill="#0d1426"/>
        <path d="M584 270 L584 304 L440 374 L320 392 L320 356 L440 338 Z" fill="#0b1120"/>
        <path d="M56 270 L320 392 L584 270" class="ps-edge" fill="none"/>
        <path d="M56 270 L56 304 L200 374 L320 392 L440 374 L584 304 L584 270" class="ps-edge ps-edge-soft" fill="none"/>
      </g>
      <g class="ps-pad"><path d="M182 228 L252 260 L182 292 L112 260 Z" fill="#202c4d" class="ps-pad-l"/><path d="M182 292 L252 260 L252 274 L182 306 L112 274 L112 260 Z" fill="#0d1426"/>
        <path d="M458 228 L528 260 L458 292 L388 260 Z" fill="#202c4d"/><path d="M458 292 L528 260 L528 274 L458 306 L388 274 L388 260 Z" fill="#0d1426"/>
        <path d="M320 200 L396 236 L320 272 L244 236 Z" fill="#202c4d"/><path d="M320 272 L396 236 L396 252 L320 288 L244 252 L244 236 Z" fill="#0d1426"/>
        <path d="M112 274 L182 306 L252 274 M388 274 L458 306 L528 274 M244 252 L320 288 L396 252" class="ps-edge" fill="none"/>
      </g>
      <g class="ps-circuit"><path d="M180 300 L250 332 H300 V318 L320 328"/><path d="M460 300 L390 332 H340 V318 L320 328"/><path d="M320 288 V312"/></g>
    </svg>`;

  PV.ui = { pixelBackground, pixelButton, pixelBadge, pixelCard, esc };

  /* heroStage(hero, coverHtml): decorative only (aria-hidden). */
  PV.ui.heroStage = function (hero, coverHtml) {
    if (hero && hero.id === 'telephone') {
      return `<div class="hero-stage" aria-hidden="true">${PLATFORM}${frame(ART.moon, 1)}${frame(ART.banana, 2)}${frame(ART.boat, 3)}</div>`;
    }
    return `<div class="hero-stage hero-stage-single" aria-hidden="true">${PLATFORM}<div class="ps-frame ps-frame-2 ps-frame-cover"><span class="ps-clip"></span><div class="ps-art">${coverHtml || ''}</div><span class="ps-line"></span><span class="ps-line ps-line-s"></span></div></div>`;
  };
})();

PV.mountPixelBackground();

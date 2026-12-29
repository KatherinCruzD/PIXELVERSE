/* PIXELVERSE — art helpers: modern UI icons, expressive layered avatars,
   vector badges, brand mark + preserved cached pixel sprites for Canvas games */
(function () {
  'use strict';
  const D = window.PV_DATA;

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

  /* Modern crisp 24×24 vector icon paths (Lucide-inspired clean strokes) */
  const MODERN_ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5"/><path d="M9.5 21v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    gamepad: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="15.5" cy="11.5" r=".9" fill="currentColor" stroke="none"/><circle cx="18" cy="13.5" r=".9" fill="currentColor" stroke="none"/>',
    trophy: '<path d="M6 4h12v5a6 6 0 0 1-12 0V4Z"/><path d="M6 6H3.5a2 2 0 0 0 0 4H6M18 6h2.5a2 2 0 0 1 0 4H18"/><path d="M12 15v4M8 20h8"/>',
    medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="M9 9.5 6.5 3h11L15 9.5"/><path d="M12 12.2v4.6M9.7 14.5h4.6" stroke-width="1.6"/>',
    heart: '<path d="M12 20s-7.5-4.7-9-9.2C1.7 6.8 4.4 4 7.7 4c1.9 0 3.4 1 4.3 2.4C12.9 5 14.4 4 16.3 4c3.3 0 6 2.8 4.7 6.8C19.5 15.3 12 20 12 20Z"/>',
    user: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    users: '<circle cx="9" cy="8.5" r="3.4"/><path d="M3 19.5a6 6 0 0 1 12 0"/><circle cx="17.2" cy="9.2" r="2.6"/><path d="M16.5 13.8a5 5 0 0 1 4.5 5"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
    play: '<polygon points="7 4.5 20 12 7 19.5 7 4.5" fill="currentColor" stroke-linejoin="round"/>',
    star: '<path d="m12 3 2.65 5.4L20.6 9.3l-4.3 4.2 1 5.95L12 16.65 6.7 19.45l1-5.95-4.3-4.2 5.95-.9L12 3Z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3.2 1.8"/>',
    fire: '<path d="M12 2.8c.5 3.6 3.5 5 5.3 7.8A6.5 6.5 0 1 1 6 14.5c0-2.8 1.5-4.6 3-6.1-.1 1.9 1 3 1.9 3.4-.5-3 0-6.2 1.1-9Z"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    bolt: '<polygon points="13 2.5 4.5 13 11.5 13 10.5 21.5 19.5 10.5 12.5 10.5 13 2.5"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/>',
    restart: '<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5"/><path d="M4 3.5v5h5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    sound: '<path d="M4 9.5h3.5l5-4v13l-5-4H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"/><path d="M16 8.8a5 5 0 0 1 0 6.4M18.8 6.2a9 9 0 0 1 0 11.6"/>',
    mute: '<path d="M4 9.5h3.5l5-4v13l-5-4H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"/><path d="m16.5 9.5 5 5M21.5 9.5l-5 5"/>',
    music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4c-.9-.9-.2-2.6 1.1-2.6H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3Z"/><circle cx="8" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="11.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="16" cy="9" r="1.2" fill="currentColor" stroke="none"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    brain: '<path d="M9.5 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 1 5.5A3 3 0 0 0 9.5 20V4.5Z"/><path d="M14.5 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-1 5.5 3 3 0 0 1-4 2V4.5Z"/>',
    circuit: '<rect x="7" y="7" width="10" height="10" rx="2"/><rect x="10" y="10" width="4" height="4" rx="1"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    flag: '<path d="M5 21V4"/><path d="M5 5h11l-2.2 4L16 13H5"/>',
    runner: '<circle cx="14.5" cy="5.5" r="2"/><path d="m7 12.5 3.2-2.5 3 1.5 2.8 3.5H19"/><path d="m11 11.5-2.5 5L5 20M12.5 14l2 6"/>',
    blocks: '<rect x="3.5" y="12" width="5.5" height="5.5" rx="1.2"/><rect x="9.5" y="12" width="5.5" height="5.5" rx="1.2"/><rect x="15.5" y="12" width="5" height="5.5" rx="1.2"/><rect x="9.5" y="6" width="5.5" height="5.5" rx="1.2"/>',
    skull: '<circle cx="12" cy="11" r="7"/><circle cx="9.2" cy="11" r="1.3" fill="currentColor" stroke="none"/><circle cx="14.8" cy="11" r="1.3" fill="currentColor" stroke="none"/><path d="M9.5 18v2.5M14.5 18v2.5M12 18v2.5"/>',
    shield: '<path d="M12 3 5 6v5.5c0 4.8 3.1 8.4 7 9.8 3.9-1.4 7-5 7-9.8V6l-7-3Z"/>',
    spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="M19 16v4M17 18h4"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H16"/>',
    door: '<path d="M10 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-8"/><path d="M14 12H4m0 0 3.5-3.5M4 12l3.5 3.5"/>',
    crown: '<path d="m3 18 1.5-10 4.5 4.2L12 6l3 6.2L19.5 8 21 18H3Z"/>',
    wifi: '<path d="M2.5 9.5a14 14 0 0 1 19 0M6 13a9 9 0 0 1 12 0M9.5 16.5a4.5 4.5 0 0 1 5 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor" stroke="none"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 9.5h17"/>',
    bag: '<path d="M5.5 8h13l1 12a1.5 1.5 0 0 1-1.5 1.6h-12A1.5 1.5 0 0 1 4.5 20l1-12Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    brush: '<path d="m14.5 4.5 5 5-9.8 9.8-5.2 1.2 1.2-5.2 8.8-10.8Z"/><path d="M12.5 6.5l5 5"/>'
  };

  const iconCache = new Map();
  const spriteSvgCache = new Map();
  const avatarCache = new Map();
  const medalCache = new Map();

  function icon(name, size, cls) {
    size = size || 18;
    cls = cls || '';
    const key = name + '|' + size + '|' + cls;
    const cached = iconCache.get(key);
    if (cached != null) return cached;
    const body = MODERN_ICONS[name];
    if (body) {
      stats.svgBuilds++;
      const svg = `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
      iconCache.set(key, svg);
      return svg;
    }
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

  /* Unique Pixelverse brand mascot gem (decoupled from alienArt) */
  function brandMarkSVG() {
    return `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="pvBmG" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#2AD4E8"/>
          <stop offset="0.52" stop-color="#9E7BFF"/>
          <stop offset="1" stop-color="#FF6B5B"/>
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#13182B" stroke="rgba(210,220,255,0.22)" stroke-width="1.5"/>
      <path d="M20 7.5 31 15.2 26.8 29H13.2L9 15.2 20 7.5Z" fill="url(#pvBmG)"/>
      <path d="M20 7.5 31 15.2 20 17.5 9 15.2Z" fill="rgba(255,255,255,0.28)"/>
      <circle cx="16.2" cy="19.5" r="2.1" fill="#0B0E1A"/>
      <circle cx="23.8" cy="19.5" r="2.1" fill="#0B0E1A"/>
      <circle cx="15.6" cy="18.9" r="0.7" fill="#FFFFFF"/>
      <circle cx="23.2" cy="18.9" r="0.7" fill="#FFFFFF"/>
      <path d="M16.8 24.3c1.8 1.5 4.6 1.5 6.4 0" stroke="#0B0E1A" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }

  /* Expressive layered character avatar SVG builder */
  const AVATAR_PALETTES = {
    astral: ['#2AD4E8', '#9E7BFF'],
    coral: ['#FF6B5B', '#FFC857'],
    mint: ['#5CE6A0', '#2AD4E8'],
    berry: ['#FF6B9D', '#9E7BFF'],
    amber: ['#FFC857', '#FF7F3E'],
    slate: ['#8D99C9', '#2AD4E8']
  };

  function shadeHex(hex, percent) {
    if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
    const num = parseInt(hex.slice(1), 16);
    const amt = Math.round(2.55 * percent);
    const r = Math.max(0, Math.min(255, (num >> 16) + amt));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (num & 255) + amt));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function shortHash(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return 'pv' + h.toString(36);
  }

  function avatarEyes(expr, eyeColor) {
    const isLight = /^#[def]/i.test(eyeColor || '');
    const iris = isLight ? '#67E8F9' : '#334155';
    if (expr === 'cool') {
      return `<rect x="32.5" y="44.5" width="13" height="5.5" rx="2.75" fill="${eyeColor}"/>
              <rect x="54.5" y="44.5" width="13" height="5.5" rx="2.75" fill="${eyeColor}"/>
              <path d="M35 46 L42 46 M57 46 L64 46" stroke="rgba(255,255,255,0.65)" stroke-width="1.2" stroke-linecap="round"/>
              <path d="M42 58 Q52 62.5 60 56" stroke="${eyeColor}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`;
    }
    if (expr === 'focus') {
      return `<path d="M32.5 43.5 L45.5 48 L33 50.5 Z" fill="${eyeColor}"/>
              <path d="M67.5 43.5 L54.5 48 L67 50.5 Z" fill="${eyeColor}"/>
              <circle cx="37.5" cy="47.2" r="1.2" fill="#FFFFFF" opacity="0.85"/>
              <circle cx="62.5" cy="47.2" r="1.2" fill="#FFFFFF" opacity="0.85"/>
              <path d="M44 59 H56" stroke="${eyeColor}" stroke-width="3" stroke-linecap="round"/>`;
    }
    if (expr === 'wow') {
      return `<ellipse cx="39" cy="46.5" rx="5.2" ry="5.6" fill="${eyeColor}"/>
              <ellipse cx="61" cy="46.5" rx="5.2" ry="5.6" fill="${eyeColor}"/>
              <ellipse cx="39" cy="47.8" rx="3" ry="2.6" fill="${iris}" opacity="0.45"/>
              <ellipse cx="61" cy="47.8" rx="3" ry="2.6" fill="${iris}" opacity="0.45"/>
              <circle cx="37.2" cy="44" r="1.9" fill="#FFFFFF"/>
              <circle cx="59.2" cy="44" r="1.9" fill="#FFFFFF"/>
              <circle cx="40.8" cy="48.8" r="0.9" fill="#FFFFFF" opacity="0.75"/>
              <circle cx="62.8" cy="48.8" r="0.9" fill="#FFFFFF" opacity="0.75"/>
              <ellipse cx="50" cy="59" rx="3.8" ry="4.2" fill="${eyeColor}"/>`;
    }
    // happy
    return `<ellipse cx="39" cy="46.8" rx="4.7" ry="5.1" fill="${eyeColor}"/>
            <ellipse cx="61" cy="46.8" rx="4.7" ry="5.1" fill="${eyeColor}"/>
            <ellipse cx="39" cy="48.3" rx="2.6" ry="1.9" fill="${iris}" opacity="0.42"/>
            <ellipse cx="61" cy="48.3" rx="2.6" ry="1.9" fill="${iris}" opacity="0.42"/>
            <circle cx="37.3" cy="44.7" r="1.8" fill="#FFFFFF"/>
            <circle cx="59.3" cy="44.7" r="1.8" fill="#FFFFFF"/>
            <circle cx="40.6" cy="48.9" r="0.85" fill="#FFFFFF" opacity="0.7"/>
            <circle cx="62.6" cy="48.9" r="0.85" fill="#FFFFFF" opacity="0.7"/>
            <path d="M42.8 56.4 Q50 63.2 57.2 56.4" stroke="${eyeColor}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`;
  }

  function avatarAccessory(acc, uid) {
    const sh = uid ? ` filter="url(#${uid}_sh)"` : '';
    const gGold = uid ? `url(#${uid}_gold)` : '#FFC857';
    if (acc === 'headphones') {
      return `<g${sh}>
        <path d="M22.5 47 C22.5 20.5 77.5 20.5 77.5 47" stroke="#E2E8F0" stroke-width="6.5" fill="none" stroke-linecap="round"/>
        <path d="M24 44 C24 23 76 23 76 44" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.75"/>
        <rect x="16" y="41" width="13" height="23" rx="6.5" fill="#FF4D5A" stroke="#F4F6FF" stroke-width="2.2"/>
        <rect x="71" y="41" width="13" height="23" rx="6.5" fill="#FF4D5A" stroke="#F4F6FF" stroke-width="2.2"/>
        <rect x="19" y="45" width="3.2" height="14" rx="1.6" fill="#FFB3B8" opacity="0.75"/>
        <rect x="74" y="45" width="3.2" height="14" rx="1.6" fill="#FFB3B8" opacity="0.75"/>
        <circle cx="22.5" cy="59" r="1.8" fill="#67E8F9"/>
        <circle cx="77.5" cy="59" r="1.8" fill="#67E8F9"/>
      </g>`;
    }
    if (acc === 'visor') {
      return `<g${sh}>
        <rect x="26" y="39" width="48" height="18" rx="9" fill="rgba(14,165,233,0.44)" stroke="#BAE6FD" stroke-width="2.5"/>
        <path d="M31 44 Q50 40 69 44" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.72"/>
        <path d="M33 48 L43 43 M58 53 L66 49" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity="0.5"/>
      </g>`;
    }
    if (acc === 'beret') {
      return `<g${sh}>
        <ellipse cx="48" cy="27.5" rx="28.5" ry="11.5" transform="rotate(-10 48 27.5)" fill="#EC4899" stroke="#FCE7F3" stroke-width="2.2"/>
        <path d="M26 28 Q48 16 71 22" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="3" stroke-linecap="round"/>
        <circle cx="43" cy="14.5" r="4.2" fill="${gGold}" stroke="#FFFBEB" stroke-width="1.2"/>
      </g>`;
    }
    if (acc === 'halo') {
      return `<g${sh}>
        <ellipse cx="50" cy="14.5" rx="23" ry="6" fill="none" stroke="${gGold}" stroke-width="4.2" opacity="0.98"/>
        <ellipse cx="50" cy="13.8" rx="20" ry="4.5" fill="none" stroke="#FFFBEB" stroke-width="1.4" opacity="0.85"/>
      </g>`;
    }
    if (acc === 'crown') {
      return `<g${sh}>
        <path d="M30 28.5 L32.5 12 L42.5 21 L50 7.5 L57.5 21 L67.5 12 L70 28.5 Z" fill="${gGold}" stroke="#FFF7C2" stroke-width="2" stroke-linejoin="round"/>
        <rect x="31" y="24" width="38" height="4.5" rx="2" fill="rgba(161,98,7,0.42)"/>
        <circle cx="50" cy="17.5" r="2.6" fill="#00E5FF" stroke="#FFFFFF" stroke-width="0.9"/>
        <circle cx="38" cy="23.5" r="1.8" fill="#FF5E9C"/>
        <circle cx="62" cy="23.5" r="1.8" fill="#4ADE80"/>
      </g>`;
    }
    return '';
  }

  function enhanceWardrobeLayer(category, item, uid, c1, c2) {
    if (!item || !item.svg) return '';
    const gradMap = {
      outfits: `${uid}_out`,
      hats: `${uid}_hat`,
      hair: `${uid}_hair`,
      extras: `${uid}_ext`,
      faces: `${uid}_sec`
    };
    const pFill = gradMap[category] ? `url(#${gradMap[category]})` : c1;
    const sFill = `url(#${uid}_sec)`;
    let svg = item.svg
      .replaceAll('fill="{{p}}"', `fill="${pFill}"`)
      .replaceAll('fill="{{s}}"', `fill="${sFill}"`)
      .replaceAll('{{p}}', c1)
      .replaceAll('{{s}}', c2);

    const isHigh = item.rarity === 'epico' || item.rarity === 'legendario';
    let finish = '';
    if (category === 'faces') {
      finish = `<ellipse cx="40" cy="41.5" rx="8" ry="2.2" fill="rgba(255,255,255,0.22)"/>`;
    } else if (category === 'hats' || category === 'hair') {
      finish = `<path d="M31 24 Q49 14 67 24" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="2.1" stroke-linecap="round"/>`;
    } else if (category === 'outfits') {
      finish = `<path d="M30 74 Q50 69 70 74" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2" stroke-linecap="round"/>`;
    }
    if (isHigh) {
      const sparkCol = item.rarity === 'legendario' ? '#FEF08A' : '#E9D5FF';
      finish += `<path d="M78 24 l1.5 4.2 4.2 1.5 -4.2 1.5 -1.5 4.2 -1.5 -4.2 -4.2 -1.5 4.2 -1.5 Z" fill="${sparkCol}" opacity="0.9"/>`;
    }
    const filterAttr = category === 'faces' ? '' : ` filter="url(#${uid}_sh)"`;
    return `<g${filterAttr}>${svg}${finish}</g>`;
  }

  function avatarCharacterSVG(opts) {
    const o = typeof opts === 'string' ? { avatar: opts } : (opts || {});
    const type = o.avatar || 'astro';
    const palId = o.palette || 'astral';
    const expr = o.expression || 'happy';
    const acc = o.accessory || 'none';
    const wardrobe = globalThis.PV_WARDROBE || {};
    const find = (category, id) => (wardrobe[category] || []).find(item => item.id === id);
    const style = find('styles', o.style);
    const key = [type, palId, expr, acc, o.outfit, o.hat, o.hair, o.style, o.face, o.extra].join('|');
    const cached = avatarCache.get(key);
    if (cached) return cached;

    const [c1, c2] = style ? [style.primary, style.secondary] : (AVATAR_PALETTES[palId] || AVATAR_PALETTES.astral);
    const c1L = shadeHex(c1, 22), c1D = shadeHex(c1, -24);
    const c2L = shadeHex(c2, 20), c2D = shadeHex(c2, -26);
    const uid = shortHash(key);
    const layer = (category, id) => enhanceWardrobeLayer(category, find(category, id), uid, c1, c2);
    const pattern = !style ? '' : style.pattern === 1
      ? `<path d="M34 78 L44 91 M43 76 L53 91 M52 76 L62 91 M61 76 L71 90" fill="none" stroke="${c2}" stroke-width="2.5" opacity=".82"/>`
      : style.pattern === 2
        ? `<path d="M36 82 L40 78 L44 82 L40 86 Z M46 86 L50 82 L54 86 L50 90 Z M56 82 L60 78 L64 82 L60 86 Z" fill="${c2}"/>`
        : `<path d="M35 82 Q50 90 65 82" fill="none" stroke="${c2}" stroke-width="2.5"/>`;
    const gid = uid + '_b';
    let body = '';
    let eyes = avatarEyes(expr, '#F4F6FF');

    if (type === 'robot') {
      body = `<line x1="50" y1="14" x2="50" y2="27" stroke="${c2}" stroke-width="4" stroke-linecap="round"/>
              <circle cx="50" cy="12" r="5" fill="url(#${uid}_gold)" stroke="#FFF7C2" stroke-width="1"/>
              <rect x="24" y="27" width="52" height="44" rx="16" fill="url(#${gid})" stroke="rgba(255,255,255,0.52)" stroke-width="2.4" filter="url(#${uid}_sh)"/>
              <path d="M32 30 H68" stroke="rgba(255,255,255,0.45)" stroke-width="2.5" stroke-linecap="round"/>
              <rect x="30" y="36" width="40" height="28" rx="10" fill="#0B1124" stroke="rgba(148,163,184,0.35)" stroke-width="1.2"/>
              <ellipse cx="40" cy="40.5" rx="8" ry="2.5" fill="rgba(255,255,255,0.22)"/>
              <rect x="32" y="71" width="36" height="17" rx="8" fill="url(#${uid}_sec)" stroke="rgba(255,255,255,0.26)" stroke-width="1.4"/>`;
    } else if (type === 'ninja') {
      body = `<circle cx="50" cy="50" r="27" fill="#18203B" stroke="${c2}" stroke-width="2.4" filter="url(#${uid}_sh)"/>
              <path d="M23 44 Q50 32 77 44 L77 56 Q50 64 23 56 Z" fill="#070B16"/>
              <path d="M24 34 Q50 28 76 34 L76 41 Q50 35 24 41 Z" fill="url(#${gid})"/>
              <path d="M28 34 Q50 29.5 72 34" fill="none" stroke="rgba(255,255,255,0.38)" stroke-width="1.6"/>
              <path d="M74 36 L89 27 L85 41 Z" fill="url(#${uid}_sec)"/>
              <rect x="30" y="72" width="40" height="16" rx="8" fill="#18203B" stroke="${c1}" stroke-width="2"/>`;
    } else if (type === 'knight') {
      body = `<path d="M50 18 C32 18 24 32 24 52 V74 H76 V52 C76 32 68 18 50 18 Z" fill="url(#${gid})" stroke="#F4F6FF" stroke-width="2.4" filter="url(#${uid}_sh)"/>
              <path d="M31 36 Q50 22 69 36" fill="none" stroke="rgba(255,255,255,0.38)" stroke-width="2.2" stroke-linecap="round"/>
              <rect x="29" y="38" width="42" height="24" rx="9" fill="#0D1226" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
              <path d="M50 18 L50 31" stroke="url(#${uid}_gold)" stroke-width="5" stroke-linecap="round"/>
              <rect x="30" y="73" width="40" height="15" rx="7" fill="url(#${uid}_sec)"/>`;
    } else if (type === 'fox') {
      body = `<polygon points="24,42 29,14 48,30" fill="${c1}" stroke="#FFE8DC" stroke-width="2" stroke-linejoin="round"/>
              <polygon points="76,42 71,14 52,30" fill="${c1}" stroke="#FFE8DC" stroke-width="2" stroke-linejoin="round"/>
              <polygon points="29,37 32,21 42,31" fill="${c1L}" opacity="0.55"/>
              <polygon points="71,37 68,21 58,31" fill="${c1L}" opacity="0.55"/>
              <ellipse cx="50" cy="52" rx="28" ry="25" fill="url(#${gid})" stroke="rgba(255,255,255,0.46)" stroke-width="2" filter="url(#${uid}_sh)"/>
              <path d="M26 55 Q50 77 74 55 Q62 76 50 77 Q38 76 26 55 Z" fill="#F8F4EC"/>
              <circle cx="50" cy="56" r="3.4" fill="#1A1E2E"/>
              <circle cx="49" cy="55" r="1.1" fill="#FFFFFF" opacity="0.65"/>`;
      eyes = avatarEyes(expr, '#1A1E2E');
    } else if (type === 'ghost') {
      body = `<path d="M24 52 C24 27 36 20 50 20 C64 20 76 27 76 52 V79 L67 72 L58 80 L50 72 L42 80 L33 72 L24 79 Z" fill="url(#${gid})" stroke="rgba(255,255,255,0.58)" stroke-width="2.4" stroke-linejoin="round" filter="url(#${uid}_sh)"/>
              <path d="M32 36 Q42 23 58 24" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2.6" stroke-linecap="round"/>`;
      eyes = avatarEyes(expr, '#0B0E1A');
    } else if (type === 'alienArt') {
      body = `<line x1="36" y1="26" x2="29" y2="14" stroke="${c1}" stroke-width="3.5" stroke-linecap="round"/>
              <line x1="64" y1="26" x2="71" y2="14" stroke="${c1}" stroke-width="3.5" stroke-linecap="round"/>
              <circle cx="28" cy="13" r="4.6" fill="url(#${uid}_sec)" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
              <circle cx="72" cy="13" r="4.6" fill="url(#${uid}_sec)" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
              <ellipse cx="50" cy="50" rx="28" ry="25" fill="url(#${gid})" stroke="rgba(255,255,255,0.5)" stroke-width="2.2" filter="url(#${uid}_sh)"/>
              <path d="M31 35 Q50 24 68 35" fill="none" stroke="rgba(255,255,255,0.36)" stroke-width="2.4" stroke-linecap="round"/>
              <rect x="33" y="72" width="34" height="15" rx="7" fill="url(#${uid}_sec)"/>`;
      eyes = avatarEyes(expr, '#0B0E1A');
    } else {
      // astro (default playful mascot with rim light, neck contact shadow & glossy visor)
      body = `<circle cx="50" cy="50" r="29" fill="url(#${uid}_helm)" stroke="rgba(255,255,255,0.78)" stroke-width="2.2" filter="url(#${uid}_sh)"/>
              <ellipse cx="50" cy="74.5" rx="18" ry="3.8" fill="rgba(15,23,42,0.28)"/>
              <rect x="28" y="34" width="44" height="30" rx="14" fill="url(#${gid})"/>
              <rect x="30" y="36" width="40" height="26" rx="12" fill="#0B1124" opacity="0.92"/>
              <ellipse cx="39" cy="40.5" rx="8.5" ry="2.8" fill="rgba(255,255,255,0.38)"/>
              <path d="M33 27 Q50 18 67 27" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2.2" stroke-linecap="round"/>
              <rect x="29" y="74" width="42" height="14" rx="7" fill="url(#${uid}_out)" stroke="rgba(255,255,255,0.24)" stroke-width="1.3"/>`;
    }

    const svg = `<svg class="pv-avatar-art" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="${uid}_bg" cx="50%" cy="38%" r="60%">
          <stop offset="0" stop-color="${c1}" stop-opacity="0.22"/>
          <stop offset="1" stop-color="${c2}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="${gid}" x1="16" y1="16" x2="84" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="${c1L}"/>
          <stop offset="0.52" stop-color="${c1}"/>
          <stop offset="1" stop-color="${c2D}"/>
        </linearGradient>
        <linearGradient id="${uid}_helm" x1="26" y1="20" x2="74" y2="82" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#FFFFFF"/>
          <stop offset="0.62" stop-color="#EEF2FF"/>
          <stop offset="1" stop-color="#CBD5E1"/>
        </linearGradient>
        <linearGradient id="${uid}_out" x1="24" y1="68" x2="76" y2="95" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="${c1L}"/>
          <stop offset="0.55" stop-color="${c1}"/>
          <stop offset="1" stop-color="${c1D}"/>
        </linearGradient>
        <linearGradient id="${uid}_hat" x1="20" y1="8" x2="80" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="${c1L}"/>
          <stop offset="0.55" stop-color="${c1}"/>
          <stop offset="1" stop-color="${c1D}"/>
        </linearGradient>
        <linearGradient id="${uid}_hair" x1="20" y1="10" x2="78" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="${c1L}"/>
          <stop offset="0.5" stop-color="${c1}"/>
          <stop offset="1" stop-color="${c1D}"/>
        </linearGradient>
        <linearGradient id="${uid}_ext" x1="18" y1="64" x2="82" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="${c1L}"/>
          <stop offset="1" stop-color="${c2D}"/>
        </linearGradient>
        <linearGradient id="${uid}_sec" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${c2L}"/>
          <stop offset="0.55" stop-color="${c2}"/>
          <stop offset="1" stop-color="${c2D}"/>
        </linearGradient>
        <linearGradient id="${uid}_gold" x1="30" y1="8" x2="70" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#FFFBEB"/>
          <stop offset="0.4" stop-color="#FACC15"/>
          <stop offset="1" stop-color="#B45309"/>
        </linearGradient>
        <filter id="${uid}_sh" x="-15%" y="-15%" width="130%" height="135%">
          <feDropShadow dx="0" dy="1.8" stdDeviation="1.4" flood-color="#050816" flood-opacity="0.38"/>
        </filter>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#${uid}_bg)"/>
      ${body}
      ${layer('outfits', o.outfit)}
      ${pattern}
      ${layer('hair', o.hair)}
      ${find('faces', o.face) ? layer('faces', o.face) : eyes}
      ${layer('hats', o.hat)}
      ${avatarAccessory(acc, uid)}
      ${layer('extras', o.extra)}
    </svg>`;
    avatarCache.set(key, svg);
    if (avatarCache.size > 1200) avatarCache.delete(avatarCache.keys().next().value);
    return svg;
  }

  /* Vector emblem medals for Achievements */
  function medalSVG(iconName, color, unlocked, rarity) {
    const key = `${iconName}|${color}|${unlocked ? 1 : 0}|${rarity || 'comun'}`;
    const cached = medalCache.get(key);
    if (cached) return cached;
    const c = unlocked ? (color || '#2AD4E8') : '#556087';
    const isHolo = unlocked && rarity === 'holo';
    const gid = 'md_' + iconName + (unlocked ? '1' : '0');
    const shape = rarity === 'holo' || rarity === 'epico'
      ? '<polygon points="28,4 50,16 50,40 28,52 6,40 6,16"/>'
      : (rarity === 'raro' ? '<path d="M28 4 L48 11 L45 35 L28 52 L11 35 L8 11 Z"/>' : '<circle cx="28" cy="28" r="23"/>');
    const ic = unlocked ? iconName : 'lock';
    const inner = MODERN_ICONS[ic] || MODERN_ICONS.star;
    const svg = `<svg class="medal-svg" viewBox="0 0 56 56" aria-hidden="true">
      <defs>
        <linearGradient id="${gid}" x1="6" y1="4" x2="50" y2="52" gradientUnits="userSpaceOnUse">
          ${isHolo
            ? '<stop offset="0" stop-color="#2AD4E8"/><stop offset=".35" stop-color="#9E7BFF"/><stop offset=".7" stop-color="#FF6B9D"/><stop offset="1" stop-color="#FFC857"/>'
            : `<stop offset="0" stop-color="${c}" stop-opacity="0.32"/><stop offset="1" stop-color="${c}" stop-opacity="0.08"/>`}
        </linearGradient>
      </defs>
      <g fill="url(#${gid})" stroke="${c}" stroke-width="2.2" stroke-linejoin="round">${shape}</g>
      <g transform="translate(16 16)" fill="none" stroke="${isHolo ? '#0B0E1A' : c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${inner}</g>
    </svg>`;
    medalCache.set(key, svg);
    return svg;
  }

  /* Preserved legacy pixel SVG + offscreen canvas cache for Canvas minigames */
  function spriteSVG(key, opts) {
    opts = opts || {};
    const cacheKey = key + '|' + (opts.color || '') + '|' + (opts.class || '');
    const cached = spriteSvgCache.get(cacheKey);
    if (cached != null) return cached;
    const s = D.SPRITES[key];
    if (!s) return avatarCharacterSVG(key);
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

  window.PV_ART = {
    icon,
    brandMarkSVG,
    avatarCharacterSVG,
    medalSVG,
    spriteSVG,
    drawSprite,
    AVATAR_PALETTES,
    stats,
    _caches: { iconCache, spriteSvgCache, spriteCanvasCache, avatarCache, medalCache }
  };
})();

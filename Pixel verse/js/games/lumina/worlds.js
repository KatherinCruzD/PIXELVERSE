/* LUMINA QUEST — Worlds, Characters & Level Data (Fase 12A: Mundo 1 "Praderas Luminosas")
   Architecture ready for Worlds 2–5 (Fase 12B) and online co-op (Fase 12C). */
(function () {
  'use strict';
  const LQ = (window.PV_LUMINA = window.PV_LUMINA || {});

  const TILE = 32;
  const ROWS = 16;

  /* Two distinct original protagonists (unique silhouettes, accessories & expressions) */
  const CHARACTERS = {
    astra: {
      id: 'astra',
      name: 'ASTRA',
      role: 'Exploradora del Viento',
      desc: 'Bufanda coral fluida, gafas de latón y salto ágil.',
      palette: {
        primary: '#2AD4E8',
        primaryDark: '#0E7490',
        scarf: '#FF5C72',
        scarfDark: '#9F1239',
        accent: '#FACC15',
        hair: '#1E293B',
        skin: '#FED7AA',
        boot: '#B45309'
      }
    },
    moss: {
      id: 'moss',
      name: 'MOSS',
      role: 'Guardián del Bosque',
      desc: 'Capucha de hoja esmeralda, brote luminoso y poncho crema.',
      palette: {
        primary: '#22C55E',
        primaryDark: '#15803D',
        hood: '#16A34A',
        hoodDark: '#065F46',
        cloak: '#FEF3C7',
        cloakDark: '#D97706',
        sprout: '#BEF264',
        skin: '#FFEDD5',
        boot: '#14532D'
      }
    }
  };

  /* Blank 16×W canvas helper so every level map is guaranteed rectangular and crystal clear */
  function makeGrid(width) {
    return Array.from({ length: ROWS }, () => Array(width).fill('.'));
  }
  function rect(g, c0, r0, w, h, ch) {
    for (let r = r0; r < r0 + h; r++) {
      if (r < 0 || r >= ROWS) continue;
      for (let c = c0; c < c0 + w; c++) {
        if (c < 0 || c >= g[0].length) continue;
        g[r][c] = ch;
      }
    }
  }
  function set(g, c, r, ch) {
    if (r >= 0 && r < ROWS && c >= 0 && c < g[0].length) g[r][c] = ch;
  }
  function row(g, c0, r, str) {
    for (let i = 0; i < str.length; i++) set(g, c0 + i, r, str[i]);
  }
  function finish(g) { return g.map(r => r.join('')); }

  /* ---------- LEVEL 1-1: Claro del Amanecer ---------- */
  function build1_1() {
    const W = 108;
    const g = makeGrid(W);
    /* Ground base with two gentle gaps */
    rect(g, 0, 13, 36, 3, '#');
    rect(g, 40, 13, 28, 3, '#');
    rect(g, 73, 13, 35, 3, '#');
    /* Elevated starting meadows & ruins */
    rect(g, 14, 10, 6, 1, 'S');
    rect(g, 24, 8, 5, 1, 'S');
    row(g, 9, 9, 'B?B');
    row(g, 15, 6, 'CCC');
    row(g, 25, 7, 'C1C'); // Gem 1 high above stone ledge
    row(g, 28, 12, '^');  // Spring boost

    /* Secret alcove 1 behind lush foliage curtain */
    rect(g, 42, 9, 7, 4, 'Z');
    set(g, 45, 11, '2'); // Gem 2 hidden inside secret grove!
    row(g, 43, 12, 'CCCC');

    /* Gap 1 crumbling bridge */
    row(g, 36, 12, 'DD');
    row(g, 38, 11, 'DD');

    /* Mid section */
    rect(g, 52, 10, 4, 3, 'S');
    set(g, 54, 9, 'K'); // Checkpoint
    row(g, 58, 9, '?H?');
    row(g, 60, 6, 'CCC');
    rect(g, 63, 11, 5, 1, 'D');

    /* Upper high path with Gem 3 */
    rect(g, 78, 9, 6, 1, 'S');
    rect(g, 85, 6, 7, 1, 'S');
    row(g, 86, 5, 'C3C'); // Gem 3
    row(g, 76, 12, '^');

    /* Interactive blocks & final meadow */
    row(g, 82, 10, 'B?B');
    rect(g, 94, 11, 4, 2, 'S');
    row(g, 95, 10, 'CC');
    set(g, 103, 12, 'E'); // Exit arch

    /* Spawn & enemies */
    set(g, 3, 12, '@');
    set(g, 12, 12, 'g');
    set(g, 20, 12, 'g');
    set(g, 31, 12, 'h');
    set(g, 50, 12, 'g');
    set(g, 61, 12, 'b');
    set(g, 79, 12, 'h');
    set(g, 88, 12, 'b');
    set(g, 99, 12, 'g');
    /* Coins leading path */
    row(g, 6, 11, 'CCC');
    row(g, 48, 8, 'CCC');
    row(g, 91, 9, 'CCC');

    return {
      id: '1-1',
      worldId: 1,
      name: 'Claro del Amanecer',
      atmosphere: 'dawn',
      time: 240,
      map: finish(g),
      movingPlatforms: [
        { x: 69 * TILE, y: 11 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.2 * TILE, speed: 1.5, phase: 0 },
        { x: 75 * TILE, y: 8.5 * TILE, w: 2.6 * TILE, h: 20, axis: 'y', range: 1.8 * TILE, speed: 1.6, phase: 0.9 }
      ],
      secretZones: [
        { id: 's1', col: 42, row: 9, wCols: 7, hRows: 4, hint: 'Arboleda Oculta' }
      ],
      boss: null
    };
  }

  /* ---------- LEVEL 1-2: Molinos del Viento ---------- */
  function build1_2() {
    const W = 116;
    const g = makeGrid(W);
    rect(g, 0, 13, 24, 3, '#');
    rect(g, 30, 13, 22, 3, '#');
    rect(g, 60, 13, 26, 3, '#');
    rect(g, 92, 13, 24, 3, '#');

    /* Windmill vertical climbs */
    rect(g, 10, 10, 5, 1, 'S');
    rect(g, 16, 7, 5, 1, 'S');
    row(g, 17, 6, 'C1C'); // Gem 1 on upper terrace
    row(g, 12, 9, '?B?');

    /* Crumbling sky steps over gap 1 */
    row(g, 25, 12, 'DD');
    row(g, 27, 10, 'DD');
    row(g, 28, 8, 'CCC');

    /* Mid ruin & checkpoint */
    rect(g, 34, 10, 8, 1, 'S');
    row(g, 36, 9, 'BHB');
    set(g, 48, 12, 'K'); // Checkpoint
    set(g, 44, 12, '^');

    /* High breeze bridges with Gem 2 */
    rect(g, 52, 8, 4, 1, 'D');
    rect(g, 62, 6, 6, 1, 'S');
    row(g, 63, 5, 'C2C'); // Gem 2
    row(g, 56, 12, 'DDD');

    /* Secret nook under right hill */
    rect(g, 74, 10, 6, 3, 'Z');
    set(g, 77, 11, '3'); // Gem 3 secret
    row(g, 75, 12, 'CCC');

    /* Final climb */
    row(g, 68, 9, '?B?');
    rect(g, 82, 10, 4, 1, 'D');
    set(g, 84, 12, '^');
    rect(g, 96, 10, 5, 1, 'S');
    row(g, 97, 9, 'CCC');
    set(g, 111, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 9, 12, 'g');
    set(g, 19, 12, 'h');
    set(g, 33, 12, 'b');
    set(g, 40, 12, 'h');
    set(g, 65, 12, 'g');
    set(g, 72, 12, 'b');
    set(g, 95, 12, 'h');
    set(g, 103, 12, 'b');
    set(g, 107, 12, 'g');

    row(g, 5, 11, 'CCC');
    row(g, 35, 7, 'CCC');
    row(g, 101, 11, 'CCC');

    return {
      id: '1-2',
      worldId: 1,
      name: 'Molinos del Viento',
      atmosphere: 'windmills',
      time: 260,
      map: finish(g),
      movingPlatforms: [
        { x: 26 * TILE, y: 7 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.5 * TILE, speed: 1.7, phase: 0 },
        { x: 56 * TILE, y: 9.5 * TILE, w: 3 * TILE, h: 20, axis: 'y', range: 2.3 * TILE, speed: 1.5, phase: 0.4 },
        { x: 88 * TILE, y: 11 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.1 * TILE, speed: 1.85, phase: 1.2 }
      ],
      secretZones: [
        { id: 's2', col: 74, row: 10, wCols: 6, hRows: 3, hint: 'Cámara del Molino' }
      ],
      boss: null
    };
  }

  /* ---------- LEVEL 1-3: Sendero de Luciérnagas ---------- */
  function build1_3() {
    const W = 120;
    const g = makeGrid(W);
    rect(g, 0, 13, 20, 3, '#');
    rect(g, 25, 13, 18, 3, '#');
    rect(g, 49, 13, 22, 3, '#');
    rect(g, 77, 13, 18, 3, '#');
    rect(g, 100, 13, 20, 3, '#');

    /* Canopy jumps */
    rect(g, 8, 10, 4, 1, 'S');
    rect(g, 14, 7, 4, 1, 'D');
    row(g, 15, 6, 'CCC');
    row(g, 6, 9, '?B?');
    set(g, 17, 12, '^');

    /* Secret floating hollow */
    rect(g, 27, 8, 6, 5, 'Z');
    set(g, 30, 10, '1'); // Gem 1 secret
    row(g, 28, 12, 'CCCC');

    /* Multi-height ruins */
    rect(g, 36, 9, 5, 1, 'S');
    row(g, 37, 6, 'B?B');
    row(g, 44, 11, 'DDD');
    rect(g, 52, 10, 6, 1, 'S');
    set(g, 55, 12, 'K'); // Checkpoint
    row(g, 53, 9, 'H?B');

    /* Firefly canopy climb */
    rect(g, 62, 8, 5, 1, 'S');
    rect(g, 68, 5, 5, 1, 'S');
    row(g, 69, 4, 'C2C'); // Gem 2
    row(g, 63, 12, 'CC');
    set(g, 66, 12, '^');

    /* Crumbling gauntlet */
    row(g, 72, 11, 'DD');
    row(g, 74, 9, 'DD');
    rect(g, 81, 10, 6, 1, 'S');
    row(g, 82, 7, 'CCC');
    set(g, 84, 9, '3'); // Gem 3 guarded by beetle
    row(g, 95, 12, 'DDD');

    /* Final stretch */
    rect(g, 103, 10, 6, 1, 'S');
    row(g, 104, 9, 'B?B');
    set(g, 115, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 11, 12, 'g');
    set(g, 34, 12, 'h');
    set(g, 40, 12, 'b');
    set(g, 51, 12, 'g');
    set(g, 59, 12, 'h');
    set(g, 80, 12, 'b');
    set(g, 87, 12, 'h');
    set(g, 91, 12, 'g');
    set(g, 105, 12, 'b');
    set(g, 110, 12, 'h');

    row(g, 4, 11, 'CCC');
    row(g, 109, 11, 'CCC');

    return {
      id: '1-3',
      worldId: 1,
      name: 'Sendero de Luciérnagas',
      atmosphere: 'fireflies',
      time: 270,
      map: finish(g),
      movingPlatforms: [
        { x: 22 * TILE, y: 10.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.0 * TILE, speed: 1.55, phase: 0 },
        { x: 45.5 * TILE, y: 7.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.4 * TILE, speed: 1.8, phase: 0.7 },
        { x: 73.5 * TILE, y: 6.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.9, phase: 1.5 },
        { x: 96.5 * TILE, y: 9.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.1 * TILE, speed: 1.65, phase: 0.3 }
      ],
      secretZones: [
        { id: 's3', col: 27, row: 8, wCols: 6, hRows: 5, hint: 'Santuario Oculto' }
      ],
      boss: null
    };
  }

  /* ---------- LEVEL 1-4: Santuario del Guardián (JEFE: ROBLEÓN) ---------- */
  function build1_4() {
    const W = 104;
    const g = makeGrid(W);
    /* Approach corridor */
    rect(g, 0, 13, 28, 3, '#');
    rect(g, 32, 13, 26, 3, '#');
    /* Flat boss arena: cols 58..92 */
    rect(g, 58, 13, 46, 3, '#');

    row(g, 7, 9, '?H?');
    rect(g, 13, 10, 5, 1, 'S');
    row(g, 14, 9, 'C1C'); // Gem 1
    row(g, 28, 12, 'DDD');
    rect(g, 34, 10, 5, 1, 'D');
    row(g, 35, 7, 'C2C'); // Gem 2

    /* Secret stash right before boss gate */
    rect(g, 42, 9, 6, 4, 'Z');
    set(g, 45, 11, '3'); // Gem 3
    row(g, 43, 12, 'CCCC');
    set(g, 52, 12, 'K'); // Checkpoint before Robleón!
    row(g, 50, 9, '?H?');

    /* Arena pillars & tactical springs */
    rect(g, 60, 10, 3, 1, 'S');
    rect(g, 83, 10, 3, 1, 'S');
    set(g, 61, 12, '^');
    set(g, 84, 12, '^');
    rect(g, 71, 8, 5, 1, 'S');
    row(g, 72, 7, 'CCC');

    /* Exit portal behind boss arena (locked until Robleón is defeated) */
    set(g, 98, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 11, 12, 'g');
    set(g, 20, 12, 'h');
    set(g, 36, 12, 'b');
    set(g, 40, 12, 'g');

    return {
      id: '1-4',
      worldId: 1,
      name: 'Santuario del Guardián',
      atmosphere: 'sanctuary',
      time: 300,
      map: finish(g),
      movingPlatforms: [
        { x: 30 * TILE, y: 8.5 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.5, phase: 0 }
      ],
      secretZones: [
        { id: 's4', col: 42, row: 9, wCols: 6, hRows: 4, hint: 'Ofrenda Secreta' }
      ],
      boss: {
        id: 'robleon',
        name: 'ROBLEÓN, GUARDIÁN SILVANO',
        maxHp: 5,
        arenaMinCol: 59,
        arenaMaxCol: 88,
        spawnCol: 78,
        spawnRow: 10
      }
    };
  }

  /* 5-World Campaign (World 1 here; Worlds 2–5 populated by worlds-campaign.js) */
  const WORLDS = [
    {
      id: 1,
      key: 'praderas',
      name: 'Praderas Luminosas',
      subtitle: '4 niveles + Jefe Robleón',
      accent: '#22C55E',
      musicKey: 'meadow',
      unlocked: true,
      comingSoon: false,
      levels: [build1_1(), build1_2(), build1_3(), build1_4()]
    },
    {
      id: 2,
      key: 'cuevas',
      name: 'Cuevas Cristalinas',
      subtitle: '4 niveles + Guardián de Cristal',
      accent: '#A855F7',
      musicKey: 'caves',
      unlocked: true,
      comingSoon: false,
      levels: []
    },
    {
      id: 3,
      key: 'nubes',
      name: 'Reino de las Nubes',
      subtitle: '4 niveles + Espíritu de la Tormenta',
      accent: '#38BDF8',
      musicKey: 'clouds',
      unlocked: true,
      comingSoon: false,
      levels: []
    },
    {
      id: 4,
      key: 'volcan',
      name: 'Tierras Volcánicas',
      subtitle: '4 niveles + Coloso Magmático',
      accent: '#F97316',
      musicKey: 'volcano',
      unlocked: true,
      comingSoon: false,
      levels: []
    },
    {
      id: 5,
      key: 'fortaleza',
      name: 'Fortaleza Mecánica',
      subtitle: '4 niveles + Autómata Supremo',
      accent: '#00E5FF',
      musicKey: 'fortress',
      unlocked: true,
      comingSoon: false,
      levels: []
    }
  ];

  LQ.TILE = TILE;
  LQ.ROWS = ROWS;
  LQ.CHARACTERS = CHARACTERS;
  LQ.WORLDS = WORLDS;
  LQ._grid = { makeGrid, rect, set, row, finish, TILE, ROWS };
  LQ.getAllLevels = function () {
    const out = [];
    let gi = 0;
    for (let wi = 0; wi < WORLDS.length; wi++) {
      const w = WORLDS[wi];
      for (let li = 0; li < (w.levels ? w.levels.length : 0); li++) {
        out.push({ worldIndex: wi, levelIndex: li, globalIndex: gi++, world: w, level: w.levels[li] });
      }
    }
    return out;
  };
  LQ.getLevel = function (worldId, levelIdx) {
    const w = WORLDS.find(x => x.id === worldId) || WORLDS[0];
    return (w && w.levels && w.levels[levelIdx]) || WORLDS[0].levels[0];
  };
})();

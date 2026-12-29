/* LUMINA QUEST — Campaign Levels for Worlds 2–5 (Fase 12B: 16 unique handcrafted levels)
   Legends added in 12B:
   v = crystal bat / flyer   W = upward wind stream    L = lethal lava
   < / > = conveyor belts    T = switch block          X / Y = toggleable bridges */
(function () {
  'use strict';
  const LQ = (window.PV_LUMINA = window.PV_LUMINA || {});
  if (!LQ._grid || !LQ.WORLDS) return;
  const { makeGrid, rect, set, row, finish, TILE } = LQ._grid;

  /* =====================================================================
     WORLD 2 — CUEVAS CRISTALINAS (2-1 .. 2-4) + Jefe CRISTALÓN
     ===================================================================== */
  function build2_1() {
    const g = makeGrid(110);
    rect(g, 0, 13, 28, 3, 'S');
    rect(g, 33, 13, 24, 3, 'S');
    rect(g, 63, 13, 22, 3, 'S');
    rect(g, 90, 13, 20, 3, 'S');
    /* Cavern ceiling overhangs */
    rect(g, 0, 0, 110, 1, 'S');
    rect(g, 18, 1, 12, 2, 'S');
    rect(g, 58, 1, 14, 2, 'S');

    /* Crystal ledges & fragile bridges */
    rect(g, 10, 10, 5, 1, 'S');
    row(g, 12, 9, '?B?');
    rect(g, 17, 7, 5, 1, 'D');
    row(g, 18, 6, 'C1C'); // Gem 1
    row(g, 28, 12, 'DDD');
    row(g, 30, 10, 'DD');

    /* Secret dark crystal pocket */
    rect(g, 38, 9, 6, 4, 'Z');
    set(g, 41, 11, '2'); // Gem 2
    row(g, 39, 12, 'CCC');

    set(g, 51, 12, 'K');
    row(g, 47, 9, '?H?');
    row(g, 57, 11, 'DDD');
    rect(g, 67, 9, 5, 1, 'S');
    set(g, 65, 12, '^');
    rect(g, 74, 6, 5, 1, 'D');
    row(g, 75, 5, 'C3C'); // Gem 3
    set(g, 104, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 14, 12, 'b');
    set(g, 23, 8, 'v');
    set(g, 36, 12, 'g');
    set(g, 49, 12, 'b');
    set(g, 69, 6, 'v');
    set(g, 78, 12, 'h');
    set(g, 95, 12, 'b');
    set(g, 99, 8, 'v');
    row(g, 5, 11, 'CCC');
    row(g, 85, 10, 'CCC');

    return {
      id: '2-1', worldId: 2, name: 'Gruta de Amatista', atmosphere: 'crystals', darkness: 0.42, time: 250,
      map: finish(g),
      movingPlatforms: [
        { x: 59 * TILE, y: 8 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.2 * TILE, speed: 1.6, phase: 0 },
        { x: 87 * TILE, y: 11 * TILE, w: 2.6 * TILE, h: 20, axis: 'y', range: 2.0 * TILE, speed: 1.5, phase: 0.8 }
      ],
      secretZones: [{ id: 's2_1', col: 38, row: 9, wCols: 6, hRows: 4, hint: 'Grieta de Amatista' }],
      hazards: [],
      boss: null
    };
  }

  function build2_2() {
    const g = makeGrid(114);
    rect(g, 0, 13, 20, 3, 'S');
    rect(g, 26, 13, 20, 3, 'S');
    rect(g, 53, 13, 24, 3, 'S');
    rect(g, 84, 13, 30, 3, 'S');
    rect(g, 0, 0, 114, 1, 'S');

    /* Deep bioluminescent drops */
    row(g, 20, 12, 'DD');
    row(g, 22, 10, 'DD');
    row(g, 24, 8, 'DD');
    rect(g, 9, 9, 5, 1, 'S');
    set(g, 11, 8, '1'); // Gem 1
    rect(g, 31, 10, 6, 1, 'S');
    row(g, 32, 9, 'B?B');
    row(g, 46, 11, 'DDD');
    row(g, 49, 9, 'DD');

    set(g, 56, 12, 'K');
    row(g, 59, 8, '?H?');
    rect(g, 64, 6, 5, 1, 'D');
    row(g, 65, 5, 'C2C'); // Gem 2
    set(g, 62, 12, '^');

    /* Secret crystal vault */
    rect(g, 90, 9, 6, 4, 'Z');
    set(g, 93, 11, '3'); // Gem 3
    row(g, 91, 12, 'CCCC');

    rect(g, 77, 10, 5, 1, 'S');
    set(g, 109, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 13, 12, 'h');
    set(g, 28, 8, 'v');
    set(g, 38, 12, 'b');
    set(g, 54, 7, 'v');
    set(g, 68, 12, 'b');
    set(g, 87, 12, 'g');
    set(g, 98, 8, 'v');
    set(g, 103, 12, 'b');
    row(g, 4, 11, 'CCC');
    row(g, 78, 9, 'CCC');

    return {
      id: '2-2', worldId: 2, name: 'Abismo Luminiscente', atmosphere: 'crystals', darkness: 0.46, time: 260,
      map: finish(g),
      movingPlatforms: [
        { x: 48 * TILE, y: 7 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.2 * TILE, speed: 1.7, phase: 0 },
        { x: 79 * TILE, y: 7 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.3 * TILE, speed: 1.8, phase: 0.6 }
      ],
      secretZones: [{ id: 's2_2', col: 90, row: 9, wCols: 6, hRows: 4, hint: 'Bóveda Luminosa' }],
      hazards: [],
      boss: null
    };
  }

  function build2_3() {
    const g = makeGrid(118);
    rect(g, 0, 13, 18, 3, 'S');
    rect(g, 24, 13, 22, 3, 'S');
    rect(g, 52, 13, 20, 3, 'S');
    rect(g, 78, 13, 18, 3, 'S');
    rect(g, 101, 13, 17, 3, 'S');
    rect(g, 0, 0, 118, 1, 'S');

    /* Multi-tier quartz galleries */
    rect(g, 8, 9, 4, 1, 'D');
    rect(g, 13, 6, 4, 1, 'S');
    set(g, 15, 5, '1'); // Gem 1
    row(g, 18, 12, 'DDD');
    row(g, 21, 10, 'DD');

    rect(g, 29, 8, 6, 1, 'S');
    row(g, 30, 7, 'B?B');
    rect(g, 46, 11, 4, 1, 'D');
    set(g, 41, 12, '^');

    set(g, 55, 12, 'K');
    row(g, 59, 9, '?H?');
    rect(g, 63, 7, 5, 1, 'D');
    set(g, 65, 6, '2'); // Gem 2

    /* Secret passage */
    rect(g, 82, 9, 6, 4, 'Z');
    set(g, 85, 11, '3'); // Gem 3
    row(g, 83, 12, 'CCC');

    set(g, 97, 12, '^');
    row(g, 104, 10, 'DDD');
    set(g, 113, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 10, 12, 'b');
    set(g, 26, 7, 'v');
    set(g, 35, 12, 'h');
    set(g, 53, 8, 'v');
    set(g, 66, 12, 'b');
    set(g, 80, 12, 'h');
    set(g, 91, 7, 'v');
    set(g, 108, 12, 'b');
    row(g, 4, 11, 'CCC');

    return {
      id: '2-3', worldId: 2, name: 'Galería de Cuarzo', atmosphere: 'crystals', darkness: 0.44, time: 270,
      map: finish(g),
      movingPlatforms: [
        { x: 20 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.75, phase: 0.2 },
        { x: 74 * TILE, y: 9.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.2 * TILE, speed: 1.65, phase: 0.9 },
        { x: 97 * TILE, y: 8.5 * TILE, w: 2.6 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.85, phase: 0.5 }
      ],
      secretZones: [{ id: 's2_3', col: 82, row: 9, wCols: 6, hRows: 4, hint: 'Nicho de Cuarzo' }],
      hazards: [],
      boss: null
    };
  }

  function build2_4() {
    const g = makeGrid(104);
    rect(g, 0, 13, 28, 3, 'S');
    rect(g, 33, 13, 22, 3, 'S');
    rect(g, 58, 13, 46, 3, 'S'); // Boss arena 59..88
    rect(g, 0, 0, 104, 1, 'S');

    rect(g, 10, 9, 5, 1, 'S');
    set(g, 12, 8, '1'); // Gem 1
    row(g, 28, 12, 'DDD');
    rect(g, 36, 9, 5, 1, 'D');
    set(g, 38, 8, '2'); // Gem 2
    rect(g, 42, 9, 6, 4, 'Z');
    set(g, 45, 11, '3'); // Gem 3
    set(g, 51, 12, 'K');
    row(g, 49, 9, '?H?');

    /* Arena tactical ledges */
    rect(g, 62, 10, 3, 1, 'S');
    rect(g, 82, 10, 3, 1, 'S');
    set(g, 61, 12, '^');
    set(g, 85, 12, '^');
    set(g, 98, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 16, 12, 'b');
    set(g, 24, 7, 'v');
    set(g, 39, 12, 'h');

    return {
      id: '2-4', worldId: 2, name: 'Trono de Geoda', atmosphere: 'crystals', darkness: 0.36, time: 300,
      map: finish(g),
      movingPlatforms: [
        { x: 30 * TILE, y: 8.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.5, phase: 0 }
      ],
      secretZones: [{ id: 's2_4', col: 42, row: 9, wCols: 6, hRows: 4, hint: 'Altar de Cristal' }],
      hazards: [],
      boss: { id: 'cristalon', name: 'CRISTALÓN, GUARDIÁN DE CRISTAL', maxHp: 6, arenaMinCol: 59, arenaMaxCol: 88, spawnCol: 76, spawnRow: 8 }
    };
  }

  /* =====================================================================
     WORLD 3 — REINO DE LAS NUBES (3-1 .. 3-4) + Jefe CÉFIRO
     ===================================================================== */
  function build3_1() {
    const g = makeGrid(112);
    rect(g, 0, 13, 20, 3, '#');
    rect(g, 28, 13, 18, 3, '#');
    rect(g, 54, 13, 20, 3, '#');
    rect(g, 82, 13, 30, 3, '#');

    /* Upward wind columns W */
    rect(g, 21, 5, 3, 10, 'W');
    rect(g, 47, 5, 3, 10, 'W');
    rect(g, 76, 4, 3, 11, 'W');

    /* Cloud disappearing platforms D */
    rect(g, 11, 9, 4, 1, 'D');
    set(g, 13, 8, '1'); // Gem 1
    row(g, 16, 12, 'CCC');
    rect(g, 32, 7, 5, 1, 'D');
    set(g, 34, 6, '2'); // Gem 2
    row(g, 38, 10, '?H?');

    set(g, 58, 12, 'K');
    rect(g, 63, 7, 6, 4, 'Z');
    set(g, 66, 9, '3'); // Gem 3 secret cloud
    row(g, 64, 10, 'CCC');
    rect(g, 88, 10, 5, 1, 'D');
    set(g, 84, 12, '^');
    set(g, 107, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 9, 12, 'h');
    set(g, 30, 9, 'v');
    set(g, 56, 12, 'g');
    set(g, 69, 8, 'v');
    set(g, 93, 12, 'h');
    set(g, 101, 12, 'b');

    return {
      id: '3-1', worldId: 3, name: 'Archipiélago Celeste', atmosphere: 'clouds', time: 250,
      map: finish(g),
      movingPlatforms: [
        { x: 25 * TILE, y: 9 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.5, phase: 0 },
        { x: 74 * TILE, y: 7.5 * TILE, w: 3 * TILE, h: 20, axis: 'y', range: 2.0 * TILE, speed: 1.4, phase: 0.7 }
      ],
      secretZones: [{ id: 's3_1', col: 63, row: 7, wCols: 6, hRows: 4, hint: 'Nube Escondida' }],
      hazards: [],
      boss: null
    };
  }

  function build3_2() {
    const g = makeGrid(116);
    rect(g, 0, 13, 18, 3, '#');
    rect(g, 26, 13, 18, 3, '#');
    rect(g, 52, 13, 22, 3, '#');
    rect(g, 82, 13, 16, 3, '#');
    rect(g, 102, 13, 14, 3, '#');

    rect(g, 19, 4, 3, 11, 'W');
    rect(g, 45, 5, 3, 10, 'W');
    rect(g, 75, 4, 3, 11, 'W');

    row(g, 9, 10, 'DDD');
    set(g, 23, 5, '1'); // Gem 1 high on wind
    row(g, 30, 8, '?B?');
    rect(g, 38, 6, 4, 1, 'D');
    set(g, 40, 5, '2'); // Gem 2

    set(g, 55, 12, 'K');
    row(g, 60, 9, '?H?');
    rect(g, 64, 8, 6, 4, 'Z');
    set(g, 67, 10, '3'); // Gem 3 secret
    row(g, 86, 9, 'DDD');
    set(g, 99, 12, '^');
    set(g, 112, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 11, 12, 'h');
    set(g, 33, 6, 'v');
    set(g, 42, 12, 'b');
    set(g, 62, 12, 'h');
    set(g, 79, 6, 'v');
    set(g, 89, 12, 'g');
    set(g, 105, 12, 'b');

    return {
      id: '3-2', worldId: 3, name: 'Puentes del Arcoíris', atmosphere: 'clouds', time: 260,
      map: finish(g),
      movingPlatforms: [
        { x: 23 * TILE, y: 10 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.7, phase: 0 },
        { x: 50 * TILE, y: 7 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.1 * TILE, speed: 1.5, phase: 0.4 },
        { x: 98 * TILE, y: 9 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.8, phase: 1.0 }
      ],
      secretZones: [{ id: 's3_2', col: 64, row: 8, wCols: 6, hRows: 4, hint: 'Arco Secreto' }],
      hazards: [],
      boss: null
    };
  }

  function build3_3() {
    const g = makeGrid(120);
    rect(g, 0, 13, 16, 3, '#');
    rect(g, 24, 13, 16, 3, '#');
    rect(g, 48, 13, 20, 3, '#');
    rect(g, 76, 13, 18, 3, '#');
    rect(g, 102, 13, 18, 3, '#');

    rect(g, 17, 4, 3, 11, 'W');
    rect(g, 41, 4, 3, 11, 'W');
    rect(g, 69, 4, 3, 11, 'W');
    rect(g, 95, 4, 3, 11, 'W');

    row(g, 7, 9, 'DDD');
    set(g, 12, 6, '1'); // Gem 1
    rect(g, 28, 7, 5, 1, 'D');
    set(g, 30, 6, '2'); // Gem 2
    row(g, 34, 10, '?H?');

    set(g, 52, 12, 'K');
    rect(g, 56, 8, 6, 4, 'Z');
    set(g, 59, 10, '3'); // Gem 3 secret
    row(g, 80, 9, 'B?B');
    row(g, 87, 11, 'DD');
    set(g, 115, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 9, 8, 'v');
    set(g, 27, 12, 'h');
    set(g, 37, 12, 'b');
    set(g, 54, 7, 'v');
    set(g, 64, 12, 'h');
    set(g, 82, 12, 'b');
    set(g, 91, 7, 'v');
    set(g, 108, 12, 'h');

    return {
      id: '3-3', worldId: 3, name: 'Corrientes del Céfiro', atmosphere: 'clouds', time: 270,
      map: finish(g),
      movingPlatforms: [
        { x: 21 * TILE, y: 7.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.9 * TILE, speed: 1.85, phase: 0 },
        { x: 45 * TILE, y: 8.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.3 * TILE, speed: 1.65, phase: 0.6 },
        { x: 72 * TILE, y: 7 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.9, phase: 1.1 }
      ],
      secretZones: [{ id: 's3_3', col: 56, row: 8, wCols: 6, hRows: 4, hint: 'Santuario del Viento' }],
      hazards: [],
      boss: null
    };
  }

  function build3_4() {
    const g = makeGrid(104);
    rect(g, 0, 13, 24, 3, '#');
    rect(g, 31, 13, 24, 3, '#');
    rect(g, 58, 13, 46, 3, '#'); // Boss arena 59..88

    rect(g, 25, 5, 3, 10, 'W');
    rect(g, 60, 6, 2, 7, 'W');
    rect(g, 85, 6, 2, 7, 'W');
    row(g, 10, 9, 'DDD');
    set(g, 11, 8, '1'); // Gem 1
    rect(g, 34, 9, 4, 1, 'D');
    set(g, 36, 8, '2'); // Gem 2
    rect(g, 41, 9, 6, 4, 'Z');
    set(g, 44, 11, '3'); // Gem 3
    set(g, 51, 12, 'K');
    row(g, 49, 9, '?H?');
    set(g, 98, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 14, 12, 'h');
    set(g, 22, 8, 'v');
    set(g, 38, 12, 'b');

    return {
      id: '3-4', worldId: 3, name: 'Ojo de la Tormenta', atmosphere: 'clouds', time: 300,
      map: finish(g),
      movingPlatforms: [
        { x: 28 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.6, phase: 0 }
      ],
      secretZones: [{ id: 's3_4', col: 41, row: 9, wCols: 6, hRows: 4, hint: 'Mirador Celeste' }],
      hazards: [],
      boss: { id: 'cefiro', name: 'CÉFIRO, ESPÍRITU DE LA TORMENTA', maxHp: 6, arenaMinCol: 59, arenaMaxCol: 88, spawnCol: 75, spawnRow: 7 }
    };
  }

  /* =====================================================================
     WORLD 4 — TIERRAS VOLCÁNICAS (4-1 .. 4-4) + Jefe MAGNUS
     ===================================================================== */
  function build4_1() {
    const g = makeGrid(112);
    rect(g, 0, 14, 112, 2, 'L'); // Lava sea at bottom
    rect(g, 0, 13, 22, 3, 'S');
    rect(g, 28, 13, 18, 3, 'S');
    rect(g, 53, 13, 22, 3, 'S');
    rect(g, 82, 13, 30, 3, 'S');

    /* Sinking volcanic rocks D */
    row(g, 22, 12, 'DD');
    row(g, 25, 11, 'DD');
    row(g, 46, 12, 'DDD');
    row(g, 50, 11, 'DD');
    row(g, 75, 12, 'DDD');
    row(g, 79, 10, 'DD');

    rect(g, 11, 9, 5, 1, 'S');
    set(g, 13, 8, '1'); // Gem 1
    rect(g, 33, 8, 5, 1, 'S');
    set(g, 35, 7, '2'); // Gem 2
    row(g, 34, 10, '?H?');

    set(g, 57, 12, 'K');
    rect(g, 64, 9, 6, 4, 'Z');
    set(g, 67, 11, '3'); // Gem 3 secret
    set(g, 88, 12, '^');
    rect(g, 92, 9, 5, 1, 'S');
    set(g, 107, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 15, 12, 'b');
    set(g, 31, 12, 'h');
    set(g, 61, 12, 'b');
    set(g, 70, 8, 'v');
    set(g, 96, 12, 'b');
    set(g, 102, 12, 'h');

    return {
      id: '4-1', worldId: 4, name: 'Río de Basalto', atmosphere: 'volcano', time: 260,
      map: finish(g),
      movingPlatforms: [
        { x: 48 * TILE, y: 8 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.65, phase: 0 }
      ],
      secretZones: [{ id: 's4_1', col: 64, row: 9, wCols: 6, hRows: 4, hint: 'Cámara de Obsidiana' }],
      hazards: [
        { kind: 'fireball', x: 24 * TILE, baseY: 14 * TILE, peakH: 220, period: 2.8, phase: 0 },
        { kind: 'fireball', x: 49 * TILE, baseY: 14 * TILE, peakH: 240, period: 2.6, phase: 1.1 },
        { kind: 'fireball', x: 78 * TILE, baseY: 14 * TILE, peakH: 250, period: 2.4, phase: 0.5 }
      ],
      boss: null
    };
  }

  function build4_2() {
    const g = makeGrid(116);
    rect(g, 0, 14, 116, 2, 'L');
    rect(g, 0, 13, 18, 3, 'S');
    rect(g, 25, 13, 20, 3, 'S');
    rect(g, 52, 13, 20, 3, 'S');
    rect(g, 79, 13, 18, 3, 'S');
    rect(g, 102, 13, 14, 3, 'S');

    row(g, 18, 12, 'DD');
    row(g, 22, 10, 'DD');
    rect(g, 9, 9, 5, 1, 'D');
    set(g, 11, 8, '1'); // Gem 1
    rect(g, 30, 8, 6, 1, 'S');
    row(g, 31, 7, 'B?B');
    set(g, 39, 12, '^');
    rect(g, 43, 6, 4, 1, 'S');
    set(g, 45, 5, '2'); // Gem 2

    set(g, 55, 12, 'K');
    row(g, 58, 9, '?H?');
    rect(g, 62, 9, 6, 4, 'Z');
    set(g, 65, 11, '3'); // Gem 3 secret
    row(g, 72, 12, 'DD');
    row(g, 76, 11, 'DD');
    row(g, 97, 12, 'DDD');
    set(g, 112, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 13, 12, 'b');
    set(g, 29, 12, 'h');
    set(g, 49, 7, 'v');
    set(g, 61, 12, 'b');
    set(g, 84, 12, 'h');
    set(g, 92, 12, 'b');
    set(g, 106, 12, 'g');

    return {
      id: '4-2', worldId: 4, name: 'Forja del Cráter', atmosphere: 'volcano', time: 270,
      map: finish(g),
      movingPlatforms: [
        { x: 20 * TILE, y: 8.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.75, phase: 0 },
        { x: 74 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.0 * TILE, speed: 1.7, phase: 0.7 }
      ],
      secretZones: [{ id: 's4_2', col: 62, row: 9, wCols: 6, hRows: 4, hint: 'Fundición Oculta' }],
      hazards: [
        { kind: 'fireball', x: 21 * TILE, baseY: 14 * TILE, peakH: 230, period: 2.5, phase: 0 },
        { kind: 'fireball', x: 48 * TILE, baseY: 14 * TILE, peakH: 260, period: 2.4, phase: 0.8 },
        { kind: 'fireball', x: 75 * TILE, baseY: 14 * TILE, peakH: 240, period: 2.3, phase: 0.4 },
        { kind: 'fireball', x: 99 * TILE, baseY: 14 * TILE, peakH: 235, period: 2.5, phase: 1.2 }
      ],
      boss: null
    };
  }

  function build4_3() {
    const g = makeGrid(120);
    rect(g, 0, 14, 120, 2, 'L');
    rect(g, 0, 13, 18, 3, 'S');
    rect(g, 26, 13, 18, 3, 'S');
    rect(g, 52, 13, 20, 3, 'S');
    rect(g, 80, 13, 18, 3, 'S');
    rect(g, 104, 13, 16, 3, 'S');

    row(g, 18, 11, 'DD');
    row(g, 22, 9, 'DD');
    set(g, 29, 8, '1'); // Gem 1
    rect(g, 27, 9, 5, 1, 'S');
    row(g, 44, 12, 'DDD');
    row(g, 48, 10, 'DD');

    set(g, 55, 12, 'K');
    row(g, 58, 9, '?H?');
    rect(g, 62, 6, 5, 1, 'D');
    set(g, 64, 5, '2'); // Gem 2
    rect(g, 84, 9, 6, 4, 'Z');
    set(g, 87, 11, '3'); // Gem 3 secret
    row(g, 72, 12, 'DDD');
    row(g, 98, 11, 'DDD');
    set(g, 116, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 11, 12, 'b');
    set(g, 34, 12, 'h');
    set(g, 42, 7, 'v');
    set(g, 60, 12, 'b');
    set(g, 77, 7, 'v');
    set(g, 92, 12, 'b');
    set(g, 109, 12, 'h');

    return {
      id: '4-3', worldId: 4, name: 'Caldera Ardiente', atmosphere: 'volcano', time: 280,
      map: finish(g),
      movingPlatforms: [
        { x: 22 * TILE, y: 7.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.1 * TILE, speed: 1.8, phase: 0 },
        { x: 75 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.1 * TILE, speed: 1.9, phase: 0.5 },
        { x: 100 * TILE, y: 8.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.85, phase: 1.0 }
      ],
      secretZones: [{ id: 's4_3', col: 84, row: 9, wCols: 6, hRows: 4, hint: 'Bóveda de Magma' }],
      hazards: [
        { kind: 'fireball', x: 20 * TILE, baseY: 14 * TILE, peakH: 250, period: 2.3, phase: 0 },
        { kind: 'fireball', x: 46 * TILE, baseY: 14 * TILE, peakH: 265, period: 2.2, phase: 0.9 },
        { kind: 'fireball', x: 74 * TILE, baseY: 14 * TILE, peakH: 255, period: 2.4, phase: 0.3 },
        { kind: 'fireball', x: 100 * TILE, baseY: 14 * TILE, peakH: 245, period: 2.1, phase: 1.4 }
      ],
      boss: null
    };
  }

  function build4_4() {
    const g = makeGrid(104);
    rect(g, 0, 14, 104, 2, 'L');
    rect(g, 0, 13, 24, 3, 'S');
    rect(g, 31, 13, 24, 3, 'S');
    rect(g, 58, 13, 46, 3, 'S'); // Boss arena 59..88

    row(g, 24, 12, 'DDD');
    row(g, 28, 11, 'DD');
    rect(g, 11, 9, 4, 1, 'S');
    set(g, 13, 8, '1'); // Gem 1
    rect(g, 35, 9, 4, 1, 'D');
    set(g, 37, 8, '2'); // Gem 2
    rect(g, 42, 9, 6, 4, 'Z');
    set(g, 45, 11, '3'); // Gem 3
    set(g, 51, 12, 'K');
    row(g, 49, 9, '?H?');

    rect(g, 62, 10, 3, 1, 'S');
    rect(g, 82, 10, 3, 1, 'S');
    set(g, 61, 12, '^');
    set(g, 85, 12, '^');
    set(g, 98, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 15, 12, 'b');
    set(g, 38, 12, 'h');

    return {
      id: '4-4', worldId: 4, name: 'Corazón del Volcán', atmosphere: 'volcano', time: 310,
      map: finish(g),
      movingPlatforms: [
        { x: 27 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.7, phase: 0 }
      ],
      secretZones: [{ id: 's4_4', col: 42, row: 9, wCols: 6, hRows: 4, hint: 'Reliquia Ígnea' }],
      hazards: [
        { kind: 'fireball', x: 26 * TILE, baseY: 14 * TILE, peakH: 250, period: 2.5, phase: 0 }
      ],
      boss: { id: 'magnus', name: 'MAGNUS, COLOSO MAGMÁTICO', maxHp: 7, arenaMinCol: 59, arenaMaxCol: 88, spawnCol: 76, spawnRow: 9 }
    };
  }

  /* =====================================================================
     WORLD 5 — FORTALEZA MECÁNICA (5-1 .. 5-4) + Jefe Final AUTÓMATA
     ===================================================================== */
  function build5_1() {
    const g = makeGrid(114);
    rect(g, 0, 13, 28, 3, 'S');
    rect(g, 33, 13, 26, 3, 'S');
    rect(g, 64, 13, 24, 3, 'S');
    rect(g, 93, 13, 21, 3, 'S');

    /* Conveyor belts < / > */
    row(g, 10, 13, '>>>>>>');
    row(g, 38, 13, '<<<<<<');
    row(g, 68, 13, '>>>>>>');

    /* Switch T toggling X/Y bridges */
    set(g, 25, 11, 'T');
    row(g, 28, 12, 'XXXXX');
    row(g, 59, 12, 'YYYYY');
    set(g, 56, 11, 'T');

    rect(g, 12, 9, 5, 1, 'S');
    set(g, 14, 8, '1'); // Gem 1
    rect(g, 41, 8, 5, 1, 'S');
    set(g, 43, 7, '2'); // Gem 2
    set(g, 53, 12, 'K');
    row(g, 48, 9, '?H?');

    rect(g, 73, 9, 6, 4, 'Z');
    set(g, 76, 11, '3'); // Gem 3 secret
    row(g, 88, 11, 'DDD');
    set(g, 109, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 18, 12, 'b');
    set(g, 44, 12, 'h');
    set(g, 67, 7, 'v');
    set(g, 96, 12, 'b');
    set(g, 103, 12, 'g');

    return {
      id: '5-1', worldId: 5, name: 'Engranajes del Alba', atmosphere: 'fortress', time: 270,
      map: finish(g),
      movingPlatforms: [
        { x: 60 * TILE, y: 8 * TILE, w: 3 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.75, phase: 0 }
      ],
      secretZones: [{ id: 's5_1', col: 73, row: 9, wCols: 6, hRows: 4, hint: 'Conducto Técnico' }],
      hazards: [
        { kind: 'saw', x: 20 * TILE, y: 12.2 * TILE, axis: 'x', range: 2.2 * TILE, speed: 2.1, r: 16, phase: 0 },
        { kind: 'saw', x: 82 * TILE, y: 12.2 * TILE, axis: 'y', range: 2.4 * TILE, speed: 2.2, r: 16, phase: 0.7 }
      ],
      boss: null
    };
  }

  function build5_2() {
    const g = makeGrid(116);
    rect(g, 0, 13, 22, 3, 'S');
    rect(g, 29, 13, 24, 3, 'S');
    rect(g, 60, 13, 22, 3, 'S');
    rect(g, 88, 13, 28, 3, 'S');

    row(g, 8, 13, '>>>>>>');
    row(g, 33, 13, '<<<<<<');
    row(g, 64, 13, '>>>>>>');
    row(g, 92, 13, '<<<<<<');

    set(g, 19, 11, 'T');
    row(g, 22, 12, 'XXXXXXX');
    set(g, 50, 11, 'T');
    row(g, 53, 12, 'YYYYYYY');

    rect(g, 11, 9, 4, 1, 'D');
    set(g, 13, 8, '1'); // Gem 1
    rect(g, 37, 8, 5, 1, 'S');
    set(g, 39, 7, '2'); // Gem 2
    set(g, 62, 12, 'K');
    row(g, 65, 9, '?H?');
    rect(g, 95, 9, 6, 4, 'Z');
    set(g, 98, 11, '3'); // Gem 3 secret
    row(g, 82, 11, 'DDD');
    set(g, 111, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 15, 12, 'h');
    set(g, 35, 12, 'b');
    set(g, 68, 7, 'v');
    set(g, 76, 12, 'b');
    set(g, 102, 12, 'h');

    return {
      id: '5-2', worldId: 5, name: 'Taller de Vapor', atmosphere: 'fortress', time: 280,
      map: finish(g),
      movingPlatforms: [
        { x: 24 * TILE, y: 8 * TILE, w: 3 * TILE, h: 20, axis: 'y', range: 2.0 * TILE, speed: 1.75, phase: 0 },
        { x: 84 * TILE, y: 8.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.9, phase: 0.6 }
      ],
      secretZones: [{ id: 's5_2', col: 95, row: 9, wCols: 6, hRows: 4, hint: 'Sala de Válvulas' }],
      hazards: [
        { kind: 'saw', x: 16 * TILE, y: 12.2 * TILE, axis: 'x', range: 2.0 * TILE, speed: 2.3, r: 16, phase: 0 },
        { kind: 'saw', x: 45 * TILE, y: 11 * TILE, axis: 'y', range: 2.6 * TILE, speed: 2.4, r: 16, phase: 0.5 },
        { kind: 'saw', x: 75 * TILE, y: 12.2 * TILE, axis: 'x', range: 2.2 * TILE, speed: 2.5, r: 16, phase: 1.0 }
      ],
      boss: null
    };
  }

  function build5_3() {
    const g = makeGrid(120);
    rect(g, 0, 13, 20, 3, 'S');
    rect(g, 27, 13, 20, 3, 'S');
    rect(g, 54, 13, 20, 3, 'S');
    rect(g, 81, 13, 18, 3, 'S');
    rect(g, 104, 13, 16, 3, 'S');

    row(g, 7, 13, '>>>>>>');
    row(g, 30, 13, '<<<<<<');
    row(g, 58, 13, '>>>>>>');
    row(g, 84, 13, '<<<<<<');

    set(g, 18, 11, 'T');
    row(g, 20, 12, 'XXXXXXX');
    set(g, 45, 11, 'T');
    row(g, 47, 12, 'YYYYYYY');
    set(g, 72, 11, 'T');
    row(g, 74, 12, 'XXXXXXX');

    rect(g, 10, 9, 4, 1, 'D');
    set(g, 12, 8, '1'); // Gem 1
    rect(g, 34, 7, 5, 1, 'S');
    set(g, 36, 6, '2'); // Gem 2
    set(g, 57, 12, 'K');
    row(g, 60, 9, '?H?');
    rect(g, 86, 8, 6, 4, 'Z');
    set(g, 89, 10, '3'); // Gem 3 secret
    row(g, 99, 11, 'DDD');
    set(g, 115, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 14, 12, 'b');
    set(g, 39, 12, 'h');
    set(g, 51, 7, 'v');
    set(g, 65, 12, 'b');
    set(g, 93, 7, 'v');
    set(g, 109, 12, 'b');

    return {
      id: '5-3', worldId: 5, name: 'Núcleo de Alto Voltaje', atmosphere: 'fortress', time: 290,
      map: finish(g),
      movingPlatforms: [
        { x: 23 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 2.0 * TILE, speed: 1.9, phase: 0 },
        { x: 50 * TILE, y: 8.5 * TILE, w: 2.8 * TILE, h: 20, axis: 'y', range: 2.2 * TILE, speed: 1.85, phase: 0.5 },
        { x: 100 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 2.0, phase: 1.1 }
      ],
      secretZones: [{ id: 's5_3', col: 86, row: 8, wCols: 6, hRows: 4, hint: 'Búnker de Energía' }],
      hazards: [
        { kind: 'saw', x: 15 * TILE, y: 12.2 * TILE, axis: 'x', range: 2.0 * TILE, speed: 2.5, r: 16, phase: 0 },
        { kind: 'saw', x: 37 * TILE, y: 11.5 * TILE, axis: 'y', range: 2.4 * TILE, speed: 2.6, r: 16, phase: 0.6 },
        { kind: 'saw', x: 67 * TILE, y: 12.2 * TILE, axis: 'x', range: 2.2 * TILE, speed: 2.7, r: 16, phase: 1.2 },
        { kind: 'saw', x: 93 * TILE, y: 11.5 * TILE, axis: 'y', range: 2.4 * TILE, speed: 2.6, r: 16, phase: 0.3 }
      ],
      boss: null
    };
  }

  function build5_4() {
    const g = makeGrid(104);
    rect(g, 0, 13, 24, 3, 'S');
    rect(g, 31, 13, 24, 3, 'S');
    rect(g, 58, 13, 46, 3, 'S'); // Final boss arena 59..88

    row(g, 8, 13, '>>>>>>');
    set(g, 21, 11, 'T');
    row(g, 24, 12, 'XXXXXXX');
    rect(g, 11, 9, 4, 1, 'S');
    set(g, 13, 8, '1'); // Gem 1
    rect(g, 35, 9, 4, 1, 'D');
    set(g, 37, 8, '2'); // Gem 2
    rect(g, 42, 9, 6, 4, 'Z');
    set(g, 45, 11, '3'); // Gem 3
    set(g, 51, 12, 'K');
    row(g, 49, 9, '?H?');

    rect(g, 62, 10, 3, 1, 'S');
    rect(g, 82, 10, 3, 1, 'S');
    set(g, 61, 12, '^');
    set(g, 85, 12, '^');
    set(g, 98, 12, 'E');

    set(g, 3, 12, '@');
    set(g, 16, 12, 'b');
    set(g, 38, 12, 'h');

    return {
      id: '5-4', worldId: 5, name: 'Cámara del Autómata', atmosphere: 'fortress', time: 330,
      map: finish(g),
      movingPlatforms: [
        { x: 27 * TILE, y: 8 * TILE, w: 2.8 * TILE, h: 20, axis: 'x', range: 1.8 * TILE, speed: 1.8, phase: 0 }
      ],
      secretZones: [{ id: 's5_4', col: 42, row: 9, wCols: 6, hRows: 4, hint: 'Archivo del Núcleo' }],
      hazards: [
        { kind: 'saw', x: 38 * TILE, y: 12.2 * TILE, axis: 'x', range: 2.0 * TILE, speed: 2.4, r: 16, phase: 0 }
      ],
      boss: { id: 'automata', name: 'AUTÓMATA SUPREMO · NÚCLEO MECÁNICO', maxHp: 8, phases: 2, arenaMinCol: 59, arenaMaxCol: 88, spawnCol: 76, spawnRow: 8 }
    };
  }

  LQ.WORLDS[1].levels = [build2_1(), build2_2(), build2_3(), build2_4()];
  LQ.WORLDS[2].levels = [build3_1(), build3_2(), build3_3(), build3_4()];
  LQ.WORLDS[3].levels = [build4_1(), build4_2(), build4_3(), build4_4()];
  LQ.WORLDS[4].levels = [build5_1(), build5_2(), build5_3(), build5_4()];
})();

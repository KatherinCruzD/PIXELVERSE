/* PIXELVERSE — SUPER MARIO BROS (mariobros)
   Classic 2D HTML5 Canvas platformer (Solo + shared module for 2P Online Co-op).
   Characters: Mario (balanced) & Luigi (slightly taller, higher floaty jump).
   Levels: 1-1 Pradera Clásica · 1-2 Subterráneo Azul · 1-3 Puentes en las Alturas · 1-4 Castillo de Lava. */
(function () {
  'use strict';

  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});

  const W = 960;
  const H = 540;
  const TILE = 32;
  const ROWS = 17; // 17 * 32 = 544 (~540)

  const CHAR_SPECS = Object.freeze({
    mario: {
      id: 'mario',
      name: 'MARIO',
      cap: '#E52521',
      shirt: '#E52521',
      overalls: '#1D4ED8',
      capFire: '#F8FAFC',
      shirtFire: '#E52521',
      overallsFire: '#F8FAFC',
      maxWalk: 195,
      maxRun: 305,
      accelGround: 1350,
      accelAir: 920,
      friction: 1450,
      skidDecel: 2250,
      jumpVel: -595,
      gravity: 1580,
      heightOffset: 0
    },
    luigi: {
      id: 'luigi',
      name: 'LUIGI',
      cap: '#16A34A',
      shirt: '#16A34A',
      overalls: '#1E3A8A',
      capFire: '#F8FAFC',
      shirtFire: '#16A34A',
      overallsFire: '#F8FAFC',
      maxWalk: 195,
      maxRun: 305,
      accelGround: 1240,
      accelAir: 880,
      friction: 1120,
      skidDecel: 1950,
      jumpVel: -635,
      gravity: 1460,
      heightOffset: 2
    }
  });

  /* Helper to build a clean tile grid from high-level level instructions */
  function createEmptyGrid(cols) {
    return Array.from({ length: ROWS }, () => Array(cols).fill(' '));
  }

  function fillGround(grid, c0, c1, tile = '#') {
    for (let c = c0; c <= c1; c++) {
      if (c < 0 || c >= grid[0].length) continue;
      grid[14][c] = tile;
      grid[15][c] = tile;
      grid[16][c] = tile;
    }
  }

  function putPipe(grid, col, heightTiles, hasPiranha) {
    const baseRow = 13;
    const topRow = Math.max(2, baseRow - heightTiles + 1);
    for (let r = topRow; r <= baseRow; r++) {
      if (r === topRow) {
        grid[r][col] = 'P';
        grid[r][col + 1] = 'Q';
      } else {
        grid[r][col] = 'p';
        grid[r][col + 1] = 'q';
      }
    }
    return hasPiranha ? { col, topRow } : null;
  }

  function putStairsUp(grid, startCol, height) {
    for (let step = 0; step < height; step++) {
      const c = startCol + step;
      for (let r = 13 - step; r <= 13; r++) grid[r][c] = 'S';
    }
  }

  function putStairsDown(grid, startCol, height) {
    for (let step = 0; step < height; step++) {
      const c = startCol + step;
      for (let r = 13 - (height - 1 - step); r <= 13; r++) grid[r][c] = 'S';
    }
  }

  function putRow(grid, row, c0, c1, ch) {
    for (let c = c0; c <= c1; c++) {
      if (grid[row] && c >= 0 && c < grid[0].length) grid[row][c] = ch;
    }
  }

  function putCoinArc(grid, startCol, peakRow, count) {
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0.5;
      const arc = Math.round(Math.sin(t * Math.PI) * 2);
      const r = Math.max(2, peakRow + (2 - arc));
      if (grid[r] && startCol + i < grid[0].length) grid[r][startCol + i] = 'o';
    }
  }

  function buildLevel1() {
    const cols = 128;
    const g = createEmptyGrid(cols);
    const enemies = [];

    fillGround(g, 0, 38);
    fillGround(g, 41, 68);
    fillGround(g, 71, 96);
    fillGround(g, 99, 127);

    // Classic opening ? & brick blocks
    g[10][12] = '?';
    putRow(g, 10, 16, 20, 'B');
    g[10][17] = 'M'; // progressive mushroom / fire flower
    g[10][19] = '?';
    g[6][18] = '?';

    // Pipes + Piranhas
    const p1 = putPipe(g, 25, 2, false);
    const p2 = putPipe(g, 33, 3, true);
    const p3 = putPipe(g, 45, 3, true);
    const p4 = putPipe(g, 53, 2, false);
    if (p2) enemies.push({ kind: 'piranha', col: p2.col, topRow: p2.topRow });
    if (p3) enemies.push({ kind: 'piranha', col: p3.col, topRow: p3.topRow });
    void p1; void p4;

    // Goombas & Koopas
    enemies.push({ kind: 'goomba', col: 18, row: 13 });
    enemies.push({ kind: 'goomba', col: 29, row: 13 });
    enemies.push({ kind: 'koopa', col: 42, row: 13 });
    enemies.push({ kind: 'goomba', col: 49, row: 13 });

    // Coins & blocks before checkpoint
    putCoinArc(g, 37, 8, 5);
    putRow(g, 10, 58, 62, 'B');
    g[10][60] = 'F'; // explicit Fire Flower
    g[6][59] = '?'; g[6][61] = '?';

    // Mid-level checkpoint
    const checkpointCol = 65;
    g[13][checkpointCol] = 'C';

    // Second half platforms + bricks + Koopas
    putRow(g, 10, 74, 78, 'B');
    g[10][76] = 'M';
    putRow(g, 7, 81, 86, 'B');
    putCoinArc(g, 81, 4, 6);
    enemies.push({ kind: 'goomba', col: 75, row: 13 });
    enemies.push({ kind: 'goomba', col: 77, row: 13 });
    enemies.push({ kind: 'koopa', col: 84, row: 13 });
    const p5 = putPipe(g, 90, 3, true);
    if (p5) enemies.push({ kind: 'piranha', col: p5.col, topRow: p5.topRow });

    // Stairs leading to flagpole
    putStairsUp(g, 100, 4);
    putStairsDown(g, 105, 4);
    putCoinArc(g, 102, 6, 5);
    enemies.push({ kind: 'goomba', col: 109, row: 13 });

    const flagCol = 116;
    const castleCol = 121;
    putStairsUp(g, 111, 4);
    g[13][flagCol] = 'S';

    return {
      id: '1-1',
      num: 1,
      name: 'Pradera Clásica',
      theme: 'overworld',
      cols,
      grid: g,
      enemies,
      checkpointCol,
      flagCol,
      castleCol,
      goalKind: 'flag',
      spawnCol: 3,
      spawnRow: 13
    };
  }

  function buildLevel2() {
    const cols = 126;
    const g = createEmptyGrid(cols);
    const enemies = [];

    // Underground brick ceiling
    putRow(g, 1, 0, cols - 1, 'U');
    putRow(g, 2, 0, 10, 'U');
    putRow(g, 2, 20, 42, 'U');
    putRow(g, 2, 56, 86, 'U');
    putRow(g, 2, 98, 125, 'U');

    fillGround(g, 0, 26, 'u');
    fillGround(g, 29, 54, 'u');
    fillGround(g, 57, 92, 'u');
    fillGround(g, 95, 125, 'u');

    // Left cavern wall
    for (let r = 1; r <= 13; r++) g[r][0] = 'u';

    // Coin corridors & blocks
    putRow(g, 10, 8, 13, 'B');
    g[10][9] = 'M';
    g[10][11] = '?';
    g[10][12] = 'o';
    putRow(g, 8, 15, 22, 'o');
    putRow(g, 9, 15, 22, 'B');
    g[9][18] = 'F';

    enemies.push({ kind: 'goomba', col: 14, row: 13 });
    enemies.push({ kind: 'goomba', col: 19, row: 13 });
    enemies.push({ kind: 'koopa', col: 33, row: 13 });

    const p1 = putPipe(g, 37, 2, true);
    const p2 = putPipe(g, 46, 3, true);
    if (p1) enemies.push({ kind: 'piranha', col: p1.col, topRow: p1.topRow });
    if (p2) enemies.push({ kind: 'piranha', col: p2.col, topRow: p2.topRow });

    putCoinArc(g, 26, 8, 4);
    putRow(g, 10, 40, 44, '?');
    putRow(g, 7, 50, 56, 'B');
    putRow(g, 6, 51, 55, 'o');

    const checkpointCol = 62;
    g[13][checkpointCol] = 'C';

    putRow(g, 10, 67, 73, 'B');
    g[10][70] = 'M';
    enemies.push({ kind: 'koopa', col: 70, row: 13 });
    enemies.push({ kind: 'goomba', col: 76, row: 13 });
    enemies.push({ kind: 'goomba', col: 79, row: 13 });

    putRow(g, 8, 80, 85, 'B');
    g[8][82] = 'F';
    putCoinArc(g, 86, 6, 5);

    const p3 = putPipe(g, 88, 3, false);
    void p3;

    putStairsUp(g, 101, 5);
    putStairsDown(g, 107, 4);
    enemies.push({ kind: 'koopa', col: 98, row: 13 });

    const flagCol = 115;
    const castleCol = 120;
    putStairsUp(g, 111, 3);
    g[13][flagCol] = 'S';

    return {
      id: '1-2',
      num: 2,
      name: 'Subterráneo Azul',
      theme: 'underground',
      cols,
      grid: g,
      enemies,
      checkpointCol,
      flagCol,
      castleCol,
      goalKind: 'flag',
      spawnCol: 3,
      spawnRow: 13
    };
  }

  function buildLevel3() {
    const cols = 128;
    const g = createEmptyGrid(cols);
    const enemies = [];

    // Start & end solid plateaus
    fillGround(g, 0, 14);
    fillGround(g, 58, 70);
    fillGround(g, 106, 127);

    // Sky bridges (one-way wooden/cloud decks 'T')
    putRow(g, 11, 17, 25, 'T');
    putRow(g, 8, 22, 30, 'T');
    putCoinArc(g, 18, 6, 5);
    g[5][25] = 'M';

    putRow(g, 12, 31, 41, 'T');
    putRow(g, 9, 36, 46, 'T');
    enemies.push({ kind: 'koopa', col: 35, row: 11 });
    enemies.push({ kind: 'goomba', col: 40, row: 8 });
    putCoinArc(g, 36, 5, 6);

    putRow(g, 11, 48, 56, 'T');
    g[8][52] = 'F';
    enemies.push({ kind: 'koopa', col: 52, row: 10 });

    const checkpointCol = 64;
    g[13][checkpointCol] = 'C';
    g[10][61] = '?';
    g[10][67] = 'M';

    // High bridges second half
    putRow(g, 12, 72, 80, 'T');
    putRow(g, 9, 77, 86, 'T');
    putCoinArc(g, 73, 7, 5);
    enemies.push({ kind: 'goomba', col: 76, row: 11 });
    enemies.push({ kind: 'koopa', col: 82, row: 8 });

    putRow(g, 11, 88, 96, 'T');
    putRow(g, 7, 92, 99, 'T');
    putRow(g, 6, 93, 98, 'o');
    enemies.push({ kind: 'koopa', col: 92, row: 10 });

    putRow(g, 12, 99, 105, 'T');
    g[9][102] = 'F';

    putStairsUp(g, 109, 4);
    const flagCol = 117;
    const castleCol = 122;
    g[13][flagCol] = 'S';

    return {
      id: '1-3',
      num: 3,
      name: 'Puentes en las Alturas',
      theme: 'sky',
      cols,
      grid: g,
      enemies,
      checkpointCol,
      flagCol,
      castleCol,
      goalKind: 'flag',
      spawnCol: 3,
      spawnRow: 13
    };
  }

  function buildLevel4() {
    const cols = 124;
    const g = createEmptyGrid(cols);
    const enemies = [];

    // Castle stone ceiling
    putRow(g, 0, 0, cols - 1, 'D');
    putRow(g, 1, 0, cols - 1, 'D');
    for (let r = 2; r <= 13; r++) g[r][0] = 'D';

    // Stone floor segments with lava pits ('L')
    fillGround(g, 0, 18, 'D');
    putRow(g, 15, 19, 25, 'L'); putRow(g, 16, 19, 25, 'L');
    fillGround(g, 26, 40, 'D');
    putRow(g, 15, 41, 49, 'L'); putRow(g, 16, 41, 49, 'L');
    fillGround(g, 50, 68, 'D');
    putRow(g, 15, 69, 77, 'L'); putRow(g, 16, 69, 77, 'L');
    fillGround(g, 78, 92, 'D');
    // Final bridge over lava lake
    putRow(g, 15, 93, 114, 'L'); putRow(g, 16, 93, 114, 'L');
    fillGround(g, 115, 123, 'D');

    // Floating platforms over lava
    putRow(g, 11, 20, 24, 'S');
    putRow(g, 11, 42, 48, 'S');
    g[8][45] = 'F';
    putRow(g, 11, 70, 76, 'S');
    putCoinArc(g, 71, 7, 5);

    // Final bridge ('X') leading to Golden Axe
    putRow(g, 12, 95, 112, 'X');
    g[11][113] = 'S';

    // Blocks & power-ups
    g[10][11] = 'M';
    g[10][13] = '?';
    putRow(g, 10, 30, 34, 'B');
    g[10][32] = 'F';
    putCoinArc(g, 28, 6, 5);

    // Castle hazards & enemies
    const p1 = putPipe(g, 35, 2, true);
    if (p1) enemies.push({ kind: 'piranha', col: p1.col, topRow: p1.topRow });
    enemies.push({ kind: 'goomba', col: 15, row: 13 });
    enemies.push({ kind: 'koopa', col: 29, row: 13 });
    enemies.push({ kind: 'koopa', col: 54, row: 13 });

    const checkpointCol = 60;
    g[13][checkpointCol] = 'C';
    g[10][57] = 'M';

    enemies.push({ kind: 'goomba', col: 65, row: 13 });
    enemies.push({ kind: 'koopa', col: 82, row: 13 });
    enemies.push({ kind: 'goomba', col: 87, row: 13 });
    enemies.push({ kind: 'koopa', col: 103, row: 11 });

    const p2 = putPipe(g, 89, 2, true);
    if (p2) enemies.push({ kind: 'piranha', col: p2.col, topRow: p2.topRow });

    const flagCol = 113; // Golden Axe pedestal
    const castleCol = 118;

    return {
      id: '1-4',
      num: 4,
      name: 'Castillo de Lava',
      theme: 'castle',
      cols,
      grid: g,
      enemies,
      checkpointCol,
      flagCol,
      castleCol,
      goalKind: 'axe',
      spawnCol: 3,
      spawnRow: 13
    };
  }

  const LEVELS = [buildLevel1(), buildLevel2(), buildLevel3(), buildLevel4()];

  const SOLID_TILES = new Set(['#', 'u', 'D', 'S', 'B', '?', 'M', 'F', 'U', 'P', 'Q', 'p', 'q', 'X']);
  const ONEWAY_TILES = new Set(['T']);
  const BLOCK_QUESTION = new Set(['?', 'M', 'F']);

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* Retro Web Audio SFX using PV.audio when available (respects mute toggle) */
  function playSfx(name, fallbackBeep) {
    const pvAudio = typeof window !== 'undefined' && window.PV && window.PV.audio;
    if (pvAudio && typeof pvAudio.tone === 'function') {
      if (window.PV.state && window.PV.state.settings && window.PV.state.settings.sfx === false) return;
      if (typeof pvAudio.init === 'function') pvAudio.init();
      switch (name) {
        case 'jump': pvAudio.tone(360, 0.14, 'square', 0.08, 720); break;
        case 'coin':
          pvAudio.tone(988, 0.06, 'square', 0.08);
          pvAudio.tone(1319, 0.14, 'square', 0.08, null, 0.06);
          break;
        case 'block': pvAudio.tone(240, 0.07, 'triangle', 0.1, 140); break;
        case 'break':
          pvAudio.tone(190, 0.08, 'sawtooth', 0.09, 80);
          pvAudio.tone(140, 0.1, 'square', 0.06, 60, 0.04);
          break;
        case 'powerup':
          [392, 523, 659, 784, 1046].forEach((f, i) => pvAudio.tone(f, 0.09, 'square', 0.08, null, i * 0.06));
          break;
        case 'fireball': pvAudio.tone(740, 0.06, 'sawtooth', 0.06, 320); break;
        case 'stomp': pvAudio.tone(420, 0.08, 'square', 0.09, 170); break;
        case 'kick': pvAudio.tone(260, 0.09, 'sawtooth', 0.09, 520); break;
        case 'hurt': pvAudio.tone(320, 0.18, 'sawtooth', 0.1, 110); break;
        case '1up':
          [659, 784, 1319, 1046, 1175, 1568].forEach((f, i) => pvAudio.tone(f, 0.08, 'square', 0.08, null, i * 0.055));
          break;
        case 'checkpoint':
          [523, 659, 784].forEach((f, i) => pvAudio.tone(f, 0.1, 'square', 0.08, null, i * 0.07));
          break;
        case 'flag':
          [392, 523, 659, 784, 1046, 1319].forEach((f, i) => pvAudio.tone(f, 0.13, 'square', 0.09, null, i * 0.085));
          break;
        case 'gameover':
          [392, 330, 262, 196].forEach((f, i) => pvAudio.tone(f, 0.18, 'sawtooth', 0.09, 140, i * 0.14));
          break;
        case 'clear':
          [523, 659, 784, 1046, 1319].forEach((f, i) => pvAudio.tone(f, 0.14, 'square', 0.09, null, i * 0.08));
          break;
        default: break;
      }
      return;
    }
    if (typeof fallbackBeep === 'function') fallbackBeep(name);
  }

  /* Pure deterministic simulation (used by both Solo mode, Online Co-op view & Node tests) */
  function createSim(levelDef, opts) {
    const o = opts || {};
    const def = levelDef || LEVELS[0];
    const grid = def.grid.map(row => row.slice());
    const cols = def.cols;
    const worldW = cols * TILE;
    const worldH = ROWS * TILE;
    const charId = o.characterId === 'luigi' ? 'luigi' : 'mario';
    const spec = CHAR_SPECS[charId];
    const initialPower = (o.power === 'big' || o.power === 'fire') ? o.power : 'small';
    const spawnX = (def.spawnCol || 3) * TILE;
    const spawnY = (def.spawnRow || 13) * TILE;

    const getPlayerHeight = power => {
      const base = power === 'small' ? 28 : 48;
      return base + (charId === 'luigi' ? spec.heightOffset : 0);
    };

    const initH = getPlayerHeight(initialPower);
    const player = {
      id: charId,
      characterId: charId,
      label: spec.name,
      x: spawnX,
      y: spawnY + TILE - initH,
      w: 22,
      h: initH,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: false,
      coyote: 0,
      jumpBuf: 0,
      power: initialPower,
      crouching: false,
      invuln: 0,
      fireCd: 0,
      animState: 'idle',
      animTime: 0,
      stompCombo: 0,
      reachedFlag: false
    };

    const enemies = (def.enemies || []).map((e, index) => {
      if (e.kind === 'piranha') {
        const px = e.col * TILE + TILE - 13;
        const baseY = e.topRow * TILE;
        return {
          index,
          kind: 'piranha',
          x: px,
          y: baseY + 6,
          baseY,
          w: 26,
          h: 34,
          vx: 0,
          vy: 0,
          state: 'piranha',
          phase: index * 1.1,
          alive: true,
          defeated: false
        };
      }
      return {
        index,
        kind: e.kind,
        x: e.col * TILE + 3,
        y: e.row * TILE + (e.kind === 'koopa' ? -4 : 6),
        w: 26,
        h: e.kind === 'koopa' ? 36 : 26,
        vx: -62,
        vy: 0,
        state: 'walk', // walk | shell | shell_moving
        alive: true,
        defeated: false
      };
    });

    const sim = {
      levelDef: def,
      levelId: def.id,
      cols,
      rows: ROWS,
      worldW,
      worldH,
      grid,
      player,
      players: [player], // renderer draws all players in array
      enemies,
      items: [],       // mushrooms & fire flowers
      fireballs: [],   // bouncing fireballs
      remoteFireballs: [],
      particles: [],
      popups: [],
      blockBounces: [], // { c, r, timer }
      spawnX,
      spawnY: spawnY + TILE - initH,
      checkpointActive: false,
      lives: o.lives != null ? o.lives : 3,
      coins: o.coins || 0,
      score: o.score || 0,
      flagReached: false,
      flagY: 3.2 * TILE,
      flagBonus: 0,
      bridgeCollapsed: false,
      coop: !!o.coop,
      time: 0,
      won: false,
      lost: false
    };

    function tileAt(c, r) {
      if (c < 0 || c >= cols || r < 0 || r >= ROWS) return ' ';
      return grid[r][c];
    }

    function isSolid(c, r) {
      if (c < 0) return true;
      if (c >= cols) return true;
      if (r < 0) return false;
      if (r >= ROWS) return false;
      return SOLID_TILES.has(grid[r][c]);
    }

    // Ground the player immediately on spawn if standing on a solid tile (allows frame-1 jump)
    if (isSolid(Math.floor((player.x + player.w * 0.5) / TILE), Math.floor((player.y + player.h) / TILE))) {
      player.onGround = true;
      player.coyote = 0.11;
    }

    function addPopup(x, y, text, color) {
      sim.popups.push({ x, y, text, color: color || '#FFFFFF', life: 0.85 });
    }

    function spawnBurst(x, y, color, count, speed) {
      const sp = speed || 180;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const v = sp * (0.45 + Math.random() * 0.65);
        sim.particles.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
          life: 0.45 + Math.random() * 0.25, color, size: 5
        });
      }
    }

    function awardCoin(amount, x, y, events, extra) {
      sim.coins += amount;
      sim.score += 100 * amount;
      addPopup(x, y, '+100', '#FDE047');
      events.push({ type: 'coin', ...(extra || {}) });
      if (sim.coins >= 100) {
        sim.coins -= 100;
        sim.lives = Math.min(9, sim.lives + 1);
        addPopup(x, y - 18, '1-UP!', '#4ADE80');
        events.push({ type: '1up' });
      }
    }

    function setPower(nextPower, events) {
      const prevH = player.h;
      player.power = nextPower;
      player.h = getPlayerHeight(nextPower);
      player.y -= (player.h - prevH);
      if (events) events.push({ type: 'powerup', power: nextPower });
    }

    function bumpEnemiesAboveBlock(c, r, events) {
      const bx = c * TILE;
      const by = r * TILE;
      for (const e of enemies) {
        if (!e.alive || e.kind === 'piranha') continue;
        if (e.x + e.w > bx && e.x < bx + TILE && e.y + e.h >= by - 10 && e.y + e.h <= by + 6) {
          e.alive = false;
          e.defeated = true;
          sim.score += 200;
          spawnBurst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#F59E0B', 6, 150);
          addPopup(e.x + e.w * 0.5, e.y, '+200', '#FDE047');
          events.push({ type: 'stomp', enemyIndex: e.index, kind: e.kind });
        }
      }
    }

    function hitBlock(c, r, events) {
      const ch = tileAt(c, r);
      sim.blockBounces.push({ c, r, timer: 0.16 });
      const bx = c * TILE + TILE * 0.5;
      const by = r * TILE;

      if (ch === '?') {
        grid[r][c] = 'U';
        awardCoin(1, bx, by - 10, events, { block: true, c, r, itemKind: 'coin' });
        spawnBurst(bx, by - 8, '#FACC15', 5, 130);
        bumpEnemiesAboveBlock(c, r, events);
      } else if (ch === 'M' || ch === 'F') {
        grid[r][c] = 'U';
        const kind = (ch === 'F' || player.power !== 'small') ? 'flower' : 'mushroom';
        sim.items.push({
          kind,
          x: c * TILE + 3,
          y: r * TILE - 26,
          w: 26,
          h: 26,
          vx: kind === 'mushroom' ? 78 : 0,
          vy: -110,
          active: true
        });
        sim.score += 200;
        events.push({ type: 'block', block: true, c, r, itemKind: kind });
        bumpEnemiesAboveBlock(c, r, events);
      } else if (ch === 'B') {
        bumpEnemiesAboveBlock(c, r, events);
        if (player.power === 'big' || player.power === 'fire') {
          grid[r][c] = ' ';
          sim.score += 50;
          spawnBurst(bx, by + TILE * 0.5, '#C2410C', 6, 220);
          events.push({ type: 'break', c, r });
        } else {
          events.push({ type: 'block', c, r });
        }
      } else {
        events.push({ type: 'block', c, r });
      }
    }

    function shootFireball(events) {
      if (player.power !== 'fire' || player.fireCd > 0) return false;
      const activeCount = sim.fireballs.filter(f => f.alive).length;
      if (activeCount >= 2) return false;
      player.fireCd = 0.24;
      const fb = {
        x: player.x + (player.facing > 0 ? player.w : -10),
        y: player.y + 14,
        w: 12,
        h: 12,
        vx: player.facing * 420,
        vy: 140,
        alive: true,
        life: 2.2
      };
      sim.fireballs.push(fb);
      events.push({ type: 'fireball', x: fb.x, y: fb.y, dir: player.facing });
      return true;
    }

    function hurtPlayer(instantKill, events) {
      if (player.invuln > 0 && !instantKill) return;
      if (!instantKill && (player.power === 'big' || player.power === 'fire')) {
        setPower('small', null);
        player.invuln = 2.0;
        spawnBurst(player.x + player.w * 0.5, player.y + player.h * 0.5, '#F8FAFC', 8, 160);
        events.push({ type: 'hurt', instantKill: false, newPower: 'small' });
        return;
      }
      if (sim.coop) {
        player.invuln = 2.0;
        events.push({ type: 'coopHurt', instantKill: true, newPower: 'small' });
        return;
      }
      sim.lives = Math.max(0, sim.lives - 1);
      events.push({ type: 'hurt', instantKill: true, newPower: 'small' });
      if (sim.lives <= 0) {
        sim.lost = true;
        events.push({ type: 'gameover', score: sim.score });
      } else {
        respawnPlayer();
      }
    }

    function respawnPlayer() {
      player.power = 'small';
      player.h = getPlayerHeight('small');
      player.x = sim.spawnX;
      player.y = sim.spawnY;
      player.vx = 0;
      player.vy = 0;
      player.invuln = 2.0;
      player.onGround = isSolid(Math.floor((player.x + player.w * 0.5) / TILE), Math.floor((player.y + player.h) / TILE));
      player.coyote = player.onGround ? 0.11 : 0;
      player.crouching = false;
    }

    function rectsOverlap(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    function step(dt, input) {
      const events = [];
      const inp = input || {};
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      if (safeDt === 0 || sim.lost || sim.won) return events;

      sim.time += safeDt;
      if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - safeDt);
      if (player.fireCd > 0) player.fireCd = Math.max(0, player.fireCd - safeDt);

      // Block bounce animations
      for (let i = sim.blockBounces.length - 1; i >= 0; i--) {
        sim.blockBounces[i].timer -= safeDt;
        if (sim.blockBounces[i].timer <= 0) sim.blockBounces.splice(i, 1);
      }

      // If flagpole already reached in solo mode, slide down & finish
      if (player.reachedFlag && !sim.coop) {
        if (sim.flagY < 13 * TILE) sim.flagY = Math.min(13 * TILE, sim.flagY + 210 * safeDt);
        player.y = Math.min(13 * TILE + TILE - player.h, player.y + 180 * safeDt);
        player.vx = 0;
        player.vy = 0;
        player.animState = 'victory';
        if (sim.flagY >= 13 * TILE - 2) {
          sim.won = true;
          events.push({ type: 'levelComplete', score: sim.score, levelId: sim.levelId });
        }
        return events;
      }

      // Horizontal input & skidding physics
      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      player.crouching = !!(inp.down && player.onGround && player.power !== 'small');
      const maxSpd = inp.run ? spec.maxRun : spec.maxWalk;

      if (inp.firePressed) shootFireball(events);

      let skidding = false;
      if (dir !== 0 && !player.crouching) {
        player.facing = dir;
        if (player.onGround && ((dir > 0 && player.vx < -90) || (dir < 0 && player.vx > 90))) {
          skidding = true;
          player.vx += dir * spec.skidDecel * safeDt;
          if (Math.random() < 0.35) {
            sim.particles.push({ x: player.x + player.w * 0.5, y: player.y + player.h, vx: -dir * 45, vy: -30, life: 0.22, color: '#E2E8F0', size: 4 });
          }
        } else {
          const acc = player.onGround ? spec.accelGround : spec.accelAir;
          player.vx += dir * acc * safeDt;
        }
        player.vx = clamp(player.vx, -maxSpd, maxSpd);
      } else {
        const dec = player.onGround ? spec.friction : 220;
        if (Math.abs(player.vx) <= dec * safeDt) player.vx = 0;
        else player.vx -= Math.sign(player.vx) * dec * safeDt;
      }

      // Coyote time & jump buffering
      if (player.onGround) player.coyote = 0.11;
      else player.coyote = Math.max(0, player.coyote - safeDt);
      if (inp.jumpPressed) player.jumpBuf = 0.12;
      else player.jumpBuf = Math.max(0, player.jumpBuf - safeDt);

      if (player.jumpBuf > 0 && player.coyote > 0) {
        player.vy = spec.jumpVel;
        player.onGround = false;
        player.coyote = 0;
        player.jumpBuf = 0;
        events.push({ type: 'jump' });
      }

      // Variable jump height (higher gravity when releasing jump early)
      const grav = (!inp.jumpHeld && player.vy < -140) ? spec.gravity * 1.95 : spec.gravity;
      player.vy = Math.min(820, player.vy + grav * safeDt);

      // Horizontal move & solid tile resolution
      player.x += player.vx * safeDt;
      if (player.x < 0) { player.x = 0; player.vx = 0; }
      if (player.x + player.w > worldW) { player.x = worldW - player.w; player.vx = 0; }

      const rTop = Math.floor((player.y + 2) / TILE);
      const rBot = Math.floor((player.y + player.h - 2) / TILE);
      if (player.vx > 0) {
        const cRight = Math.floor((player.x + player.w) / TILE);
        for (let r = rTop; r <= rBot; r++) {
          if (isSolid(cRight, r)) {
            player.x = cRight * TILE - player.w;
            player.vx = 0;
            break;
          }
        }
      } else if (player.vx < 0) {
        const cLeft = Math.floor(player.x / TILE);
        for (let r = rTop; r <= rBot; r++) {
          if (isSolid(cLeft, r)) {
            player.x = (cLeft + 1) * TILE;
            player.vx = 0;
            break;
          }
        }
      }

      // Vertical move & solid / one-way / block-hit resolution
      const prevBottom = player.y + player.h;
      player.y += player.vy * safeDt;
      player.onGround = false;

      const cL = Math.floor((player.x + 2) / TILE);
      const cR = Math.floor((player.x + player.w - 2) / TILE);
      if (player.vy >= 0) {
        const rFoot = Math.floor((player.y + player.h) / TILE);
        for (let c = cL; c <= cR; c++) {
          const ch = tileAt(c, rFoot);
          const onewayHit = ONEWAY_TILES.has(ch) && prevBottom <= rFoot * TILE + 8;
          if (isSolid(c, rFoot) || onewayHit) {
            player.y = rFoot * TILE - player.h;
            player.vy = 0;
            player.onGround = true;
            player.stompCombo = 0;
            break;
          }
        }
      } else {
        const rHead = Math.floor(player.y / TILE);
        for (let c = cL; c <= cR; c++) {
          if (isSolid(c, rHead)) {
            player.y = (rHead + 1) * TILE;
            player.vy = 0;
            hitBlock(c, rHead, events);
            break;
          }
        }
      }

      // Animation state
      if (!player.onGround) player.animState = player.vy < 0 ? 'jump' : 'fall';
      else if (player.crouching) player.animState = 'crouch';
      else if (skidding) player.animState = 'skid';
      else if (Math.abs(player.vx) > 210) player.animState = 'run';
      else if (Math.abs(player.vx) > 12) player.animState = 'walk';
      else player.animState = 'idle';
      player.animTime += safeDt * (player.animState === 'run' ? 14 : (player.animState === 'walk' ? 9 : 4));

      // Floating coins & checkpoint & lava
      const pTop = Math.max(0, Math.floor(player.y / TILE));
      const pBot = Math.min(ROWS - 1, Math.floor((player.y + player.h) / TILE));
      for (let r = pTop; r <= pBot; r++) {
        for (let c = cL; c <= cR; c++) {
          const ch = tileAt(c, r);
          if (ch === 'o') {
            grid[r][c] = ' ';
            awardCoin(1, c * TILE + 16, r * TILE + 8, events, { c, r });
          } else if (ch === 'C' && !sim.checkpointActive) {
            sim.checkpointActive = true;
            sim.spawnX = c * TILE;
            sim.spawnY = r * TILE + TILE - player.h;
            addPopup(c * TILE + 16, r * TILE - 18, 'CHECKPOINT', '#67E8F9');
            events.push({ type: 'checkpoint', x: sim.spawnX, y: sim.spawnY });
          } else if (ch === 'L') {
            hurtPlayer(true, events);
            return events;
          }
        }
      }

      // Flagpole / Golden Axe goal detection
      const flagX = def.flagCol * TILE;
      if (!player.reachedFlag && player.x + player.w >= flagX + 6 && player.x <= flagX + TILE + 6) {
        if (def.goalKind === 'axe') {
          sim.bridgeCollapsed = true;
          for (let c = 95; c <= 112; c++) grid[12][c] = ' ';
        }
        const heightRatio = clamp(1 - (player.y / (13 * TILE)), 0, 1);
        const bonus = heightRatio > 0.85 ? 5000 : (heightRatio > 0.65 ? 2000 : (heightRatio > 0.4 ? 1000 : (heightRatio > 0.2 ? 400 : 100)));
        sim.flagBonus = Math.max(sim.flagBonus, bonus);
        sim.score += bonus;
        sim.flagReached = true;
        player.reachedFlag = true;
        addPopup(flagX, player.y - 16, '+' + bonus, '#FDE047');
        events.push({ type: 'flag', heightBonus: bonus, levelId: sim.levelId });
      }

      // Bottomless pit
      if (player.y > worldH + 48) {
        hurtPlayer(true, events);
        return events;
      }

      // Update power-up items (Mushrooms & Fire Flowers)
      for (let i = sim.items.length - 1; i >= 0; i--) {
        const it = sim.items[i];
        if (!it.active) { sim.items.splice(i, 1); continue; }
        if (it.kind === 'mushroom') {
          it.vy = Math.min(600, it.vy + 1100 * safeDt);
          it.x += it.vx * safeDt;
          const ic = Math.floor((it.vx > 0 ? it.x + it.w : it.x) / TILE);
          const ir = Math.floor((it.y + it.h * 0.5) / TILE);
          if (isSolid(ic, ir)) it.vx = -it.vx;
          it.y += it.vy * safeDt;
          const irFoot = Math.floor((it.y + it.h) / TILE);
          const icMid = Math.floor((it.x + it.w * 0.5) / TILE);
          if (isSolid(icMid, irFoot) || ONEWAY_TILES.has(tileAt(icMid, irFoot))) {
            it.y = irFoot * TILE - it.h;
            it.vy = 0;
          }
        }
        if (rectsOverlap(player, it)) {
          it.active = false;
          sim.score += 1000;
          const nextPow = it.kind === 'flower' ? 'fire' : (player.power === 'small' ? 'big' : player.power);
          setPower(nextPow, events);
          addPopup(it.x + 12, it.y - 12, nextPow === 'fire' ? '¡FUEGO!' : '¡SÚPER!', '#FDE047');
        }
      }

      // Update fireballs (bounce on ground, explode on walls & enemies)
      for (let i = sim.fireballs.length - 1; i >= 0; i--) {
        const fb = sim.fireballs[i];
        fb.life -= safeDt;
        if (!fb.alive || fb.life <= 0 || fb.y > worldH + 40) {
          sim.fireballs.splice(i, 1);
          continue;
        }
        fb.vy = Math.min(540, fb.vy + 1500 * safeDt);
        fb.x += fb.vx * safeDt;
        const fc = Math.floor((fb.vx > 0 ? fb.x + fb.w : fb.x) / TILE);
        const fr = Math.floor((fb.y + fb.h * 0.5) / TILE);
        if (isSolid(fc, fr)) {
          fb.alive = false;
          spawnBurst(fb.x + 6, fb.y + 6, '#F97316', 5, 130);
          continue;
        }
        fb.y += fb.vy * safeDt;
        const frBot = Math.floor((fb.y + fb.h) / TILE);
        const fcMid = Math.floor((fb.x + fb.w * 0.5) / TILE);
        if (fb.vy > 0 && (isSolid(fcMid, frBot) || ONEWAY_TILES.has(tileAt(fcMid, frBot)))) {
          fb.y = frBot * TILE - fb.h;
          fb.vy = -340;
        }
        for (const e of enemies) {
          if (!e.alive) continue;
          if (rectsOverlap(fb, e)) {
            fb.alive = false;
            e.alive = false;
            e.defeated = true;
            sim.score += 200;
            spawnBurst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#FB923C', 8, 170);
            addPopup(e.x + e.w * 0.5, e.y, '+200', '#FDE047');
            events.push({ type: 'stomp', enemyIndex: e.index, kind: e.kind, byFire: true });
            break;
          }
        }
      }

      // Remote fireballs (visual only)
      for (let i = sim.remoteFireballs.length - 1; i >= 0; i--) {
        const fb = sim.remoteFireballs[i];
        fb.life -= safeDt;
        if (fb.life <= 0) { sim.remoteFireballs.splice(i, 1); continue; }
        fb.vy = Math.min(540, fb.vy + 1500 * safeDt);
        fb.x += fb.vx * safeDt;
        fb.y += fb.vy * safeDt;
        const frBot = Math.floor((fb.y + 12) / TILE);
        const fcMid = Math.floor((fb.x + 6) / TILE);
        if (fb.vy > 0 && isSolid(fcMid, frBot)) {
          fb.y = frBot * TILE - 12;
          fb.vy = -340;
        }
      }

      // Update enemies
      for (const e of enemies) {
        if (!e.alive) continue;
        if (e.kind === 'piranha') {
          const distToPlayer = Math.abs((player.x + player.w * 0.5) - (e.x + e.w * 0.5));
          const wave = Math.sin(sim.time * 1.9 + e.phase);
          const emerge = (distToPlayer < 46 && e.y >= e.baseY + 2) ? 0 : clamp((wave + 0.15) * 1.25, 0, 1);
          e.y = e.baseY + 8 - emerge * 36;
          if (emerge > 0.25 && rectsOverlap(player, e)) {
            hurtPlayer(false, events);
          }
          continue;
        }

        if (e.state === 'walk' || e.state === 'shell_moving') {
          e.vy = Math.min(600, e.vy + 1200 * safeDt);
          e.x += e.vx * safeDt;
          const ec = Math.floor((e.vx > 0 ? e.x + e.w : e.x) / TILE);
          const er = Math.floor((e.y + e.h * 0.5) / TILE);
          if (e.x <= 0 || isSolid(ec, er)) {
            e.vx = -e.vx;
            e.x = clamp(e.x, 1, worldW - e.w - 1);
          }
          e.y += e.vy * safeDt;
          const erFoot = Math.floor((e.y + e.h) / TILE);
          const ecMid = Math.floor((e.x + e.w * 0.5) / TILE);
          if (isSolid(ecMid, erFoot) || ONEWAY_TILES.has(tileAt(ecMid, erFoot))) {
            e.y = erFoot * TILE - e.h;
            e.vy = 0;
          }
          if (e.y > worldH + 40) { e.alive = false; continue; }
        }

        // Moving Koopa shell sweeps other enemies
        if (e.state === 'shell_moving') {
          for (const other of enemies) {
            if (other === e || !other.alive) continue;
            if (rectsOverlap(e, other)) {
              other.alive = false;
              other.defeated = true;
              sim.score += 200;
              spawnBurst(other.x + other.w * 0.5, other.y + other.h * 0.5, '#22C55E', 7, 170);
              addPopup(other.x + other.w * 0.5, other.y, '+200', '#86EFAC');
              events.push({ type: 'stomp', enemyIndex: other.index, kind: other.kind, byShell: true });
            }
          }
        }

        // Player collision with Goomba / Koopa
        if (rectsOverlap(player, e)) {
          const stomping = player.vy > 0 && (player.y + player.h - player.vy * safeDt) <= e.y + 14;
          if (stomping) {
            player.vy = -420;
            player.onGround = false;
            player.stompCombo = Math.min(4, player.stompCombo + 1);
            const pts = [100, 200, 400, 800][player.stompCombo - 1] || 100;
            if (e.kind === 'goomba') {
              e.alive = false;
              e.defeated = true;
              sim.score += pts;
              spawnBurst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#A16207', 6, 150);
              addPopup(e.x + e.w * 0.5, e.y, '+' + pts, '#FDE047');
              events.push({ type: 'stomp', enemyIndex: e.index, kind: 'goomba', bonus: pts });
            } else if (e.kind === 'koopa') {
              if (e.state === 'walk') {
                e.state = 'shell';
                e.vx = 0;
                e.y += (e.h - 24);
                e.h = 24;
                sim.score += pts;
                addPopup(e.x + e.w * 0.5, e.y, '+' + pts, '#86EFAC');
                events.push({ type: 'shell', enemyIndex: e.index, state: 'shell' });
              } else if (e.state === 'shell') {
                e.state = 'shell_moving';
                e.vx = (player.x < e.x ? 1 : -1) * 420;
                e.x += Math.sign(e.vx) * 6;
                events.push({ type: 'kick', enemyIndex: e.index, x: e.x, y: e.y, vx: e.vx });
              } else {
                e.state = 'shell';
                e.vx = 0;
                events.push({ type: 'shell', enemyIndex: e.index, state: 'shell' });
              }
            }
          } else if (e.kind === 'koopa' && e.state === 'shell') {
            // Side touch kicks stationary shell
            e.state = 'shell_moving';
            e.vx = (player.x < e.x ? 1 : -1) * 420;
            e.x += Math.sign(e.vx) * 12;
            player.invuln = 0.2;
            events.push({ type: 'kick', enemyIndex: e.index, x: e.x, y: e.y, vx: e.vx });
          } else {
            hurtPlayer(false, events);
          }
        }
      }

      // Particles & popups
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const pt = sim.particles[i];
        pt.life -= safeDt;
        pt.vy += 650 * safeDt;
        pt.x += pt.vx * safeDt;
        pt.y += pt.vy * safeDt;
        if (pt.life <= 0) sim.particles.splice(i, 1);
      }
      for (let i = sim.popups.length - 1; i >= 0; i--) {
        const pop = sim.popups[i];
        pop.life -= safeDt;
        pop.y -= 38 * safeDt;
        if (pop.life <= 0) sim.popups.splice(i, 1);
      }

      return events;
    }

    function applyShared(sh) {
      if (!sh || typeof sh !== 'object') return;
      if (Array.isArray(sh.collectedCoins)) {
        for (const k of sh.collectedCoins) {
          const [c, r] = String(k).split(',').map(Number);
          if (grid[r] && grid[r][c] === 'o') grid[r][c] = ' ';
        }
      }
      if (Array.isArray(sh.usedBlocks)) {
        for (const k of sh.usedBlocks) {
          const [c, r] = String(k).split(',').map(Number);
          if (grid[r] && BLOCK_QUESTION.has(grid[r][c])) grid[r][c] = 'U';
        }
      }
      if (Array.isArray(sh.brokenBlocks)) {
        for (const k of sh.brokenBlocks) {
          const [c, r] = String(k).split(',').map(Number);
          if (grid[r] && grid[r][c] === 'B') grid[r][c] = ' ';
        }
      }
      if (Array.isArray(sh.defeatedEnemies)) {
        for (const idx of sh.defeatedEnemies) {
          const e = enemies[idx];
          if (e) { e.alive = false; e.defeated = true; }
        }
      }
      if (sh.checkpoint && Number.isFinite(sh.checkpoint.x) && Number.isFinite(sh.checkpoint.y)) {
        sim.checkpointActive = true;
        sim.spawnX = sh.checkpoint.x;
        sim.spawnY = sh.checkpoint.y;
      }
    }

    return { sim, step, respawnPlayer, applyShared, addPopup, spawnBurst, setPower, shootFireball };
  }

  /* Retro Arcade Canvas Renderer */
  function createRenderer(width, height) {
    const rw = width || W;
    const rh = height || H;

    function drawCharacter(ctx, actor, camX, timeNow) {
      if (!actor) return;
      if (actor.invuln > 0 && Math.floor(timeNow * 14) % 2 === 0) return;
      const spec = CHAR_SPECS[actor.characterId === 'luigi' ? 'luigi' : 'mario'];
      const isFire = actor.power === 'fire';
      const cap = isFire ? spec.capFire : spec.cap;
      const shirt = isFire ? spec.shirtFire : spec.shirt;
      const overalls = isFire ? spec.overallsFire : spec.overalls;

      const cx = Math.round(actor.x - camX + actor.w * 0.5);
      const bottomY = Math.round(actor.y + actor.h);
      const h = actor.crouching ? Math.max(22, Math.round(actor.h * 0.62)) : actor.h;
      const topY = bottomY - h;

      ctx.save();
      ctx.translate(cx, 0);
      ctx.scale(actor.facing < 0 ? -1 : 1, 1);

      const walkSwing = (actor.animState === 'walk' || actor.animState === 'run') ? Math.sin(actor.animTime) * 4 : 0;

      // Shoes
      ctx.fillStyle = '#5C2C16';
      ctx.fillRect(-10 - walkSwing, bottomY - 6, 10, 6);
      ctx.fillRect(1 + walkSwing, bottomY - 6, 10, 6);

      // Overalls body
      const bodyTop = topY + Math.round(h * 0.44);
      ctx.fillStyle = overalls;
      ctx.fillRect(-9, bodyTop, 18, Math.max(10, bottomY - bodyTop - 5));
      // Shirt sleeves
      ctx.fillStyle = shirt;
      ctx.fillRect(-12, bodyTop, 5, 10);
      ctx.fillRect(7, bodyTop, 5, 10);
      // Gold buttons
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(-5, bodyTop + 2, 3, 3);
      ctx.fillRect(2, bodyTop + 2, 3, 3);

      // Head
      const headH = Math.round(h * 0.36);
      const headY = topY + 6;
      ctx.fillStyle = '#FDBA74';
      ctx.fillRect(-8, headY, 16, headH);
      // Eye & mustache
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(3, headY + 3, 3, 4);
      ctx.fillRect(1, headY + headH - 4, 9, 3);

      // Classic cap & visor
      ctx.fillStyle = cap;
      ctx.fillRect(-9, topY, 18, 7);
      ctx.fillRect(-3, topY + 4, 15, 4);
      // M / L badge
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-2, topY + 1, 5, 4);

      ctx.restore();

      // Label tag in co-op
      if (actor.showTag) {
        ctx.font = 'bold 9px "Silkscreen", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(cx - 24, topY - 17, 48, 13);
        ctx.fillStyle = spec.cap;
        ctx.fillText(actor.label || spec.name, cx, topY - 7);
        ctx.textAlign = 'left';
      }
    }

    function render(ctx, sim, camX, timeNow) {
      const theme = sim.levelDef.theme || 'overworld';
      // 1. Background sky
      if (theme === 'underground') {
        ctx.fillStyle = '#081228';
      } else if (theme === 'sky') {
        const g = ctx.createLinearGradient(0, 0, 0, rh);
        g.addColorStop(0, '#38BDF8'); g.addColorStop(1, '#BAE6FD');
        ctx.fillStyle = g;
      } else if (theme === 'castle') {
        const g = ctx.createLinearGradient(0, 0, 0, rh);
        g.addColorStop(0, '#111827'); g.addColorStop(1, '#2B1418');
        ctx.fillStyle = g;
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, rh);
        g.addColorStop(0, '#5C94FC'); g.addColorStop(1, '#93C5FD');
        ctx.fillStyle = g;
      }
      ctx.fillRect(0, 0, rw, rh);

      // Parallax clouds & hills for daylight levels
      if (theme === 'overworld' || theme === 'sky') {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        for (let i = 0; i < 12; i++) {
          const cx = ((i * 290) - camX * 0.35) % (rw + 220) - 80;
          const cy = 62 + (i % 3) * 38;
          ctx.fillRect(cx, cy, 58, 20);
          ctx.fillRect(cx + 12, cy - 12, 34, 14);
        }
        if (theme === 'overworld') {
          ctx.fillStyle = '#15803D';
          for (let i = 0; i < 10; i++) {
            const hx = ((i * 340) - camX * 0.25) % (rw + 320) - 100;
            ctx.beginPath();
            ctx.arc(hx, 14 * TILE, 86, Math.PI, 0);
            ctx.fill();
          }
        }
      }

      const startC = Math.max(0, Math.floor(camX / TILE) - 1);
      const endC = Math.min(sim.cols - 1, Math.ceil((camX + rw) / TILE) + 1);
      const bounceMap = new Map(sim.blockBounces.map(b => [b.c + ',' + b.r, Math.sin((b.timer / 0.16) * Math.PI) * 8]));

      // 2. Tiles
      for (let r = 0; r < ROWS; r++) {
        for (let c = startC; c <= endC; c++) {
          const ch = sim.grid[r][c];
          if (ch === ' ') continue;
          const x = Math.round(c * TILE - camX);
          const offY = bounceMap.get(c + ',' + r) || 0;
          const y = Math.round(r * TILE - offY);

          if (ch === '#') {
            ctx.fillStyle = r === 14 ? '#22C55E' : '#B45309';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.fillStyle = r === 14 ? '#86EFAC' : '#D97706';
            ctx.fillRect(x + 2, y + 2, TILE - 4, 6);
            ctx.strokeStyle = 'rgba(0,0,0,0.22)';
            ctx.strokeRect(x, y, TILE, TILE);
          } else if (ch === 'u') {
            ctx.fillStyle = '#1E3A8A';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.strokeStyle = '#60A5FA';
            ctx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2);
          } else if (ch === 'D') {
            ctx.fillStyle = '#374151';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.fillStyle = '#4B5563';
            ctx.fillRect(x + 2, y + 2, TILE - 4, 8);
            ctx.strokeStyle = '#111827';
            ctx.strokeRect(x, y, TILE, TILE);
          } else if (ch === 'S') {
            ctx.fillStyle = theme === 'castle' ? '#64748B' : '#A16207';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.fillRect(x + 2, y + 2, TILE - 4, 4);
            ctx.strokeStyle = 'rgba(0,0,0,0.35)';
            ctx.strokeRect(x, y, TILE, TILE);
          } else if (ch === 'B') {
            ctx.fillStyle = theme === 'underground' ? '#2563EB' : '#C2410C';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.strokeStyle = '#1E293B';
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, TILE, TILE);
            ctx.beginPath();
            ctx.moveTo(x, y + 16); ctx.lineTo(x + TILE, y + 16);
            ctx.moveTo(x + 16, y); ctx.lineTo(x + 16, y + 16);
            ctx.moveTo(x + 8, y + 16); ctx.lineTo(x + 8, y + 32);
            ctx.stroke();
            ctx.lineWidth = 1;
          } else if (ch === '?' || ch === 'M' || ch === 'F') {
            const pulse = Math.sin(timeNow * 6) > 0;
            ctx.fillStyle = pulse ? '#FACC15' : '#EAB308';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.strokeStyle = '#78350F';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2);
            ctx.fillStyle = '#78350F';
            ctx.font = 'bold 18px "Silkscreen", monospace';
            ctx.textAlign = 'center';
            ctx.fillText('?', x + 16, y + 23);
            ctx.textAlign = 'left';
            ctx.lineWidth = 1;
          } else if (ch === 'U') {
            ctx.fillStyle = theme === 'underground' ? '#1E40AF' : '#78350F';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.strokeStyle = 'rgba(0,0,0,0.45)';
            ctx.strokeRect(x, y, TILE, TILE);
          } else if (ch === 'P' || ch === 'Q' || ch === 'p' || ch === 'q') {
            ctx.fillStyle = '#16A34A';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.fillStyle = '#4ADE80';
            ctx.fillRect(x + 4, y, 7, TILE);
            ctx.fillStyle = '#14532D';
            ctx.fillRect(x + TILE - 6, y, 6, TILE);
            if (ch === 'P' || ch === 'Q') {
              ctx.fillStyle = '#22C55E';
              ctx.fillRect(x - (ch === 'P' ? 3 : 0), y, TILE + 3, 10);
              ctx.strokeStyle = '#14532D';
              ctx.strokeRect(x - (ch === 'P' ? 3 : 0), y, TILE + 3, 10);
            }
          } else if (ch === 'T') {
            ctx.fillStyle = '#F59E0B';
            ctx.fillRect(x, y, TILE, 11);
            ctx.fillStyle = '#FEF08A';
            ctx.fillRect(x, y, TILE, 3);
            ctx.fillStyle = '#92400E';
            ctx.fillRect(x, y + 8, TILE, 3);
          } else if (ch === 'X') {
            ctx.fillStyle = '#CA8A04';
            ctx.fillRect(x, y, TILE, 12);
            ctx.fillStyle = '#FDE047';
            ctx.fillRect(x + 2, y + 2, TILE - 4, 4);
          } else if (ch === 'L') {
            const wave = Math.sin(timeNow * 5 + c) * 3;
            ctx.fillStyle = '#EA580C';
            ctx.fillRect(x, y + wave, TILE, TILE + 8);
            ctx.fillStyle = '#FACC15';
            ctx.fillRect(x, y + wave, TILE, 5);
          } else if (ch === 'o') {
            const spin = 5 + Math.abs(Math.sin(timeNow * 5 + c * 0.7)) * 6;
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.ellipse(x + 16, y + 16, spin, 11, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FEF9C3';
            ctx.fillRect(x + 14, y + 9, 3, 12);
          } else if (ch === 'C') {
            ctx.fillStyle = '#CBD5E1';
            ctx.fillRect(x + 14, y - 30, 4, 62);
            ctx.fillStyle = sim.checkpointActive ? '#22C55E' : '#38BDF8';
            ctx.fillRect(x + 18, y - 28, 22, 16);
          }
        }
      }

      // 3. Flagpole / Golden Axe & Castle
      const fx = Math.round(sim.levelDef.flagCol * TILE - camX);
      if (sim.levelDef.goalKind === 'axe') {
        if (!sim.flagReached) {
          ctx.fillStyle = '#FACC15';
          ctx.fillRect(fx + 6, 9.6 * TILE, 22, 16);
          ctx.fillStyle = '#92400E';
          ctx.fillRect(fx + 14, 10 * TILE, 5, 22);
        }
      } else {
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(fx + 14, 3 * TILE, 5, 10 * TILE);
        ctx.fillStyle = '#22C55E';
        ctx.beginPath(); ctx.arc(fx + 16, 3 * TILE, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#E52521';
        ctx.fillRect(fx - 26, Math.round(sim.flagY), 40, 26);
      }

      // Castle
      const castX = Math.round(sim.levelDef.castleCol * TILE - camX);
      ctx.fillStyle = theme === 'castle' ? '#475569' : '#B45309';
      ctx.fillRect(castX, 9 * TILE, 128, 5 * TILE);
      ctx.fillRect(castX + 26, 7 * TILE, 76, 2 * TILE);
      ctx.fillStyle = '#0F172A';
      ctx.beginPath(); ctx.arc(castX + 64, 13 * TILE, 22, Math.PI, 0); ctx.fill();
      ctx.fillRect(castX + 42, 13 * TILE, 44, TILE);

      // 4. Items (Super Mushroom & Fire Flower)
      for (const it of sim.items) {
        const ix = Math.round(it.x - camX), iy = Math.round(it.y);
        if (it.kind === 'mushroom') {
          ctx.fillStyle = '#E52521';
          ctx.beginPath(); ctx.arc(ix + 13, iy + 11, 12, Math.PI, 0); ctx.fill();
          ctx.fillRect(ix + 1, iy + 11, 24, 5);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath(); ctx.arc(ix + 8, iy + 7, 3, 0, Math.PI * 2); ctx.arc(ix + 18, iy + 8, 3, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FEF3C7';
          ctx.fillRect(ix + 6, iy + 15, 14, 11);
        } else {
          ctx.fillStyle = '#22C55E';
          ctx.fillRect(ix + 11, iy + 14, 4, 12);
          ctx.fillStyle = Math.sin(timeNow * 10) > 0 ? '#F97316' : '#FACC15';
          ctx.beginPath(); ctx.arc(ix + 13, iy + 9, 9, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath(); ctx.arc(ix + 13, iy + 9, 4, 0, Math.PI * 2); ctx.fill();
        }
      }

      // 5. Enemies
      for (const e of sim.enemies) {
        if (!e.alive) continue;
        const ex = Math.round(e.x - camX), ey = Math.round(e.y);
        if (ex < -60 || ex > rw + 60) continue;
        if (e.kind === 'goomba') {
          ctx.fillStyle = '#92400E';
          ctx.beginPath(); ctx.arc(ex + 13, ey + 11, 13, Math.PI, 0); ctx.fill();
          ctx.fillRect(ex, ey + 11, 26, 8);
          ctx.fillStyle = '#FDE68A';
          ctx.fillRect(ex + 5, ey + 18, 16, 6);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(ex + 6, ey + 9, 4, 5);
          ctx.fillRect(ex + 16, ey + 9, 4, 5);
          const step = Math.sin(timeNow * 8 + e.index) > 0 ? 2 : -2;
          ctx.fillRect(ex + 2 + step, ey + 22, 8, 5);
          ctx.fillRect(ex + 16 - step, ey + 22, 8, 5);
        } else if (e.kind === 'koopa') {
          if (e.state === 'walk') {
            ctx.fillStyle = '#16A34A';
            ctx.fillRect(ex + 3, ey + 10, 20, 18);
            ctx.fillStyle = '#FDE047';
            ctx.fillRect(ex + 1, ey + 4, 14, 12);
            ctx.fillRect(ex + 4, ey + 28, 18, 8);
          } else {
            ctx.fillStyle = '#16A34A';
            ctx.beginPath(); ctx.arc(ex + 13, ey + 16, 12, Math.PI, 0); ctx.fill();
            ctx.fillRect(ex + 1, ey + 14, 24, 10);
            ctx.fillStyle = '#FEF08A';
            ctx.fillRect(ex + 4, ey + 16, 18, 4);
          }
        } else if (e.kind === 'piranha') {
          ctx.fillStyle = '#16A34A';
          ctx.fillRect(ex + 10, ey + 16, 6, 22);
          ctx.fillStyle = '#DC2626';
          ctx.beginPath(); ctx.arc(ex + 13, ey + 12, 12, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(ex + 6, ey + 8, 4, 4);
          ctx.fillRect(ex + 16, ey + 10, 4, 4);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(ex + 7, ey + 18, 12, 3);
        }
      }

      // 6. Fireballs (local + remote)
      const allFb = sim.fireballs.concat(sim.remoteFireballs);
      for (const fb of allFb) {
        const fx2 = Math.round(fb.x - camX + 6), fy2 = Math.round(fb.y + 6);
        ctx.fillStyle = '#F97316';
        ctx.beginPath(); ctx.arc(fx2, fy2, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath(); ctx.arc(fx2, fy2, 3.5, 0, Math.PI * 2); ctx.fill();
      }

      // 7. Players
      for (const pl of sim.players) {
        drawCharacter(ctx, pl, camX, timeNow);
      }

      // 8. Particles & popups
      for (const pt of sim.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / 0.7);
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x - camX), Math.round(pt.y), pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      ctx.font = 'bold 12px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      for (const pop of sim.popups) {
        ctx.globalAlpha = Math.max(0, pop.life / 0.85);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, Math.round(pop.x - camX), Math.round(pop.y));
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }

    return { render, drawCharacter };
  }

  window.PV_MARIOBROS = { LEVELS, CHAR_SPECS, createSim, createRenderer, playSfx, TILE, W, H };

  /* Solo game mount inside PixelVerse play view */
  GAMES.mariobros = function (container, api) {
    api.hud({ score: true, lives: true, time: false, combo: false, status: true });
    container.innerHTML = `<div class="mb-stage">
      <canvas class="mb-canvas" width="${W}" height="${H}" data-mb="canvas"></canvas>
      <div class="mb-overlay" data-mb="overlay">
        <div class="mb-card">
          <div class="mb-kicker">PLATAFORMAS CLÁSICO</div>
          <h3 class="mb-title">SUPER <span>MARIO</span> BROS</h3>
          <p class="mb-sub">Elige tu personaje y nivel inicial</p>
          <div class="mb-char-pick">
            <button type="button" class="mb-char-btn is-active" data-mb-char="mario"><b>MARIO</b><span>Equilibrado</span></button>
            <button type="button" class="mb-char-btn" data-mb-char="luigi"><b>LUIGI</b><span>Salto alto</span></button>
          </div>
          <div class="mb-lvl-pick">
            ${LEVELS.map((l, i) => `<button type="button" class="mb-lvl-btn ${i === 0 ? 'is-active' : ''}" data-mb-lvl="${i}">${l.id}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-primary" data-mb-start>¡EMPEZAR!</button>
        </div>
      </div>
    </div>`;

    const canvas = container.querySelector('[data-mb="canvas"]');
    const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    const overlay = container.querySelector('[data-mb="overlay"]');
    const renderer = createRenderer(W, H);
    const ac = new AbortController();
    const sig = ac.signal;

    let selectedChar = 'mario';
    let levelIdx = 0;
    let started = false;
    let ended = false;
    let raf = 0;
    let lastTs = 0;
    let acc = 0;
    let camX = 0;
    let simHandle = createSim(LEVELS[0], { characterId: 'mario', lives: 3 });

    const keys = { left: false, right: false, down: false, run: false, jumpHeld: false, jumpQueued: false, fireQueued: false };

    function startLevel(idx, keepState) {
      levelIdx = idx;
      const prev = keepState && simHandle ? simHandle.sim : null;
      simHandle = createSim(LEVELS[idx], {
        characterId: selectedChar,
        lives: prev ? prev.lives : 3,
        coins: prev ? prev.coins : 0,
        score: prev ? prev.score : 0,
        power: prev ? prev.player.power : 'small'
      });
      camX = 0;
      api.setLives(simHandle.sim.lives);
      api.setScore(simHandle.sim.score);
      api.setStatus(LEVELS[idx].id + ' · ' + simHandle.sim.coins + 'c');
    }

    function bindOverlay() {
      if (!overlay) return;
      overlay.addEventListener('click', e => {
        const ch = e.target.closest('[data-mb-char]');
        if (ch) {
          selectedChar = ch.dataset.mbChar === 'luigi' ? 'luigi' : 'mario';
          overlay.querySelectorAll('[data-mb-char]').forEach(b => b.classList.toggle('is-active', b === ch));
          return;
        }
        const lv = e.target.closest('[data-mb-lvl]');
        if (lv) {
          levelIdx = clamp(Number(lv.dataset.mbLvl) || 0, 0, LEVELS.length - 1);
          overlay.querySelectorAll('[data-mb-lvl]').forEach(b => b.classList.toggle('is-active', b === lv));
          return;
        }
        if (e.target.closest('[data-mb-start]')) {
          started = true;
          overlay.hidden = true;
          startLevel(levelIdx, false);
          playSfx('coin', api.beep);
        }
      }, { signal: sig });
    }

    window.addEventListener('keydown', e => {
      const code = e.code;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
        const t = e.target;
        if (t && t.matches && t.matches('input,textarea,select')) return;
        e.preventDefault();
      }
      if (code === 'ArrowLeft' || code === 'KeyA') keys.left = true;
      else if (code === 'ArrowRight' || code === 'KeyD') keys.right = true;
      else if (code === 'ArrowDown' || code === 'KeyS') keys.down = true;
      else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyF' || code === 'KeyX') {
        if (!keys.run) keys.fireQueued = true;
        keys.run = true;
      } else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        if (!keys.jumpHeld) keys.jumpQueued = true;
        keys.jumpHeld = true;
      }
    }, { signal: sig });

    window.addEventListener('keyup', e => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') keys.left = false;
      else if (code === 'ArrowRight' || code === 'KeyD') keys.right = false;
      else if (code === 'ArrowDown' || code === 'KeyS') keys.down = false;
      else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyF' || code === 'KeyX') keys.run = false;
      else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') keys.jumpHeld = false;
    }, { signal: sig });

    function handleEvents(events) {
      const sim = simHandle.sim;
      for (const ev of events) {
        if (['jump', 'coin', 'block', 'break', 'powerup', 'fireball', 'stomp', 'kick', 'hurt', '1up', 'checkpoint', 'flag', 'gameover'].includes(ev.type)) {
          playSfx(ev.type, api.beep);
        }
        if (ev.type === 'coin' || ev.type === 'stomp' || ev.type === 'powerup' || ev.type === 'break' || ev.type === 'flag') {
          api.setScore(sim.score);
          api.setStatus(sim.levelId + ' · ' + sim.coins + 'c');
        }
        if (ev.type === '1up' || ev.type === 'hurt') {
          api.setLives(sim.lives);
        }
        if (ev.type === 'gameover' && !ended) {
          ended = true;
          cancelAnimationFrame(raf);
          api.end(sim.score, { win: false });
          return;
        }
        if (ev.type === 'levelComplete') {
          if (levelIdx < LEVELS.length - 1) {
            playSfx('clear', api.beep);
            startLevel(levelIdx + 1, true);
          } else if (!ended) {
            ended = true;
            cancelAnimationFrame(raf);
            playSfx('clear', api.beep);
            api.end(sim.score, { win: true });
            return;
          }
        }
      }
    }

    function loop(ts) {
      if (ended) return;
      raf = requestAnimationFrame(loop);
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      const sim = simHandle.sim;
      if (started && !api.paused) {
        acc += dt;
        const fixed = 1 / 60;
        while (acc >= fixed) {
          const evs = simHandle.step(fixed, {
            left: keys.left,
            right: keys.right,
            down: keys.down,
            run: keys.run,
            jumpHeld: keys.jumpHeld,
            jumpPressed: keys.jumpQueued,
            firePressed: keys.fireQueued
          });
          keys.jumpQueued = false;
          keys.fireQueued = false;
          handleEvents(evs);
          if (ended) return;
          acc -= fixed;
        }
        const maxCam = Math.max(0, sim.worldW - W);
        const target = clamp(sim.player.x - W * 0.36, 0, maxCam);
        camX += (target - camX) * Math.min(1, dt * 8);
      }
      if (ctx) renderer.render(ctx, sim, camX, sim.time);
    }

    bindOverlay();
    if (ctx) renderer.render(ctx, simHandle.sim, 0, 0);
    raf = requestAnimationFrame(loop);

    return {
      destroy() {
        ended = true;
        cancelAnimationFrame(raf);
        ac.abort();
      }
    };
  };

  GAMES.mariobros._createSim = createSim;
  GAMES.mariobros._LEVELS = LEVELS;
  GAMES.mariobros._CHAR_SPECS = CHAR_SPECS;
})();

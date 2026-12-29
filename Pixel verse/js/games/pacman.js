/* PIXELVERSE — minigame: pacman (PAC-MAN NEON, loaded on demand by PV.loadGame) */
(function () {
  'use strict';
  const K = window.PV_GAMEKIT || {};
  const GAMES = (window.PV_GAMES = window.PV_GAMES || {});
  const setupCanvas = K.setupCanvas || function (container, W, H) {
    container.innerHTML = '';
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    container.appendChild(c);
    const ctx = c.getContext('2d');
    return { c, ctx };
  };

  /* 21x21 symmetric classic-style maze: zero dead-ends, 4 power pellets, side tunnels at row 9 */
  const MAZE_TEMPLATE = [
    '#####################',
    '#.........#.........#',
    '#o##.###..#..###.##o#',
    '#...................#',
    '#.##.#.#######.#.##.#',
    '#....#....#....#....#',
    '####.###..#..###.####',
    '####.#         #.####',
    '####.# ###-### #.####',
    'T   .  #GGGGG#  .   T',
    '####.# ####### #.####',
    '####.#    F    #.####',
    '####.# ####### #.####',
    '#.........#.........#',
    '#.##.###..#..###.##.#',
    '#o.#......P......#.o#',
    '##.#.#.#######.#.#.##',
    '#....#....#....#....#',
    '#.######..#..######.#',
    '#...................#',
    '#####################'
  ];

  const COLS = 21, ROWS = 21, TILE = 28;
  const W = COLS * TILE, H = ROWS * TILE;
  const TUNNEL_ROW = 9;
  const GATE_POS = { x: 10, y: 8 };
  const HOUSE_CENTER = { x: 10, y: 9 };
  const HOUSE_EXIT = { x: 10, y: 7 };
  const PAC_SPAWN = { x: 10, y: 15 };
  const FRUIT_POS = { x: 10, y: 11 };

  const DIRS = {
    left:  { dx: -1, dy: 0, angle: Math.PI, opp: 'right' },
    right: { dx: 1,  dy: 0, angle: 0, opp: 'left' },
    up:    { dx: 0,  dy: -1, angle: -Math.PI / 2, opp: 'down' },
    down:  { dx: 0,  dy: 1, angle: Math.PI / 2, opp: 'up' }
  };
  const DIR_LIST = ['up', 'left', 'down', 'right'];

  const FRUITS = [
    { name: 'CEREZA', color: '#FF3B5C', accent: '#22C55E', pts: 100 },
    { name: 'FRESA', color: '#FF4D79', accent: '#4ADE80', pts: 300 },
    { name: 'NARANJA', color: '#FF9F1C', accent: '#22C55E', pts: 500 },
    { name: 'MANZANA', color: '#EF4444', accent: '#84CC16', pts: 700 },
    { name: 'MELÓN', color: '#22C55E', accent: '#FDE047', pts: 1000 },
    { name: 'ESTRELLA', color: '#FACC15', accent: '#00E5FF', pts: 2000 },
    { name: 'CAMPANA', color: '#FBBF24', accent: '#FFFFFF', pts: 3000 },
    { name: 'LLAVE', color: '#38BDF8', accent: '#FDE047', pts: 5000 }
  ];

  const GHOST_DEFS = [
    { id: 'blinky', name: 'Blinky', color: '#FF3B5C', spawn: { x: 10, y: 7 }, scatter: { x: 19, y: 1 }, releaseTime: 0, releaseDots: 0, startMode: 'active', startDir: 'left' },
    { id: 'pinky',  name: 'Pinky',  color: '#FF77D8', spawn: { x: 10, y: 9 }, scatter: { x: 1,  y: 1 }, releaseTime: 0.6, releaseDots: 0, startMode: 'house', startDir: 'up' },
    { id: 'inky',   name: 'Inky',   color: '#00E5FF', spawn: { x: 9,  y: 9 }, scatter: { x: 19, y: 19 }, releaseTime: 3.0, releaseDots: 12, startMode: 'house', startDir: 'down' },
    { id: 'clyde',  name: 'Clyde',  color: '#FFA93A', spawn: { x: 11, y: 9 }, scatter: { x: 1,  y: 19 }, releaseTime: 6.0, releaseDots: 28, startMode: 'house', startDir: 'down' }
  ];

  const KEY_TO_DIR = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down'
  };

  GAMES.pacman = function (container, api) {
    api.hud({ score: true, lives: true, time: false, combo: false, status: true });
    const { c, ctx } = setupCanvas(container, W, H);
    const ac = new AbortController();

    let grid = [];
    let totalDots = 0;
    let dotsEaten = 0;
    let score = 0;
    let lives = 3;
    let level = 1;
    let extraLifeGiven = false;
    let ghostCombo = 0;
    let elapsed = 0;
    let levelTime = 0;
    let modeTimer = 0;
    let modePhase = 0;
    let globalMode = 'scatter';
    let frightTimer = 0;
    let frightDuration = 7.0;
    let freezeTimer = 0;
    let deathTimer = 0;
    let levelClearTimer = 0;
    let wakaStep = 0;
    let lastWaka = 0;
    let fruit = null;
    let fruitSpawns = new Set();
    let popups = [];
    let ended = false;
    let raf = 0;
    let last = performance.now();

    const pac = {
      x: PAC_SPAWN.x,
      y: PAC_SPAWN.y,
      dir: 'left',
      nextDir: 'left',
      mouth: 0.25,
      mouthDir: 1,
      moving: false
    };

    let ghosts = [];

    /* --- Audio helper (Web Audio via PV.audio, respects mute toggle, safe in headless tests) --- */
    function playSound(kind) {
      try {
        const PV = window.PV;
        if (PV && PV.audio && PV.state && PV.state.settings) {
          if (!PV.state.settings.sfx) return;
          PV.audio.init();
          const t = PV.audio;
          if (kind === 'waka') {
            if (wakaStep % 2 === 0) t.tone(360, 0.06, 'triangle', 0.065, 540);
            else t.tone(520, 0.06, 'triangle', 0.06, 330);
            wakaStep++;
          } else if (kind === 'power') {
            t.tone(240, 0.14, 'square', 0.08, 620);
            t.tone(520, 0.18, 'sine', 0.08, 920, 0.08);
          } else if (kind === 'eatGhost') {
            t.tone(320, 0.08, 'square', 0.09, 680);
            t.tone(680, 0.12, 'square', 0.09, 1080, 0.07);
          } else if (kind === 'fruit') {
            t.tone(523, 0.08, 'triangle', 0.09, null, 0);
            t.tone(659, 0.08, 'triangle', 0.09, null, 0.07);
            t.tone(784, 0.1, 'triangle', 0.09, null, 0.14);
            t.tone(1046, 0.16, 'triangle', 0.09, null, 0.22);
          } else if (kind === 'extraLife') {
            [523, 659, 784, 659, 1046].forEach((f, i) => t.tone(f, 0.1, 'square', 0.085, null, i * 0.08));
          } else if (kind === 'death') {
            [620, 560, 490, 410, 320, 220, 140].forEach((f, i) => t.tone(f, 0.11, 'sawtooth', 0.08, f * 0.72, i * 0.09));
          } else if (kind === 'levelUp') {
            [440, 554, 659, 880].forEach((f, i) => t.tone(f, 0.12, 'square', 0.08, null, i * 0.09));
          }
          return;
        }
      } catch (e) {}
      if (api.beep) {
        if (kind === 'power' || kind === 'fruit' || kind === 'extraLife' || kind === 'levelUp') api.beep('coin');
        else if (kind === 'eatGhost') api.beep('hit');
        else if (kind === 'death') api.beep('lose');
      }
    }

    function addScore(pts, x, y, label, color) {
      score += pts;
      api.setScore(score);
      if (x != null && y != null) {
        popups.push({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, text: label || ('+' + pts), color: color || '#FEF08A', life: 0.9, max: 0.9 });
      }
      if (!extraLifeGiven && score >= 10000) {
        extraLifeGiven = true;
        lives++;
        api.setLives(lives);
        popups.push({ x: (pac.x + 0.5) * TILE, y: (pac.y + 0.1) * TILE, text: '1-UP!', color: '#4ADE80', life: 1.4, max: 1.4 });
        playSound('extraLife');
      }
    }

    function resetMaze() {
      grid = MAZE_TEMPLATE.map(row => row.split(''));
      totalDots = 0;
      dotsEaten = 0;
      fruit = null;
      fruitSpawns = new Set();
      for (let r = 0; r < ROWS; r++) {
        for (let col = 0; col < COLS; col++) {
          const ch = grid[r][col];
          if (ch === '.' || ch === 'o') totalDots++;
        }
      }
    }

    function buildGhosts() {
      ghosts = GHOST_DEFS.map(d => ({
        id: d.id,
        name: d.name,
        color: d.color,
        x: d.spawn.x,
        y: d.spawn.y,
        dir: d.startDir,
        scatter: d.scatter,
        releaseTime: Math.max(0, d.releaseTime - (level - 1) * 0.4),
        releaseDots: Math.max(0, d.releaseDots - (level - 1) * 3),
        mode: d.startMode,
        lastDecisionTile: ''
      }));
    }

    function resetActors() {
      pac.x = PAC_SPAWN.x;
      pac.y = PAC_SPAWN.y;
      pac.dir = 'left';
      pac.nextDir = 'left';
      pac.mouth = 0.25;
      pac.mouthDir = 1;
      pac.moving = false;
      frightTimer = 0;
      ghostCombo = 0;
      modePhase = 0;
      modeTimer = 0;
      globalMode = 'scatter';
      levelTime = 0;
      freezeTimer = 0;
      buildGhosts();
    }

    function modeDurations() {
      const s = Math.max(0.55, 1 - (level - 1) * 0.08);
      return [7 * s, 20, 7 * s, 20, 5 * s, 20, 5 * s, Infinity];
    }

    function cellAt(col, row) {
      if (row === TUNNEL_ROW && (col < 0 || col >= COLS)) return 'T';
      if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return '#';
      return grid[row][col];
    }

    function canPacEnter(col, row) {
      const ch = cellAt(col, row);
      return ch !== '#' && ch !== '-' && ch !== 'G';
    }

    function canGhostEnter(g, col, row) {
      const ch = cellAt(col, row);
      if (ch === '#') return false;
      if (g.mode === 'eaten' || g.mode === 'exiting' || g.mode === 'entering') return true;
      if (ch === '-' || ch === 'G') return false;
      return true;
    }

    function wrapTunnel(ent) {
      if (Math.round(ent.y) !== TUNNEL_ROW) return;
      if (ent.x < -0.45) ent.x = COLS - 0.55;
      else if (ent.x > COLS - 0.55) ent.x = -0.45;
    }

    function stepPac(dt) {
      const speed = Math.min(7.8, 5.1 + (level - 1) * 0.35);
      const dCur = DIRS[pac.dir];
      const dNext = DIRS[pac.nextDir];

      /* Instant reverse in corridor */
      if (pac.nextDir !== pac.dir && dNext.opp === pac.dir) {
        pac.dir = pac.nextDir;
      }

      const cx = Math.round(pac.x);
      const cy = Math.round(pac.y);
      const offX = Math.abs(pac.x - cx);
      const offY = Math.abs(pac.y - cy);

      /* Input buffering: turn smoothly when close to tile center */
      if (pac.nextDir !== pac.dir && offX <= 0.32 && offY <= 0.32) {
        const nd = DIRS[pac.nextDir];
        if (canPacEnter(cx + nd.dx, cy + nd.dy)) {
          pac.x = cx;
          pac.y = cy;
          pac.dir = pac.nextDir;
        }
      }

      const dir = DIRS[pac.dir];
      const nx = pac.x + dir.dx * speed * dt;
      const ny = pac.y + dir.dy * speed * dt;
      const targetCol = Math.round(pac.x) + dir.dx;
      const targetRow = Math.round(pac.y) + dir.dy;
      const blockedAhead = !canPacEnter(targetCol, targetRow);

      let moved = false;
      if (blockedAhead) {
        const centerX = Math.round(pac.x);
        const centerY = Math.round(pac.y);
        if (dir.dx > 0 && nx >= centerX) { pac.x = centerX; }
        else if (dir.dx < 0 && nx <= centerX) { pac.x = centerX; }
        else if (dir.dy > 0 && ny >= centerY) { pac.y = centerY; }
        else if (dir.dy < 0 && ny <= centerY) { pac.y = centerY; }
        else { pac.x = nx; pac.y = ny; moved = true; }
      } else {
        pac.x = nx;
        pac.y = ny;
        moved = true;
      }

      /* Keep gently snapped to corridor axis */
      if (dir.dx !== 0) pac.y = Math.round(pac.y);
      if (dir.dy !== 0) pac.x = Math.round(pac.x);

      wrapTunnel(pac);
      pac.moving = moved;

      if (moved) {
        pac.mouth += pac.mouthDir * dt * 7.5;
        if (pac.mouth >= 0.68) { pac.mouth = 0.68; pac.mouthDir = -1; }
        else if (pac.mouth <= 0.06) { pac.mouth = 0.06; pac.mouthDir = 1; }
      }

      /* Eat pellet / power pellet */
      const col = Math.round(pac.x);
      const row = Math.round(pac.y);
      if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
        const cell = grid[row][col];
        if (cell === '.' || cell === 'o') {
          grid[row][col] = ' ';
          dotsEaten++;
          if (cell === '.') {
            addScore(10);
            if (elapsed - lastWaka > 0.14) { lastWaka = elapsed; playSound('waka'); }
          } else {
            addScore(50, col, row, '+50', '#00E5FF');
            activatePower();
            playSound('power');
          }
          maybeSpawnFruit();
          if (dotsEaten >= totalDots) {
            levelClearTimer = 1.25;
            api.setStatus('¡NIVEL ' + level + '!');
            playSound('levelUp');
          }
        }
      }

      /* Eat bonus fruit */
      if (fruit && Math.hypot(pac.x - fruit.x, pac.y - fruit.y) < 0.65) {
        const f = fruit;
        fruit = null;
        addScore(f.pts, f.x, f.y, '+' + f.pts, '#4ADE80');
        playSound('fruit');
      }

      /* Keep ref used */
      void dCur;
    }

    function activatePower() {
      frightDuration = Math.max(2.0, 7.0 - (level - 1) * 0.8);
      frightTimer = frightDuration;
      ghostCombo = 0;
      for (const g of ghosts) {
        if (g.mode === 'active') {
          g.mode = 'frightened';
          g.dir = DIRS[g.dir].opp;
          g.lastDecisionTile = '';
        }
      }
    }

    function maybeSpawnFruit() {
      const ratios = [0.35, 0.75];
      for (const r of ratios) {
        const mark = Math.round(totalDots * r);
        if (dotsEaten >= mark && !fruitSpawns.has(r) && !fruit) {
          fruitSpawns.add(r);
          const def = FRUITS[Math.min(level - 1, FRUITS.length - 1)];
          fruit = { ...def, x: FRUIT_POS.x, y: FRUIT_POS.y, timer: 10 };
        }
      }
    }

    function chooseTarget(g) {
      if (g.mode === 'eaten') return { x: GATE_POS.x, y: GATE_POS.y };
      if (globalMode === 'scatter') return g.scatter;
      const pd = DIRS[pac.dir];
      if (g.id === 'blinky') return { x: pac.x, y: pac.y };
      if (g.id === 'pinky') return { x: pac.x + pd.dx * 4, y: pac.y + pd.dy * 4 };
      if (g.id === 'inky') {
        const blinky = ghosts[0];
        const pivotX = pac.x + pd.dx * 2;
        const pivotY = pac.y + pd.dy * 2;
        return { x: pivotX + (pivotX - blinky.x), y: pivotY + (pivotY - blinky.y) };
      }
      /* Clyde chases when far (>6 tiles), retreats to corner when close */
      const dist = Math.hypot(g.x - pac.x, g.y - pac.y);
      return dist > 6 ? { x: pac.x, y: pac.y } : g.scatter;
    }

    function pickGhostDir(g, col, row) {
      const opp = DIRS[g.dir].opp;
      const options = DIR_LIST.filter(dName => {
        const d = DIRS[dName];
        return canGhostEnter(g, col + d.dx, row + d.dy);
      });
      if (!options.length) return g.dir;
      const nonReverse = options.filter(d => d !== opp);
      const pool = nonReverse.length ? nonReverse : options;
      if (g.mode === 'frightened') {
        return pool[Math.floor(Math.random() * pool.length)];
      }
      const target = chooseTarget(g);
      let best = pool[0], bestDist = Infinity;
      for (const dName of pool) {
        const d = DIRS[dName];
        const dist = Math.hypot(col + d.dx - target.x, row + d.dy - target.y);
        if (dist < bestDist) { bestDist = dist; best = dName; }
      }
      return best;
    }

    function stepGhost(g, dt) {
      const baseSpeed = Math.min(7.2, 4.35 + (level - 1) * 0.34);
      if (g.mode === 'house') {
        g.y += (g.dir === 'down' ? 1 : -1) * 1.4 * dt;
        if (g.y >= 9.3) g.dir = 'up';
        else if (g.y <= 8.7) g.dir = 'down';
        if (levelTime >= g.releaseTime || dotsEaten >= g.releaseDots) {
          g.mode = 'exiting';
        }
        return;
      }
      if (g.mode === 'exiting') {
        const sp = 3.6;
        if (Math.abs(g.x - GATE_POS.x) > 0.08) {
          g.x += Math.sign(GATE_POS.x - g.x) * Math.min(Math.abs(GATE_POS.x - g.x), sp * dt);
          g.dir = GATE_POS.x > g.x ? 'right' : 'left';
        } else {
          g.x = GATE_POS.x;
          g.y -= sp * dt;
          g.dir = 'up';
          if (g.y <= HOUSE_EXIT.y) {
            g.y = HOUSE_EXIT.y;
            g.dir = Math.random() < 0.5 ? 'left' : 'right';
            g.mode = frightTimer > 0 ? 'frightened' : 'active';
            g.lastDecisionTile = '';
          }
        }
        return;
      }
      if (g.mode === 'entering') {
        const sp = 5.4;
        g.x = HOUSE_CENTER.x;
        g.y += sp * dt;
        g.dir = 'down';
        if (g.y >= HOUSE_CENTER.y) {
          g.y = HOUSE_CENTER.y;
          g.mode = 'exiting';
          g.lastDecisionTile = '';
        }
        return;
      }

      let speed = baseSpeed;
      if (g.mode === 'frightened') speed = baseSpeed * 0.58;
      else if (g.mode === 'eaten') speed = baseSpeed * 1.85;
      else if (Math.round(g.y) === TUNNEL_ROW && (g.x < 3 || g.x > COLS - 4)) speed *= 0.65;

      const col = Math.round(g.x);
      const row = Math.round(g.y);
      const key = col + ',' + row;
      if (Math.abs(g.x - col) <= 0.14 && Math.abs(g.y - row) <= 0.14 && g.lastDecisionTile !== key) {
        if (g.mode === 'eaten' && col === GATE_POS.x && row === GATE_POS.y) {
          g.x = GATE_POS.x; g.y = GATE_POS.y; g.mode = 'entering'; return;
        }
        g.x = col;
        g.y = row;
        g.dir = pickGhostDir(g, col, row);
        g.lastDecisionTile = key;
      }

      const d = DIRS[g.dir];
      const nx = g.x + d.dx * speed * dt;
      const ny = g.y + d.dy * speed * dt;
      if (canGhostEnter(g, Math.round(g.x) + d.dx, Math.round(g.y) + d.dy) || Math.abs(g.x - col) > 0.16 || Math.abs(g.y - row) > 0.16) {
        g.x = nx;
        g.y = ny;
      } else {
        g.x = col;
        g.y = row;
        g.dir = pickGhostDir(g, col, row);
        g.lastDecisionTile = '';
      }

      if (d.dx !== 0) g.y = Math.round(g.y);
      if (d.dy !== 0) g.x = Math.round(g.x);
      wrapTunnel(g);

      /* Check collision with Pac-Man */
      if (Math.hypot(g.x - pac.x, g.y - pac.y) < 0.68) {
        if (g.mode === 'frightened') {
          g.mode = 'eaten';
          g.lastDecisionTile = '';
          const pts = 200 * Math.pow(2, Math.min(3, ghostCombo));
          ghostCombo++;
          addScore(pts, g.x, g.y, String(pts), '#00E5FF');
          freezeTimer = 0.28;
          playSound('eatGhost');
        } else if (g.mode === 'active') {
          deathTimer = 1.1;
          api.setStatus('¡ATRAPADO!');
          playSound('death');
        }
      }
    }

    function update(dt) {
      elapsed += dt;

      for (let i = popups.length - 1; i >= 0; i--) {
        const p = popups[i];
        p.life -= dt;
        p.y -= 26 * dt;
        if (p.life <= 0) popups.splice(i, 1);
      }

      if (levelClearTimer > 0) {
        levelClearTimer -= dt;
        if (levelClearTimer <= 0) {
          level++;
          resetMaze();
          resetActors();
          api.setStatus('NIVEL ' + level);
        }
        return;
      }

      if (deathTimer > 0) {
        deathTimer -= dt;
        if (deathTimer <= 0) {
          lives--;
          api.setLives(Math.max(0, lives));
          if (lives <= 0) {
            finish(level > 1 || score >= 3000);
            return;
          }
          resetActors();
          api.setStatus('NIVEL ' + level);
        }
        return;
      }

      if (freezeTimer > 0) {
        freezeTimer -= dt;
        return;
      }

      levelTime += dt;

      if (fruit) {
        fruit.timer -= dt;
        if (fruit.timer <= 0) fruit = null;
      }

      if (frightTimer > 0) {
        frightTimer -= dt;
        if (frightTimer <= 0) {
          frightTimer = 0;
          ghostCombo = 0;
          for (const g of ghosts) {
            if (g.mode === 'frightened') g.mode = 'active';
          }
        }
      } else {
        const durs = modeDurations();
        modeTimer += dt;
        if (modeTimer >= durs[modePhase]) {
          modeTimer = 0;
          modePhase = Math.min(durs.length - 1, modePhase + 1);
          const nextMode = modePhase % 2 === 0 ? 'scatter' : 'chase';
          if (nextMode !== globalMode) {
            globalMode = nextMode;
            for (const g of ghosts) {
              if (g.mode === 'active') {
                g.dir = DIRS[g.dir].opp;
                g.lastDecisionTile = '';
              }
            }
          }
        }
      }

      stepPac(dt);
      if (levelClearTimer > 0) return;
      for (const g of ghosts) {
        stepGhost(g, dt);
        if (deathTimer > 0 || ended) return;
      }
    }

    function drawMaze() {
      ctx.fillStyle = '#050814';
      ctx.fillRect(0, 0, W, H);

      const flashWhite = levelClearTimer > 0 && Math.floor(levelClearTimer * 10) % 2 === 0;
      const wallStroke = flashWhite ? '#E0F2FE' : '#00E5FF';
      const wallFill = flashWhite ? '#1E3A8A' : '#0D1B3E';

      for (let r = 0; r < ROWS; r++) {
        for (let col = 0; col < COLS; col++) {
          const ch = grid[r][col];
          const px = col * TILE, py = r * TILE;
          if (ch === '#') {
            ctx.fillStyle = wallFill;
            ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
            ctx.strokeStyle = wallStroke;
            ctx.lineWidth = 1.6;
            if (r === 0 || grid[r - 1][col] !== '#') { ctx.beginPath(); ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + TILE - 2, py + 2); ctx.stroke(); }
            if (r === ROWS - 1 || grid[r + 1][col] !== '#') { ctx.beginPath(); ctx.moveTo(px + 2, py + TILE - 2); ctx.lineTo(px + TILE - 2, py + TILE - 2); ctx.stroke(); }
            if (col === 0 || grid[r][col - 1] !== '#') { ctx.beginPath(); ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + 2, py + TILE - 2); ctx.stroke(); }
            if (col === COLS - 1 || grid[r][col + 1] !== '#') { ctx.beginPath(); ctx.moveTo(px + TILE - 2, py + 2); ctx.lineTo(px + TILE - 2, py + TILE - 2); ctx.stroke(); }
          } else if (ch === '-') {
            ctx.fillStyle = '#FF77D8';
            ctx.fillRect(px, py + TILE / 2 - 2, TILE, 4);
          } else if (ch === '.') {
            ctx.fillStyle = '#FDE68A';
            ctx.beginPath();
            ctx.arc(px + TILE / 2, py + TILE / 2, 3, 0, Math.PI * 2);
            ctx.fill();
          } else if (ch === 'o') {
            const pulse = 5.5 + Math.sin(elapsed * 8) * 1.8;
            ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
            ctx.beginPath();
            ctx.arc(px + TILE / 2, py + TILE / 2, pulse + 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath();
            ctx.arc(px + TILE / 2, py + TILE / 2, pulse, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      /* Tunnel edge arrows */
      ctx.fillStyle = 'rgba(0, 229, 255, 0.25)';
      ctx.fillRect(0, TUNNEL_ROW * TILE + 6, 4, TILE - 12);
      ctx.fillRect(W - 4, TUNNEL_ROW * TILE + 6, 4, TILE - 12);
    }

    function drawFruit() {
      if (!fruit) return;
      const cx = (fruit.x + 0.5) * TILE;
      const cy = (fruit.y + 0.5) * TILE;
      const bob = Math.sin(elapsed * 6) * 1.5;
      ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
      ctx.beginPath(); ctx.arc(cx, cy + bob, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fruit.color;
      ctx.beginPath(); ctx.arc(cx, cy + 2 + bob, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = fruit.accent; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, cy - 5 + bob); ctx.lineTo(cx + 3, cy - 10 + bob); ctx.stroke();
    }

    function drawPac() {
      const cx = (pac.x + 0.5) * TILE;
      const cy = (pac.y + 0.5) * TILE;
      const r = TILE * 0.44;
      const angle = DIRS[pac.dir].angle;

      if (deathTimer > 0) {
        const p = 1 - Math.max(0, deathTimer / 1.1);
        const spread = p * Math.PI;
        if (p < 0.96) {
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, r * (1 - p * 0.15), angle + spread, angle + Math.PI * 2 - spread);
          ctx.closePath();
          ctx.fill();
        }
        return;
      }

      ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, angle + pac.mouth, angle + Math.PI * 2 - pac.mouth);
      ctx.closePath();
      ctx.fill();
    }

    function drawGhost(g) {
      const cx = (g.x + 0.5) * TILE;
      const cy = (g.y + 0.5) * TILE;
      const r = TILE * 0.42;
      const frightened = g.mode === 'frightened';
      const blink = frightened && frightTimer < 2.2 && Math.floor(elapsed * 10) % 2 === 0;
      const d = DIRS[g.dir];

      if (g.mode !== 'eaten') {
        const body = frightened ? (blink ? '#F8FAFC' : '#2563EB') : g.color;
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(cx, cy - 2, r, Math.PI, 0, false);
        ctx.lineTo(cx + r, cy + r - 1);
        const wStep = Math.sin(elapsed * 14) > 0 ? 1 : -1;
        ctx.lineTo(cx + r * 0.55, cy + r - 4 + wStep);
        ctx.lineTo(cx, cy + r - 1);
        ctx.lineTo(cx - r * 0.55, cy + r - 4 - wStep);
        ctx.lineTo(cx - r, cy + r - 1);
        ctx.closePath();
        ctx.fill();
      }

      if (frightened) {
        const eyeCol = blink ? '#EF4444' : '#FEF08A';
        ctx.fillStyle = eyeCol;
        ctx.beginPath();
        ctx.arc(cx - 4, cy - 3, 2.2, 0, Math.PI * 2);
        ctx.arc(cx + 4, cy - 3, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = eyeCol;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy + 4);
        ctx.lineTo(cx - 3, cy + 2);
        ctx.lineTo(cx, cy + 4);
        ctx.lineTo(cx + 3, cy + 2);
        ctx.lineTo(cx + 6, cy + 4);
        ctx.stroke();
      } else {
        /* Directional eyes */
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cx - 4.5, cy - 3, 3.8, 0, Math.PI * 2);
        ctx.arc(cx + 4.5, cy - 3, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1D4ED8';
        ctx.beginPath();
        ctx.arc(cx - 4.5 + d.dx * 1.8, cy - 3 + d.dy * 1.8, 1.9, 0, Math.PI * 2);
        ctx.arc(cx + 4.5 + d.dx * 1.8, cy - 3 + d.dy * 1.8, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawPopups() {
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      for (const p of popups) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
    }

    function draw() {
      drawMaze();
      drawFruit();
      for (const g of ghosts) drawGhost(g);
      drawPac();
      drawPopups();
    }

    function setNextDir(dirName) {
      if (dirName && DIRS[dirName]) pac.nextDir = dirName;
    }

    function finish(win) {
      if (ended) return;
      ended = true;
      cancelAnimationFrame(raf);
      ac.abort();
      api.end(score, { win: !!win });
    }

    /* Keyboard controls (PC + D-pad touch bridge in js/play.js) */
    window.addEventListener('keydown', e => {
      const dir = KEY_TO_DIR[e.code];
      if (!dir && e.code !== 'Space') return;
      const t = e.target;
      if (t && t.matches && t.matches('input,textarea,select')) return;
      if (dir) {
        e.preventDefault();
        setNextDir(dir);
      }
    }, { signal: ac.signal });

    /* Swipe controls directly on the canvas (mobile/tablet) */
    let swipeStart = null;
    const SWIPE_THRESHOLD = 18;
    c.addEventListener('pointerdown', e => {
      swipeStart = { x: e.clientX, y: e.clientY };
    }, { signal: ac.signal });
    c.addEventListener('pointermove', e => {
      if (!swipeStart) return;
      const dx = e.clientX - swipeStart.x;
      const dy = e.clientY - swipeStart.y;
      if (Math.hypot(dx, dy) < SWIPE_THRESHOLD) return;
      if (Math.abs(dx) > Math.abs(dy)) setNextDir(dx > 0 ? 'right' : 'left');
      else setNextDir(dy > 0 ? 'down' : 'up');
      swipeStart = { x: e.clientX, y: e.clientY };
    }, { signal: ac.signal });
    const clearSwipe = () => { swipeStart = null; };
    c.addEventListener('pointerup', clearSwipe, { signal: ac.signal });
    c.addEventListener('pointercancel', clearSwipe, { signal: ac.signal });

    /* Init match */
    resetMaze();
    resetActors();
    api.setScore(0);
    api.setLives(3);
    api.setStatus('NIVEL 1');

    function frame(now) {
      if (ended) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (!api.paused) {
        update(dt);
        if (ended) return;
        draw();
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return {
      destroy() {
        ended = true;
        cancelAnimationFrame(raf);
        ac.abort();
      }
    };
  };

  GAMES.pacman._maze = MAZE_TEMPLATE;
})();

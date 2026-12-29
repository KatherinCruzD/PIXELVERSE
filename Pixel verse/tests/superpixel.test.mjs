import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const validate = require('../server/util/validate');

async function loadLumina(extraSandbox = {}) {
  const win = extraSandbox.window || new EventTarget();
  const sandbox = Object.assign({
    window: win,
    AbortController,
    performance: { now: () => 0 },
    setInterval,
    clearInterval
  }, extraSandbox);
  for (const rel of [
    '../js/games/lumina/worlds.js',
    '../js/games/lumina/worlds-campaign.js',
    '../js/games/lumina/audio.js',
    '../js/games/lumina/physics.js',
    '../js/games/lumina/renderer.js',
    '../js/games/superpixel.js'
  ]) {
    vm.runInNewContext(await readFile(new URL(rel, import.meta.url), 'utf8'), sandbox);
  }
  return { win, L: win.PV_LUMINA };
}

test('superpixel (LUMINA QUEST): registro en catálogo, portada SVG, play.js, backend y schema SQL', async () => {
  const dataSrc = await readFile(new URL('../js/data.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(dataSrc, { window: win });
  const sp = win.PV_DATA.GAMES.find(g => g.id === 'superpixel');
  assert.ok(sp, 'superpixel debe existir en PV_DATA.GAMES');
  assert.equal(sp.title, 'LUMINA QUEST');
  assert.equal(sp.solo, true);
  assert.equal(sp.online, true);
  assert.equal(sp.minPlayers, 2);
  assert.equal(sp.maxPlayers, 2);
  assert.equal(sp.coverThumb, 'assets/covers/superpixel.svg');
  assert.ok(sp.categories.includes('plataformas'));
  assert.ok(win.PV_DATA.SPRITES.superpixelArt);

  const svg = await readFile(new URL('../assets/covers/superpixel.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[^>]*viewBox="0 0 800 450"/);
  assert.match(svg, /LUMINA/);
  assert.match(svg, /<\/svg>/);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /PV\.GAME_MODULES\s*=.*'pacman'.*'superpixel'/);
  assert.match(playSrc, /id === 'superpixel'/);
  assert.match(playSrc, /touch-platformer/);
  assert.match(playSrc, /pad-crouch/);

  assert.equal(validate.validGameId('superpixel'), true);
  assert.equal(validate.GAME_TITLES.superpixel, 'LUMINA QUEST');

  const sql = await readFile(new URL('../server/db/supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /\('superpixel',\s*'LUMINA QUEST',\s*true,\s*150000,\s*10\)/);
});

test('superpixel (LUMINA QUEST): 5 mundos y 20 niveles únicos con 5 jefes', async () => {
  const { L } = await loadLumina();
  assert.equal(L.WORLDS.length, 5, 'debe tener 5 mundos completos');
  const expectedBosses = ['robleon', 'cristalon', 'cefiro', 'magnus', 'automata'];
  const allLevels = L.getAllLevels();
  assert.equal(allLevels.length, 20, 'la campaña debe tener 20 niveles');

  const ids = new Set();
  for (let wi = 0; wi < 5; wi++) {
    const w = L.WORLDS[wi];
    assert.equal(w.unlocked, true, `Mundo ${w.id} debe estar desbloqueado`);
    assert.equal(w.comingSoon, false, `Mundo ${w.id} no debe estar Próximamente`);
    assert.ok(w.musicKey, `Mundo ${w.id} debe definir musicKey`);
    assert.equal(w.levels.length, 4, `Mundo ${w.id} debe tener 4 niveles`);
    for (const lvl of w.levels) {
      assert.ok(!ids.has(lvl.id), `ID de nivel duplicado: ${lvl.id}`);
      ids.add(lvl.id);
      assert.equal(lvl.map.length, 16, `nivel ${lvl.id} debe tener 16 filas`);
      const width = lvl.map[0].length;
      const joined = lvl.map.join('');
      for (const row of lvl.map) {
        assert.equal(row.length, width, `todas las filas del nivel ${lvl.id} deben medir ${width}`);
      }
      for (const ch of ['@', 'K', 'E', '1', '2', '3', 'Z']) {
        assert.ok(joined.includes(ch), `nivel ${lvl.id} debe incluir '${ch}'`);
      }
      assert.ok(lvl.movingPlatforms.length >= 1, `nivel ${lvl.id} debe tener plataformas móviles`);
      assert.ok(lvl.secretZones.length >= 1, `nivel ${lvl.id} debe tener zona secreta`);
    }
    assert.equal(w.levels[3].boss.id, expectedBosses[wi], `jefe de mundo ${w.id}`);
  }
  assert.equal(L.WORLDS[4].levels[3].boss.phases, 2, 'Autómata Supremo debe tener 2 fases');
  assert.ok(L.CHARACTERS.astra && L.CHARACTERS.moss, 'deben existir ambos protagonistas');
});

test('superpixel (LUMINA QUEST): mecánicas Mundos 2-5 (viento, lava, cintas, interruptor) y jefes', async () => {
  const { L } = await loadLumina();

  // World 2: Crystal bat + Boss Cristalon
  const sim2 = L.createLuminaSim(L.WORLDS[1].levels[3], { characterId: 'astra' });
  const batLevel = L.createLuminaSim(L.WORLDS[1].levels[0], { characterId: 'astra' });
  assert.ok(batLevel.sim.enemies.some(e => e.type === 'bat'), 'Mundo 2 debe incluir murciélagos cristalinos');
  sim2.sim.player.x = sim2.sim.boss.arenaMinX + 64;
  sim2.sim.player.y = 13 * 32 - sim2.sim.player.h;
  sim2.step(0.016, {});
  assert.equal(sim2.sim.boss.active, true);
  sim2.sim.boss.state = 'attack_telegraph';
  sim2.sim.boss.timer = 0.01;
  sim2.step(0.02, {});
  assert.ok(sim2.sim.bossProjectiles.some(p => p.kind === 'stalactite'), 'Cristalón debe lanzar estalactitas');
  for (let i = 0; i < 6; i++) {
    sim2.sim.boss.state = 'vulnerable';
    sim2.sim.boss.y = 13 * 32 - sim2.sim.boss.h;
    sim2.sim.player.x = sim2.sim.boss.x + 12;
    sim2.sim.player.y = sim2.sim.boss.y - sim2.sim.player.h + 4;
    sim2.sim.player.vy = 200;
    sim2.step(0.016, {});
  }
  assert.equal(sim2.sim.boss.defeated, true);

  // World 3: Upward wind stream W + Boss Cefiro lightning
  const sim3 = L.createLuminaSim(L.WORLDS[2].levels[0], { characterId: 'moss' });
  const windRow = sim3.sim.levelDef.map.findIndex(r => r.includes('W'));
  const windCol = sim3.sim.levelDef.map[windRow].indexOf('W');
  sim3.sim.player.x = windCol * 32 + 4;
  sim3.sim.player.y = (windRow + 2) * 32;
  sim3.sim.player.vy = 100;
  sim3.sim.player.jumpsLeft = 0;
  sim3.step(0.05, {});
  assert.ok(sim3.sim.player.vy < 100, 'corriente ascendente debe empujar hacia arriba');
  assert.equal(sim3.sim.player.jumpsLeft, 2, 'viento debe restaurar doble salto');

  const boss3 = L.createLuminaSim(L.WORLDS[2].levels[3], { characterId: 'astra' });
  boss3.sim.player.x = boss3.sim.boss.arenaMinX + 64;
  boss3.step(0.016, {});
  boss3.sim.boss.state = 'attack_telegraph'; boss3.sim.boss.timer = 0.01;
  boss3.step(0.02, {});
  assert.ok(boss3.sim.bossBeams.some(b => b.kind === 'lightning'), 'Céfiro debe invocar rayos telegrafiados');

  // World 4: Lethal lava L + fireball hazard + Boss Magnus shockwaves
  const sim4 = L.createLuminaSim(L.WORLDS[3].levels[0], { characterId: 'astra' });
  assert.ok(sim4.sim.hazards.some(h => h.kind === 'fireball'), 'Mundo 4 debe tener bolas de fuego');
  const startLives4 = sim4.sim.player.lives;
  sim4.sim.player.x = 24 * 32;
  sim4.sim.player.y = 14 * 32;
  const lavaEvs = sim4.step(0.016, {});
  assert.ok(lavaEvs.some(e => e.type === 'lava'));
  assert.equal(sim4.sim.player.lives, startLives4 - 1, 'lava debe quitar 1 vida');

  const boss4 = L.createLuminaSim(L.WORLDS[3].levels[3], { characterId: 'astra' });
  boss4.sim.player.x = boss4.sim.boss.arenaMinX + 64;
  boss4.step(0.016, {});
  boss4.sim.boss.state = 'leap'; boss4.sim.boss.y = 13 * 32 - boss4.sim.boss.h + 2; boss4.sim.boss.vy = 200;
  boss4.step(0.016, {});
  assert.ok(boss4.sim.bossProjectiles.some(p => p.kind === 'shockwave'), 'Magnus debe crear ondas de choque');

  // World 5: Conveyors, toggle switch X/Y, saws & Final Boss Automata Phase 2
  const sim5 = L.createLuminaSim(L.WORLDS[4].levels[0], { characterId: 'astra' });
  assert.ok(sim5.sim.hazards.some(h => h.kind === 'saw'), 'Mundo 5 debe tener sierras móviles');
  assert.equal(sim5.isSolid(28, 12), true, 'X sólido antes del interruptor');
  assert.equal(sim5.isSolid(59, 12), false, 'Y no sólido antes del interruptor');
  sim5.sim.player.x = 25 * 32 + 4;
  sim5.sim.player.y = 11 * 32 - sim5.sim.player.h + 2;
  sim5.sim.player.vy = 80;
  const swEvs = sim5.step(0.016, {});
  assert.ok(swEvs.some(e => e.type === 'switch'));
  assert.equal(sim5.sim.switchState, true);
  assert.equal(sim5.isSolid(28, 12), false, 'X deja de ser sólido tras interruptor');
  assert.equal(sim5.isSolid(59, 12), true, 'Y se vuelve sólido tras interruptor');

  const boss5 = L.createLuminaSim(L.WORLDS[4].levels[3], { characterId: 'astra' });
  boss5.sim.player.x = boss5.sim.boss.arenaMinX + 64;
  boss5.step(0.016, {});
  let sawPhase2 = false;
  for (let i = 0; i < 8; i++) {
    boss5.sim.boss.state = 'vulnerable';
    boss5.sim.boss.y = 13 * 32 - boss5.sim.boss.h;
    boss5.sim.player.x = boss5.sim.boss.x + 12;
    boss5.sim.player.y = boss5.sim.boss.y - boss5.sim.player.h + 4;
    boss5.sim.player.vy = 200;
    const evs = boss5.step(0.016, {});
    if (evs.some(e => e.type === 'phaseShift')) sawPhase2 = true;
  }
  assert.equal(sawPhase2, true, 'Autómata Supremo debe pasar a Fase 2');
  assert.equal(boss5.sim.boss.phase, 2);
  assert.equal(boss5.sim.boss.defeated, true);
});

test('superpixel (LUMINA QUEST): físicas, doble salto, agacharse, plataformas, enemigos y secretos', async () => {
  const { L } = await loadLumina();
  const lvl = L.WORLDS[0].levels[0];
  const ctrl = L.createLuminaSim(lvl, { characterId: 'moss' });
  const { sim, step } = ctrl;

  // Settle onto ground
  for (let i = 0; i < 12; i++) step(0.016, {});
  assert.equal(sim.player.onGround, true);
  assert.equal(sim.player.characterId, 'moss');

  // Crouch reduces hitbox height keeping feet anchored
  const feetBefore = sim.player.y + sim.player.h;
  step(0.016, { down: true });
  assert.equal(sim.player.crouching, true);
  assert.equal(sim.player.h, 24);
  assert.ok(Math.abs((sim.player.y + sim.player.h) - feetBefore) < 0.5);
  step(0.016, { down: false });
  assert.equal(sim.player.crouching, false);
  assert.equal(sim.player.h, 38);

  // First jump + Double jump
  let evs = step(0.016, { jumpPressed: true, jumpHeld: true });
  assert.ok(evs.some(e => e.type === 'jump'));
  assert.equal(sim.player.jumpsLeft, 1);
  evs = step(0.016, { jumpPressed: false, jumpHeld: true });
  evs = step(0.016, { jumpPressed: true, jumpHeld: true });
  assert.ok(evs.some(e => e.type === 'doubleJump'));
  assert.equal(sim.player.jumpsLeft, 0);

  // Armored beetle takes 2 stomps
  const beetle = sim.enemies.find(e => e.type === 'beetle');
  assert.ok(beetle && beetle.armored === true);
  sim.player.x = beetle.x;
  sim.player.y = beetle.y - sim.player.h + 4;
  sim.player.vy = 180;
  evs = step(0.016, {});
  assert.ok(evs.some(e => e.type === 'armorClank'));
  assert.equal(beetle.armored, false);
  assert.equal(beetle.alive, true);

  sim.player.x = beetle.x;
  sim.player.y = beetle.y - sim.player.h + 4;
  sim.player.vy = 180;
  evs = step(0.016, {});
  assert.ok(evs.some(e => e.type === 'stomp'));
  assert.equal(beetle.alive, false);

  // Secret zone discovery + Gem collection
  const z = sim.secretZones[0];
  sim.player.x = z.x + 12;
  sim.player.y = z.y + 12;
  evs = step(0.016, {});
  assert.equal(z.discovered, true);
  assert.ok(evs.some(e => e.type === 'secret'));

  const g0 = sim.gems.find(g => g.id === 0);
  sim.player.x = g0.x;
  sim.player.y = g0.y;
  evs = step(0.016, {});
  assert.equal(g0.collected, true);
  assert.equal(sim.gemsCollected[0], true);
  assert.ok(evs.some(e => e.type === 'gem'));

  // Breakable platform shaking -> broken -> respawn
  const cr = Array.from(sim.crumble.values())[0];
  assert.ok(cr);
  sim.player.x = cr.col * 32 + 4;
  sim.player.y = cr.row * 32 - sim.player.h + 4;
  sim.player.vy = 120;
  step(0.016, {});
  assert.equal(cr.state, 'shaking');
  for (let i = 0; i < 20; i++) step(0.05, {});
  assert.equal(cr.state, 'broken');
  for (let i = 0; i < 80; i++) step(0.05, {});
  assert.equal(cr.state, 'solid');
});

test('superpixel (LUMINA QUEST): jefe Robleón (1-4), progreso localStorage y limpieza destroy()', async () => {
  const store = new Map();
  const mockLS = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };

  const makeEl = () => {
    const el = new EventTarget();
    el.className = ''; el.innerHTML = ''; el.textContent = ''; el.style = {}; el.dataset = {};
    el.hidden = false; el.children = [];
    el.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    el.appendChild = c => { el.children.push(c); };
    el.querySelector = () => makeEl();
    el.querySelectorAll = () => [];
    el.getContext = () => new Proxy({
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} })
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return el;
  };

  const win = new EventTarget();
  win.localStorage = mockLS;
  let now = 0, fid = 0, score = 0, lives = 0, ended = 0;
  const frames = new Map();
  const { L } = await loadLumina({
    window: win,
    document: { createElement: () => makeEl() },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: k => frames.delete(k)
  });

  // Save & load progress
  const saved = L.saveProgress({
    character: 'moss',
    unlockedLevel: 2,
    gems: { '1-1': [true, true, false] },
    bestScores: { '1-1': 2400 },
    audio: { musicVolume: 0.3, sfxVolume: 0.8, musicMuted: false, sfxMuted: false }
  }, mockLS);
  assert.equal(saved, true);
  const loaded = L.loadProgress(mockLS);
  assert.equal(loaded.character, 'moss');
  assert.equal(loaded.unlockedLevel, 2);
  assert.deepEqual(Array.from(loaded.gems['1-1']), [true, true, false]);

  // Boss Robleón cycle & defeat -> unlocks exit portal
  const lvl4 = L.WORLDS[0].levels[3];
  const bossSim = L.createLuminaSim(lvl4, { characterId: 'astra' });
  const { sim, step } = bossSim;
  sim.player.x = sim.boss.arenaMinX + 64;
  sim.player.y = 13 * 32 - sim.player.h;
  let evs = step(0.016, {});
  assert.equal(sim.boss.active, true);
  assert.ok(evs.some(e => e.type === 'bossAwaken'));

  for (let hit = 0; hit < 5; hit++) {
    sim.boss.state = 'vulnerable';
    sim.player.x = sim.boss.x + 12;
    sim.player.y = sim.boss.y - sim.player.h + 4;
    sim.player.vy = 200;
    evs = step(0.016, {});
  }
  assert.equal(sim.boss.defeated, true);
  assert.equal(sim.boss.hp, 0);

  // Reach exit portal -> levelComplete
  sim.player.x = sim.exitBox.x + 8;
  sim.player.y = sim.exitBox.y + 8;
  evs = step(0.016, {});
  assert.equal(sim.completed, true);
  assert.ok(evs.some(e => e.type === 'levelComplete'));

  // Full orchestrator mount, transition, pause and destroy()
  const api = {
    paused: false,
    hud() {},
    setScore: n => { score = n; },
    setLives: n => { lives = n; },
    setTime() {},
    setCombo() {},
    setStatus() {},
    beep() {},
    end: () => { ended++; }
  };
  const game = win.PV_GAMES.superpixel(makeEl(), api);
  assert.equal(lives, 3);
  game.startLevel(0);
  const stepFrame = () => {
    now += 16;
    const entry = frames.entries().next().value;
    if (entry) { frames.delete(entry[0]); entry[1](now); }
  };
  stepFrame();
  api.paused = true;
  stepFrame();
  api.paused = false;
  stepFrame();
  assert.equal(ended, 0);
  assert.ok(score >= 0);

  game.destroy();
  assert.equal(frames.size, 0, 'destroy() debe cancelar requestAnimationFrame');
});

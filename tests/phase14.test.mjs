import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const wardrobeCatalog = require('../js/wardrobe-catalog.js');

function makeMockCanvasCtx() {
  return new Proxy({
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} })
  }, {
    get: (o, k) => (k in o ? o[k] : () => {})
  });
}

function makeMockDocument(extraBodyClasses = []) {
  const classSet = new Set(extraBodyClasses);
  const makeEl = () => {
    const el = new EventTarget();
    el.className = '';
    el.innerHTML = '';
    el.textContent = '';
    el.width = 0;
    el.height = 0;
    el.children = [];
    el.firstChild = null;
    el.parentNode = null;
    el.style = {
      props: {},
      setProperty(k, v) { this.props[k] = v; }
    };
    el.classList = {
      add(c) { el._cls.add(c); },
      remove(c) { el._cls.delete(c); },
      toggle(c, f) { if (f === undefined) { el._cls.has(c) ? el._cls.delete(c) : el._cls.add(c); } else if (f) el._cls.add(c); else el._cls.delete(c); },
      contains(c) { return el._cls.has(c); }
    };
    el._cls = new Set();
    el.setAttribute = () => {};
    el.appendChild = c => { c.parentNode = el; el.children.push(c); if (!el.firstChild) el.firstChild = c; };
    el.removeChild = c => { el.children = el.children.filter(x => x !== c); c.parentNode = null; };
    el.insertBefore = c => { c.parentNode = el; el.children.unshift(c); el.firstChild = c; };
    el.querySelector = () => makeEl();
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 120 });
    el.getContext = () => makeMockCanvasCtx();
    return el;
  };
  return {
    createElement: () => makeEl(),
    body: { classList: { contains: c => classSet.has(c) } },
    head: makeEl()
  };
}

function makeRichMockTHREE(stats) {
  class MockObj {
    constructor() {
      this.children = [];
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0 };
      this.scale = { x: 1, y: 1, z: 1, yVal: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.visible = true;
    }
    add(child) { this.children.push(child); }
    traverse(fn) {
      fn(this);
      for (const ch of this.children) ch.traverse(fn);
    }
    lookAt() {}
  }
  class MockGeo {
    constructor() { this.attrs = {}; }
    setAttribute(name, attr) { this.attrs[name] = attr; }
    dispose() { stats.geoDisposed++; }
  }
  class MockAttr {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.needsUpdate = false; }
  }
  class MockMat {
    constructor(cfg) {
      Object.assign(this, cfg || {});
      this.color = { setHex() {} };
      this.emissive = { setHex() {} };
      this.emissiveIntensity = (cfg && cfg.emissiveIntensity) || 0;
      this.opacity = (cfg && cfg.opacity) != null ? cfg.opacity : 1;
    }
    dispose() { stats.matDisposed++; }
  }
  class MockShaderMat extends MockMat {
    constructor(cfg) {
      super(cfg);
      stats.shaderMats++;
    }
  }
  class MockTex {
    constructor() {
      this.wrapS = 0;
      this.wrapT = 0;
      this.repeat = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
      this.offset = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
      this.needsUpdate = false;
      stats.texCreated++;
    }
    dispose() { stats.texDisposed++; }
  }
  class MockMesh extends MockObj {
    constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; }
  }
  class MockPoints extends MockObj {
    constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; stats.pointsCreated++; }
  }
  class MockLight extends MockObj {
    constructor() { super(); this.shadow = { mapSize: {}, camera: {} }; this.target = new MockObj(); }
  }

  return {
    Scene: class extends MockObj { constructor() { super(); this.background = null; this.fog = null; } },
    Color: class { constructor(v) { this.v = v; } },
    Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    Fog: class {},
    FogExp2: class { constructor(c, d) { this.c = c; this.d = d; } },
    PerspectiveCamera: class extends MockObj { constructor(fov) { super(); this.fov = fov; this.aspect = 1; } updateProjectionMatrix() {} },
    WebGLRenderer: function () {
      return {
        domElement: Object.assign(new EventTarget(), { className: '', setPointerCapture() {} }),
        shadowMap: {},
        toneMapping: 0,
        toneMappingExposure: 1,
        outputColorSpace: '',
        setPixelRatio() {},
        setSize() {},
        render() { stats.renders++; },
        dispose() { stats.rendererDisposed++; }
      };
    },
    HemisphereLight: MockLight,
    DirectionalLight: MockLight,
    Group: MockObj,
    Mesh: MockMesh,
    Points: MockPoints,
    BufferGeometry: MockGeo,
    BufferAttribute: MockAttr,
    BoxGeometry: MockGeo,
    CylinderGeometry: MockGeo,
    TorusGeometry: MockGeo,
    PlaneGeometry: MockGeo,
    OctahedronGeometry: MockGeo,
    RingGeometry: MockGeo,
    ConeGeometry: MockGeo,
    SphereGeometry: MockGeo,
    CircleGeometry: MockGeo,
    MeshStandardMaterial: MockMat,
    MeshBasicMaterial: MockMat,
    ShaderMaterial: MockShaderMat,
    CanvasTexture: MockTex,
    PCFSoftShadowMap: 2,
    DoubleSide: 2,
    BackSide: 1,
    RepeatWrapping: 1000,
    AdditiveBlending: 2,
    SRGBColorSpace: 'srgb',
    ACESFilmicToneMapping: 4
  };
}

test('pbr-kit: calidad adaptativa, 6 texturas PBR, cielo atmosférico, partículas GPU y speed FX', async () => {
  const stats = { geoDisposed: 0, matDisposed: 0, texCreated: 0, texDisposed: 0, shaderMats: 0, pointsCreated: 0, renders: 0, rendererDisposed: 0 };
  const THREE = makeRichMockTHREE(stats);
  const doc = makeMockDocument([]);
  const win = { THREE, devicePixelRatio: 2, innerWidth: 1440, matchMedia: () => ({ matches: false }) };
  vm.runInNewContext(await readFile(new URL('../js/games/pbr-kit.js', import.meta.url), 'utf8'), {
    window: win, document: doc, navigator: { hardwareConcurrency: 8 }, Float32Array
  });

  const PBR = win.PV_PBR;
  assert.ok(PBR);

  const high = PBR.detectQuality({ forceHigh: true });
  const low = PBR.detectQuality({ perfMode: true });
  assert.equal(high.tier, 'high');
  assert.equal(high.texSize, 256);
  assert.equal(low.tier, 'low');
  assert.equal(low.texSize, 128);
  assert.equal(low.shadows, false);

  const renderer = new THREE.WebGLRenderer();
  PBR.configureRenderer(THREE, renderer, high);
  assert.equal(renderer.toneMapping, THREE.ACESFilmicToneMapping);
  assert.equal(renderer.outputColorSpace, THREE.SRGBColorSpace);

  for (const kind of ['stone', 'metal', 'neon', 'lava', 'platform', 'gold']) {
    const set = PBR.createPBRTextureSet(THREE, kind, { size: 128 });
    assert.ok(set.map && set.bumpMap && set.roughnessMap, `${kind} debe incluir map/bumpMap/roughnessMap`);
    if (kind === 'lava' || kind === 'neon') assert.ok(set.emissiveMap, `${kind} debe incluir emissiveMap`);
    if (kind === 'lava') {
      set.update(1.5);
      assert.ok(set.map.offset.x > 0, 'lava.update() debe animar UV offset');
    }
    set.dispose();
  }

  const sky = PBR.createAtmosphericSky(THREE, {});
  assert.ok(sky.mesh, 'debe crear domo ShaderMaterial cuando THREE lo soporta');
  assert.ok(sky.fog);
  sky.update({ x: 1, y: 2, z: 3 }, 2.0);
  sky.dispose();

  const gpu = PBR.createGPUParticleSystem(THREE, { maxParticles: 64 });
  assert.equal(gpu.supported, true);
  assert.ok(gpu.points);
  gpu.emitBurst(0, 1, 0, 0x00e5ff, 12);
  gpu.emitTrail(1, 2, 3, 0xff7b00, { count: 2 });
  gpu.update(0.016);
  assert.ok(gpu.activeCount >= 14);
  gpu.dispose();

  const host = doc.createElement('div');
  const fx = PBR.createSpeedLinesEffect(host);
  fx.update(0.8);
  assert.equal(host.children.length, 1);
  assert.equal(fx.el.style.props['--spd'], '0.800');
  fx.dispose();
  assert.equal(host.children.length, 0);

  assert.equal(stats.texCreated, stats.texDisposed, 'todas las texturas deben liberarse');
  assert.ok(stats.shaderMats >= 2, 'cielo y partículas deben usar ShaderMaterial');
});

test('obby + pbr-kit: integración PBR, cielo shader, partículas GPU, ACES y dispose limpio', async () => {
  const stats = { geoDisposed: 0, matDisposed: 0, texCreated: 0, texDisposed: 0, shaderMats: 0, pointsCreated: 0, renders: 0, rendererDisposed: 0 };
  const THREE = makeRichMockTHREE(stats);
  const doc = makeMockDocument([]);
  const win = new EventTarget();
  win.THREE = THREE;
  win.devicePixelRatio = 1.5;
  win.innerWidth = 1440;
  win.matchMedia = () => ({ matches: false });

  let fid = 0, now = 0;
  const frames = new Map();
  const sandbox = {
    window: win,
    document: doc,
    navigator: { hardwareConcurrency: 8 },
    AbortController,
    Float32Array,
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++fid, fn); return fid; },
    cancelAnimationFrame: id => frames.delete(id)
  };
  vm.runInNewContext(await readFile(new URL('../js/games/pbr-kit.js', import.meta.url), 'utf8'), sandbox);
  vm.runInNewContext(await readFile(new URL('../js/games/obby.js', import.meta.url), 'utf8'), sandbox);

  const playSrc = await readFile(new URL('../js/play.js', import.meta.url), 'utf8');
  assert.match(playSrc, /PV\.loadPbrKit\s*=/);
  const cssSrc = await readFile(new URL('../css/pixel-cosmos.css', import.meta.url), 'utf8');
  assert.match(cssSrc, /\.pbr-speed-fx/);

  const game = win.PV_GAMES.obby(doc.createElement('div'), {
    paused: false, hud() {}, setScore() {}, setLives() {}, setTime() {}, setStatus() {}, beep() {}, end() {}
  });
  now += 16;
  const next = frames.entries().next().value;
  if (next) { frames.delete(next[0]); next[1](now); }

  assert.ok(stats.shaderMats >= 2, 'obby debe usar shaders de cielo y partículas GPU');
  assert.equal(stats.pointsCreated, 1, 'obby debe montar sistema THREE.Points en GPU');
  assert.ok(stats.texCreated >= 12, 'obby debe generar múltiples sets PBR');
  assert.equal(stats.renders, 2, '1 render inicial + 1 render en loop (sin doble render)');

  game.destroy();
  assert.equal(frames.size, 0);
  assert.equal(stats.rendererDisposed, 1);
  assert.ok(stats.texDisposed >= stats.texCreated, 'dispose debe liberar todas las texturas PBR');
});

test('lumina renderer: caché offscreen de tiles en 5 biomas y sprites mejorados de Astra y Moss', async () => {
  const doc = makeMockDocument([]);
  const win = new EventTarget();
  const sandbox = { window: win, document: doc };
  for (const rel of [
    '../js/games/lumina/worlds.js',
    '../js/games/lumina/worlds-campaign.js',
    '../js/games/lumina/physics.js',
    '../js/games/lumina/renderer.js'
  ]) {
    vm.runInNewContext(await readFile(new URL(rel, import.meta.url), 'utf8'), sandbox);
  }
  const L = win.PV_LUMINA;
  const renderer = L.createLuminaRenderer(960, 540);
  let drawImageCalls = 0;
  const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 32 }),
    drawImage: () => { drawImageCalls++; }
  }, { get: (o, k) => (k in o ? o[k] : () => {}) });

  for (let wi = 0; wi < 5; wi++) {
    const lvl = L.WORLDS[wi].levels[0];
    const simCtrl = L.createLuminaSim(lvl, { characterId: wi % 2 === 0 ? 'astra' : 'moss' });
    simCtrl.step(0.016, { right: true });
    renderer.render(ctx, simCtrl.sim, 0, 1.25, 0);
    renderer.drawCharacterPortrait(ctx, wi % 2 === 0 ? 'astra' : 'moss', 100, 100, 1.5, 0.8);
  }
  assert.ok(drawImageCalls > 40, 'renderer debe dibujar tiles cacheados offscreen con drawImage');
});

test('art.js: sombreado en capas, filtros, gradientes únicos y compatibilidad con los 7 arquetipos y 5 accesorios', () => {
  const sandbox = { PV_DATA: {}, PV_WARDROBE: wardrobeCatalog };
  sandbox.window = sandbox;
  vm.runInNewContext(readFileSyncHelper(), sandbox);
  const ART = sandbox.PV_ART;

  const ids = new Set();
  for (const av of ['astro', 'robot', 'ninja', 'knight', 'fox', 'ghost', 'alienArt']) {
    const svg = ART.avatarCharacterSVG({ avatar: av, palette: 'astral', expression: 'happy', accessory: 'crown', outfit: 'ward_outfits_21', hat: 'ward_hats_21', extra: 'ward_extras_21' });
    assert.match(svg, /^<svg class="pv-avatar-art" viewBox="0 0 100 100"/);
    assert.match(svg, /<filter id="pv[a-z0-9]+_sh"/);
    assert.match(svg, /_out\)"/);
    assert.match(svg, /_hat\)"/);
    const m = svg.match(/id="(pv[a-z0-9]+)_b"/);
    assert.ok(m && !ids.has(m[1]), `gradient uid debe ser único para ${av}`);
    ids.add(m[1]);
  }
  for (const acc of ['headphones', 'visor', 'beret', 'halo', 'crown']) {
    const svg = ART.avatarCharacterSVG({ avatar: 'astro', accessory: acc });
    assert.match(svg, /viewBox="0 0 100 100"/);
    assert.match(svg, /filter="url\(#pv/);
  }
});

import { readFileSync } from 'node:fs';
function readFileSyncHelper() {
  return readFileSync(new URL('../js/art.js', import.meta.url), 'utf8');
}

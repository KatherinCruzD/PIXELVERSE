/* PIXELVERSE — PIXEL KART tracks module (UMD, deterministic closed splines for Solo & Fase 17 Online)
   4 distinct original circuits: FOREST RUSH, CYBER CITY, DESERT STORM & SKY CIRCUIT. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_KART = root.PV_KART || {};
    root.PV_KART.tracks = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SAMPLES_PER_TRACK = 180;
  const CHECKPOINT_COUNT = 8;

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      (2 * p1) +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }

  function sampleClosedSpline(controlPoints, sampleCount, halfWidth) {
    const n = controlPoints.length;
    const count = sampleCount || SAMPLES_PER_TRACK;
    const raw = [];
    for (let i = 0; i < count; i++) {
      const u = (i / count) * n;
      const seg = Math.floor(u) % n;
      const t = u - Math.floor(u);
      const p0 = controlPoints[(seg - 1 + n) % n];
      const p1 = controlPoints[seg];
      const p2 = controlPoints[(seg + 1) % n];
      const p3 = controlPoints[(seg + 2) % n];
      raw.push({
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
        z: catmullRom(p0[2], p1[2], p2[2], p3[2], t)
      });
    }

    const samples = [];
    let totalLen = 0;
    for (let i = 0; i < count; i++) {
      const prev = raw[(i - 1 + count) % count];
      const cur = raw[i];
      const next = raw[(i + 1) % count];
      if (i > 0) {
        totalLen += Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z);
      }
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const tx = dx / len, ty = dy / len, tz = dz / len;
      // Right vector on XZ plane relative to forward tangent
      const hLen = Math.hypot(tx, tz) || 1;
      const rx = -tz / hLen;
      const rz = tx / hLen;
      samples.push({
        idx: i,
        x: cur.x,
        y: cur.y,
        z: cur.z,
        tx, ty, tz,
        rx, ry: 0, rz,
        s: totalLen,
        halfWidth: halfWidth || 9.5
      });
    }
    const last = raw[count - 1];
    const first = raw[0];
    totalLen += Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);

    // Precompute normalized arc progress [0..1) and 8 ordered checkpoint indices
    for (let i = 0; i < count; i++) {
      samples[i].u = samples[i].s / totalLen;
    }
    const checkpoints = [];
    for (let k = 0; k < CHECKPOINT_COUNT; k++) {
      const idx = Math.floor((k / CHECKPOINT_COUNT) * count) % count;
      checkpoints.push({
        index: k,
        sampleIdx: idx,
        x: samples[idx].x,
        y: samples[idx].y,
        z: samples[idx].z,
        u: samples[idx].u
      });
    }

    return { samples, totalLength: totalLen, checkpoints };
  }

  function buildTrack(def) {
    const built = sampleClosedSpline(def.controlPoints, SAMPLES_PER_TRACK, def.halfWidth);
    const boostPads = (def.boostIndices || []).map(b => {
      const s = built.samples[b.idx % built.samples.length];
      return {
        sampleIdx: b.idx % built.samples.length,
        lateral: b.lat || 0,
        x: s.x + s.rx * (b.lat || 0),
        y: s.y,
        z: s.z + s.rz * (b.lat || 0),
        tx: s.tx,
        tz: s.tz,
        radius: b.radius || 4.2,
        power: b.power || 1.48
      };
    });

    const shortcut = def.shortcut ? (() => {
      const sA = built.samples[def.shortcut.entryIdx % built.samples.length];
      const sB = built.samples[def.shortcut.exitIdx % built.samples.length];
      return {
        label: def.shortcut.label,
        entryIdx: sA.idx,
        exitIdx: sB.idx,
        entry: { x: sA.x, y: sA.y, z: sA.z },
        exit: { x: sB.x, y: sB.y, z: sB.z },
        halfWidth: def.shortcut.halfWidth || 5.2,
        points: [
          { x: sA.x, y: sA.y, z: sA.z },
          { x: (sA.x + sB.x) * 0.5 + (def.shortcut.offsetX || 0), y: (sA.y + sB.y) * 0.5 + (def.shortcut.offsetY || 0), z: (sA.z + sB.z) * 0.5 + (def.shortcut.offsetZ || 0) },
          { x: sB.x, y: sB.y, z: sB.z }
        ]
      };
    })() : null;

    return {
      id: def.id,
      name: def.name,
      subtitle: def.subtitle,
      theme: def.theme,
      halfWidth: def.halfWidth,
      hasWalls: def.hasWalls !== false,
      laps: def.laps || 3,
      difficulty: def.difficulty,
      colors: def.colors,
      sky: def.sky,
      decor: def.decor,
      samples: built.samples,
      totalLength: built.totalLength,
      checkpoints: built.checkpoints,
      boostPads,
      shortcut
    };
  }

  const TRACK_DEFS = [
    {
      id: 'forest',
      name: 'FOREST RUSH',
      subtitle: 'Bosque esmeralda, puente fluvial, túnel de piedra y atajo entre pinos.',
      theme: 'forest',
      halfWidth: 9.8,
      hasWalls: true,
      laps: 3,
      difficulty: 'Fácil',
      colors: { road: 0x3b4252, curbA: 0x22c55e, curbB: 0xf8fafc, ground: 0x166534, accent: 0x4ade80, wall: 0x78350f },
      sky: { zenithColor: 0x0b3b75, midColor: 0x228be6, horizonColor: 0xb2f2bb, groundGlow: 0x2b8a3e, sunColor: 0xfff3bf, fogColor: 0x74c69d, fogDensity: 0.0042 },
      decor: { tunnelIdx: [108, 128], bridgeIdx: [44, 62], waterY: -2.4 },
      controlPoints: [
        [0, 0, 0], [0, 0, -56], [28, 1.5, -104], [82, 3.2, -108],
        [114, 1.5, -62], [96, 0, -14], [126, 2.2, 38], [102, 5.5, 92],
        [46, 3.5, 110], [-12, 0.8, 92], [-44, 0, 50]
      ],
      boostIndices: [
        { idx: 18, lat: 0 }, { idx: 54, lat: -3.2 }, { idx: 92, lat: 3.0 }, { idx: 138, lat: 0 }, { idx: 164, lat: 2.8 }
      ],
      shortcut: { label: 'Sendero del Bosque', entryIdx: 68, exitIdx: 94, offsetX: -18, offsetZ: -6, halfWidth: 5.0 }
    },
    {
      id: 'cyber',
      name: 'CYBER CITY',
      subtitle: 'Rascacielos neón, pasos elevados y atajo holográfico nocturno.',
      theme: 'cyber',
      halfWidth: 9.6,
      hasWalls: true,
      laps: 3,
      difficulty: 'Media',
      colors: { road: 0x111827, curbA: 0x00e5ff, curbB: 0xff2bd6, ground: 0x090d1f, accent: 0x00e5ff, wall: 0x1e293b },
      sky: { zenithColor: 0x050819, midColor: 0x1e1b4b, horizonColor: 0x86198f, groundGlow: 0x00e5ff, sunColor: 0xf472b6, fogColor: 0x1e1b4b, fogDensity: 0.0056 },
      decor: { elevatedIdx: [70, 120] },
      controlPoints: [
        [0, 0, 0], [0, 0, -72], [58, 0, -108], [124, 2, -104],
        [142, 8.5, -48], [94, 11.5, -16], [96, 8.5, 42], [136, 2.5, 92],
        [72, 0, 116], [8, 0, 96], [-26, 0, 52]
      ],
      boostIndices: [
        { idx: 14, lat: 0 }, { idx: 42, lat: 3.0 }, { idx: 78, lat: -2.6 }, { idx: 112, lat: 0 }, { idx: 150, lat: -2.5 }, { idx: 170, lat: 0 }
      ],
      shortcut: { label: 'Bypass Neón', entryIdx: 96, exitIdx: 124, offsetX: -22, offsetY: -1.5, offsetZ: 8, halfWidth: 4.8 }
    },
    {
      id: 'desert',
      name: 'DESERT STORM',
      subtitle: 'Cañón rocoso, ruinas antiguas, arena flotante y curvas veloces.',
      theme: 'desert',
      halfWidth: 10.6,
      hasWalls: true,
      laps: 3,
      difficulty: 'Media',
      colors: { road: 0x7c4a2d, curbA: 0xfbbf24, curbB: 0x78350f, ground: 0xd97706, accent: 0xfde047, wall: 0x92400e },
      sky: { zenithColor: 0x1e3a8a, midColor: 0xea580c, horizonColor: 0xfde68a, groundGlow: 0xf59e0b, sunColor: 0xfffbeb, fogColor: 0xd98a3b, fogDensity: 0.0052 },
      decor: { ruinsIdx: [34, 88, 134] },
      controlPoints: [
        [0, 0, 0], [-12, 0.5, -62], [38, 3.0, -118], [106, 1.0, -122],
        [152, 4.5, -68], [122, 6.2, -10], [142, 2.5, 48], [92, 0, 108],
        [28, 1.2, 126], [-24, 3.2, 82], [-54, 1.0, 32]
      ],
      boostIndices: [
        { idx: 22, lat: 2.8 }, { idx: 62, lat: 0 }, { idx: 102, lat: -3.2 }, { idx: 146, lat: 0 }
      ],
      shortcut: { label: 'Paso de las Ruinas', entryIdx: 118, exitIdx: 146, offsetX: -16, offsetZ: -14, halfWidth: 5.4 }
    },
    {
      id: 'sky',
      name: 'SKY CIRCUIT',
      subtitle: 'Pistas suspendidas en el cielo, anillos turbo y caídas sin barrera.',
      theme: 'sky',
      halfWidth: 9.0,
      hasWalls: false,
      laps: 3,
      difficulty: 'Difícil',
      colors: { road: 0xe2e8f0, curbA: 0x38bdf8, curbB: 0xfacc15, ground: 0xbae6fd, accent: 0x38bdf8, wall: 0x0ea5e9 },
      sky: { zenithColor: 0x0369a1, midColor: 0x38bdf8, horizonColor: 0xfef3c7, groundGlow: 0x7dd3fc, sunColor: 0xffffff, fogColor: 0x93c5fd, fogDensity: 0.0034 },
      decor: { ringIndices: [20, 56, 94, 132, 162] },
      controlPoints: [
        [0, 12, 0], [0, 14, -64], [52, 20, -108], [116, 16, -98],
        [136, 22, -40], [92, 26, 6], [122, 18, 56], [86, 12, 108],
        [20, 16, 114], [-34, 20, 74], [-42, 14, 24]
      ],
      boostIndices: [
        { idx: 20, lat: 0 }, { idx: 56, lat: 0 }, { idx: 94, lat: 0 }, { idx: 132, lat: 0 }, { idx: 162, lat: 0 }
      ],
      shortcut: { label: 'Salto Celeste', entryIdx: 52, exitIdx: 82, offsetX: -14, offsetY: 2.0, offsetZ: 4, halfWidth: 4.8 }
    }
  ];

  const TRACKS = TRACK_DEFS.map(buildTrack);

  function getTrack(id) {
    return TRACKS.find(t => t.id === id) || TRACKS[0];
  }

  /* Fast closest-sample projection on track spline (with optional hintIdx for O(1) racing step) */
  function projectOnTrack(track, x, z, hintIdx) {
    const samples = track.samples;
    const n = samples.length;
    let bestIdx = 0;
    let bestD2 = Infinity;

    if (hintIdx != null && hintIdx >= 0 && hintIdx < n) {
      const span = 18;
      for (let off = -span; off <= span; off++) {
        const i = (hintIdx + off + n) % n;
        const s = samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
      }
      // Fallback to full scan if far from hint (e.g. shortcut or respawn)
      if (bestD2 > (track.halfWidth * 3.5) ** 2) {
        for (let i = 0; i < n; i++) {
          const s = samples[i];
          const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
          if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        const s = samples[i];
        const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
      }
    }

    const s = samples[bestIdx];
    const dx = x - s.x;
    const dz = z - s.z;
    const lateral = dx * s.rx + dz * s.rz;
    return {
      idx: bestIdx,
      sample: s,
      dist: Math.sqrt(bestD2),
      lateral,
      u: s.u
    };
  }

  /* Check if a point lies on the track's shortcut corridor */
  function isOnShortcut(track, x, z) {
    const sc = track.shortcut;
    if (!sc || !Array.isArray(sc.points) || sc.points.length < 3) return null;
    const [a, m, b] = sc.points;
    const segDist = (p1, p2) => {
      const vx = p2.x - p1.x, vz = p2.z - p1.z;
      const len2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - p1.x) * vx + (z - p1.z) * vz) / len2));
      const px = p1.x + vx * t, pz = p1.z + vz * t;
      return { d: Math.hypot(x - px, z - pz), y: p1.y + (p2.y - p1.y) * t };
    };
    const d1 = segDist(a, m);
    const d2 = segDist(m, b);
    const best = d1.d < d2.d ? d1 : d2;
    return best.d <= sc.halfWidth ? best : null;
  }

  return {
    TRACKS,
    CHECKPOINT_COUNT,
    SAMPLES_PER_TRACK,
    getTrack,
    sampleClosedSpline,
    projectOnTrack,
    isOnShortcut
  };
});

/* PIXELVERSE — online 3D game: hideseek (HIDE & SEEK 3D)
   Loads Three.js lazily via PV.loadThree() and cleans up all WebGL resources on destroy(). */
(function () {
  'use strict';
  const PV = window.PV;

  const MAP_HALF = 28;
  const BOUNDS = { minX: -27.2, maxX: 27.2, minZ: -27.2, maxZ: 27.2, minY: 0, maxY: 10.5 };
  const SEEKER_SPAWN = { x: 0, y: 0, z: 0 };
  const SEEKER_LOCK_RADIUS = 2.2;
  const PLAYER_RADIUS = 0.42;
  const PLAYER_HEIGHT = 1.65;
  const GRAVITY = -30;
  const JUMP_VEL = 11.4;
  const WALK_SPEED = 7.4;
  const SPRINT_SPEED = 10.6;
  const COYOTE_TIME = 0.12;
  const JUMP_BUFFER = 0.12;
  const CAM_ROT_SPEED = 2.1;
  const CATCH_RANGE = 3.2;
  const CATCH_MAX_DY = 2.6;
  const LABEL_SEEKER_MAX_DIST = 6.0;
  const MOVE_SEND_MS = 70;

  const HIDER_COLORS = [
    0x22d3ee, 0x4ade80, 0xfbbf24, 0xa78bfa, 0xf472b6, 0x38bdf8, 0xfb923c, 0x34d399
  ];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function shortAngleDelta(from, to) {
    let d = to - from;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function fmtClock(ms) {
    const sec = Math.max(0, Math.ceil((ms || 0) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  /* =====================================================================
     STYLIZED 56×56 VOXEL PARK MAP (shared geometry & collision data)
     ===================================================================== */
  function buildParkMap() {
    const solids = [];  // solid AABBs { x, y, z, w, h, d, color, kind, noLos? }
    const ramps = [];   // walkable ramps { minX, maxX, minZ, maxZ, axis, yLow, yHigh, dir, color }
    const bushes = [];  // walkthrough hiding foliage { x, y, z, w, h, d, color }
    const decor = [];   // visual non-solid elements (paths, gazebo roof, tree canopies, lamps)

    const addBox = (x, y, z, w, h, d, color, kind, extra) => {
      solids.push(Object.assign({ x, y, z, w, h, d, color, kind: kind || 'block' }, extra || {}));
    };
    const addBush = (x, y, z, w, h, d, color) => {
      bushes.push({ x, y, z, w, h, d, color: color || 0x16a34a });
    };
    const addRamp = (minX, maxX, minZ, maxZ, axis, yLow, yHigh, dir, color) => {
      ramps.push({ minX, maxX, minZ, maxZ, axis, yLow, yHigh, dir, color: color || 0x94a3b8 });
    };

    /* Perimeter walls */
    const pw = 57.6, pt = 1.6, ph = 3.2;
    addBox(0, ph * 0.5, -MAP_HALF - pt * 0.5, pw, ph, pt, 0x334155, 'wall');
    addBox(0, ph * 0.5, MAP_HALF + pt * 0.5, pw, ph, pt, 0x334155, 'wall');
    addBox(-MAP_HALF - pt * 0.5, ph * 0.5, 0, pt, ph, pw, 0x334155, 'wall');
    addBox(MAP_HALF + pt * 0.5, ph * 0.5, 0, pt, ph, pw, 0x334155, 'wall');

    /* Plaza cross paths (visual) */
    decor.push({ x: 0, y: 0.02, z: 0, w: 6.4, h: 0.04, d: 54, color: 0x475569, kind: 'path' });
    decor.push({ x: 0, y: 0.02, z: 0, w: 54, h: 0.04, d: 6.4, color: 0x475569, kind: 'path' });
    decor.push({ x: 0, y: 0.03, z: 0, w: 8.6, h: 0.06, d: 8.6, color: 0x1e293b, kind: 'pad' });

    /* Central gazebo pillars (Seeker start zone) */
    [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]].forEach(([px, pz]) => {
      addBox(px, 2.0, pz, 0.7, 4.0, 0.7, 0x94a3b8, 'pillar');
    });
    decor.push({ x: 0, y: 4.15, z: 0, w: 8.2, h: 0.35, d: 8.2, color: 0x0ea5e9, kind: 'roof' });

    /* ---------- NW: Torre Mirador (low building + doorway + interior cover + ramp to y=3.0) ---------- */
    addBox(-16, 1.5, -16, 11.0, 3.0, 1.0, 0x3b82f6, 'wall');    // north wall
    addBox(-16, 1.5, -7.2, 4.2, 3.0, 1.0, 0x3b82f6, 'wall');    // south wall left
    addBox(-11.2, 1.5, -7.2, 1.4, 3.0, 1.0, 0x3b82f6, 'wall');  // south wall right
    addBox(-21.0, 1.5, -11.6, 1.0, 3.0, 9.8, 0x2563eb, 'wall'); // west wall
    addBox(-11.0, 1.5, -13.6, 1.0, 3.0, 5.6, 0x2563eb, 'wall'); // east wall (leaves doorway south)
    addBox(-16.0, 1.5, -12.0, 3.4, 3.0, 1.0, 0x60a5fa, 'wall'); // interior divider
    /* Elevated terrace deck */
    addBox(-16.0, 2.8, -11.6, 10.6, 0.4, 9.2, 0x93c5fd, 'platform');
    /* Parapet low walls on terrace */
    addBox(-16.0, 3.45, -15.9, 10.6, 0.9, 0.45, 0x1d4ed8, 'wall');
    addBox(-21.0, 3.45, -11.6, 0.45, 0.9, 9.2, 0x1d4ed8, 'wall');
    /* Ramp up to terrace (east side, south→north) */
    addRamp(-10.6, -7.8, -16.0, -7.4, 'z', 0, 3.0, -1, 0xfbbf24);

    /* ---------- NE: Almacén de Cajas (corridors, corners & climbable steps) ---------- */
    addBox(12.5, 1.4, -14.5, 3.2, 2.8, 3.2, 0xf59e0b, 'crate');
    addBox(16.5, 0.7, -14.5, 2.6, 1.4, 2.6, 0xd97706, 'crate');
    addBox(19.8, 1.4, -14.5, 3.2, 2.8, 3.2, 0xa855f7, 'crate');
    addBox(15.5, 1.4, -19.5, 3.6, 2.8, 3.0, 0xfb7185, 'crate');
    addBox(20.6, 1.4, -20.2, 3.0, 2.8, 3.0, 0x22d3ee, 'crate');
    addBox(12.0, 0.7, -18.8, 2.4, 1.4, 2.4, 0xfbbf24, 'crate');
    addBox(22.2, 0.7, -10.0, 2.6, 1.4, 2.6, 0xf472b6, 'crate');
    addBox(16.2, 1.3, -9.2, 4.4, 2.6, 1.2, 0xf97316, 'wall');
    addBox(10.0, 1.3, -9.2, 2.8, 2.6, 2.8, 0x8b5cf6, 'crate');
    /* High crate stack on top of center crates */
    addBox(12.5, 3.5, -14.5, 2.2, 1.4, 2.2, 0xfde047, 'crate');

    /* ---------- SW: Laberinto de Setos (L-walls + walkthrough bushes) ---------- */
    addBox(-14.5, 1.2, 10.5, 7.6, 2.4, 1.1, 0x15803d, 'hedge');
    addBox(-18.2, 1.2, 15.0, 1.1, 2.4, 8.2, 0x15803d, 'hedge');
    addBox(-10.8, 1.2, 16.4, 1.1, 2.4, 7.0, 0x166534, 'hedge');
    addBox(-14.2, 1.2, 20.6, 8.2, 2.4, 1.1, 0x15803d, 'hedge');
    addBox(-22.2, 1.2, 14.0, 1.1, 2.4, 9.0, 0x166534, 'hedge');
    /* Walkthrough lush bushes for hiding */
    addBush(-14.5, 0.9, 14.8, 3.2, 1.8, 3.2, 0x22c55e);
    addBush(-19.8, 0.9, 19.6, 3.4, 1.9, 3.0, 0x16a34a);
    addBush(-8.6, 0.9, 11.4, 2.8, 1.7, 2.8, 0x4ade80);
    addBush(-13.8, 0.9, 23.8, 3.4, 1.8, 2.6, 0x22c55e);
    addBush(-24.2, 0.9, 8.2, 3.0, 1.8, 3.0, 0x16a34a);

    /* ---------- SE: Pabellón Arcade (columns, back alley & ramp to rooftop y=3.0) ---------- */
    addBox(16.0, 1.5, 18.8, 11.0, 3.0, 1.0, 0xec4899, 'wall');   // south wall (back alley behind z=19.3..27)
    addBox(11.0, 1.5, 14.0, 1.0, 3.0, 9.0, 0xdb2777, 'wall');   // west wall
    addBox(21.0, 1.5, 15.8, 1.0, 3.0, 5.4, 0xdb2777, 'wall');   // east wall (leaves doorway north)
    addBox(14.5, 1.5, 10.2, 1.0, 3.0, 1.0, 0xf472b6, 'pillar');
    addBox(18.5, 1.5, 10.2, 1.0, 3.0, 1.0, 0xf472b6, 'pillar');
    addBox(16.0, 2.8, 14.5, 10.8, 0.4, 9.4, 0xf9a8d4, 'platform'); // roof deck
    addBox(16.0, 3.45, 18.9, 10.8, 0.9, 0.45, 0xbe185d, 'wall');
    /* Ramp up to arcade roof (west side, north→south) */
    addRamp(7.6, 10.4, 9.6, 18.2, 'z', 0, 3.0, 1, 0x22d3ee);
    /* Cover crates in back alley */
    addBox(16.2, 0.9, 23.0, 2.4, 1.8, 2.4, 0xfacc15, 'crate');
    addBox(22.4, 1.1, 22.8, 2.8, 2.2, 2.2, 0x38bdf8, 'crate');

    /* Mid-map cover, benches & trees */
    addBox(-7.8, 0.75, -1.6, 2.4, 1.5, 1.2, 0x64748b, 'bench');
    addBox(7.8, 0.75, 1.6, 2.4, 1.5, 1.2, 0x64748b, 'bench');
    addBox(0, 1.0, -14.8, 3.0, 2.0, 3.0, 0x06b6d4, 'fountain');
    addBox(0, 1.0, 14.8, 3.0, 2.0, 3.0, 0x06b6d4, 'fountain');

    addBush(-6.2, 0.85, -8.4, 2.6, 1.7, 2.6, 0x22c55e);
    addBush(6.2, 0.85, -6.2, 2.6, 1.7, 2.6, 0x16a34a);
    addBush(6.8, 0.85, 7.6, 2.4, 1.6, 2.4, 0x4ade80);
    addBush(-23.2, 0.9, -22.2, 3.4, 1.9, 3.4, 0x22c55e);
    addBush(23.5, 0.9, -23.0, 3.4, 1.9, 3.4, 0x16a34a);
    addBush(-4.8, 0.85, 22.8, 2.8, 1.7, 2.8, 0x22c55e);
    addBush(4.8, 0.85, -22.6, 2.8, 1.7, 2.8, 0x16a34a);

    /* Trees (solid thin trunk + elevated canopy decor) */
    [[-23, 0], [23.8, -1.5], [0, -23.5], [0, 23.8], [-8.5, -22.5], [23.8, 11.2]].forEach(([tx, tz]) => {
      addBox(tx, 1.4, tz, 0.9, 2.8, 0.9, 0x78350f, 'trunk');
      decor.push({ x: tx, y: 3.8, z: tz, w: 3.6, h: 2.2, d: 3.6, color: 0x22c55e, kind: 'canopy' });
      decor.push({ x: tx, y: 5.2, z: tz, w: 2.2, h: 1.4, d: 2.2, color: 0x4ade80, kind: 'canopy' });
    });

    /* Street lamps (visual glow accents) */
    [[-5.2, -5.2], [5.2, -5.2], [-5.2, 5.2], [5.2, 5.2]].forEach(([lx, lz]) => {
      decor.push({ x: lx, y: 1.6, z: lz, w: 0.25, h: 3.2, d: 0.25, color: 0x334155, kind: 'pole' });
      decor.push({ x: lx, y: 3.3, z: lz, w: 0.5, h: 0.5, d: 0.5, color: 0xfef08a, kind: 'lamp' });
    });

    return { solids, ramps, bushes, decor, bounds: BOUNDS };
  }

  /* Segment vs AABB slab test for line-of-sight checks (hides Seeker labels behind walls) */
  function segmentHitsAABB(ax, ay, az, bx, by, bz, box) {
    const minX = box.x - box.w * 0.5, maxX = box.x + box.w * 0.5;
    const minY = box.y - box.h * 0.5, maxY = box.y + box.h * 0.5;
    const minZ = box.z - box.d * 0.5, maxZ = box.z + box.d * 0.5;
    let tmin = 0, tmax = 1;
    const pairs = [
      [ax, bx - ax, minX, maxX],
      [ay, by - ay, minY, maxY],
      [az, bz - az, minZ, maxZ]
    ];
    for (let i = 0; i < 3; i++) {
      const o = pairs[i][0], d = pairs[i][1], lo = pairs[i][2], hi = pairs[i][3];
      if (Math.abs(d) < 1e-6) {
        if (o < lo || o > hi) return false;
      } else {
        const inv = 1 / d;
        let t1 = (lo - o) * inv;
        let t2 = (hi - o) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return false;
      }
    }
    return true;
  }

  function hasLineOfSight(ax, ay, az, bx, by, bz, map) {
    if (!map || !Array.isArray(map.solids)) return true;
    for (let i = 0; i < map.solids.length; i++) {
      const s = map.solids[i];
      if (s.kind === 'platform' || s.h < 1.1) continue;
      if (segmentHitsAABB(ax, ay, az, bx, by, bz, s)) return false;
    }
    return true;
  }

  function rampSurfaceY(px, pz, map) {
    let best = -Infinity;
    for (let i = 0; i < map.ramps.length; i++) {
      const r = map.ramps[i];
      if (px < r.minX - PLAYER_RADIUS * 0.3 || px > r.maxX + PLAYER_RADIUS * 0.3) continue;
      if (pz < r.minZ - PLAYER_RADIUS * 0.3 || pz > r.maxZ + PLAYER_RADIUS * 0.3) continue;
      const t = r.axis === 'z'
        ? (r.dir > 0 ? (pz - r.minZ) / Math.max(0.01, r.maxZ - r.minZ) : (r.maxZ - pz) / Math.max(0.01, r.maxZ - r.minZ))
        : (r.dir > 0 ? (px - r.minX) / Math.max(0.01, r.maxX - r.minX) : (r.maxX - px) / Math.max(0.01, r.maxX - r.minX));
      const y = r.yLow + clamp(t, 0, 1) * (r.yHigh - r.yLow);
      if (y > best) best = y;
    }
    return best;
  }

  function stepLocalPhysics(body, dt, input, map, lockSeeker) {
    const safeDt = Math.min(0.05, Math.max(0, dt || 0));
    if (safeDt === 0) return;

    if (input.camDelta) body.camYaw += input.camDelta;

    if (input.jumpPressed) body.jumpBuf = JUMP_BUFFER;
    else body.jumpBuf = Math.max(0, body.jumpBuf - safeDt);

    if (body.grounded) body.coyote = COYOTE_TIME;
    else body.coyote = Math.max(0, body.coyote - safeDt);

    const fwdX = -Math.sin(body.camYaw);
    const fwdZ = -Math.cos(body.camYaw);
    const rightX = Math.cos(body.camYaw);
    const rightZ = -Math.sin(body.camYaw);
    const inF = clamp(Number(input.forward) || 0, -1, 1);
    const inR = clamp(Number(input.right) || 0, -1, 1);
    const mag = Math.hypot(inF, inR);
    const nf = mag > 1 ? inF / mag : inF;
    const nr = mag > 1 ? inR / mag : inR;
    const spd = input.sprint ? SPRINT_SPEED : WALK_SPEED;

    const wishX = fwdX * nf + rightX * nr;
    const wishZ = fwdZ * nf + rightZ * nr;
    const wLen = Math.hypot(wishX, wishZ);
    if (wLen > 0.02) {
      const targetVx = wishX * spd;
      const targetVz = wishZ * spd;
      const accel = (body.grounded ? 42 : 20) * safeDt;
      const dvx = targetVx - body.vx;
      const dvz = targetVz - body.vz;
      const d = Math.hypot(dvx, dvz);
      if (d <= accel) { body.vx = targetVx; body.vz = targetVz; }
      else { body.vx += (dvx / d) * accel; body.vz += (dvz / d) * accel; }
      const targetYaw = Math.atan2(-wishX, -wishZ);
      body.yaw += shortAngleDelta(body.yaw, targetYaw) * Math.min(1, safeDt * 14);
    } else {
      const fric = (body.grounded ? 30 : 4) * safeDt;
      const cur = Math.hypot(body.vx, body.vz);
      if (cur <= fric) { body.vx = 0; body.vz = 0; }
      else { const k = (cur - fric) / cur; body.vx *= k; body.vz *= k; }
    }

    if (lockSeeker) {
      body.vx = 0; body.vy = 0; body.vz = 0;
      body.y = 0; body.grounded = true;
      const dist = Math.hypot(body.x - SEEKER_SPAWN.x, body.z - SEEKER_SPAWN.z);
      if (dist > SEEKER_LOCK_RADIUS) {
        body.x = SEEKER_SPAWN.x + ((body.x - SEEKER_SPAWN.x) / dist) * SEEKER_LOCK_RADIUS;
        body.z = SEEKER_SPAWN.z + ((body.z - SEEKER_SPAWN.z) / dist) * SEEKER_LOCK_RADIUS;
      }
      body.anim = 'idle';
      return;
    }

    if (body.jumpBuf > 0 && body.coyote > 0) {
      body.vy = JUMP_VEL;
      body.grounded = false;
      body.coyote = 0;
      body.jumpBuf = 0;
    }

    const prevY = body.y;
    body.vy += GRAVITY * safeDt;
    if (body.vy < -32) body.vy = -32;

    const solids = map.solids;
    const stepTol = 0.28;

    /* Move X */
    body.x = clamp(body.x + body.vx * safeDt, BOUNDS.minX, BOUNDS.maxX);
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      const hw = s.w * 0.5 + PLAYER_RADIUS;
      const hd = s.d * 0.5 + PLAYER_RADIUS;
      const top = s.y + s.h * 0.5;
      const bot = s.y - s.h * 0.5;
      if (body.y + PLAYER_HEIGHT <= bot + 0.05 || body.y >= top - stepTol) continue;
      if (Math.abs(body.x - s.x) < hw && Math.abs(body.z - s.z) < hd) {
        body.x = body.x < s.x ? s.x - hw : s.x + hw;
        body.vx = 0;
      }
    }

    /* Move Z */
    body.z = clamp(body.z + body.vz * safeDt, BOUNDS.minZ, BOUNDS.maxZ);
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      const hw = s.w * 0.5 + PLAYER_RADIUS;
      const hd = s.d * 0.5 + PLAYER_RADIUS;
      const top = s.y + s.h * 0.5;
      const bot = s.y - s.h * 0.5;
      if (body.y + PLAYER_HEIGHT <= bot + 0.05 || body.y >= top - stepTol) continue;
      if (Math.abs(body.x - s.x) < hw && Math.abs(body.z - s.z) < hd) {
        body.z = body.z < s.z ? s.z - hd : s.z + hd;
        body.vz = 0;
      }
    }

    /* Move Y (ground = 0, ramps, solid tops) */
    body.y += body.vy * safeDt;
    body.grounded = false;
    let floorY = 0;

    const rY = rampSurfaceY(body.x, body.z, map);
    if (rY > floorY && prevY >= rY - 0.55 && body.y <= rY + 0.35 && body.vy <= 0.5) {
      floorY = rY;
    }

    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      const hw = s.w * 0.5 + PLAYER_RADIUS * 0.85;
      const hd = s.d * 0.5 + PLAYER_RADIUS * 0.85;
      if (Math.abs(body.x - s.x) > hw || Math.abs(body.z - s.z) > hd) continue;
      const top = s.y + s.h * 0.5;
      const bot = s.y - s.h * 0.5;
      if (body.vy <= 0 && prevY >= top - stepTol && body.y <= top + 0.08 && top > floorY) {
        floorY = top;
      } else if (body.vy > 0 && prevY + PLAYER_HEIGHT <= bot + 0.12 && body.y + PLAYER_HEIGHT >= bot) {
        body.y = bot - PLAYER_HEIGHT;
        body.vy = 0;
      }
    }

    if (body.y <= floorY + 0.02 && body.vy <= 0) {
      body.y = floorY;
      body.vy = 0;
      body.grounded = true;
    }
    if (body.y > BOUNDS.maxY) { body.y = BOUNDS.maxY; body.vy = Math.min(0, body.vy); }

    const hSpd = Math.hypot(body.vx, body.vz);
    body.anim = !body.grounded ? 'jump' : (hSpd > 0.45 ? 'run' : 'idle');
  }

  /* =====================================================================
     THREE.JS HELPERS
     ===================================================================== */
  function createSkyTexture(THREE) {
    if (typeof document === 'undefined' || !THREE.CanvasTexture) return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = 2; cv.height = 256;
      const ctx = cv.getContext('2d');
      if (!ctx) return null;
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, '#0f1742');
      grad.addColorStop(0.45, '#1e3a8a');
      grad.addColorStop(0.8, '#4f46e5');
      grad.addColorStop(1.0, '#f472b6');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 2, 256);
      const tex = new THREE.CanvasTexture(cv);
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    } catch (_) { return null; }
  }

  function createNameSprite(THREE, text, isSeeker) {
    if (typeof document === 'undefined' || !THREE.Sprite || !THREE.SpriteMaterial || !THREE.CanvasTexture) return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = 256; cv.height = 64;
      const ctx = cv.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, 256, 64);
      ctx.fillStyle = isSeeker ? 'rgba(190, 18, 60, 0.88)' : 'rgba(15, 23, 42, 0.78)';
      ctx.strokeStyle = isSeeker ? '#facc15' : '#22d3ee';
      ctx.lineWidth = 4;
      ctx.fillRect(8, 12, 240, 40);
      ctx.strokeRect(8, 12, 240, 40);
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      const label = String(text || 'JUGADOR').slice(0, 14);
      ctx.fillText(label, 128, 33);
      const tex = new THREE.CanvasTexture(cv);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(2.4, 0.6, 1);
      sp.position.set(0, 2.55, 0);
      return sp;
    } catch (_) { return null; }
  }

  function createAvatarMesh(THREE, opts) {
    const isSeeker = !!opts.isSeeker;
    const color = isSeeker ? 0xff3b5c : (opts.color || 0x22d3ee);
    const group = new THREE.Group();
    const perfMode = !!opts.perfMode;

    const torsoMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.15 });
    const headMat = new THREE.MeshStandardMaterial({ color: isSeeker ? 0x1f2937 : 0xf8fafc, roughness: 0.3 });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a, emissive: isSeeker ? 0xff3b5c : 0x00e5ff, emissiveIntensity: 0.8, roughness: 0.2
    });
    const limbMat = new THREE.MeshStandardMaterial({ color: isSeeker ? 0xfb7185 : 0x334155, roughness: 0.45 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.44), torsoMat);
    torso.position.y = 0.88;
    torso.castShadow = !perfMode;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.58), headMat);
    head.position.y = 1.5;
    head.castShadow = !perfMode;
    group.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.08), visorMat);
    visor.position.set(0, 1.5, -0.29);
    group.add(visor);

    let ring = null;
    if (isSeeker) {
      const brim = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.12, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.45 })
      );
      brim.position.y = 1.82;
      group.add(brim);
      const topHat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.48), torsoMat);
      topHat.position.y = 2.02;
      group.add(topHat);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfde047 })
      );
      beacon.position.y = 2.26;
      group.add(beacon);

      ring = new THREE.Mesh(
        new THREE.RingGeometry(0.78, 1.02, 24),
        new THREE.MeshBasicMaterial({ color: 0xff5c72, side: THREE.DoubleSide || 2, transparent: true, opacity: 0.72 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      group.add(ring);
    }

    const armGeo = new THREE.BoxGeometry(0.22, 0.56, 0.22);
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.48, 1.14, 0);
    const lam = new THREE.Mesh(armGeo, limbMat); lam.position.y = -0.24; leftArm.add(lam);
    group.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.48, 1.14, 0);
    const ram = new THREE.Mesh(armGeo, limbMat); ram.position.y = -0.24; rightArm.add(ram);
    group.add(rightArm);

    const legGeo = new THREE.BoxGeometry(0.24, 0.54, 0.24);
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.19, 0.54, 0);
    const llm = new THREE.Mesh(legGeo, limbMat); llm.position.y = -0.26; leftLeg.add(llm);
    group.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.19, 0.54, 0);
    const rlm = new THREE.Mesh(legGeo, limbMat); rlm.position.y = -0.26; rightLeg.add(rlm);
    group.add(rightLeg);

    const label = opts.name ? createNameSprite(THREE, opts.name, isSeeker) : null;
    if (label) group.add(label);

    return { group, torso, leftArm, rightArm, leftLeg, rightLeg, ring, label, isSeeker, animPhase: 0 };
  }

  function animateAvatar(av, anim, dt, time) {
    if (!av) return;
    if (av.ring) {
      const sc = 1 + Math.sin(time * 4.5) * 0.08;
      av.ring.scale.set(sc, sc, 1);
    }
    if (anim === 'run') {
      av.animPhase += dt * 13;
      const swing = Math.sin(av.animPhase) * 0.72;
      av.leftLeg.rotation.x = swing;
      av.rightLeg.rotation.x = -swing;
      av.leftArm.rotation.x = -swing * 0.85;
      av.rightArm.rotation.x = swing * 0.85;
      av.torso.position.y = 0.88 + Math.abs(Math.cos(av.animPhase)) * 0.05;
    } else if (anim === 'jump') {
      av.leftLeg.rotation.x = 0.45;
      av.rightLeg.rotation.x = -0.35;
      av.leftArm.rotation.x = -1.0;
      av.rightArm.rotation.x = -1.0;
    } else {
      av.leftLeg.rotation.x *= 0.8;
      av.rightLeg.rotation.x *= 0.8;
      av.leftArm.rotation.x *= 0.8;
      av.rightArm.rotation.x *= 0.8;
      av.torso.position.y = 0.88 + Math.sin(time * 3.0) * 0.025;
    }
  }

  function disposeObject3D(root, scene) {
    const geos = new Set(), mats = new Set(), texs = new Set();
    if (scene && scene.background && typeof scene.background.dispose === 'function') {
      texs.add(scene.background);
    }
    if (root && typeof root.traverse === 'function') {
      root.traverse(obj => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') geos.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          list.forEach(m => {
            if (!m) return;
            mats.add(m);
            if (m.map && typeof m.map.dispose === 'function') texs.add(m.map);
            if (m.emissiveMap && typeof m.emissiveMap.dispose === 'function') texs.add(m.emissiveMap);
          });
        }
      });
    }
    geos.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
    texs.forEach(t => t.dispose());
  }

  /* =====================================================================
     ONLINE VIEW FACTORY
     ===================================================================== */
  function hideSeekFactory(ctx) {
    const root = ctx.mountEl;
    const perfMode = typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('perf-mode');
    const map = buildParkMap();

    let destroyed = false;
    let state = null;
    let rafId = 0;
    let renderer = null, scene = null, camera = null, domeMesh = null;
    let ro = null;
    const ac = new AbortController();
    const sig = ac.signal;
    const avatars = new Map(); // userId -> { av, targetX, targetY, targetZ, targetYaw, curX, curY, curZ, curYaw, anim, isSeeker, color }

    const local = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, camYaw: 0,
      grounded: true, coyote: 0, jumpBuf: 0, anim: 'idle', initialized: false
    };
    const specCam = { x: 0, y: 11, z: 18, yaw: 0, free: false, targetId: null };

    let lastSentAt = 0;
    let lastSentAnim = 'idle';
    let lastPhase = '';
    let bannerTimer = 0;
    let unreadChat = 0;
    let chatOpen = false;
    const chatMessages = [];

    /* Render stage shell immediately while Three.js loads lazily */
    root.innerHTML =
      '<div class="hs-stage" data-hs-stage>' +
        '<div class="hs-loading" data-hs-loading>CARGANDO MUNDO 3D…</div>' +
        '<div class="hs-hud">' +
          '<div class="hs-hud-left">' +
            '<span class="hs-pill hs-role" data-hs-role>—</span>' +
            '<span class="hs-pill hs-phase" data-hs-phase>PREPARANDO</span>' +
            '<span class="hs-pill hs-clock" data-hs-clock>0:00</span>' +
            '<span class="hs-pill hs-count" data-hs-count>0/0</span>' +
          '</div>' +
          '<div class="hs-hud-right">' +
            '<button type="button" class="hs-chat-toggle" data-hs-chat-btn aria-label="Abrir chat">CHAT <b data-hs-chat-badge hidden>0</b></button>' +
          '</div>' +
        '</div>' +
        '<div class="hs-banner" data-hs-banner></div>' +
        '<div class="hs-blindfold" data-hs-blindfold hidden>' +
          '<div class="hs-blind-card">' +
            '<div class="hs-blind-kicker">ERES EL BUSCADOR</div>' +
            '<div class="hs-blind-title">LOS DEMÁS SE ESTÁN ESCONDIENDO</div>' +
            '<div class="hs-blind-count" data-hs-blind-count>25</div>' +
            '<p>Espera en el centro hasta que se abra la cúpula.</p>' +
          '</div>' +
        '</div>' +
        '<div class="hs-spec-bar" data-hs-spec-bar hidden>' +
          '<button type="button" class="hs-spec-btn" data-hs-spec="prev" aria-label="Anterior">◀</button>' +
          '<span class="hs-spec-label" data-hs-spec-label>ESPECTADOR</span>' +
          '<button type="button" class="hs-spec-btn" data-hs-spec="next" aria-label="Siguiente">▶</button>' +
          '<button type="button" class="hs-spec-btn hs-spec-mode" data-hs-spec="free">CÁMARA LIBRE</button>' +
        '</div>' +
        '<div class="hs-chat-panel" data-hs-chat-panel hidden>' +
          '<div class="hs-chat-head"><b data-hs-chat-title>CHAT DE SALA</b><button type="button" data-hs-chat-close aria-label="Cerrar chat">×</button></div>' +
          '<div class="hs-chat-log" data-hs-chat-log></div>' +
          '<form class="hs-chat-form" data-hs-chat-form>' +
            '<input type="text" maxlength="180" autocomplete="off" placeholder="Escribe un mensaje…" aria-label="Mensaje de chat">' +
            '<button type="submit">→</button>' +
          '</form>' +
        '</div>' +
        '<div class="hs-touch-ui" data-hs-touch>' +
          '<div class="hs-joy-zone" data-joy-zone aria-label="Joystick de movimiento">' +
            '<div class="hs-joy-base"><div class="hs-joy-knob" data-joy-knob></div></div>' +
          '</div>' +
          '<div class="hs-actions-right">' +
            '<button type="button" class="hs-catch-btn" data-btn-catch hidden aria-label="Atrapar">ATRAPAR</button>' +
            '<div class="hs-actions-row">' +
              '<button type="button" class="hs-sprint-btn" data-btn-sprint aria-label="Correr">CORRER</button>' +
              '<button type="button" class="hs-jump-btn" data-btn-jump aria-label="Saltar">SALTAR</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    const stage = root.querySelector('[data-hs-stage]');
    const loadingEl = root.querySelector('[data-hs-loading]');
    const elRole = root.querySelector('[data-hs-role]');
    const elPhase = root.querySelector('[data-hs-phase]');
    const elClock = root.querySelector('[data-hs-clock]');
    const elCount = root.querySelector('[data-hs-count]');
    const elBanner = root.querySelector('[data-hs-banner]');
    const elBlind = root.querySelector('[data-hs-blindfold]');
    const elBlindCount = root.querySelector('[data-hs-blind-count]');
    const elSpecBar = root.querySelector('[data-hs-spec-bar]');
    const elSpecLabel = root.querySelector('[data-hs-spec-label]');
    const btnCatch = root.querySelector('[data-btn-catch]');
    const btnJump = root.querySelector('[data-btn-jump]');
    const btnSprint = root.querySelector('[data-btn-sprint]');
    const joyZone = root.querySelector('[data-joy-zone]');
    const joyKnob = root.querySelector('[data-joy-knob]');
    const chatBtn = root.querySelector('[data-hs-chat-btn]');
    const chatBadge = root.querySelector('[data-hs-chat-badge]');
    const chatPanel = root.querySelector('[data-hs-chat-panel]');
    const chatTitle = root.querySelector('[data-hs-chat-title]');
    const chatLog = root.querySelector('[data-hs-chat-log]');
    const chatForm = root.querySelector('[data-hs-chat-form]');
    const chatInput = chatForm ? chatForm.querySelector('input') : null;

    function showBanner(msg, cls) {
      if (!elBanner) return;
      elBanner.textContent = msg;
      elBanner.className = 'hs-banner show ' + (cls || '');
      bannerTimer = 2.0;
    }

    function renderChat() {
      if (!chatLog) return;
      if (!chatMessages.length) {
        chatLog.innerHTML = '<div class="hs-chat-empty">Sin mensajes todavía.</div>';
        return;
      }
      chatLog.innerHTML = chatMessages.map(m => {
        const isMe = m.userId === ctx.me;
        const spec = m.channel === 'spectator' ? '<span class="rm-chat-tag">ESP</span>' : '';
        return '<div class="hs-chat-msg' + (isMe ? ' is-me' : '') + (m.channel === 'spectator' ? ' is-spec' : '') + '">' +
          '<b>' + PV.esc(m.name || 'JUGADOR') + spec + ':</b> ' +
          '<span>' + PV.esc(m.text || '') + '</span></div>';
      }).join('');
      chatLog.scrollTop = chatLog.scrollHeight;
    }

    const onChatMsg = msg => {
      if (destroyed || !msg || typeof msg.text !== 'string') return;
      if (chatMessages.some(x => x.id && msg.id && x.id === msg.id)) return;
      chatMessages.push(msg);
      if (chatMessages.length > 40) chatMessages.splice(0, chatMessages.length - 40);
      if (!chatOpen) {
        unreadChat += 1;
        if (chatBadge) { chatBadge.hidden = false; chatBadge.textContent = String(unreadChat); }
      }
      renderChat();
    };
    if (ctx.socket && typeof ctx.socket.on === 'function') {
      ctx.socket.on('room:chat', onChatMsg);
    }
    if (PV.net && typeof PV.net.request === 'function') {
      PV.net.request('room:chatHistory', {}).then(out => {
        if (destroyed || !out || !Array.isArray(out.messages)) return;
        chatMessages.splice(0, chatMessages.length, ...out.messages.slice(-40));
        renderChat();
      }).catch(() => {});
    }

    function setChatOpen(open) {
      chatOpen = !!open;
      if (chatPanel) chatPanel.hidden = !chatOpen;
      if (chatOpen) {
        unreadChat = 0;
        if (chatBadge) chatBadge.hidden = true;
        renderChat();
      }
    }

    if (chatBtn) chatBtn.addEventListener('click', () => setChatOpen(!chatOpen), { signal: sig });
    const chatClose = root.querySelector('[data-hs-chat-close]');
    if (chatClose) chatClose.addEventListener('click', () => setChatOpen(false), { signal: sig });
    if (chatForm && chatInput) {
      chatForm.addEventListener('submit', async e => {
        e.preventDefault();
        const text = chatInput.value.trim();
        if (!text) return;
        chatInput.value = '';
        if (PV.net && typeof PV.net.request === 'function') {
          try { await PV.net.request('room:chat', { text }); }
          catch (err) { ctx.toast('CHAT', (err && err.message) || 'No se pudo enviar', 'close', '#ff5c7a'); }
        }
      }, { signal: sig });
    }

    /* Input state */
    const keys = new Set();
    let pendingJump = false;
    let joyPointerId = null, joyOx = 0, joyOy = 0, joyX = 0, joyY = 0;
    let jumpPointerId = null, sprintPointerId = null, touchSprint = false;
    let camPointerId = null, camLastX = 0, camDragDelta = 0, camDownX = 0, camDownY = 0, camMoved = 0;

    function isTypingTarget(e) {
      const t = e && e.target;
      return !!(t && t.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    }

    function livingPlayers() {
      if (!state || !Array.isArray(state.players)) return [];
      return state.players.filter(p => !p.left && p.role !== 'spectator');
    }

    function cycleSpectator(dir) {
      const list = livingPlayers();
      if (!list.length) return;
      specCam.free = false;
      const idx = list.findIndex(p => p.userId === specCam.targetId);
      const next = list[(idx + dir + list.length) % list.length];
      specCam.targetId = next.userId;
      updateHud();
    }

    function tryCatch() {
      if (!state || state.phase !== 'seeking' || !state.you || !state.you.isSeeker) return;
      ctx.action('catch', {}, { silent: true }).then(res => {
        if (res && res.ok) ctx.sfx('win');
      });
    }

    function findNearestCatchable() {
      if (!state || state.phase !== 'seeking' || !state.you || !state.you.isSeeker) return null;
      let best = null, bestDist = Infinity;
      for (const p of (state.players || [])) {
        if (p.userId === ctx.me || p.left || p.originalRole !== 'hider' || p.caught || p.hidden) continue;
        const e = avatars.get(p.userId);
        const tx = e ? e.curX : p.x, ty = e ? e.curY : p.y, tz = e ? e.curZ : p.z;
        if (tx == null || ty == null || tz == null) continue;
        const h = Math.hypot(local.x - tx, local.z - tz);
        const dy = Math.abs(local.y - ty);
        if (h <= CATCH_RANGE && dy <= CATCH_MAX_DY && h < bestDist) {
          bestDist = h;
          best = p;
        }
      }
      return best;
    }

    function sendMove(force) {
      if (!state || !ctx.socket || (state.phase !== 'hiding' && state.phase !== 'seeking')) return;
      if (state.you && state.you.isSpectator) return;
      const now = performance.now();
      if (!force && local.anim === lastSentAnim && now - lastSentAt < MOVE_SEND_MS) return;
      lastSentAt = now;
      lastSentAnim = local.anim;
      const payload = {
        matchId: ctx.matchId,
        type: 'move',
        payload: {
          x: Math.round(local.x * 100) / 100,
          y: Math.round(local.y * 100) / 100,
          z: Math.round(local.z * 100) / 100,
          yaw: Math.round(local.yaw * 1000) / 1000,
          anim: local.anim
        }
      };
      ctx.socket.emit('game:action', payload);
    }

    window.addEventListener('keydown', e => {
      if (isTypingTarget(e)) return;
      const code = e.code;
      if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
        e.preventDefault();
      }
      if (code === 'Space' && !e.repeat) pendingJump = true;
      if (code === 'KeyE' && !e.repeat && state && state.phase === 'seeking' && state.you && state.you.isSeeker) {
        tryCatch();
      }
      if (state && state.you && state.you.isSpectator && !e.repeat) {
        if (code === 'BracketLeft') cycleSpectator(-1);
        else if (code === 'BracketRight' || code === 'Tab') { e.preventDefault(); cycleSpectator(1); }
      }
      keys.add(code);
    }, { signal: sig });

    window.addEventListener('keyup', e => keys.delete(e.code), { signal: sig });
    window.addEventListener('blur', () => {
      keys.clear();
      joyPointerId = null; joyX = 0; joyY = 0;
      jumpPointerId = null; sprintPointerId = null; touchSprint = false; camPointerId = null;
      if (joyKnob) joyKnob.style.transform = 'translate3d(0,0,0)';
      if (btnJump) btnJump.classList.remove('pressed');
      if (btnSprint) btnSprint.classList.remove('pressed');
    }, { signal: sig });

    /* Spectator buttons */
    stage.addEventListener('click', e => {
      const sb = e.target.closest('[data-hs-spec]');
      if (!sb) return;
      const act = sb.dataset.hsSpec;
      if (act === 'prev') cycleSpectator(-1);
      else if (act === 'next') cycleSpectator(1);
      else if (act === 'free') {
        specCam.free = !specCam.free;
        sb.classList.toggle('on', specCam.free);
        updateHud();
      }
    }, { signal: sig });

    /* Virtual joystick (dedicated pointerId) */
    const JOY_MAX_R = 40;
    const markTouch = e => { if (e && e.pointerType === 'touch' && stage) stage.classList.add('is-touch'); };
    function updateJoy(cx, cy) {
      const dx = cx - joyOx, dy = cy - joyOy;
      const dist = Math.hypot(dx, dy);
      const cl = Math.min(dist, JOY_MAX_R);
      const nx = dist > 0 ? (dx / dist) * (cl / JOY_MAX_R) : 0;
      const ny = dist > 0 ? (dy / dist) * (cl / JOY_MAX_R) : 0;
      if (Math.hypot(nx, ny) < 0.12) { joyX = 0; joyY = 0; }
      else { joyX = nx; joyY = -ny; }
      if (joyKnob) joyKnob.style.transform = 'translate3d(' + (nx * JOY_MAX_R).toFixed(1) + 'px,' + (ny * JOY_MAX_R).toFixed(1) + 'px,0)';
    }
    if (joyZone) {
      joyZone.addEventListener('pointerdown', e => {
        markTouch(e);
        if (joyPointerId !== null) return;
        e.preventDefault(); e.stopPropagation();
        joyPointerId = e.pointerId;
        const r = joyZone.getBoundingClientRect();
        joyOx = r.left + r.width * 0.5; joyOy = r.top + r.height * 0.5;
        try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
        joyZone.classList.add('active');
        updateJoy(e.clientX, e.clientY);
      }, { signal: sig });
      const endJoy = e => {
        if (e.pointerId !== joyPointerId) return;
        joyPointerId = null; joyX = 0; joyY = 0;
        joyZone.classList.remove('active');
        if (joyKnob) joyKnob.style.transform = 'translate3d(0,0,0)';
      };
      joyZone.addEventListener('pointermove', e => {
        if (e.pointerId !== joyPointerId) return;
        e.preventDefault(); updateJoy(e.clientX, e.clientY);
      }, { signal: sig });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => joyZone.addEventListener(ev, endJoy, { signal: sig }));
    }

    if (btnJump) {
      btnJump.addEventListener('pointerdown', e => {
        markTouch(e); e.preventDefault(); e.stopPropagation();
        jumpPointerId = e.pointerId;
        try { btnJump.setPointerCapture(e.pointerId); } catch (_) {}
        btnJump.classList.add('pressed');
        pendingJump = true;
      }, { signal: sig });
      const endJump = e => { if (e.pointerId === jumpPointerId) { jumpPointerId = null; btnJump.classList.remove('pressed'); } };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => btnJump.addEventListener(ev, endJump, { signal: sig }));
    }

    if (btnSprint) {
      btnSprint.addEventListener('pointerdown', e => {
        markTouch(e); e.preventDefault(); e.stopPropagation();
        sprintPointerId = e.pointerId;
        try { btnSprint.setPointerCapture(e.pointerId); } catch (_) {}
        touchSprint = true;
        btnSprint.classList.add('pressed');
      }, { signal: sig });
      const endSprint = e => { if (e.pointerId === sprintPointerId) { sprintPointerId = null; touchSprint = false; btnSprint.classList.remove('pressed'); } };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => btnSprint.addEventListener(ev, endSprint, { signal: sig }));
    }

    if (btnCatch) {
      btnCatch.addEventListener('pointerdown', e => {
        markTouch(e); e.preventDefault(); e.stopPropagation();
        tryCatch();
      }, { signal: sig });
    }

    function updateHud() {
      if (!state) return;
      const you = state.you || {};
      const isSeeker = !!you.isSeeker;
      const isSpec = !!you.isSpectator;
      if (elRole) {
        elRole.textContent = isSpec ? 'ESPECTADOR' : (isSeeker ? 'BUSCADOR' : 'ESCONDIDO');
        elRole.className = 'hs-pill hs-role ' + (isSpec ? 'spec' : (isSeeker ? 'seeker' : 'hider'));
      }
      if (elPhase) {
        elPhase.textContent = state.phase === 'hiding' ? 'ESCONDITE' : (state.phase === 'seeking' ? 'BÚSQUEDA' : 'RESULTADO');
      }
      const rem = ctx.remaining(state.endsAt);
      if (elClock) elClock.textContent = fmtClock(rem);
      if (elCount) elCount.textContent = (state.remainingHiders || 0) + '/' + (state.totalHiders || 0) + ' ocultos';

      const blind = state.phase === 'hiding' && isSeeker;
      if (elBlind) elBlind.hidden = !blind;
      if (blind && elBlindCount) elBlindCount.textContent = String(Math.max(0, Math.ceil(rem / 1000)));

      if (elSpecBar) elSpecBar.hidden = !isSpec;
      if (isSpec && elSpecLabel) {
        if (specCam.free) elSpecLabel.textContent = 'CÁMARA LIBRE';
        else {
          const target = (state.players || []).find(p => p.userId === specCam.targetId);
          elSpecLabel.textContent = target ? ('VIENDO A ' + target.name) : 'ESPECTADOR';
        }
      }
      if (chatTitle) {
        chatTitle.textContent = isSpec && (state.phase === 'hiding' || state.phase === 'seeking')
          ? 'CHAT ESPECTADORES'
          : 'CHAT DE SALA';
      }
      if (btnCatch) {
        const showCatch = isSeeker && !isSpec && state.phase === 'seeking';
        btnCatch.hidden = !showCatch;
        if (showCatch) {
          const near = findNearestCatchable();
          btnCatch.classList.toggle('ready', !!near);
        }
      }
    }

    /* Build Three.js world once PV.loadThree() resolves */
    function initScene(THREE) {
      if (destroyed) return;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: !perfMode, powerPreference: 'high-performance' });
      } catch (_) {
        if (loadingEl) loadingEl.textContent = 'Tu dispositivo no tiene WebGL disponible para HIDE & SEEK 3D.';
        return;
      }
      if (loadingEl) loadingEl.hidden = true;
      const dpr = Math.min(window.devicePixelRatio || 1, perfMode ? 1 : 1.75);
      if (renderer.setPixelRatio) renderer.setPixelRatio(dpr);
      if (renderer.shadowMap) {
        renderer.shadowMap.enabled = !perfMode;
        if (THREE.PCFSoftShadowMap) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
      if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
      const canvas = renderer.domElement;
      if (canvas) {
        canvas.className = 'hs-canvas';
        stage.insertBefore(canvas, stage.firstChild);
        canvas.addEventListener('pointerdown', e => {
          markTouch(e);
          if (camPointerId !== null) return;
          camPointerId = e.pointerId;
          camLastX = camDownX = e.clientX;
          camDownY = e.clientY;
          camMoved = 0;
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }, { signal: sig });
        canvas.addEventListener('pointermove', e => {
          if (e.pointerId !== camPointerId) return;
          const dx = e.clientX - camLastX;
          camLastX = e.clientX;
          camMoved += Math.abs(dx);
          camDragDelta -= dx * (e.pointerType === 'touch' ? 0.0085 : 0.006);
        }, { signal: sig });
        const endCam = e => {
          if (e.pointerId !== camPointerId) return;
          camPointerId = null;
          if (e.pointerType === 'mouse' && camMoved < 8 && Math.hypot(e.clientX - camDownX, e.clientY - camDownY) < 8) {
            tryCatch();
          }
        };
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => canvas.addEventListener(ev, endCam, { signal: sig }));
      }

      scene = new THREE.Scene();
      scene.background = createSkyTexture(THREE) || new THREE.Color(0x1e3a8a);
      scene.fog = new THREE.Fog(0x2d3a8c, 34, 96);

      const getW = () => stage.clientWidth || 800;
      const getH = () => Math.max(1, stage.clientHeight || 480);
      camera = new THREE.PerspectiveCamera(62, getW() / getH(), 0.1, 160);

      const resize = () => {
        if (!camera || !renderer) return;
        const w = getW(), h = getH();
        camera.aspect = w / h;
        if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
        if (renderer.setSize) renderer.setSize(w, h, false);
      };
      resize();
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(stage); }
      window.addEventListener('resize', resize, { signal: sig });

      scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));
      const sun = new THREE.DirectionalLight(0xfffbeb, 1.0);
      sun.position.set(18, 36, 16);
      if (!perfMode && sun.shadow && sun.shadow.mapSize) {
        sun.castShadow = true;
        sun.shadow.mapSize.width = 1024;
        sun.shadow.mapSize.height = 1024;
        if (sun.shadow.camera) {
          sun.shadow.camera.left = -32; sun.shadow.camera.right = 32;
          sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
        }
      }
      scene.add(sun);

      /* Ground grass plane */
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(58, 58),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = !perfMode;
      scene.add(ground);

      /* Build solids */
      map.solids.forEach(s => {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(s.w, s.h, s.d),
          new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.65, metalness: 0.05 })
        );
        m.position.set(s.x, s.y, s.z);
        m.castShadow = !perfMode && s.kind !== 'platform';
        m.receiveShadow = !perfMode;
        scene.add(m);
      });

      /* Build ramps as sloped boxes */
      map.ramps.forEach(r => {
        const len = r.axis === 'z' ? (r.maxZ - r.minZ) : (r.maxX - r.minX);
        const wid = r.axis === 'z' ? (r.maxX - r.minX) : (r.maxZ - r.minZ);
        const dy = r.yHigh - r.yLow;
        const slopeLen = Math.hypot(len, dy);
        const angle = Math.atan2(dy, len);
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(r.axis === 'z' ? wid : slopeLen, 0.28, r.axis === 'z' ? slopeLen : wid),
          new THREE.MeshStandardMaterial({ color: r.color, roughness: 0.55 })
        );
        m.position.set((r.minX + r.maxX) * 0.5, (r.yLow + r.yHigh) * 0.5 - 0.08, (r.minZ + r.maxZ) * 0.5);
        if (r.axis === 'z') m.rotation.x = r.dir > 0 ? angle : -angle;
        else m.rotation.z = r.dir > 0 ? angle : -angle;
        m.receiveShadow = !perfMode;
        scene.add(m);
      });

      /* Build walkthrough bushes */
      map.bushes.forEach(b => {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(b.w, b.h, b.d),
          new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.85, transparent: true, opacity: 0.9 })
        );
        m.position.set(b.x, b.y, b.z);
        m.castShadow = !perfMode;
        scene.add(m);
      });

      /* Visual decor (paths, canopies, lamps, gazebo roof) */
      map.decor.forEach(d => {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(d.w, d.h, d.d),
          d.kind === 'lamp'
            ? new THREE.MeshBasicMaterial({ color: d.color })
            : new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.72 })
        );
        m.position.set(d.x, d.y, d.z);
        scene.add(m);
      });

      /* Energy dome over Seeker gazebo during hiding phase */
      domeMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(3.8, 3.8, 4.0, 20),
        new THREE.MeshBasicMaterial({ color: 0xff5c72, transparent: true, opacity: 0.24, side: THREE.DoubleSide || 2 })
      );
      domeMesh.position.set(0, 2.0, 0);
      scene.add(domeMesh);

      if (state) syncAvatarsFromState(state);

      let lastNow = performance.now();
      let hudAccum = 0;
      const loop = now => {
        if (destroyed) return;
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        const t = now / 1000;

        if (domeMesh && state) {
          domeMesh.visible = state.phase === 'hiding';
        }

        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0 && elBanner) elBanner.className = 'hs-banner';
        }

        const camKeys = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') && !(state && state.phase === 'seeking' && state.you && state.you.isSeeker) ? 1 : 0);
        const camDelta = camKeys * CAM_ROT_SPEED * dt + camDragDelta;
        camDragDelta = 0;

        const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + joyY;
        const right = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + joyX;
        const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprint;
        const jumpPressed = pendingJump;
        pendingJump = false;

        if (state && state.you && !state.you.isSpectator && (state.phase === 'hiding' || state.phase === 'seeking')) {
          const lockSeeker = state.phase === 'hiding' && state.you.isSeeker;
          stepLocalPhysics(local, dt, { forward: fwd, right, sprint, jumpPressed, camDelta }, map, lockSeeker);
          const myEntry = avatars.get(ctx.me);
          if (myEntry) {
            myEntry.av.group.position.set(local.x, local.y, local.z);
            myEntry.av.group.rotation.y = local.yaw;
            myEntry.av.group.visible = true;
            if (myEntry.av.label) myEntry.av.label.visible = false;
            animateAvatar(myEntry.av, local.anim, dt, t);
          }
          sendMove(false);

          const camDist = 7.4, camH = 3.7;
          const cx = local.x + Math.sin(local.camYaw) * camDist;
          const cz = local.z + Math.cos(local.camYaw) * camDist;
          camera.position.x += (cx - camera.position.x) * (1 - Math.exp(-10 * dt));
          camera.position.y += ((local.y + camH) - camera.position.y) * (1 - Math.exp(-10 * dt));
          camera.position.z += (cz - camera.position.z) * (1 - Math.exp(-10 * dt));
          camera.lookAt(local.x, local.y + 1.45, local.z);
        } else {
          /* Spectator / Result camera */
          specCam.yaw += camDelta;
          if (specCam.free) {
            const fSpd = (sprint ? 16 : 10) * dt;
            specCam.x = clamp(specCam.x + (-Math.sin(specCam.yaw) * fwd + Math.cos(specCam.yaw) * right) * fSpd, -32, 32);
            specCam.z = clamp(specCam.z + (-Math.cos(specCam.yaw) * fwd - Math.sin(specCam.yaw) * right) * fSpd, -32, 32);
            const vy = (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0);
            specCam.y = clamp(specCam.y + vy * 8 * dt, 2.5, 24);
            camera.position.set(specCam.x, specCam.y, specCam.z);
            camera.lookAt(specCam.x - Math.sin(specCam.yaw) * 8, specCam.y - 2.2, specCam.z - Math.cos(specCam.yaw) * 8);
          } else {
            const target = avatars.get(specCam.targetId);
            const tx = target ? target.curX : 0;
            const ty = target ? target.curY : 0;
            const tz = target ? target.curZ : 0;
            const cx = tx + Math.sin(specCam.yaw) * 8.5;
            const cz = tz + Math.cos(specCam.yaw) * 8.5;
            camera.position.x += (cx - camera.position.x) * (1 - Math.exp(-8 * dt));
            camera.position.y += ((ty + 4.4) - camera.position.y) * (1 - Math.exp(-8 * dt));
            camera.position.z += (cz - camera.position.z) * (1 - Math.exp(-8 * dt));
            camera.lookAt(tx, ty + 1.4, tz);
          }
        }

        /* Interpolate remote avatars + line-of-sight label gating */
        const viewerIsSeeker = !!(state && state.you && state.you.isSeeker && !state.you.isSpectator);
        const lerpF = 1 - Math.exp(-14 * dt);
        avatars.forEach((entry, uid) => {
          if (uid === ctx.me) return;
          if (!entry.visible) { entry.av.group.visible = false; return; }
          entry.av.group.visible = true;
          entry.curX += (entry.targetX - entry.curX) * lerpF;
          entry.curY += (entry.targetY - entry.curY) * lerpF;
          entry.curZ += (entry.targetZ - entry.curZ) * lerpF;
          entry.curYaw += shortAngleDelta(entry.curYaw, entry.targetYaw) * lerpF;
          entry.av.group.position.set(entry.curX, entry.curY, entry.curZ);
          entry.av.group.rotation.y = entry.curYaw;
          animateAvatar(entry.av, entry.anim, dt, t);

          if (entry.av.label) {
            if (viewerIsSeeker && !entry.isSeeker) {
              const dist = Math.hypot(local.x - entry.curX, local.z - entry.curZ);
              entry.av.label.visible = dist <= LABEL_SEEKER_MAX_DIST &&
                hasLineOfSight(local.x, local.y + 1.4, local.z, entry.curX, entry.curY + 1.4, entry.curZ, map);
            } else {
              entry.av.label.visible = true;
            }
          }
        });

        hudAccum += dt;
        if (hudAccum >= 0.15) { hudAccum = 0; updateHud(); }
        renderer.render(scene, camera);
      };
      rafId = requestAnimationFrame(loop);
    }

    function syncAvatarsFromState(s) {
      if (!scene || !window.THREE) return;
      const THREE = window.THREE;
      (s.players || []).forEach((p, idx) => {
        const isSeeker = p.originalRole === 'seeker';
        const show = !p.left && p.role !== 'spectator' && !p.hidden && p.x != null;
        let entry = avatars.get(p.userId);
        if (!entry) {
          const av = createAvatarMesh(THREE, {
            isSeeker,
            color: HIDER_COLORS[idx % HIDER_COLORS.length],
            name: p.name,
            perfMode
          });
          scene.add(av.group);
          entry = {
            av, isSeeker, visible: show,
            curX: p.x || 0, curY: p.y || 0, curZ: p.z || 0, curYaw: p.yaw || 0,
            targetX: p.x || 0, targetY: p.y || 0, targetZ: p.z || 0, targetYaw: p.yaw || 0,
            anim: p.anim || 'idle'
          };
          avatars.set(p.userId, entry);
        }
        entry.visible = show;
        if (show) {
          entry.targetX = p.x; entry.targetY = p.y; entry.targetZ = p.z;
          entry.targetYaw = p.yaw || 0;
          entry.anim = p.anim || 'idle';
        }
      });
    }

    PV.loadThree().then(initScene).catch(() => {
      if (!destroyed && loadingEl) loadingEl.textContent = 'No se pudo cargar Three.js. Comprueba tu conexión.';
    });

    return {
      update(s) {
        if (destroyed || !s) return;
        state = s;
        if (!local.initialized && s.you) {
          local.x = s.you.x || 0; local.y = s.you.y || 0; local.z = s.you.z || 0;
          local.yaw = s.you.yaw || 0; local.camYaw = local.yaw;
          local.initialized = true;
        }
        if (s.phase !== lastPhase) {
          if (lastPhase === 'hiding' && s.phase === 'seeking') {
            showBanner('¡COMIENZA LA BÚSQUEDA!', 'warn');
            ctx.sfx('win');
          }
          lastPhase = s.phase;
        }
        if (s.you && s.you.isSpectator && !specCam.targetId) {
          const alive = livingPlayers();
          if (alive.length) specCam.targetId = alive[0].userId;
        }
        syncAvatarsFromState(s);
        updateHud();
      },
      event(ev) {
        if (destroyed || !ev) return;
        if (ev.type === 'positions' && Array.isArray(ev.players)) {
          for (let i = 0; i < ev.players.length; i++) {
            const p = ev.players[i];
            if (p.id === ctx.me) continue;
            const entry = avatars.get(p.id);
            if (!entry) continue;
            entry.targetX = p.x; entry.targetY = p.y; entry.targetZ = p.z;
            entry.targetYaw = p.yaw || 0;
            entry.anim = p.anim || 'idle';
          }
        } else if (ev.type === 'caught') {
          showBanner((ev.victimName || 'Alguien') + ' fue atrapado', 'bad');
          ctx.sfx('hit');
          if (ev.victimId === ctx.me) {
            ctx.toast('ATRAPADO', 'Ahora estás en modo espectador.', 'skull', '#ff5c72');
          }
        } else if (ev.type === 'phase_seeking') {
          showBanner('¡COMIENZA LA BÚSQUEDA!', 'warn');
        }
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        ac.abort();
        if (ro) { ro.disconnect(); ro = null; }
        if (ctx.socket && typeof ctx.socket.off === 'function') {
          ctx.socket.off('room:chat', onChatMsg);
        }
        if (scene) disposeObject3D(scene, scene);
        if (renderer && typeof renderer.dispose === 'function') renderer.dispose();
        avatars.clear();
        scene = null; renderer = null; camera = null; domeMesh = null;
        root.innerHTML = '';
      }
    };
  }

  hideSeekFactory._buildMap = buildParkMap;
  hideSeekFactory._hasLineOfSight = hasLineOfSight;
  hideSeekFactory._stepPhysics = stepLocalPhysics;
  hideSeekFactory._constants = { MAP_HALF, CATCH_RANGE, LABEL_SEEKER_MAX_DIST };

  PV.registerOnlineGame('hideseek', hideSeekFactory);
})();

/* PIXELVERSE — PIXEL KART deterministic arcade physics, AI bots, Grand Prix & Time Trial (UMD)
   Designed cleanly so Fase 17 Online multiplayer can reuse the exact same simulation steps. */
(function (root, factory) {
  const deps = typeof module === 'object' && module.exports
    ? { tracks: require('./tracks'), vehicles: require('./vehicles') }
    : { tracks: root.PV_KART.tracks, vehicles: root.PV_KART.vehicles };
  const api = factory(deps.tracks, deps.vehicles);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_KART = root.PV_KART || {};
    root.PV_KART.physics = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (T, V) {
  'use strict';

  const RECORDS_KEY = 'pixelverse_kart_timetrial_v1';
  const GP_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];
  const BOT_NAMES = ['NOVA', 'BLITZ', 'APEX', 'DRIFT', 'VORTEX', 'PULSE', 'ORBIT'];
  const KART_RADIUS = 1.45;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function loadTimeRecords() {
    try {
      const raw = typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem(RECORDS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveTimeRecord(trackId, totalMs, bestLapMs, mode) {
    const key = `${trackId}_${mode || 'timetrial'}`;
    const recs = loadTimeRecords();
    const prev = recs[key];
    const isNew = !prev || totalMs < prev.totalMs;
    const entry = {
      totalMs: Math.round(totalMs),
      bestLapMs: Math.round(bestLapMs || totalMs),
      at: Date.now()
    };
    if (isNew) {
      recs[key] = entry;
    } else if (bestLapMs && (!prev.bestLapMs || bestLapMs < prev.bestLapMs)) {
      prev.bestLapMs = Math.round(bestLapMs);
    }
    const history = Array.isArray(recs[key + '_hist']) ? recs[key + '_hist'] : [];
    history.unshift(entry);
    recs[key + '_hist'] = history.slice(0, 6);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(RECORDS_KEY, JSON.stringify(recs));
      }
    } catch (_) {}
    return { isNew, best: recs[key], history: recs[key + '_hist'] };
  }

  function createGrandPrixCup(difficulty, playerVehicleId, botCount) {
    return {
      active: true,
      difficulty: difficulty || 'normal',
      playerVehicleId: playerVehicleId || 'turbo_bolt',
      botCount: clamp(Math.floor(botCount || 5), 1, 7),
      trackOrder: ['forest', 'cyber', 'desert', 'sky'],
      raceIndex: 0,
      standings: new Map(), // id -> { id, name, isPlayer, points, wins, totalMs }
      lastRaceResults: []
    };
  }

  function recordGrandPrixRace(cup, results) {
    cup.lastRaceResults = results.slice();
    results.forEach((r, idx) => {
      const pts = GP_POINTS[idx] || 1;
      const cur = cup.standings.get(r.id) || {
        id: r.id, name: r.name, isPlayer: r.isPlayer, vehicleId: r.vehicleId,
        points: 0, wins: 0, totalMs: 0
      };
      cur.points += pts;
      if (idx === 0) cur.wins += 1;
      cur.totalMs += r.finishMs || 0;
      cup.standings.set(r.id, cur);
    });
    cup.raceIndex += 1;
    const table = Array.from(cup.standings.values()).sort((a, b) =>
      b.points !== a.points ? b.points - a.points : a.totalMs - b.totalMs
    );
    return {
      finishedCup: cup.raceIndex >= cup.trackOrder.length,
      table
    };
  }

  /* Create deterministic race simulation */
  function createRaceSim(opts) {
    const o = opts || {};
    const track = T.getTrack(o.trackId || 'forest');
    const mode = o.mode || 'quick'; // grandprix | quick | timetrial | neondrift
    const difficulty = o.difficulty || 'normal'; // easy | normal | hard
    const totalLaps = Math.max(1, Math.floor(Number(o.laps) || track.laps || 3));
    const botCount = mode === 'timetrial' ? 0 : clamp(Math.floor(o.botCount != null ? o.botCount : 5), 0, 7);

    const diffMult = difficulty === 'easy' ? 0.82 : (difficulty === 'hard' ? 1.03 : 0.93);
    const playerVehicle = mode === 'neondrift' && V.getVehicle(o.playerVehicleId).kind !== 'hover'
      ? V.getVehicle('hyper_pulse')
      : V.getVehicle(o.playerVehicleId || 'turbo_bolt');

    const startSample = track.samples[0];
    const startYaw = Math.atan2(-startSample.tx, -startSample.tz);

    const racers = [];
    const makeRacer = (id, name, isPlayer, vDef, slotIdx) => {
      const row = Math.floor(slotIdx / 2);
      const col = slotIdx % 2 === 0 ? -1 : 1;
      const back = 2.6 + row * 4.4;
      const lat = col * 3.1;
      const sx = startSample.x - startSample.tx * back + startSample.rx * lat;
      const sz = startSample.z - startSample.tz * back + startSample.rz * lat;
      const params = V.derivePhysicsParams(vDef);
      return {
        id,
        name,
        isPlayer,
        vehicleId: vDef.id,
        vehicle: vDef,
        params,
        x: sx,
        y: startSample.y,
        z: sz,
        vx: 0,
        vz: 0,
        speed: 0,
        heading: startYaw,
        steerVisual: 0,
        wheelSpin: 0,
        bodyRoll: 0,
        bodyPitch: 0,
        // Drift & Boost
        drifting: false,
        driftDir: 0,
        driftCharge: 0,      // seconds drifting (0..2.2)
        driftLevel: 0,       // 0 | 1 (cyan) | 2 (gold)
        boostEnergy: 100,    // 0..100 for Shift nitro
        boostTimer: 0,       // active speed burst seconds
        boostMult: 1,
        braking: false,
        // Neon Drift scoring
        driftScore: 0,
        driftCombo: 0,
        // Lap / checkpoint tracking (anti-cheat)
        sampleIdx: 0,
        lap: 1,
        passedSectors: new Set([0]),
        lastSector: 0,
        progress: 0,
        lapStartMs: 0,
        bestLapMs: null,
        lapTimes: [],
        finished: false,
        finishMs: null,
        rank: slotIdx + 1,
        // Recovery
        offTrackTimer: 0,
        hitCooldown: 0,
        // AI metadata
        botLane: col * (1.2 + (slotIdx % 3) * 0.9),
        botSkill: diffMult * (0.94 + (slotIdx % 4) * 0.035)
      };
    };

    const player = makeRacer('player', o.playerName || 'TÚ', true, playerVehicle, 0);
    racers.push(player);

    const botPool = mode === 'neondrift'
      ? V.VEHICLES.filter(v => v.kind === 'hover')
      : V.VEHICLES.filter(v => v.kind === 'kart');

    for (let i = 0; i < botCount; i++) {
      const bv = botPool[i % botPool.length];
      racers.push(makeRacer('bot_' + i, BOT_NAMES[i % BOT_NAMES.length], false, bv, i + 1));
    }

    const sim = {
      track,
      mode,
      difficulty,
      totalLaps,
      racers,
      player,
      elapsedMs: 0,
      started: false,
      finished: false,
      countdownSec: 3,
      events: []
    };

    /* Competitive AI controller following look-ahead spline + drifts + boosts */
    function computeBotInput(r) {
      const n = track.samples.length;
      const lookAhead = 7;
      const tIdx = (r.sampleIdx + lookAhead) % n;
      const farIdx = (r.sampleIdx + 16) % n;
      const targetSample = track.samples[tIdx];
      const farSample = track.samples[farIdx];

      let tx = targetSample.x + targetSample.rx * r.botLane;
      let tz = targetSample.z + targetSample.rz * r.botLane;
      // Occasionally aim for shortcut entry
      if (track.shortcut && Math.abs(r.sampleIdx - track.shortcut.entryIdx) < 10 && r.botSkill >= 0.92) {
        const sc = track.shortcut.points[1];
        tx = sc.x;
        tz = sc.z;
      }

      const desiredYaw = Math.atan2(-(tx - r.x), -(tz - r.z));
      const diff = wrapAngle(desiredYaw - r.heading);
      const farYaw = Math.atan2(-(farSample.x - targetSample.x), -(farSample.z - targetSample.z));
      const cornerSharp = Math.abs(wrapAngle(farYaw - desiredYaw));

      const steer = clamp(-diff * 2.4, -1, 1);
      const drift = cornerSharp > 0.36 && Math.abs(steer) > 0.45 && r.speed > 18;
      const boost = cornerSharp < 0.22 && r.boostEnergy >= 45 && r.boostTimer <= 0;

      return {
        throttle: 1,
        brake: 0,
        steer,
        drift,
        boost
      };
    }

    function recoverRacer(r, events) {
      const s = track.samples[r.sampleIdx];
      r.x = s.x;
      r.y = s.y;
      r.z = s.z;
      r.vx = 0;
      r.vz = 0;
      r.speed = 6;
      r.heading = Math.atan2(-s.tx, -s.tz);
      r.drifting = false;
      r.driftCharge = 0;
      r.driftLevel = 0;
      r.offTrackTimer = 0;
      if (r.isPlayer) events.push({ type: 'recover', racerId: r.id });
    }

    function updateRacer(r, inp, dt, events) {
      if (r.hitCooldown > 0) r.hitCooldown = Math.max(0, r.hitCooldown - dt);
      const throttle = clamp(Number(inp.throttle) || 0, 0, 1);
      const brake = clamp(Number(inp.brake) || 0, 0, 1);
      const steer = clamp(Number(inp.steer) || 0, -1, 1);
      const wantDrift = !!inp.drift;
      const wantBoost = !!inp.boost;
      const p = r.params;
      const skillMult = r.isPlayer ? 1.0 : r.botSkill;

      // Active boost decay & Shift nitro trigger
      if (wantBoost && r.boostEnergy >= 18 && r.boostTimer <= 0.15) {
        r.boostTimer = 0.72;
        r.boostMult = 1.34;
        r.boostEnergy = Math.max(0, r.boostEnergy - 28);
        if (r.isPlayer) events.push({ type: 'boost', racerId: r.id, level: 2 });
      }
      if (r.boostTimer > 0) {
        r.boostTimer = Math.max(0, r.boostTimer - dt);
        if (r.boostTimer <= 0) r.boostMult = 1;
      } else {
        r.boostMult = 1;
        // Slow passive energy recharge (faster in Neon Drift)
        r.boostEnergy = Math.min(100, r.boostEnergy + (mode === 'neondrift' ? 14 : 6.5) * dt);
      }

      // Drift initiation, charge & mini-turbo release
      if (wantDrift && r.speed > 12 && (Math.abs(steer) > 0.12 || r.drifting)) {
        if (!r.drifting) {
          r.drifting = true;
          r.driftDir = steer >= 0 ? 1 : -1;
          r.driftCharge = 0;
          r.driftLevel = 0;
        }
        r.driftCharge += dt;
        const prevLevel = r.driftLevel;
        if (r.driftCharge >= 1.45) r.driftLevel = 2;
        else if (r.driftCharge >= 0.65) r.driftLevel = 1;
        if (r.driftLevel > prevLevel && r.isPlayer) {
          events.push({ type: 'drift_charge', level: r.driftLevel });
        }
        // Neon Drift earns combo score while drifting
        if (mode === 'neondrift') {
          r.driftCombo += dt;
          r.driftScore += Math.round((r.speed * 1.4 + r.driftLevel * 40) * dt);
          r.boostEnergy = Math.min(100, r.boostEnergy + 18 * dt);
        }
      } else if (r.drifting) {
        // Release mini-turbo!
        if (r.driftLevel > 0) {
          const isLv2 = r.driftLevel === 2;
          r.boostTimer = Math.max(r.boostTimer, isLv2 ? 1.15 : 0.68);
          r.boostMult = Math.max(r.boostMult, isLv2 ? 1.42 : 1.24);
          if (r.isPlayer) events.push({ type: 'boost', racerId: r.id, level: r.driftLevel });
          if (mode === 'neondrift') r.driftScore += isLv2 ? 500 : 200;
        }
        r.drifting = false;
        r.driftDir = 0;
        r.driftCharge = 0;
        r.driftLevel = 0;
        r.driftCombo = 0;
      }

      // Check track projection for off-track grip/drag & elevation
      const proj = T.projectOnTrack(track, r.x, r.z, r.sampleIdx);
      const sc = T.isOnShortcut(track, r.x, r.z);
      const offTrack = !sc && Math.abs(proj.lateral) > track.halfWidth;
      const offPenalty = offTrack ? (p.stability * 0.25 + 0.55) : 1.0;

      // Speed integration (forward accel, braking, reverse)
      r.braking = brake > 0.1 && r.speed > 2;
      const targetMax = p.maxSpeed * skillMult * r.boostMult * offPenalty;
      if (throttle > 0) {
        r.speed += p.accel * throttle * (r.boostTimer > 0 ? 1.6 : 1.0) * dt;
      } else if (brake > 0) {
        if (r.speed > 0.5) r.speed -= p.accel * 1.45 * brake * dt;
        else r.speed -= p.accel * 0.55 * brake * dt;
      } else {
        // Natural rolling drag
        const drag = (offTrack ? 22 : 10.5) * dt;
        if (Math.abs(r.speed) <= drag) r.speed = 0;
        else r.speed -= Math.sign(r.speed) * drag;
      }
      r.speed = clamp(r.speed, -14, targetMax);

      // Steering (reversed when driving backward)
      const speedFactor = clamp(Math.abs(r.speed) / 9, 0.25, 1.0);
      const revSign = r.speed < -0.5 ? -1 : 1;
      const turnMult = r.drifting ? (1.18 + p.driftBonus * 0.35) : 1.0;
      const steerInput = r.drifting ? (steer * 0.65 + r.driftDir * 0.5) : steer;
      r.heading = wrapAngle(r.heading - steerInput * p.turnRate * turnMult * speedFactor * revSign * dt);
      r.steerVisual += (steer - r.steerVisual) * Math.min(1, dt * 14);
      r.wheelSpin += (r.speed / 0.38) * dt;

      // Chassis suspension roll & pitch feedback
      const targetRoll = clamp(-steerInput * (r.speed / 32) * (p.isHover ? 0.26 : 0.12), -0.32, 0.32);
      const targetPitch = throttle > 0 && r.boostTimer > 0 ? -0.08 : (r.braking ? 0.08 : 0);
      r.bodyRoll += (targetRoll - r.bodyRoll) * Math.min(1, dt * 10);
      r.bodyPitch += (targetPitch - r.bodyPitch) * Math.min(1, dt * 10);

      // Velocity blending (adds satisfying lateral slide during drift)
      const fwdX = -Math.sin(r.heading);
      const fwdZ = -Math.cos(r.heading);
      const grip = r.drifting ? 3.2 : (offTrack ? 5.2 : 9.5);
      const targetVx = fwdX * r.speed;
      const targetVz = fwdZ * r.speed;
      const blend = 1 - Math.exp(-grip * dt);
      r.vx += (targetVx - r.vx) * blend;
      r.vz += (targetVz - r.vz) * blend;
      r.x += r.vx * dt;
      r.z += r.vz * dt;

      // Wall collision (solid walls) OR Sky Circuit open-edge fall recovery
      const newProj = T.projectOnTrack(track, r.x, r.z, proj.idx);
      const onSc = T.isOnShortcut(track, r.x, r.z);
      if (onSc) {
        r.y += (onSc.y - r.y) * Math.min(1, dt * 12);
        r.offTrackTimer = 0;
      } else {
        r.y += (newProj.sample.y - r.y) * Math.min(1, dt * 14);
        const wallDist = track.halfWidth + 1.8;
        if (track.hasWalls && Math.abs(newProj.lateral) > wallDist) {
          const sign = Math.sign(newProj.lateral) || 1;
          r.x = newProj.sample.x + newProj.sample.rx * (sign * wallDist);
          r.z = newProj.sample.z + newProj.sample.rz * (sign * wallDist);
          if (r.hitCooldown <= 0) {
            r.speed *= 0.84;
            r.hitCooldown = 0.28;
            if (r.isPlayer) events.push({ type: 'collision', kind: 'wall' });
          } else {
            r.speed *= 0.985;
          }
        } else if (!track.hasWalls && Math.abs(newProj.lateral) > track.halfWidth + 2.6) {
          recoverRacer(r, events);
          return;
        }
        // Extreme off-track safety recovery
        if (Math.abs(newProj.lateral) > track.halfWidth + 14) {
          r.offTrackTimer += dt;
          if (r.offTrackTimer > 1.2) {
            recoverRacer(r, events);
            return;
          }
        } else {
          r.offTrackTimer = 0;
        }
      }

      // Boost pads detection
      for (let i = 0; i < track.boostPads.length; i++) {
        const bp = track.boostPads[i];
        if (Math.hypot(r.x - bp.x, r.z - bp.z) <= bp.radius && r.boostTimer < 0.55) {
          r.boostTimer = 0.95;
          r.boostMult = Math.max(r.boostMult, bp.power);
          r.boostEnergy = Math.min(100, r.boostEnergy + 18);
          if (r.isPlayer) events.push({ type: 'boost', racerId: r.id, level: 2, pad: true });
        }
      }

      // Checkpoints & anti-cheat lap counting
      const prevIdx = r.sampleIdx;
      r.sampleIdx = newProj.idx;
      const sector = Math.floor((newProj.u * T.CHECKPOINT_COUNT)) % T.CHECKPOINT_COUNT;
      if (sector !== r.lastSector) {
        r.lastSector = sector;
        if (sector > 0) r.passedSectors.add(sector);
      }

      // Crossing start/finish line forward (from high sample idx -> low idx)
      const n = track.samples.length;
      if (prevIdx > n * 0.78 && newProj.idx < n * 0.22 && r.passedSectors.size >= 6) {
        const lapMs = sim.elapsedMs - r.lapStartMs;
        r.lapTimes.push(lapMs);
        if (r.bestLapMs == null || lapMs < r.bestLapMs) r.bestLapMs = lapMs;
        r.lapStartMs = sim.elapsedMs;
        r.passedSectors = new Set([0]);
        if (r.lap >= totalLaps) {
          if (!r.finished) {
            r.finished = true;
            r.finishMs = sim.elapsedMs;
            events.push({ type: 'finish', racerId: r.id, isPlayer: r.isPlayer, finishMs: r.finishMs });
            if (r.isPlayer) sim.finished = true;
          }
        } else {
          r.lap += 1;
          if (r.isPlayer) events.push({ type: 'lap', lap: r.lap, totalLaps, lapMs });
        }
      }

      // Continuous monotonic race progress for live standings
      const validU = (r.passedSectors.size < 3 && newProj.u > 0.75) ? (newProj.u - 1) : newProj.u;
      r.progress = r.finished
        ? (totalLaps + 10000 / Math.max(1, r.finishMs || 1))
        : ((r.lap - 1) + Math.max(-0.2, validU));
    }

    function resolveKartCollisions(events) {
      const minDist = KART_RADIUS * 2;
      for (let i = 0; i < racers.length; i++) {
        for (let j = i + 1; j < racers.length; j++) {
          const a = racers[i], b = racers[j];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.001 && d < minDist) {
            const overlap = (minDist - d) * 0.5;
            const nx = dx / d, nz = dz / d;
            a.x -= nx * overlap;
            a.z -= nz * overlap;
            b.x += nx * overlap;
            b.z += nz * overlap;
            if ((a.isPlayer || b.isPlayer) && a.hitCooldown <= 0 && b.hitCooldown <= 0) {
              a.hitCooldown = 0.25;
              b.hitCooldown = 0.25;
              events.push({ type: 'collision', kind: 'kart' });
            }
          }
        }
      }
    }

    function updateStandings() {
      const ordered = racers.slice().sort((a, b) => b.progress - a.progress);
      ordered.forEach((r, idx) => { r.rank = idx + 1; });
      return ordered;
    }

    function step(dt, playerInput) {
      const events = [];
      const safeDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
      if (safeDt === 0) return events;

      if (!sim.started) {
        sim.countdownSec -= safeDt;
        if (sim.countdownSec <= 0) {
          sim.countdownSec = 0;
          sim.started = true;
          events.push({ type: 'go' });
        }
        return events;
      }

      sim.elapsedMs += safeDt * 1000;
      for (let i = 0; i < racers.length; i++) {
        const r = racers[i];
        const inp = (r.isPlayer && !r.finished) ? (playerInput || {}) : computeBotInput(r);
        updateRacer(r, inp, safeDt, events);
      }
      resolveKartCollisions(events);
      updateStandings();
      return events;
    }

    function getResults() {
      const ordered = updateStandings();
      return ordered.map(r => ({
        id: r.id,
        name: r.name,
        isPlayer: r.isPlayer,
        vehicleId: r.vehicleId,
        rank: r.rank,
        finishMs: r.finishMs != null ? Math.round(r.finishMs) : Math.round(sim.elapsedMs + (sim.totalLaps - r.lap + 1) * 18000),
        bestLapMs: r.bestLapMs != null ? Math.round(r.bestLapMs) : null,
        driftScore: r.driftScore
      }));
    }

    return {
      sim,
      step,
      computeBotInput,
      recoverRacer,
      getResults
    };
  }

  return {
    GP_POINTS,
    loadTimeRecords,
    saveTimeRecord,
    createGrandPrixCup,
    recordGrandPrixRace,
    createRaceSim
  };
});

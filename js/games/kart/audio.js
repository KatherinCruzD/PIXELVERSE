/* PIXELVERSE — PIXEL KART Web Audio synthesizer
   Dynamic RPM engine / hover turbine, drift hiss, boost whoosh, collisions,
   countdown tones, lap chime & victory fanfare (respects global PV mute setting). */
(function (root, factory) {
  const api = factory(root);
  if (root) {
    root.PV_KART = root.PV_KART || {};
    root.PV_KART.audio = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (win) {
  'use strict';

  function isMuted() {
    try {
      return !!(win && win.PV && win.PV.state && win.PV.state.settings && win.PV.state.settings.sfx === false);
    } catch (_) {
      return false;
    }
  }

  function createKartAudio(opts) {
    const o = opts || {};
    const AudioCtx = win && (win.AudioContext || win.webkitAudioContext);
    let ctx = null;
    let engineOsc = null;
    let engineSub = null;
    let engineGain = null;
    let musicTimer = null;
    let stepIdx = 0;
    let disposed = false;

    function ensure() {
      if (disposed || isMuted() || !AudioCtx) return null;
      if (!ctx) {
        try { ctx = new AudioCtx(); } catch (_) { return null; }
      }
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (_) {}
      }
      return ctx;
    }

    function startEngine(isHover) {
      const c = ensure();
      if (!c || engineOsc) return;
      try {
        engineOsc = c.createOscillator();
        engineSub = c.createOscillator();
        engineGain = c.createGain();
        engineOsc.type = isHover ? 'sine' : 'sawtooth';
        engineSub.type = isHover ? 'triangle' : 'square';
        engineOsc.frequency.value = isHover ? 160 : 72;
        engineSub.frequency.value = isHover ? 320 : 36;
        engineGain.gain.value = 0.0001;
        engineOsc.connect(engineGain);
        engineSub.connect(engineGain);
        engineGain.connect(c.destination);
        engineOsc.start();
        engineSub.start();
      } catch (_) {}
    }

    function updateEngine(speed, maxSpeed, drifting, isHover) {
      if (!engineOsc || !engineGain || !ctx) return;
      if (isMuted()) {
        engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
        return;
      }
      const ratio = Math.min(1.4, Math.abs(speed) / Math.max(1, maxSpeed || 36));
      const baseFreq = isHover ? (145 + ratio * 240) : (64 + ratio * 135);
      engineOsc.frequency.setTargetAtTime(baseFreq, ctx.currentTime, 0.05);
      if (engineSub) engineSub.frequency.setTargetAtTime(isHover ? baseFreq * 1.98 : baseFreq * 0.5, ctx.currentTime, 0.05);
      const vol = 0.025 + Math.min(1, ratio) * 0.032 + (drifting ? 0.012 : 0);
      engineGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.06);
    }

    function tone(freq, dur, type, vol, endFreq, delay) {
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t0 + dur);
      g.gain.setValueAtTime(vol || 0.06, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function play(sfx) {
      if (isMuted()) return;
      switch (sfx) {
        case 'countdown': tone(440, 0.14, 'square', 0.06); break;
        case 'go': tone(880, 0.28, 'square', 0.08, 1046); break;
        case 'boost': tone(240, 0.28, 'sawtooth', 0.07, 980); break;
        case 'charge1': tone(520, 0.08, 'triangle', 0.06, 700); break;
        case 'charge2': tone(740, 0.11, 'square', 0.07, 1120); break;
        case 'collision': tone(140, 0.14, 'sawtooth', 0.08, 52); break;
        case 'lap':
          tone(523, 0.09, 'square', 0.06, null, 0);
          tone(659, 0.09, 'square', 0.06, null, 0.09);
          tone(784, 0.16, 'square', 0.06, null, 0.18);
          break;
        case 'win':
          [523, 659, 784, 1046, 1319].forEach((f, i) => tone(f, 0.16, 'square', 0.07, null, i * 0.09));
          break;
        default: break;
      }
    }

    function startMusic(mode) {
      stopMusic();
      if (isMuted() || !AudioCtx) return;
      const scale = mode === 'neondrift'
        ? [130.8, 155.6, 196.0, 233.1]
        : (mode === 'desert' ? [146.8, 164.8, 220.0, 196.0] : [130.8, 164.8, 196.0, 246.9]);
      musicTimer = setInterval(() => {
        if (disposed || isMuted()) return;
        const note = scale[stepIdx % scale.length];
        stepIdx++;
        tone(note, 0.18, 'triangle', 0.022);
      }, mode === 'neondrift' ? 230 : 280);
    }

    function stopMusic() {
      if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    }

    function dispose() {
      disposed = true;
      stopMusic();
      try { if (engineOsc) engineOsc.stop(); } catch (_) {}
      try { if (engineSub) engineSub.stop(); } catch (_) {}
      engineOsc = null;
      engineSub = null;
      engineGain = null;
      if (ctx && typeof ctx.close === 'function') {
        try { ctx.close(); } catch (_) {}
      }
      ctx = null;
    }

    void o;
    return { ensure, startEngine, updateEngine, play, startMusic, stopMusic, dispose };
  }

  return { createKartAudio };
});

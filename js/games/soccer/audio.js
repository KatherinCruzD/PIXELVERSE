/* PIXELVERSE — PIXEL SOCCER 3D Web Audio synthesizer
   Original arcade football SFX (kicks, passes, power shots, metallic post clang,
   whistle trill, goal crowd cheer + fanfare) respecting global PixelVerse mute toggle. */
(function (root, factory) {
  const api = factory(root);
  if (root) {
    root.PV_SOCCER = root.PV_SOCCER || {};
    root.PV_SOCCER.audio = api;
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

  function createSoccerAudio() {
    const AudioCtx = win && (win.AudioContext || win.webkitAudioContext);
    let ctx = null;
    let musicTimer = null;
    let step = 0;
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

    function tone(freq, dur, type, vol, endFreq, delay) {
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(Math.max(25, freq), t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t0 + dur);
      g.gain.setValueAtTime(vol || 0.08, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function noiseBurst(dur, filterFreq, vol, delay) {
      const c = ensure();
      if (!c || !c.createBuffer) return;
      const t0 = c.currentTime + (delay || 0);
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buf;
      const filter = c.createBiquadFilter ? c.createBiquadFilter() : null;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.08, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      if (filter) {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(filterFreq || 900, t0);
        filter.Q.value = 0.85;
        src.connect(filter);
        filter.connect(g);
      } else {
        src.connect(g);
      }
      g.connect(c.destination);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    }

    function play(sfx) {
      if (disposed || isMuted()) return;
      switch (sfx) {
        case 'touch':
          tone(175, 0.06, 'sine', 0.06, 90);
          break;
        case 'pass':
          tone(210, 0.09, 'triangle', 0.09, 95);
          noiseBurst(0.05, 650, 0.035);
          break;
        case 'long_pass':
          tone(260, 0.14, 'triangle', 0.1, 105);
          tone(160, 0.18, 'sine', 0.07, 420, 0.03);
          break;
        case 'kick':
          tone(190, 0.12, 'sawtooth', 0.11, 58);
          noiseBurst(0.08, 520, 0.06);
          break;
        case 'power_shot':
          tone(240, 0.22, 'sawtooth', 0.14, 48);
          tone(680, 0.26, 'sine', 0.08, 120, 0.01);
          noiseBurst(0.16, 1200, 0.09);
          break;
        case 'bounce':
          tone(135, 0.07, 'sine', 0.05, 72);
          break;
        case 'tackle':
          noiseBurst(0.18, 420, 0.08);
          tone(120, 0.12, 'sawtooth', 0.07, 48);
          break;
        case 'save':
          tone(290, 0.12, 'triangle', 0.09, 130);
          break;
        case 'post_hit':
          // Metallic clang resonance
          tone(760, 0.34, 'triangle', 0.14, 520);
          tone(1180, 0.28, 'sine', 0.08, 920);
          break;
        case 'whistle':
          tone(2680, 0.28, 'sine', 0.07, 2540);
          tone(2760, 0.18, 'sine', 0.04, 2600, 0.09);
          break;
        case 'goal':
          // Referee whistle + roaring crowd cheer + bright victory fanfare
          tone(2700, 0.26, 'sine', 0.06, 2550);
          noiseBurst(1.65, 780, 0.13, 0.08);
          noiseBurst(1.4, 1450, 0.08, 0.12);
          [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'square', 0.065, null, 0.18 + i * 0.11));
          break;
        case 'target_hit':
          tone(587, 0.1, 'square', 0.07, null, 0);
          tone(880, 0.18, 'square', 0.07, null, 0.08);
          break;
        case 'win':
          noiseBurst(1.3, 900, 0.1);
          [523, 659, 784, 1046, 1319].forEach((f, i) => tone(f, 0.18, 'square', 0.075, null, i * 0.1));
          break;
        case 'lose':
          [392, 349, 311, 262].forEach((f, i) => tone(f, 0.2, 'triangle', 0.07, null, i * 0.12));
          break;
        default:
          break;
      }
    }

    function startMusic(theme) {
      stopMusic();
      if (disposed || isMuted() || !AudioCtx) return;
      const scales = {
        neon: [130.8, 155.6, 196.0, 233.1, 196.0, 155.6],
        tropical: [196.0, 246.9, 293.7, 246.9, 220.0, 293.7],
        sky: [164.8, 196.0, 246.9, 329.6],
        arena: [146.8, 174.6, 220.0, 261.6]
      };
      const notes = scales[theme] || scales.arena;
      const tempo = theme === 'neon' ? 240 : (theme === 'tropical' ? 290 : 320);
      musicTimer = setInterval(() => {
        if (disposed || isMuted()) return;
        tone(notes[step % notes.length], 0.17, 'triangle', 0.018);
        step++;
      }, tempo);
    }

    function stopMusic() {
      if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    }

    function dispose() {
      disposed = true;
      stopMusic();
      if (ctx && typeof ctx.close === 'function') {
        try { ctx.close(); } catch (_) {}
      }
      ctx = null;
    }

    return { ensure, play, startMusic, stopMusic, dispose };
  }

  return { createSoccerAudio };
});

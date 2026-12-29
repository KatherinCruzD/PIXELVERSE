/* LUMINA QUEST — Original Web Audio API Engine (independent Music & SFX controls) */
(function () {
  'use strict';
  const LQ = (window.PV_LUMINA = window.PV_LUMINA || {});

  const MEADOW_MELODY = [
    523.25, 659.25, 783.99, 659.25, 880.00, 783.99, 659.25, 587.33,
    523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 493.88, 523.25
  ];
  const MEADOW_BASS = [
    130.81, 0, 196.00, 0, 146.83, 0, 220.00, 0,
    130.81, 0, 174.61, 0, 196.00, 0, 130.81, 0
  ];
  const BOSS_MELODY = [
    220.00, 261.63, 293.66, 329.63, 293.66, 261.63, 246.94, 196.00,
    220.00, 293.66, 349.23, 329.63, 293.66, 261.63, 220.00, 0
  ];
  const BOSS_BASS = [
    110.00, 110.00, 130.81, 130.81, 146.83, 146.83, 123.47, 98.00,
    110.00, 110.00, 146.83, 146.83, 130.81, 123.47, 110.00, 98.00
  ];
  const MENU_MELODY = [
    392.00, 493.88, 587.33, 783.99, 659.25, 587.33, 493.88, 0
  ];
  const CAVES_MELODY = [
    293.66, 349.23, 440.00, 523.25, 440.00, 349.23, 392.00, 0,
    293.66, 440.00, 587.33, 523.25, 440.00, 349.23, 329.63, 0
  ];
  const CAVES_BASS = [
    146.83, 0, 0, 0, 130.81, 0, 0, 0,
    146.83, 0, 0, 0, 110.00, 0, 0, 0
  ];
  const CLOUDS_MELODY = [
    392.00, 493.88, 587.33, 783.99, 739.99, 587.33, 493.88, 659.25,
    587.33, 493.88, 440.00, 587.33, 493.88, 392.00, 0, 587.33
  ];
  const CLOUDS_BASS = [
    196.00, 0, 246.94, 0, 196.00, 0, 293.66, 0,
    220.00, 0, 196.00, 0, 146.83, 0, 196.00, 0
  ];
  const VOLCANO_MELODY = [
    329.63, 349.23, 329.63, 293.66, 261.63, 293.66, 329.63, 0,
    392.00, 349.23, 329.63, 293.66, 246.94, 261.63, 220.00, 0
  ];
  const VOLCANO_BASS = [
    82.41, 82.41, 98.00, 82.41, 87.31, 87.31, 98.00, 82.41,
    82.41, 98.00, 110.00, 98.00, 87.31, 82.41, 73.42, 82.41
  ];
  const FORTRESS_MELODY = [
    440.00, 0, 523.25, 493.88, 440.00, 392.00, 440.00, 523.25,
    587.33, 0, 523.25, 440.00, 392.00, 329.63, 392.00, 0
  ];
  const FORTRESS_BASS = [
    110.00, 110.00, 0, 110.00, 130.81, 0, 123.47, 0,
    110.00, 110.00, 0, 110.00, 98.00, 0, 130.81, 0
  ];
  const FINAL_BOSS_MELODY = [
    220.00, 293.66, 349.23, 440.00, 415.30, 349.23, 329.63, 293.66,
    220.00, 329.63, 440.00, 523.25, 493.88, 440.00, 392.00, 329.63
  ];
  const FINAL_BOSS_BASS = [
    110.00, 110.00, 146.83, 146.83, 130.81, 130.81, 123.47, 98.00,
    110.00, 110.00, 164.81, 146.83, 130.81, 123.47, 110.00, 82.41
  ];

  function clamp01(v) { return Math.max(0, Math.min(1, Number.isFinite(Number(v)) ? Number(v) : 0)); }

  function createLuminaAudio(initialOpts) {
    const opts = initialOpts || {};
    let ctx = null;
    let musicTimer = null;
    let musicMode = null;
    let step = 0;
    let destroyed = false;

    const settings = {
      musicVolume: opts.musicVolume != null ? clamp01(opts.musicVolume) : 0.42,
      sfxVolume: opts.sfxVolume != null ? clamp01(opts.sfxVolume) : 0.72,
      musicMuted: !!opts.musicMuted,
      sfxMuted: !!opts.sfxMuted
    };

    function notify() {
      if (typeof opts.onChange === 'function') {
        try { opts.onChange({ ...settings }); } catch (_) {}
      }
    }

    function ensureCtx() {
      if (destroyed) return null;
      if (ctx) return ctx;
      try {
        const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return null;
        ctx = new AC();
      } catch (_) {
        ctx = null;
      }
      return ctx;
    }

    function unlock() {
      const c = ensureCtx();
      if (c && c.state === 'suspended' && typeof c.resume === 'function') {
        try { const p = c.resume(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
      }
    }

    function tone(freq, dur, type, gainVal, slideTo, delay) {
      if (destroyed || !freq || gainVal <= 0.0005) return;
      const c = ensureCtx();
      if (!c || c.state === 'suspended') return;
      try {
        const now = c.currentTime + (delay || 0);
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = type || 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        if (slideTo && slideTo > 20) {
          osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
        }
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(gainVal, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      } catch (_) {}
    }

    function tickMusic() {
      if (destroyed || settings.musicMuted || settings.musicVolume <= 0.005) return;
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      const mv = settings.musicVolume * 0.09;
      if (musicMode === 'finalBoss') {
        const f = FINAL_BOSS_MELODY[step % FINAL_BOSS_MELODY.length];
        const b = FINAL_BOSS_BASS[step % FINAL_BOSS_BASS.length];
        if (f) tone(f, 0.14, 'square', mv * 0.62, f * 1.005);
        if (b) tone(b, 0.15, 'sawtooth', mv * 0.85);
      } else if (musicMode === 'boss') {
        const f = BOSS_MELODY[step % BOSS_MELODY.length];
        const b = BOSS_BASS[step % BOSS_BASS.length];
        if (f) tone(f, 0.16, 'sawtooth', mv * 0.65, f * 0.99);
        if (b) tone(b, 0.17, 'triangle', mv * 1.15);
      } else if (musicMode === 'caves') {
        const f = CAVES_MELODY[step % CAVES_MELODY.length];
        const b = CAVES_BASS[step % CAVES_BASS.length];
        if (f) tone(f, 0.3, 'sine', mv * 0.88);
        if (b) tone(b, 0.42, 'triangle', mv * 0.8);
      } else if (musicMode === 'clouds') {
        const f = CLOUDS_MELODY[step % CLOUDS_MELODY.length];
        const b = CLOUDS_BASS[step % CLOUDS_BASS.length];
        if (f) tone(f, 0.24, 'sine', mv * 0.82);
        if (b) tone(b, 0.26, 'triangle', mv * 0.72);
      } else if (musicMode === 'volcano') {
        const f = VOLCANO_MELODY[step % VOLCANO_MELODY.length];
        const b = VOLCANO_BASS[step % VOLCANO_BASS.length];
        if (f) tone(f, 0.19, 'sawtooth', mv * 0.56);
        if (b) tone(b, 0.2, 'triangle', mv * 1.1);
      } else if (musicMode === 'fortress') {
        const f = FORTRESS_MELODY[step % FORTRESS_MELODY.length];
        const b = FORTRESS_BASS[step % FORTRESS_BASS.length];
        if (f) tone(f, 0.16, 'square', mv * 0.42);
        if (b) tone(b, 0.18, 'triangle', mv * 1.0);
      } else if (musicMode === 'menu') {
        const f = MENU_MELODY[step % MENU_MELODY.length];
        if (f) tone(f, 0.34, 'sine', mv * 0.72);
      } else {
        const f = MEADOW_MELODY[step % MEADOW_MELODY.length];
        const b = MEADOW_BASS[step % MEADOW_BASS.length];
        if (f) tone(f, 0.21, 'triangle', mv * 0.85);
        if (b) tone(b, 0.26, 'sine', mv * 1.0);
      }
      step = (step + 1) % 64;
    }

    function stopMusic() {
      if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
      musicMode = null;
    }

    function startMusic(mode) {
      if (destroyed) return;
      const next = mode || 'meadow';
      if (musicMode === next && musicTimer) return;
      stopMusic();
      musicMode = next;
      step = 0;
      const intervalMs = next === 'finalBoss' ? 150 : (next === 'boss' ? 175 : (next === 'fortress' ? 200 : (next === 'volcano' ? 215 : (next === 'caves' ? 320 : (next === 'menu' ? 420 : 250)))));
      musicTimer = setInterval(tickMusic, intervalMs);
    }

    function play(kind) {
      if (destroyed || settings.sfxMuted || settings.sfxVolume <= 0.005) return;
      const sv = settings.sfxVolume;
      if (kind === 'jump') tone(320, 0.13, 'triangle', 0.12 * sv, 680);
      else if (kind === 'doubleJump') {
        tone(460, 0.11, 'sine', 0.11 * sv, 920);
        tone(680, 0.14, 'triangle', 0.08 * sv, 1080, 0.03);
      } else if (kind === 'land') tone(135, 0.06, 'sine', 0.08 * sv, 72);
      else if (kind === 'spring') tone(260, 0.22, 'triangle', 0.14 * sv, 960);
      else if (kind === 'coin') {
        tone(988, 0.06, 'sine', 0.11 * sv, null, 0);
        tone(1319, 0.14, 'sine', 0.1 * sv, null, 0.05);
      } else if (kind === 'gem') {
        [659, 880, 1175, 1568].forEach((f, i) => tone(f, 0.16, 'triangle', 0.11 * sv, null, i * 0.055));
      } else if (kind === 'block') tone(180, 0.08, 'triangle', 0.11 * sv, 105);
      else if (kind === 'break') {
        tone(210, 0.08, 'sawtooth', 0.08 * sv, 75, 0);
        tone(150, 0.1, 'square', 0.07 * sv, 55, 0.035);
      } else if (kind === 'stomp') tone(280, 0.1, 'triangle', 0.12 * sv, 560);
      else if (kind === 'armorClank') {
        tone(760, 0.08, 'square', 0.07 * sv, 380, 0);
        tone(520, 0.1, 'triangle', 0.08 * sv, 220, 0.04);
      } else if (kind === 'hurt') {
        tone(340, 0.14, 'sawtooth', 0.1 * sv, 120, 0);
        tone(220, 0.14, 'triangle', 0.09 * sv, 95, 0.08);
      } else if (kind === 'checkpoint') {
        [523, 659, 784].forEach((f, i) => tone(f, 0.18, 'sine', 0.11 * sv, null, i * 0.07));
      } else if (kind === 'secret') {
        [587, 740, 880, 1175, 1480].forEach((f, i) => tone(f, 0.2, 'sine', 0.11 * sv, null, i * 0.075));
      } else if (kind === 'bossRoar') {
        tone(150, 0.28, 'sawtooth', 0.12 * sv, 68, 0);
        tone(110, 0.3, 'triangle', 0.13 * sv, 58, 0.06);
      } else if (kind === 'bossHit') {
        tone(260, 0.12, 'square', 0.09 * sv, 540, 0);
        tone(180, 0.18, 'sawtooth', 0.09 * sv, 90, 0.06);
      } else if (kind === 'bossDefeated') {
        [523, 659, 784, 1046, 1319, 1568].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12 * sv, null, i * 0.09));
      } else if (kind === 'victory') {
        [523, 659, 784, 659, 1046].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12 * sv, null, i * 0.095));
      } else if (kind === 'campaignVictory') {
        [523, 659, 784, 1046, 880, 1046, 1319, 1568].forEach((f, i) => tone(f, 0.26, 'triangle', 0.13 * sv, null, i * 0.11));
      } else if (kind === 'wind') tone(340, 0.2, 'sine', 0.08 * sv, 680);
      else if (kind === 'switch') {
        tone(520, 0.06, 'square', 0.07 * sv, 740, 0);
        tone(780, 0.08, 'triangle', 0.08 * sv, 1040, 0.05);
      } else if (kind === 'laser') tone(880, 0.18, 'sawtooth', 0.075 * sv, 220);
      else if (kind === 'phaseShift') {
        [220, 330, 440, 660, 880].forEach((f, i) => tone(f, 0.12, 'sawtooth', 0.09 * sv, f * 1.1, i * 0.05));
      } else if (kind === 'lava') tone(120, 0.25, 'sawtooth', 0.12 * sv, 55);
      else if (kind === 'defeat') {
        [392, 349, 311, 261].forEach((f, i) => tone(f, 0.2, 'triangle', 0.1 * sv, f * 0.85, i * 0.12));
      } else if (kind === 'uiClick') tone(660, 0.055, 'sine', 0.07 * sv, 780);
    }

    return {
      unlock,
      startMusic,
      stopMusic,
      play,
      getSettings() { return { ...settings }; },
      setMusicVolume(v) { settings.musicVolume = clamp01(v); notify(); },
      setSfxVolume(v) { settings.sfxVolume = clamp01(v); notify(); },
      setMusicMuted(b) { settings.musicMuted = !!b; notify(); },
      setSfxMuted(b) { settings.sfxMuted = !!b; notify(); },
      destroy() {
        destroyed = true;
        stopMusic();
        if (ctx && typeof ctx.close === 'function') {
          try { const p = ctx.close(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
        }
        ctx = null;
      }
    };
  }

  LQ.createLuminaAudio = createLuminaAudio;
})();

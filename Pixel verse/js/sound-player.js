/* Playback starts only after a user gesture. No microphone or external files. */
(function () {
  'use strict';
  let audio;
  const active = new Set();
  function stop() {
    for (const source of active) { try { source.stop(); } catch (_) {} }
    active.clear();
  }
  async function play(voices) {
    stop();
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error('Audio no disponible');
    audio = audio || new Audio();
    await audio.resume();
    const start = audio.currentTime + .03;
    for (const [delay, duration, from, to, type] of voices || []) {
      const gain = audio.createGain();
      const t = start + delay;
      gain.gain.setValueAtTime(.001, t);
      gain.gain.exponentialRampToValueAtTime(type === 'noise' ? .13 : .09, t + .015);
      gain.gain.exponentialRampToValueAtTime(.001, t + duration);
      let source;
      if (type === 'noise') {
        source = audio.createBufferSource();
        const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        source.buffer = buffer;
        const filter = audio.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(from, t);
        filter.frequency.exponentialRampToValueAtTime(to, t + duration);
        source.connect(filter);
        filter.connect(gain);
      } else {
        source = audio.createOscillator();
        source.type = type;
        source.frequency.setValueAtTime(from, t);
        source.frequency.exponentialRampToValueAtTime(to, t + duration);
        source.connect(gain);
      }
      gain.connect(audio.destination);
      active.add(source);
      source.onended = () => { active.delete(source); source.disconnect(); gain.disconnect(); };
      source.start(t);
      source.stop(t + duration + .02);
    }
  }
  window.PV_SOUND_PLAYER = { play, stop, isReady: () => !!audio && audio.state === 'running' };
})();

/* Original synthesized sound effects. Recipes contain no recordings. */
(function (root, factory) {
  const bank = factory();
  if (typeof module === 'object' && module.exports) module.exports = bank;
  else root.PV_SOUND_BANK = bank;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  // Each voice is [start seconds, duration, initial Hz, final Hz, waveform].
  const sounds = [
    { name: 'Pájaro', category: 'Animales', voices: [[0,.12,1700,2500,'sine'],[.19,.13,1900,2800,'sine'],[.38,.18,1700,2300,'sine']] },
    { name: 'Rana', category: 'Animales', voices: [[0,.24,170,95,'square'],[.34,.24,160,90,'square']] },
    { name: 'Gato', category: 'Animales', voices: [[0,.38,420,750,'triangle'],[.38,.35,750,320,'triangle']] },
    { name: 'Abeja', category: 'Animales', voices: [[0,.85,170,200,'sawtooth']] },
    { name: 'Timbre', category: 'Objetos', voices: [[0,.55,880,880,'sine'],[.13,.5,660,660,'sine']] },
    { name: 'Reloj', category: 'Objetos', voices: [[0,.045,1200,900,'square'],[.32,.045,850,650,'square'],[.64,.045,1200,900,'square']] },
    { name: 'Motor', category: 'Objetos', voices: [[0,.8,65,140,'sawtooth']] },
    { name: 'Silbato', category: 'Objetos', voices: [[0,.65,2100,2300,'sine']] },
    { name: 'Viento', category: 'Naturaleza', voices: [[0,.9,380,650,'noise']] },
    { name: 'Lluvia', category: 'Naturaleza', voices: [[0,.9,1800,2400,'noise']] },
    { name: 'Trueno', category: 'Naturaleza', voices: [[0,.8,130,38,'noise']] },
    { name: 'Olas', category: 'Naturaleza', voices: [[0,.9,220,700,'noise']] },
    { name: 'Aplausos', category: 'Situaciones', voices: [[0,.1,800,350,'noise'],[.15,.1,900,400,'noise'],[.3,.12,750,300,'noise'],[.48,.2,900,300,'noise']] },
    { name: 'Pasos', category: 'Situaciones', voices: [[0,.12,160,65,'noise'],[.3,.12,170,70,'noise'],[.6,.12,160,65,'noise']] },
    { name: 'Alarma', category: 'Situaciones', voices: [[0,.22,900,1400,'square'],[.25,.22,900,1400,'square'],[.5,.22,900,1400,'square']] },
    { name: 'Gotas', category: 'Situaciones', voices: [[0,.08,600,1100,'sine'],[.25,.08,700,1200,'sine'],[.59,.08,600,1100,'sine']] }
  ];
  return { sounds };
});

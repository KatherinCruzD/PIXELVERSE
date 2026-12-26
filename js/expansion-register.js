/* Registration after play.js and online.js have initialized. */
(function () {
  'use strict';
  const PV = window.PV;
  PV.GAME_MODULES.push('sound');
  Object.assign(PV.ONLINE_MODULES, { sound: true, forbidden: true, creative: true, escape: true, obstacles: true });
})();

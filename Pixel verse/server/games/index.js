'use strict';
/* PIXELVERSE — authoritative online game engine registry.
   Add new engines here as their groups are implemented. */
const { withVariants } = require('./variants');
const games = {
  stop: require('./stop'),
  trivia: require('./trivia'),
  connect4: require('./connect4'),
  drawguess: require('./drawguess'),
  telephone: require('./telephone'),
  impostor: require('./impostor'),
  sound: require('./sound'),
  forbidden: require('./forbidden'),
  creative: require('./creative'),
  escape: require('./escape'),
  obstacles: require('./race'),
  hideseek: require('./hideseek'),
  superpixel: require('./superpixel'),
  mariobros: require('./mariobros'),
  puzzles: require('./puzzles'),
  pixelkart: require('./pixelkart'),
  pixelsoccer: require('./pixelsoccer')
};
module.exports = Object.fromEntries(Object.entries(games).map(([id, def]) => [id, withVariants(def)]));

'use strict';
/* PIXELVERSE — authoritative online game engine registry.
   Add new engines here as their groups are implemented. */
module.exports = {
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
  obstacles: require('./race')
};

/* Catalog entries added before core initializes local progress. */
(function () {
  'use strict';
  const entries = [
    {
      id: 'sound', title: '¿QUÉ SONIDO ES?', tagline: 'Escucha y reconoce sonidos antes de que acabe el tiempo.',
      desc: 'Ocho rondas de sonidos sintetizados. Escucha las veces que quieras y elige la respuesta. La rapidez aumenta los puntos.',
      categories: ['trivia', 'velocidad'], color: '#2AD4E8', color2: '#9E7BFF', sprite: 'boltArt',
      difficulty: 'Fácil', diff: 1, released: '2026-12-26', plays: 0, rating: 0, badge: 'ESCUCHA',
      controls: ['ESCUCHAR — reproduce el sonido', 'CLIC / 1–4 — elige una respuesta'],
      rules: ['Se juegan 8 rondas de 15 segundos.', 'Cada acierto suma 500 puntos y hasta 500 por rapidez.', 'Los resultados se muestran al acabar las rondas.'],
      solo: true, online: true, minPlayers: 2, maxPlayers: 8
    },
    {
      id: 'forbidden', title: 'PALABRA PROHIBIDA', tagline: 'Da pistas a tu equipo sin decir las palabras prohibidas.',
      desc: 'Dos equipos alternan turnos. Quien explica escribe pistas y su equipo intenta adivinar la palabra secreta.',
      categories: ['party', 'palabras'], color: '#FF6B9D', color2: '#FFC857', sprite: 'brainArt',
      difficulty: 'Media', diff: 2, released: '2026-12-26', plays: 0, rating: 0, badge: 'POR EQUIPOS',
      controls: ['ESCRIBIR — enviar pista o respuesta', 'PASAR — termina el turno'],
      rules: ['Se forman dos equipos de al menos dos jugadores.', 'Quien explica conoce la palabra y tres términos que no puede usar.', 'Cada acierto suma 100 puntos al equipo. Hay 8 turnos de 45 segundos.'],
      solo: false, online: true, minPlayers: 4, maxPlayers: 8
    },
    {
      id: 'creative', title: 'RESPUESTA MÁS INGENIOSA', tagline: 'Inventa respuestas divertidas y vota las mejores.',
      desc: 'Responde a una situación en secreto. Después aparecen las respuestas anónimas y cada persona vota por otra.',
      categories: ['party', 'palabras'], color: '#FFC857', color2: '#FF6B9D', sprite: 'brainArt',
      difficulty: 'Fácil', diff: 1, released: '2026-12-26', plays: 0, rating: 0, badge: 'VOTACIÓN',
      controls: ['ESCRIBIR — envía tu respuesta', 'CLIC — vota o marca una respuesta'],
      rules: ['Se juegan 5 rondas de escritura y votación.', 'Las respuestas se revelan sin autor y no puedes votar por la tuya.', 'Cada voto válido suma 100 puntos. Marca contenido inapropiado para retirarlo por votación.'],
      solo: false, online: true, minPlayers: 3, maxPlayers: 8
    },
    {
      id: 'escape', title: 'ESCAPE ROOM', tagline: 'Explora tres salas y abre los mecanismos en equipo.',
      desc: 'Inspecciona objetos, comparte pistas y resuelve códigos antes de que termine el tiempo. El anfitrión elige dificultad y misión.',
      categories: ['logica', 'estrategia'], color: '#7EE081', color2: '#FFC857', sprite: 'chipArt',
      difficulty: 'Media', diff: 2, released: '2026-12-26', plays: 0, rating: 0, badge: 'COOPERATIVO',
      controls: ['CLIC — inspeccionar objetos o pedir pistas', 'ESCRIBIR — introducir códigos'],
      rules: ['Los objetos inspeccionados se comparten con todo el equipo.', 'Resuelve tres códigos antes de agotar el tiempo.', 'Las pistas son limitadas. La misión contrarreloj reduce el tiempo disponible.'],
      solo: false, online: true, minPlayers: 2, maxPlayers: 8
    },
    {
      id: 'obstacles', title: 'CARRERA DE OBSTÁCULOS', tagline: 'Cambia de carril, salta y llega primero.',
      desc: 'Dos carreras con recorridos distintos. Evita barreras y recoge impulsos para sumar puntos por posición.',
      categories: ['velocidad', 'accion'], color: '#FF7F3E', color2: '#2AD4E8', sprite: 'runnerArt',
      difficulty: 'Media', diff: 2, released: '2026-12-26', plays: 0, rating: 0, badge: 'CARRERA ONLINE',
      controls: ['↑ / ↓ o W / S — cambiar carril', 'ESPACIO — saltar', 'BOTONES TÁCTILES — cambiar carril o saltar'],
      rules: ['Todos recorren el mismo mapa en tres carriles.', 'Las barreras reducen velocidad. Los círculos dorados dan un impulso.', 'Se suman puntos por llegada en dos carreras. El servidor calcula posiciones y resultados.'],
      solo: false, online: true, minPlayers: 2, maxPlayers: 8
    }
  ];
  window.PV_DATA.GAMES.push(...entries);
})();

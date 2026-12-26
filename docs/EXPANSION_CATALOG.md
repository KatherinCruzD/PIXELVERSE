# Expansión del catálogo

## Arquitectura y alcance

El catálogo anterior tenía 14 juegos. Esta expansión agrega cinco y deja el total en 19. Alcanzar 30 requiere otros 11 juegos definidos y desarrollados por separado.

El cliente registra las entradas antes de inicializar el estado local mediante `js/expansion-catalog.js`. `js/expansion-register.js` registra las vistas online y sus modos. El servidor registra motores en `server/games/index.js` y los identificadores en `server/util/validate.js`.

Las salas existentes administran sesiones, anfitrión, estado listo y reconexiones. `GameHub` recibe acciones mediante Socket.IO, ejecuta el motor de cada juego y distribuye estados personalizados y resultados. Los motores nuevos usan `BaseGame` y los eventos existentes. No se requiere un servicio externo ni un cambio de esquema.

## Grupo 1

¿Qué sonido es? tiene ocho rondas individuales y online con efectos sintetizados localmente. Cada jugador pulsa Escuchar una vez para habilitar el audio del navegador. Las rondas siguientes se reproducen al llegar el estado del servidor. No se usa micrófono.

Palabra Prohibida forma dos equipos, alterna quién explica y acepta pistas y respuestas escritas. El servidor comprueba los términos prohibidos y concede puntos por acierto.

Archivos principales `js/sound-bank.js`, `js/sound-player.js`, `js/games/sound.js`, `js/online-games/sound.js`, `js/online-games/forbidden.js`, `server/games/sound.js`, `server/games/forbidden.js`, registros del catálogo y servidor, `index.html`, `tests/expansion-group1.test.mjs` y `tests/support/expansion-room.cjs`.

## Grupo 2

Respuesta Más Ingeniosa tiene cinco rondas de escritura, votación anónima y revelación. Impide el voto propio. Un filtro de palabras y las marcas de otros jugadores permiten retirar respuestas. El filtro es básico y no garantiza detectar todo contenido inapropiado.

Archivos principales `server/games/creative.js`, `js/online-games/creative.js`, registros y `tests/expansion-group2.test.mjs`.

## Grupo 3

Escape Room ofrece tres escenarios, objetos que revelan pistas compartidas, códigos y pistas limitadas. El anfitrión elige dificultad y misión cooperativa o contrarreloj. El servidor decide la victoria o la derrota.

Archivos principales `server/games/escape.js`, `js/online-games/escape.js`, registros y `tests/expansion-group3.test.mjs`.

## Grupo 4

Carrera de Obstáculos tiene dos mapas, tres carriles, saltos e impulsos. El servidor avanza las posiciones, aplica colisiones y calcula la llegada. El canvas interpola los estados recibidos. Los botones táctiles y el teclado envían acciones.

Archivos principales `server/games/race.js`, `js/online-games/obstacles.js`, registros y `tests/expansion-group4.test.mjs`.

## Modos de juegos existentes

El anfitrión puede elegir un modo antes de la primera acción o del avance de fase. Dibuja y Adivina incluye dibujo a ciegas, dos colores con trazo fino y rondas relámpago. Impostor incluye una segunda ronda de pistas antes de votar. Trivia Arena incluye duelo de cinco preguntas, selección de categoría y preguntas de siete segundos. Teléfono Ilustrado incluye historias desastrosas, monstruo colectivo y aventura encadenada.

Archivos principales `server/games/variants.js`, `server/games/hub.js`, `server/games/index.js`, `js/expansion-register.js` y `tests/expansion-variants.test.mjs`.

## Validación y límites

Las pruebas de los grupos abren conexiones Socket.IO independientes con usuarios invitados reales y verifican estados y resultados del servidor. Para acelerar fases largas, algunas pruebas avanzan el reloj del motor. Los modos adicionales tienen pruebas de selección y comportamiento de reglas.

La prueba de reconexión recupera una sesión en cada uno de los cinco juegos. La suite completa se ejecuta con `npm test`.

Chrome y Edge agotaron el tiempo de espera al abrir el servidor local de prueba. Queda pendiente la revisión visual y de audio con varios navegadores y dispositivos móviles, así como la medición de latencia durante carreras reales. Las pruebas de sockets no cubren renderizado, reproducción de audio ni controles táctiles.

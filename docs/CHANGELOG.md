# PIXELVERSE — Registro de cambios

Todas las fases se documentan aquí. Cada fase corresponde a un commit independiente.

## Fase 1 — Estabilización de los 8 minijuegos (v2.7.0)

Objetivo: corregir bugs de lógica, puntuación, controles, reinicio/cierre y limpieza de recursos
sin cambiar las reglas ni el diseño visual de los juegos.

### Núcleo (`js/core.js`)
- Estado inicial limpio (`freshState`): perfil nuevo con nivel 1, 0 XP, 0 partidas, 0 logros y 0 favoritos. Se eliminó el `seed()` de datos falsos.
- Carga defensiva del estado guardado (valida juegos, números, nombre, ajustes y favoritos).
- `PV.validName()`: nombres de 3–16 caracteres `[A-Z0-9_-]`.
- Registro de limpieza `PV.onCleanup(fn)` + `PV._cleanup()` para que cada vista/juego libere listeners, timers y animaciones al salir.
- Modal singleton con limpieza de listeners de foco; `PV.confirm` y `PV.openSearch` sobre la misma base.
- Audio: las notas se programan contra `AudioContext.currentTime` (sin `setTimeout` por nota); la música ambiental solo suena con música **y** efectos activos.
- Partículas de fondo: el rAF se detiene cuando están desactivadas, la pestaña está oculta, hay una partida en curso o el modo rendimiento está activo; `dpr` limitado a 1 y resize con debounce.
- Nodo `#boot` se elimina del DOM tras ocultarse.
- Nuevo ajuste `performance` (clase `perf-mode` en `<body>`).
- Ranking: los bots locales son solo práctica simulada.
- Navegación: nuevo acceso a **Salas** (`#/rooms`), 7 elementos en nav superior e inferior.
- `PV.VERSION = '2.7.0'`.

### Motor de juego (`js/play.js`)
- `PV.loadGame(id)`: stub de carga (en Fase 2 pasa a cargador diferido por juego).
- HUD con caché de texto (solo escribe en DOM si el valor cambia).
- Botón de sonido con icono/aria/título correctos (`mute` añadido a `js/data.js`, junto con `copy, door, crown, wifi`).
- `body.is-playing` mientras dura la partida (permite pausar partículas de fondo).
- Confeti solo si animaciones activas y sin modo rendimiento; timers rastreados y limpiados al reiniciar/salir.
- Controles táctiles con `AbortController`.
- `endGame` soporta `opts.outcome` (`win` / `draw` / `loss`) con texto y estilo de empate.
- Atajos de teclado (`P` pausa, `R` reiniciar) ignoran modificadores, repetición y campos de texto.
- Overlay de carga/error con reintento; toda la vista se limpia con `PV.onCleanup`.

### Minijuegos (`js/games.js`, `js/games2.js`)
- **Nova Strike**: dirección se limpia al soltar tecla o salir el puntero; partículas limitadas (160); sin `shadowBlur` (brillo por capas); no dibuja tras terminar o en pausa.
- **Memory Grid**: volteo de cartas incorrectas pausable con delta real (100 ms); `aria-pressed`/`disabled`/etiquetas; sin array de timers huérfano.
- **Hyper Click**: tick de 50 ms con delta real; `Set` de timers con borrado al disparar; combo empieza en 0; expiración con delta real; limpieza total.
- **Pixel Runner**: delta real; la pausa salta update/draw; sin `shadowBlur`; teclado ignora repetición y campos de texto.
- **Block Cascade**: bolsa de 7 piezas (7-bag) para reparto justo; guardas mientras hay líneas limpiándose; `e.repeat` ignorado en rotación/espacio; pieza `null` al bloquear; un solo SFX de línea; redibujado por flag `dirty`; brillo por capas; botón táctil `↓` (caída suave).
- **Void Survivor**: enemigos inofensivos durante la invulnerabilidad; partículas limitadas (240); brillo por capas; pausa sin dibujar.
- **Circuit Logic**: tick de 100 ms con delta real; `aria-pressed`; limpieza.
- **Grid Commander**: el empate devuelve `outcome:'draw'`; estado muestra `TU TURNO · p-a`; IA pausable con intervalo de 50 ms solo durante su turno; limpieza.

### Vistas y router (`js/views.js`, `js/app.js`)
- Inicio: acceso rápido a Salas; subtítulo de Explorar con conteo dinámico de juegos.
- Explorar: debounce con cancelación al limpiar filtros y al salir; filtro de categoría aplicado en sitio (`_browseApplyCat`) sin re-render completo.
- Detalle de juego: controles escapados con `esc()`.
- Ranking: una sola construcción de la tabla por render, rangos O(n), `#rank-pos` se actualiza al cambiar de pestaña; etiqueta explícita de ranking **local simulado**.
- Configuración: versión y conteos dinámicos; interruptor de **Modo rendimiento**; validación de nombre con `PV.validName` y aviso; se eliminó la llamada redundante a `PV.audio.startMusic()`.
- Rutas `#/rooms` y `#/room/:CODE` con vista provisional (se sustituye en Fase 3/4 por la UI real de salas).
- Router: animación de entrada con `requestAnimationFrame` (sin reflow forzado); título por ruta; scroll instantáneo arriba.

### CSS (`css/styles.css`, `css/views.css`)
- `.result-kicker.draw` (empate) en ámbar.
- Barra inferior móvil de 7 columnas y tipografía ajustada.
- Nav superior compacto por debajo de 1240 px para que quepan los 7 accesos.

### Verificación realizada (Fase 1)
- `node --check` sobre los 8 archivos JS: OK.
- Prueba en navegador real (Chromium vía herramientas de navegador) con servidor estático local:
  - Las 12 rutas renderizan sin errores (incluidas `#/rooms`, `#/room/ABCDEF` y ruta desconocida).
  - Los 8 minijuegos: countdown → juego activo → entrada de teclado → pausa (`P`) → reanudar → reinicio (`R`) → salida a Inicio; `body.is-playing` se limpia y no quedan overlays.
  - Memory Grid completado de principio a fin (8 parejas): overlay de victoria, récord, XP, logros y reintento.
  - Grid Commander jugado hasta el final: overlay de empate con `result-kicker draw`, récord y reintento.
  - Ajustes: interruptor de rendimiento (clase + guardado), validación de nombre (rechaza `ab`, acepta `NOVA_99`), cambio de tema.
  - Explorar: filtro de categoría en sitio mantiene `#/browse`; Ranking: cambio de pestaña actualiza tabla y posición; búsqueda: filtra correctamente.
  - Consola del navegador: 0 errores, 0 warnings.

### Pendiente / limitaciones conocidas (Fase 1)
- `PV.loadGame` sigue siendo un stub resuelto; los juegos se cargan en dos archivos (`games.js`, `games2.js`). Se dividirán por juego en Fase 2.
- Modo rendimiento aún sin reglas CSS específicas (`perf-mode`) — se añaden en Fase 2.
- Las vistas de Salas son provisionales hasta conectar el backend (Fase 3).

---

## Fase 2 — Rendimiento y carga diferida

Objetivo: aplicar Opt-1..Opt-11 de `PIXELVERSE_PERFORMANCE_AUDIT.md` sin alterar reglas ni diseño visual.

### Sprites y SVG (`js/art.js`)
- **Opt-1**: `drawSprite()` rasteriza cada sprite una sola vez en un `<canvas>` offscreen de 16×16 (`spriteCanvas` Map) y lo dibuja con `drawImage()` + `imageSmoothingEnabled=false`. Ya no se ejecuta `runs()` ni decenas de `fillRect()` por sprite y frame.
- **Opt-2**: cachés de strings SVG para iconos (`name|size|cls`) y sprites (`key|color|class`). Repetir un icono en tarjetas, ranking o buscador ya no reconstruye el SVG.
- `PV_ART.stats` expone contadores (`runs`, `svgBuilds`, `spriteCanvasBuilds`) para verificar que las cachés funcionan.

### Carga diferida de minijuegos (Opt-9)
- `js/games.js` y `js/games2.js` se eliminaron. Ahora hay 8 módulos independientes en `js/games/<id>.js` (`nova`, `memory`, `hyperclick`, `runner`, `blocks`, `survivor`, `circuit`, `commander`).
- `js/gamekit.js`: utilidades compartidas (`rand`, `clamp`, `setupCanvas`, `pointer`) en `window.PV_GAMEKIT`.
- `js/play.js`: `PV.loadGame(id)` inyecta `<script src="js/games/<id>.js">` bajo demanda, con `Map` de promesas (sin cargas duplicadas), validación de id contra `PV.GAME_MODULES`, limpieza del `<script>` si falla y reintento disponible desde el overlay de error.
- `js/app.js`: precarga predictiva del módulo al pasar el puntero (`pointerover`) o enfocar (`focusin`) un enlace `#/play/<id>`.
- `index.html`: ya no incluye los juegos en el arranque; añade `js/gamekit.js` y `<noscript>`.

### CSS (Opt-4, Opt-5, Opt-11, A-03, A-04)
- `.scanlines`: sin `mix-blend-mode: overlay` (evita mezcla píxel a píxel en cada frame de scroll).
- `.fav-btn`: sin `backdrop-filter` (fondo translúcido sólido).
- `.topbar` / `.bottomnav`: sin `backdrop-filter` en móvil (<=900 px) y en modo rendimiento; fondo casi opaco.
- `.cover-glow`: sin `filter: blur(6px)`; animación continua solo en el hero y en hover de tarjeta.
- `.cat-card::before`: sin `filter: blur(8px)`.
- `.cover-sprite svg`: un solo `drop-shadow` en vez de dos.
- `.gamecard:hover::before`: el brillo interior aparece con transición de `opacity` (compuesto) en lugar de animar `box-shadow`.
- `.xp-fill::after`: rayas animadas con `transform: translateX` en vez de `background-position`.
- **Modo rendimiento** (`body.perf-mode`): oculta scanlines, rejilla de fondo, halos y partículas; desactiva animaciones/transiciones, `backdrop-filter` y sombras pesadas.
- **A-03**: `.arena canvas` usa `object-fit: contain` (sin deformación en 4/3 móvil ni fullscreen).
- **A-04**: en móvil ya no se oculta el bloque de estado (nivel / movimientos / turno) ni el botón de sonido; HUD compacto en 3 y 2 columnas.

### Medición (Chromium real, servidor local sin caché, misma máquina)
| Prueba | Antes | Después | Mejora |
|---|---|---|---|
| Dibujar 47 sprites/frame × 300 frames (800×500) | 948 ms (3,16 ms/frame) | 133,7 ms (0,45 ms/frame) | **7,1×** |
| 3.000 llamadas `icon()` (caché vacía vs caliente) | 32,1 ms | 1,2 ms | **26,7×** |
| Callbacks `requestAnimationFrame` en reposo (1 s, partículas ON) | — | 61 | línea base |
| rAF en reposo con partículas OFF / modo rendimiento / partida activa | — | **0 / 0 / 0** | 0 consumo |
| JS de juegos descargado al entrar en `#/home` | 42.232 B (`games.js` + `games2.js`) | 0 B (0 scripts de juego) | **−42 KB en arranque** |
| Módulos cargados tras jugar una partida | 2 archivos con los 8 juegos | 1 archivo (`js/games/<id>.js`, 2,8–9,8 KB) | solo lo usado |

- Lighthouse (categorías disponibles en el entorno: accesibilidad, buenas prácticas, SEO): 100 / 100 / 100; único aviso: `label-content-name-mismatch` (botón de favorito con icono). La categoría de rendimiento no está disponible en esta herramienta; las métricas anteriores se midieron con `performance.now()` y contadores de `requestAnimationFrame` en la propia página.

### Verificación funcional (Fase 2)
- `node --check` OK en todos los JS (incluidos los 8 módulos).
- Navegador real: arranque en Home sin módulos de juego; los 8 módulos se cargan al entrar a su `#/play/<id>` (1 script por juego), countdown → juego → teclado → pausa → reanudar → reinicio → salida sin errores.
- Prefetch en hover/focus de enlaces `#/play/...`; `PV.loadGame('memory')` dos veces devuelve la misma promesa y un solo `<script>`; ids inválidos (`bogus`, `../data`) devuelven `false`.
- Memory Grid completado de nuevo con carga diferida: overlay de victoria, XP y récord.
- Consola: 0 errores en ambos tabs de prueba.

### Limitaciones conocidas (Fase 2)
- Los sprites dibujados en canvas tienen tamaño `ceil(16 * scale)` (uniforme); el escalado es ligeramente más regular que el cálculo por run original, sin cambio visual apreciable.
- El reporte Lighthouse de rendimiento (LCP/TBT) no pudo obtenerse con la herramienta disponible; pendiente de medición con Chrome DevTools/Lighthouse externo si se desea.

---

## Fase 3 - Backend, sesiones, salas en tiempo real y UI multijugador (v2.8.0)

Objetivo: entregar la infraestructura de salas multijugador (prioridades 3 y 4 del roadmap) con un servidor propio, autenticación de invitado/registro, salas públicas y privadas, código e invitación, lista de participantes en vivo, host, reconexión y validación en servidor. **No** se implementó el modo online jugable de los 8 minijuegos ni los 12 juegos nuevos (pendiente de aprobación).

### Servidor (`server/`)
- `server/index.js`: arranque HTTP + Socket.IO, apagado ordenado con `SIGINT`/`SIGTERM`.
- `server/app.js`: Express 5; sirve la SPA estática existente en el mismo origen con **lista blanca** (`/`, `/index.html`, `/favicon.ico`, `/manifest.webmanifest`, `/robots.txt`, `/css/*`, `/js/*`, `/assets/*`); `/server`, `/docs`, `/tests`, `/package.json`, `.env`, etc. responden 404. Cabeceras de seguridad con `helmet` (CSP sin scripts inline; `connect-src` incluye `ws:`/`wss:`; fuentes de Google permitidas), `Cache-Control: no-cache` en estáticos y `no-store` en `/api`. CORS opcional por `CLIENT_ORIGIN`. Límites de tasa: 60/min en `/api/auth`, 15/min en `register`/`login`, 60/min en `/api/profile`. JSON limitado a 16 KB (`invalid_json` 400, `payload_too_large` 413).
- `server/config.js` + `.env.example`: todas las variables documentadas (`PORT`, `HOST`, `DATABASE_URL`, `PGLITE_DIR`, `COOKIE_*`, `TRUST_PROXY`, `SESSION_TTL_MS`, `GUEST_MAX`, `CLIENT_ORIGIN`, `ROOM_GRACE_MS`, `ROOM_TTL_MS`, `ROOM_CLEANUP_MS`).
- `server/db/`: capa PostgreSQL con `pg` cuando existe `DATABASE_URL`; si no, **PGlite** local (Postgres en WASM) en `PGLITE_DIR` para desarrollo y pruebas. `schema.sql` idempotente con `users`, `sessions`, `games`, `matches`, `match_players`, `personal_bests`, `achievements`, `user_achievements`, `user_favorites`, `room_invites`; `migrate.js` aplica el esquema al arrancar y vía `npm run migrate`.
- `server/services/auth.js` + `server/routes/auth.js`: sesión de invitado primero (`POST /api/auth/guest`) con cookie `HttpOnly` (`pv_sid`, `SameSite=Lax`, `Secure` según entorno) y token opaco guardado **hasheado (SHA-256)** en `sessions`; registro (`POST /api/auth/register`) con bcrypt que **conserva el id** del invitado; login por email o usuario (`POST /api/auth/login`), logout, `GET /api/auth/me`; `GET/PATCH /api/profile` (nombre, avatar). Validación y normalización en `server/util/validate.js`.
- `server/routes/invite.js`: `/r/:code` devuelve una página con metadatos Open Graph y redirección mediante `<meta http-equiv="refresh">` (sin JS inline, compatible con CSP) a `/#/room/<CÓDIGO>`.
- `server/realtime/roomManager.js`: motor de salas autoritativo en memoria, independiente del transporte (`RoomManager` + `RoomError`). Salas con código de 6 caracteres (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), 2–8 jugadores, pública/privada, cambio de juego por el host, listo/no listo, inicio/fin de sesión de partida, expulsión (bloqueo persistente en la sala), salida voluntaria, migración de host, cierre de sala vacía, gracia de reconexión (`ROOM_GRACE_MS`, 45 s por defecto) con token de reenganche por jugador, barrido de salas inactivas (`ROOM_TTL_MS`, 30 min por defecto) y snapshots versionados. Un jugador que se desconecta durante una partida la aborta y devuelve la sala al lobby.
- `server/realtime/io.js`: puerta Socket.IO. Autentica la cookie de sesión en el handshake (`unauthorized` como `connect_error`), limita ráfagas por socket con token bucket (capacidad 60, recarga 20/s → `rate_limited`) y expone `lobby:list`, `room:create`, `room:join`, `room:rejoin`, `room:leave`, `room:ready`, `room:selectGame`, `room:setPublic`, `room:kick`, `room:start`, `room:end`. Las mutaciones aceptan `expectedVersion` y responden `stale_state` con el snapshot fresco si la sala cambió. Un socket antiguo no puede afectar a la sala si otro más nuevo reclamo la sesión del jugador (`stale_connection`). Difusión de `room:state`, `room:kicked`, `room:closed` (`empty`/`ttl`/etc.), `match:aborted` y `lobby:update` (resumen público con debounce de 400 ms).
- `server/realtime/rateLimit.js`: token bucket reutilizable con poda de cubos.

### Frontend (`js/services/net.js`, `js/rooms.js`, `css/views.css`, `index.html`)
- `PV.net`: capa de red sin secretos en cliente (`api`, `me`, `ensureGuest`, `connect`, `ready`, `request`, `onStatus`, `status`). Crea sesión de invitado automáticamente al entrar en Salas, carga `/socket.io/socket.io.js` bajo demanda y reintenta una vez si la cookie caducó.
- `PV.views.rooms` y `PV.views.room`: hub de salas (crear sala pública/privada, unirse por código, listado público en vivo) y vista de sala (participantes con estado conectado/listo/host, código y copia del enlace de invitación, compartir, selección de juego, listo, iniciar/fin de sesión, expulsar, salir, toggle público/privado, cambio de anfitrión, avisos de expulsión/cierre/reconexión). El token de reenganche vive en `sessionStorage` (`pv_room_session_v1_<CÓDIGO>`) y se usa para reincorporarse tras recargar o reconectar el socket. Las mutaciones envían `expectedVersion` y reintentan una vez si llega `stale_state`.
- La UI indica de forma explícita que el **juego online de los 8 minijuegos aún no está integrado**: «Iniciar partida» solo abre una sesión de partida sincronizada de la sala (estado y participantes en tiempo real) y al finalizar todos vuelven al lobby. El modo solitario de los 8 juegos sigue intacto.
- `js/views.js`: se retiró el bloque provisional de Salas. `css/views.css`: estilos `.rm-*`, rejilla de 2 columnas en escritorio, 1 columna en ≤900 px, reglas para modo rendimiento. `index.html`: carga de `js/services/net.js` y `js/rooms.js`; `PV.VERSION = '2.8.0'`.
- `package.json`: versión `2.8.0`, scripts `start`, `dev`, `migrate`, `test`, `test:unit`, `test:integration`; dependencias ligeras (`express`, `socket.io`, `pg`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit`, `dotenv`, `@electric-sql/pglite`; `socket.io-client` como devDependency).

### Pruebas automatizadas (Node 26, `npm test`)
- `tests/helpers.test.mjs`: generación de ids/códigos, validadores, cookies, token bucket y `staticGuard`.
- `tests/roomManager.test.mjs`: creación/unión, snapshot sin secretos, validaciones, rotación de token al reenganchar, flujo listo/juego/inicio/fin, bloqueo de inicio con desconectados, expulsión, migración de host, cierre de sala vacía, aborto de partida y gracia de reconexión, listado público, barrido TTL y colisiones de código.
- `tests/integration.test.mjs`: servidor real + `fetch` + `socket.io-client`: health, estáticos y bloqueo de rutas internas, cabeceras de seguridad, errores JSON (400/413), flujo de invitado/registro/login/logout/perfil, sockets sin sesión, flujo completo de sala, `stale_state`, expulsión/salida/migración, desconexión + gracia + reenganche + aborto de partida, barrido TTL, lobby público, página `/r/:code` y límite de tasa de sockets.
- Resultado de la última ejecución: **30 pruebas, 30 correctas, 0 fallidas** (`npm test`, ~5 s).

### Verificación manual en navegador real (Chromium vía herramienta de navegador)
Servidor local en `PORT=3100`, `HOST=0.0.0.0`, `PGLITE_DIR=memory://`, `COOKIE_SECURE=0`; dos orígenes distintos (`http://127.0.0.1:3100` y `http://localhost:3100`) para tener cookies/usuarios separados en el mismo navegador:
- Dos invitados distintos (`JUGADOR_01`), estado «EN LÍNEA» y Socket.IO cargado.
- A crea sala pública `PXZZBC` (Memory Grid, 4); B la ve aparecer en vivo en el listado público y se une; ambos ven 2 participantes en vivo; A marca listo y B lo ve; B se marca listo y A inicia; ambos ven «PARTIDA EN CURSO» con el aviso de alcance; A finaliza y ambos vuelven al lobby con «Última partida: MEMORY GRID».
- B recarga la página y se reengancha automáticamente con su token; A sigue viendo a B.
- A expulsa a B (confirmación): B ve «TE EXPULSARON DE LA SALA», se borra su token y al reintentar por código recibe «Has sido expulsado de esta sala.».
- A sale de su sala → se cierra y desaparece del listado público en vivo. B crea sala privada `EZW8ZZ` (Circuit Rush, 3); A entra por código; B la hace pública y cambia el juego a Pixel Commander (A lo ve en vivo y no puede cambiar el juego); B sale siendo host → A pasa a ser host en vivo; A sale → la sala se cierra y desaparece.
- A crea sala privada `UZVFS3` (Nova Strike) y copia el enlace; una pestaña nueva abre `http://localhost:3100/r/UZVFS3`, redirige a `/#/room/UZVFS3`, muestra el prompt de unión y A ve a B entrar.
- Corte de transporte simulado (`PV.net.socket.io.engine.close()`): al reconectar aparece «RECONECTADO — Has vuelto a la sala UZVFS3» y ambos siguen en la sala.
- Consola del navegador: 0 errores y 0 warnings en las pestañas de prueba; capturas de sala y hub revisadas (viewport de 800 CSS px → una columna; la rejilla de 2 columnas en escritorio no se revisó visualmente).

### Limitaciones conocidas (Fase 3)
- **PostgreSQL real sin probar**: el entorno no tiene PostgreSQL ni Docker; todo se verificó con el fallback PGlite (incluida migración, auth y tests). La rama `pg` usa el mismo SQL y `DATABASE_URL`, pero requiere una prueba contra una instancia real antes de producción.
- **El modo online de los 8 minijuegos no está implementado**: no hay sincronización de puntuaciones, turnos, inputs ni condiciones de victoria por juego; iniciar/finalizar partida es solo una sesión de lobby sincronizada. Las tablas `matches`, `match_players`, `personal_bests`, etc. existen en el esquema pero aún no tienen endpoints ni lógica de servidor.
- **Estado de salas en memoria**: las salas no sobreviven a un reinicio del servidor (la persistencia en PostgreSQL está prevista para una fase posterior). Despliegue con varias instancias requeriría almacén compartido.
- Los rankings y XP siguen siendo locales/simulados en el cliente; no se conectaron al backend.
- El registro/login tienen API y tests, pero aún no hay pantalla de cuenta en la SPA (la UI usa sesión de invitado automática).
- No se añadió limitación de tasa por IP al handshake de Socket.IO más allá del límite de conexiones y del token bucket por socket.

---

## Fase 4 · Grupo A — Motor online autoritativo + Stop/Basta, Trivia Arena y Conecta 4 (v2.9.0)

Objetivo: sustituir la «sesión de partida» genérica por **partidas online reales validadas por el servidor** en los minijuegos del Grupo A, manteniendo intacto el modo solitario de los 8 juegos originales. Los otros 9 juegos nuevos (Grupos B, C y D: Dibuja y adivina, Teléfono ilustrado, Impostor, Mímica relámpago, Cadena de palabras, Reversi, Puzzle Rush, Maze Race, Rhythm Clash) y los modos online de los 8 originales **no están implementados todavía**; el catálogo actual tiene 11 juegos.

### Infraestructura multijugador autoritativa (`server/games/`, `server/realtime/`)
- `server/games/util.js`: utilidades comunes (normalización de palabras, RNG determinista con semilla, `rankResults`, `GameError`).
- `server/games/base.js`: `BaseGame` con jugadores, abandonos, conexión/desconexión, versión de estado, ciclo de vida (`touch`, `finish`, `onLeave`, `destroy`).
- `server/games/hub.js`: `GameHub` — crea y destruye sesiones de motor por sala, enruta `game:action`/`game:sync`, tick periódico (`GAME_TICK_MS`), difusión personalizada de `game:state` (cada jugador recibe su `you` y nunca secretos ajenos), `game:ended` con resultados oficiales y estado por usuario, cancelación por anfitrión (`abortMatch`), integración con `RoomManager.finishMatch` (guarda `lastMatch` y devuelve la sala al lobby).
- `server/games/index.js`: registro de motores (`stop`, `trivia`, `connect4`) con validación de jugadores mín./máx.
- `server/app.js`/`server/config.js`: `GAME_TICK_MS` configurable y cableado del hub.
- `server/realtime/io.js`: eventos `game:action` (ack con error + `state`/`matchId` para resincronizar) y `game:sync`; errores de acción en español.
- `server/realtime/roomManager.js`: límites de jugadores por minijuego, inicio de partida solo con motor online válido, aborto diferido si hay sesión de hub, `lastMatch` con estado `aborted` cuando cancela el anfitrión, desconexión/expulsión/salida gestionadas con el hub, y modo «solo sesión» para minijuegos sin online.
- `server/util/validate.js`: validación de `minPlayers`/`maxPlayers` por juego.

### Motores de juego (servidor autoritativo)
- **Stop/Basta (`server/games/stop.js`, 2–12 jugadores)**: 5 rondas con letra sorteada; 60 s de escritura → 10 s de cierre tras el primer «¡BASTA!» → 15 s de validación (impugnaciones) → 6 s de resultado. Puntuación por categoría: 100 pts válida y única, 50 pts repetida, 0 inválida/vacía; +20 pts de bonus para quien pulsó «¡BASTA!» si tiene las 5 respuestas válidas. Una respuesta se rechaza si la impugna al menos `floor(otros/2)+1` jugadores. Acciones: `set_answers`, `basta`, `flag`, `ready_validation`. La validación termina antes si todos los conectados están listos. Resultados finales ordenados.
- **Trivia Arena (`server/games/trivia.js`, 2–12 jugadores)**: 10 preguntas equilibradas por categoría desde `assets/data/trivia.json` (70 preguntas, 7 categorías, opciones barajadas); 15 s por pregunta + 5 s de revelación; la respuesta correcta nunca se envía hasta `reveal`; 500 pts base + hasta 500 de velocidad × multiplicador de racha (x1,1 desde 2; x1,25 desde 3; x1,5 desde 5); avance anticipado cuando todos los conectados responden; resultados con aciertos `X/10`.
- **Conecta 4 (`server/games/connect4.js`, exactamente 2 jugadores)**: tablero 6×7, inicio aleatorio, 25 s por turno, `drop {col}`, detección de cuatro en línea, tablero lleno = empate, jugada automática determinista si se agota el turno, abandono = derrota/forfeit; puntuación 1000/500/100.

### Cliente (`js/`)
- `js/online.js`: controlador genérico `PV.mountOnlineGame` (carga perezosa del módulo online, barra de jugadores, `game:state`/`game:event`/`game:ended`, overlay de resultados oficiales, cancelación, acciones con toast de rechazo, `PV.renderResultsRows`, registro `PV.ONLINE_MODULES`/`PV.registerOnlineGame`).
- `js/online-games/stop.js`, `trivia.js`, `connect4.js`: vistas online completas (fases, temporizadores, inputs, tabla de validación con impugnaciones, tablero, distribución de respuestas, etc.).
- `js/games/stop.js`, `trivia.js`, `connect4.js`: modos **solitarios** nuevos (5 rondas propias, 10 preguntas contra banco con revelado, Conecta 4 contra IA heurística con pausa), integrados con `PV.loadGame`, pausa/reinicio/salida y `PV.recordPlay`.
- `js/data.js`: 3 juegos nuevos con `rules[]`, `controls`, `tip`, `solo`, `online`, `minPlayers`/`maxPlayers`; 14 categorías (nuevas `party`, `palabras`, `dibujo`, `trivia`, `ritmo`); los 8 juegos originales conservan `solo=true` y `online=false` (nota honesta «PRÓXIMAMENTE»).
- `js/views.js`: ficha de juego con descripción, reglas, tarjetas de modo (UN JUGADOR / ONLINE disponible o próximamente) y botones «JUGAR EN SOLITARIO»/«JUGAR ONLINE».
- `js/app.js`: preselección del juego en Salas al pulsar «JUGAR ONLINE» (`data-online-game`).
- `js/rooms.js`: selector de juego con etiqueta `· ONLINE` / `· SOLO SESIÓN`, aforo dinámico por minijuego (2–12 / 2–8 / solo 2), aviso honesto, shell a pantalla completa para partidas online (`#rm-online-mount`, contador de conectados, cancelar partida, salir con confirmación de DNF), panel de reglas, panel de resultados oficiales de la última partida (incluye canceladas), y flujo de lobby intacto.
- `js/play.js`: enrutado de los 3 módulos nuevos; vista «no solitario» (`noSoloHTML`) para juegos sin modo individual.
- `js/services/net.js`: los errores de `game:action` conservan `state` y `matchId` para resincronizar.
- `js/core.js`/`package.json`: versión **2.9.0**. `index.html`: carga de `js/online.js`. `css/views.css`: estilos v2.9.0 (reglas, modos, shell online, Stop, Trivia, Conecta 4, solitarios, responsive ≤760 px, `prefers-reduced-motion` y modo rendimiento).

### Pruebas automatizadas (Node 26, `npm test`)
- `tests/gamesA.test.mjs` (nuevo) + `tests/helpers.test.mjs` (actualizado): cubren motores y hub — Stop (fases, basta, bonus, duplicados, impugnaciones con umbral, desconexión), Trivia (selección equilibrada, secreto de respuesta correcta, velocidad/racha, timeout, abandono), Conecta 4 (turnos, victoria, empate, auto-jugada, forfeit, límites 2 jugadores), `GameHub` (personalización de estado, `game:ended`, aborto por anfitrión, sync), y flujo con servidor real vía Socket.IO (crear/unir/listo/iniciar/acciones/resultados/`lastMatch`/revancha).
- Resultado de la ejecución: **39 pruebas, 39 correctas, 0 fallidas** (`npm test`, ~15 s).

### Verificación manual en navegador real (Chromium) + E2E con dos sesiones
Servidor local `PORT=3100`, `PGLITE_DIR=memory://`, `COOKIE_SECURE=0`; dos pestañas con orígenes distintos (`http://127.0.0.1:3100` y `http://localhost:3100`) para cookies separadas.
- Catálogo/fichas: 11 juegos, 14 categorías; Stop/Trivia/Conecta 4 muestran reglas (5/4/6), botones «JUGAR EN SOLITARIO» y «JUGAR ONLINE», tarjetas UN JUGADOR/ONLINE disponibles; Nova Strike conserva «JUGAR AHORA» y ONLINE «PRÓXIMAMENTE» sin enlace. Salas: opciones con `· ONLINE`/`· SOLO SESIÓN`, aforo dinámico (Stop 2–12, Conecta 4 solo 2, Nova 2–8 con aviso de «solo sesión»).
- **Solitario**:
  - Conecta 4 vs IA: partida completa jugada hasta derrota de la IA (100 pts, overlay «FIN DE PARTIDA», récord/XP), pausa con `P` durante el turno (overlay «PAUSA», tablero congelado), reanudación y «REINTENTAR» (tablero vacío, 7 columnas activas). Consola sin errores.
  - Stop: 5 rondas completadas con respuestas válidas (`5/5`, +20 de bonus por ronda), resumen por ronda, resultado final 2600 pts con récord, XP y «REINTENTAR».
  - Trivia: 10 preguntas respondidas correctamente, revelado con respuesta correcta, ganancias crecientes por velocidad/racha (1000, 1100, 1250, 1250, 1500…), resultado final 13 600 pts.
- **Online real (dos usuarios/pestañas)**:
  - Sala privada `5MZ3ZK` creada por el anfitrión; el segundo jugador entra por código; ambos se marcan listos y el anfitrión inicia.
  - **Conecta 4**: tablero 6×7 sincronizado, turnos alternos, temporizador de 25 s, `drop` validado por el servidor hasta cuatro en línea; resultados oficiales en el lobby: `#1 JUGADOR_01_NKN VICTORIA 1000 pts` / `#2 JUGADOR_01 DERROTA 100 pts`; el lobby queda listo para revancha.
  - **Stop/Basta (5 rondas completas)**: ronda 1 con respuestas duplicadas, inválida y **impugnación** (`Té` → 1/1 impugnaciones → «SE RECHAZARÁ» → 0 pts), puntuación 400/200; rondas 2–5 con respuestas únicas y bonus de ¡BASTA! (+20) para el llamador (+520 por ronda); marcador en vivo 2400 vs 2280; resultados finales en el lobby: `#1 JUGADOR_01 VICTORIA 2400 pts` / `#2 JUGADOR_01_NKN DERROTA 2280 pts`.
  - **Trivia Arena (10 preguntas completas)**: preguntas y opciones sincronizadas, revelado con respuesta correcta, distribución de votos (`1 voto`), chips de resultado por jugador, racha; resultado final `#1 JUGADOR_01 VICTORIA Aciertos: 3/10 2319 pts` / `#2 JUGADOR_01_NKN DERROTA Aciertos: 0/10 0 pts` (incluye preguntas agotadas por tiempo).
  - **Revancha + cancelación del anfitrión**: segunda partida de Trivia iniciada correctamente; «CANCELAR PARTIDA» del anfitrión devuelve a ambos al lobby con panel «Partida cancelada sin resultados. La canceló el anfitrión» y `lastMatch.status = aborted`, sin resultados inventados.
  - **Salida durante partida**: en Conecta 4 el segundo jugador pulsa «SALIR» → confirmación «¿ABANDONAR LA PARTIDA?» → sale de la sala; el anfitrión recibe `#1 VICTORIA 1000 pts` / `#2 ABANDONÓ (0 pts)` y la sala queda en lobby (1/2).
  - La segunda pestaña (`localhost`) registró un mensaje de consola de transporte Socket.IO (`WebSocket … failed`) y siguió funcionando mediante el fallback de Socket.IO; el resto de la consola quedó sin errores.

### Limitaciones conocidas (Grupo A)
- Los 8 minijuegos originales **siguen sin modo online real** (solo modo solitario y sesión de lobby); sus fichas lo indican como «PRÓXIMAMENTE».
- Los 9 juegos nuevos restantes de los Grupos B, C y D no están implementados todavía (catálogo de 11, no 25).
- El modo online de Stop usa temporizadores reales de servidor (60 s + 10 s + 15 s + 6 s por ronda, ~80 s por partida con 5 rondas); no se probó en dispositivo móvil físico.
- **PostgreSQL real sigue sin probar** (solo PGlite en memoria); persistencia de salas/partidas en memoria del proceso.
- La cancelación del anfitrión no muestra un diálogo de confirmación en el cliente (la salida del jugador sí); la ligera ventana de overlay de `game:ended` se sustituye casi de inmediato por el panel de resultados del lobby.
- No se probó la reconexión en mitad de una partida online desde navegador (sí está cubierta la desconexión/salida y las pruebas de servidor de gracia/reenganche).

### Archivos modificados/nuevos (Grupo A)
- Nuevos: `server/games/{util,base,hub,stop,trivia,connect4,index}.js`, `assets/data/trivia.json`, `tests/gamesA.test.mjs`, `js/online.js`, `js/online-games/{stop,trivia,connect4}.js`, `js/games/{stop,trivia,connect4}.js`.
- Modificados: `server/app.js`, `server/config.js`, `server/realtime/io.js`, `server/realtime/roomManager.js`, `server/util/validate.js`, `tests/helpers.test.mjs`, `js/data.js`, `js/services/net.js`, `js/rooms.js`, `js/views.js`, `js/app.js`, `js/play.js`, `js/core.js`, `package.json`, `index.html`, `css/views.css`, `docs/CHANGELOG.md`, `README.md`.

---

## Grupo B (Fase 6, segundo grupo) — Dibuja y Adivina, Teléfono ilustrado e Impostor (v2.10.0)

Objetivo: añadir 3 juegos nuevos **solo multijugador** con partidas online autoritativas en el servidor, reutilizando `GameHub`, el registro de motores y el montaje online existente. Los 8 juegos originales y los Grupos C/D siguen pendientes; el catálogo pasa de 11 a **14 juegos**.

### Servidor (`server/games/`)
- `util.js`: añadido `LineCanvas` + `normalizeLine` (segmentos `[x1,y1,x2,y2,color,width]` con coordenadas 0–1000, 8 colores, ancho 1–24, máximo 320 segmentos y 40 por lote; `draw(lines, append)`, `undo()` por trazo completo, `clear()`, `flat()` y `snapshot()`).
- `drawguess.js` (Dibuja y Adivina, 2–8): `min(jugadores, 4)` rondas, dibujante rotatorio; elección secreta entre 3 palabras (15 s; auto-asigna la primera al agotar tiempo); dibujo 60 s con validación de trazos; intentos de adivinanza normalizados; +300 pts base + hasta +200 por velocidad, dibujante +150 por acierto; revelación 5 s con la palabra, el dibujo y las ganancias; abandono del dibujante cierra la ronda y recoloca turnos; si quedan menos de 2 activos termina con DNF.
- `telephone.js` (Teléfono ilustrado, 2–8): cadenas privadas que rotan en cada paso; pasos alternos de dibujo (60 s) y adivinanza (40 s) con borradores (`draft_drawing`, `draft_guess`) y envío (`submit_drawing`, `guess`); solo se entrega al jugador el elemento anterior de su cadena actual; al completar todos los pasos se revelan todas las cadenas (10 s o `ready_reveal` de todos); +100 por dibujo no vacío; respuesta +100 base, +300 muy cercana (Levenshtein) o +600 exacta; abandono termina la partida (`player_left`).
- `impostor.js` (Impostor, 3–8): 1 impostor aleatorio y palabra secreta con categoría (la tripulación ve la palabra; el impostor solo la categoría); pistas secuenciales de 25 s en orden aleatorio, rechazando la palabra secreta o su raíz; si expira el turno se registra «SIN PISTA»; votación secreta de 30 s sin autovoto y con cambio de voto; empate o sin votos = sobrevive el impostor; tripulación +500 (+100 si votó al impostor), impostor +1.000; resultado 6 s o `ready_result`; salida del impostor = gana la tripulación, por debajo de 3 activos = gana el impostor.
- `index.js`: registro de `drawguess`, `telephone` e `impostor` validando sus límites de jugadores. `server/util/validate.js` y `tests/helpers.test.mjs`: límites 2–8, 2–8 y 3–8 actualizados.

### Cliente (`js/`, `css/`)
- `js/online-games/{drawguess,telephone,impostor}.js`: vistas online completas registradas con `PV.registerOnlineGame` (fases, temporizadores, roles secretos, entradas, borradores, votos, revelación y «Estoy listo»); se cargan de forma diferida desde `js/online.js`.
- - `js/online.js`: nuevos motivos de resultado (`rounds_complete`, `chains_complete`, `player_left`, `impostor_left`, `crew_win`, `impostor_win`), registro de los 6 módulos online, etiqueta `hit` en la barra de jugadores y `PV.createDrawPad` (lienzo táctil/ratón compartido por los dos juegos de dibujo, con colores, grosores, deshacer, borrar y recarga de trazos autoritativos; el estado deshabilitado/solo lectura se aplica también al contenedor `.dpad`).

### Editor avanzado de Dibuja y Adivina — adaptación de protocolo
- Se añadió `PV.createAdvancedDrawPad` como modo opt-in del editor de Dibuja y Adivina. Mantiene el protocolo existente de segmentos `[x1,y1,x2,y2,color,width]`, acciones `draw`, `undo` y `clear`, y no modifica salas ni backend.
- Lápiz, borrador, línea, rectángulo, cuadrado, círculo, óvalo, relleno, grosor y deshacer/rehacer tienen representación local real. Las formas y rellenos se convierten a segmentos compatibles antes de enviarse.
- El relleno usa un buffer reducido y rasterización por barras; está limitado por el presupuesto actual de trazos y puede aproximarse en áreas grandes.
- El protocolo actual no transporta tipos de herramienta, historial de rehacer, comandos de relleno/borrador independientes, metadatos de forma ni paletas RGB arbitrarias. Por ello se documenta la adaptación necesaria: añadir acciones autoritativas versionadas (por ejemplo `shape`, `fill`, `redo`, `clear`), identificadores de operación/cliente y colores/paletas; o ampliar el segmento con campos compatibles hacia atrás. Sin esa adaptación, los colores personalizados se aproximan al índice de paleta existente y algunas operaciones locales no pueden garantizar bit a bit el estado autoritativo de todos los participantes.
- `js/data.js`: 3 fichas nuevas con 6 reglas cada una, categorías, controles, consejo y `solo:false, online:true`; `minPlayers`/`maxPlayers` 2–8, 2–8 y 3–8. `js/views.js`/`js/play.js` ya mostraban «JUGAR ONLINE» y la vista `no-solo-view`; sin cambios.
- `css/views.css`: estilos del lienzo, Dibuja y Adivina, Teléfono ilustrado, Impostor, reglas `[hidden]`, ajustes responsive ≤760 px, `prefers-reduced-motion` y `body.perf-mode`.
- `js/core.js` y `package.json`: versión **2.10.0**. `docs/CHANGELOG.md` y `README.md` actualizados.

### Pruebas automatizadas (Node 26, `npm.cmd test`)
- `tests/gamesB.test.mjs` (11 pruebas): `LineCanvas` (validación, lotes, append, undo/clear, tope), Dibuja y Adivina (palabras secretas, validación de dibujo, aciertos, puntuación, revelación temprana, resultados, abandonos y límite de 2 jugadores), Teléfono ilustrado (puntuación pura, cadenas rotadas, borradores/autoguardado, privacidad, revelación y salto con listos, desconexión y salida), Impostor (roles privados, reglas de pista, «SIN PISTA» por timeout, votación, victoria de tripulación, empate +1000, sin votos, salidas y umbral de 3) y flujo Socket.IO real de Dibuja y Adivina con cancelación del anfitrión.
- Resultado: **50 pruebas, 50 correctas, 0 fallidas** (`npm.cmd test`, ~12 s).

### Verificación manual en navegador real (Chromium) + E2E
Servidor local `PORT=3100`, `PGLITE_DIR=memory://`, `COOKIE_SECURE=0`; dos pestañas con orígenes `http://127.0.0.1:3100` (anfitrión `HOSTB`) y `http://localhost:3100` (`JUGADOR_01`); para Impostor se añadió una tercera pestaña en `http://127.0.0.2:3100` (`JUGADOR_01_FAY`, cookie separada). En los juegos de dibujo se usaron `PointerEvent` sintéticos sobre `.dpad-canvas`.
- **Catálogo y fichas**: los 3 juegos aparecen en `#/browse`; cada ficha muestra 6 reglas, «JUGAR ONLINE» + «FAVORITO», UN JUGADOR «NO DISPONIBLE» y ONLINE «DISPONIBLE» con su rango; `#/play/<id>` renderiza `.play-view.no-solo-view`, sin canvas ni controles de solitario, con «CÓMO SE JUEGA» y solo botones de online/volver.
- **Dibuja y Adivina (2 jugadores, sala privada `J5PVUC`, 2 rondas)**:
  - Ronda 1: al agotarse la elección de palabra se asignó automáticamente `RELOJ` (Objeto); el dibujante ve la palabra, 8 colores y 3 grosores; el adivinador ve el lienzo en modo solo lectura (`dpad is-disabled is-readonly`, cursor `default`, `aria-disabled=true`). Un trazo sintético produjo 9.939 px en el dibujante y 9.684 px replicados en el adivinador; «Deshacer» borró el trazo completo en ambos (0 px) y dos trazos nuevos quedaron en 3.641 px. Respuesta errónea «ZZZ» mostró aviso inline y limpió el campo; «reloj» con Enter reveló «LA PALABRA ERA RELOJ / OBJETO», +336 para el adivinador (300 + 36 velocidad) y +150 para el dibujante, con alimentación de resultados y revelación en ambos.
  - Ronda 2: elección `GATO` (Animal); el dibujo se replicó (4.686 px locales) y la respuesta «gato» cerró la ronda (+150 dibujante / +389 adivinador). Resultados finales en el lobby: `#1 JUGADOR_01 VICTORIA 539 PTS` / `#2 HOSTB DERROTA 486 PTS` con «Aciertos: 1 · Rondas dibujadas: 1».
  - Revancha: ambos «LISTO» → «INICIAR PARTIDA»; nueva elección (`FLOR`), se verificó en la vista el arreglo de solo lectura del lienzo (`dpad is-disabled is-readonly` en el adivinador, editable en el dibujante) y «CANCELAR PARTIDA» del anfitrión devolvió a ambos al lobby con «Partida cancelada sin resultados. La canceló el anfitrión».
- **Teléfono ilustrado (mismos 2 jugadores, 2 pasos)**:
  - Paso 1 (dibujo): retos privados distintos (`UN VOLCÁN` y `UNA LUNA`); se capturaron las llamadas reales `draft_drawing` con `replace:true` (7 → 4 → 13 segmentos tras deshacer/borrar), «Deshacer» eliminó el último trazo y «Borrar» dejó 0 px; el envío deshabilitó el lienzo (`dpad is-disabled is-readonly`) y mostró «ENVIADO · ESPERANDO»; `submit_drawing` se registró en el servidor.
  - Paso 2 (adivinanza): ambos vieron el dibujo del otro en lienzo de solo lectura (cursor `default`), escribieron borradores (llamada `draft_guess` capturada con «vol») y enviaron («volcán» con Enter y «luna» con botón). La fase de revelación mostró las 2 cadenas completas con 3 elementos cada una, dibujos renderizados y puntos `DIBUJO +100` / `BASE +100` para cada jugador (200 pts).
  - Segunda partida: ambos enviaron dibujos en blanco y se mostró el aviso «El dibujo anterior quedó en blanco…»; respuestas «algo» / «otra cosa» → revelación con `DIBUJO · EN BLANCO` y 100 pts por respuesta base. El lobby mostró `#1 HOSTB EMPATE` / `#1 JUGADOR_01 EMPATE` (200 y 100 pts en cada partida).
- **Impostor (3 jugadores, sala privada `R77EPP`, 3 jugadores)**:
  - Partida 1: anfitrión impostor (`Lugares`, sin palabra) y tripulación con `PIRÁMIDE`; la pista `pirámide` fue rechazada inline («La pista no puede contener la palabra secreta») y `Egipto` se publicó (1/3); el impostor vio el campo vacío y el aviso inline «Escribe una pista válida antes de enviar.», luego envió `Faraón` (2/3); el turno de la tripulante restante se dejó agotar y se registró automáticamente `SIN PISTA` (3/3) pasando a votación.
  - Votación: cada jugador solo vio como candidatos a los otros dos (autovoto excluido); la tripulante votó primero a `JUGADOR_01_FAY` (1/3, «Has votado por…») y cambió su voto a `HOSTB` manteniendo 1/3 con el botón seleccionado actualizado; los otros dos votaron y la votación cerró al instante. Resultado en la vista: «¡LA TRIPULACIÓN GANA!», `PIRÁMIDE` / `Lugares`, impostor `HOSTB` «EXPULSADO POR VOTACIÓN», conteo `HOSTB 2 votos` / `JUGADOR_01 1 voto` / `JUGADOR_01_FAY 0 votos`, puntuación `JUGADOR_01 +600`, `JUGADOR_01_FAY +600`, `HOSTB +0`.
  - Partida 2 (revancha): nueva asignación (impostor `JUGADOR_01`, palabra `TENIS`); se repitió el flujo completo con pistas y votos, y el resultado oficial en el lobby fue `#1 HOSTB VICTORIA 600 PTS` / `#1 JUGADOR_01_FAY VICTORIA 600 PTS` / `#3 JUGADOR_01 DERROTA 0 PTS`.
  - Partida 3 (flujo automático concurrente en las 3 pestañas): impostor `HOSTB` (`FÚTBOL`, Deportes); los tres enviaron pista y voto; al llegar a `RESULTADO` cada pestaña pulsó «ESTOY LISTO» y se capturó el overlay `IMPOSTOR · RESULTADOS OFICIALES` con `¡VICTORIA!` para tripulación y `FIN DE PARTIDA` para el impostor, filas `#1 JUGADOR_01 VICTORIA Tripulación 600 pts`, `#1 JUGADOR_01_FAY VICTORIA Tripulación 600 pts`, `#3 HOSTB DERROTA Era el impostor 0 pts`.
- **Consola**: 0 errores en las tres pestañas tras las partidas.
- **Limitaciones de la verificación**: el overlay de `game:ended` de Dibuja y Adivina se sustituye casi de inmediato por el panel de resultados del lobby (se verificó el resultado oficial en el lobby, no el overlay); en Teléfono ilustrado el botón «ESTOY LISTO» de la revelación estaba presente pero no se llegó a pulsar antes de que expirara el temporizador de 10 s (la salida por listos está cubierta en `tests/gamesB.test.mjs`); no se probó reconexión ni recarga en mitad de partida, salida durante partida en navegador, pantalla táctil física ni viewport móvil real; el CSS responsive/reduced-motion/modo rendimiento se añadió pero no se verificó visualmente en móvil.

### Limitaciones conocidas (Grupo B)
- Los 8 minijuegos originales **siguen sin modo online real** (solo modo solitario y sesión de lobby); los Grupos C y D no están implementados todavía (catálogo de 14, no 25).
- **PostgreSQL real sigue sin probar** (solo PGlite en memoria); las salas y partidas viven en memoria del proceso.
- El modo online de Dibuja y Adivina / Teléfono ilustrado usa temporizadores reales de servidor (hasta 60 s por dibujo y 40 s por adivinanza en Teléfono; ~80 s por ronda en Dibuja y Adivina).
- No se probó en dispositivo móvil físico ni con lápiz/táctil real; el rendimiento del lienzo en móviles de gama baja no se midió.

### Archivos modificados/nuevos (Grupo B)
- Nuevos: `server/games/{drawguess,telephone,impostor}.js`, `js/online-games/{drawguess,telephone,impostor}.js`, `tests/gamesB.test.mjs`.
- Modificados: `server/games/index.js`, `server/games/util.js`, `server/util/validate.js`, `tests/helpers.test.mjs`, `js/data.js`, `js/online.js`, `css/views.css`, `js/core.js`, `package.json`, `docs/CHANGELOG.md`, `README.md`.

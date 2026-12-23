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

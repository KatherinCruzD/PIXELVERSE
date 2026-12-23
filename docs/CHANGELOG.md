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

### Pendiente / limitaciones conocidas
- `PV.loadGame` sigue siendo un stub resuelto; los juegos se cargan en dos archivos (`games.js`, `games2.js`). Se dividirán por juego en Fase 2.
- Modo rendimiento aún sin reglas CSS específicas (`perf-mode`) — se añaden en Fase 2.
- Las vistas de Salas son provisionales hasta conectar el backend (Fase 3).

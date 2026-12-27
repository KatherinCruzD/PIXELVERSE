# PIXELVERSE — Auditoría de Rendimiento y Plan de Optimización

> **Estado del documento:** Fase 1 (solo análisis, **sin cambios aplicados al código**).  
> **Nota metodológica obligatoria:** Este informe se basa en **auditoría estática completa** de los 11 archivos del proyecto (no se ejecutó Lighthouse ni Chrome DevTools Profiler en vivo). **No se inventan números de FPS, memoria ni tiempos de carga.** La sección 2 define el protocolo exacto para medir la línea base real antes de modificar código.

---

## 1. Resumen de hallazgos por área

| Área | Severidad | Evidencia directa en código | Impacto esperado |
|---|---|---|---|
| **Canvas 2D sin caché de sprites** | Crítica | `js/art.js:49-63`, llamado por frame en `nova`, `runner`, `survivor` | Altísima presión de CPU/GC en `Void Survivor` y `Nova Strike` |
| **Capas de fondo fijas + `mix-blend-mode` + `backdrop-filter` apilados** | Alta | `index.html:26-30`, `css/styles.css:46-66, 94, 211-217, 243` | Scroll jank y overdraw severo, sobre todo en móvil y DPR 2× |
| **RAF de partículas activo cuando está desactivado** | Alta | `js/core.js:287-300` | Consumo continuo de CPU/batería incluso con `particles = false` o pestaña oculta |
| **`ctx.shadowBlur` en bucles de render** | Alta | `js/games.js:172, 441, 447`; `js/games2.js:144, 328, 335` | Rasterización por software costosa en GPU integradas y móviles |
| **Carga síncrona de todos los juegos** | Alta (escala) | `index.html:52-59` | Hoy 42 KB de juegos innecesarios en Home; escalará mal a 20+ juegos |
| **Animaciones CSS no-composited y continuas** | Media | `css/styles.css:213, 217, 291-299, 370-372` | Repaints continuos en Home/Profile y en tarjetas |
| **Timers/intervalos no optimizados o huérfanos** | Media | `js/views.js:611`, `js/play.js:202`, `js/games.js:252,289`, `js/views.js:191` | Ciclos de CPU en vacío y pequeñas fugas en partidas largas |
| **Re-renders y parsing SVG innecesarios** | Media | `js/views.js:465,498`, `js/art.js:33-47`, `js/app.js:82-84` | Trabajo duplicado al renderizar ranking, covers y filtros |
| **Recursos externos bloqueantes / sin fallback** | Media | `index.html:11`, `js/games2.js:162` | FOIT/FOUT y fuentes erróneas en Canvas si falla red |
| **Memoria / arrays no acotados** | Baja-Media | `js/games.js:64,252,289` | Acumulación de IDs de `setTimeout` y partículas sin cap en `Nova Strike` |

---

## 2. Protocolo de medición de línea base (antes de optimizar)

Antes de iniciar la Fase 2, ejecutar en Chrome (perfil incógnito, extensiones desactivadas, escritorio y emulación móvil 4× CPU slowdown):

1. **Performance Panel (Home + Scroll):** grabar 5 s haciendo scroll arriba/abajo. Registrar:
   - FPS promedio y mínimo durante scroll.
   - Cantidad y duración de *Long Tasks* (`>50 ms`).
   - Tiempo en `Rendering` / `Painting` / `Compositing`.
2. **Performance Panel (Void Survivor, segundo 35–55 con ~40 enemigos):** grabar 10 s de juego activo. Registrar:
   - Frame time promedio y p95 (`ms/frame`).
   - Frecuencia y duración de eventos de *GC (Garbage Collection)*.
3. **Memory Panel:** tomar heap snapshot al entrar a Home → jugar 3 partidas (Nova, Hyper Click, Memory) → volver a Home → forzar GC → tomar segundo snapshot. Verificar que no queden timers ni nodos DOM huérfanos.
4. **Network + Lighthouse (Mobile y Desktop):** registrar LCP, INP, CLS, peso total transferido, bytes de JS no usado en Home (`Coverage` tab) y tiempo de bloqueo por fuentes externas.
5. **Prueba con ajustes desactivados:** verificar con DevTools Performance si al apagar *Partículas*, *Scanlines* y *Animaciones* el hilo principal realmente queda en reposo (`0` callbacks `requestAnimationFrame`).

---

## 3. Investigación detallada por categoría

### 3.1 Problemas de scroll y overdraw
En una pantalla normal en `Home`, el navegador debe componer simultáneamente:
1. `body` (`css/styles.css:23-28`): 2 `radial-gradient` + 1 `linear-gradient`.
2. `.bg-aura` (`css/styles.css:47-51`): `position: fixed`, 2 `radial-gradient` adicionales con `color-mix()`.
3. `#bg-particles` (`index.html:26`, `css/styles.css:46`): `<canvas>` `fixed` full-viewport con `dpr` hasta 2.
4. `.bg-grid` (`css/styles.css:52-59`): `position: fixed` + `mask-image: radial-gradient(...)`.
5. `.vignette` (`css/styles.css:64-66`): `position: fixed` con gradiente radial.
6. `.scanlines` (`css/styles.css:60-63`): `position: fixed` encima de todo (`z-index: 60`) con **`mix-blend-mode: overlay`**. En scroll, **obliga a mezclar píxel a píxel toda la página** contra el patrón repetitivo.
7. `.topbar` (`css/styles.css:94`) y `.bottomnav` (`css/views.css:386`): **`backdrop-filter: blur(16px)`** sobre todas las capas anteriores animadas.
8. `.fav-btn` (`css/styles.css:243`): **`backdrop-filter: blur(8px)` en cada tarjeta** (8+ instancias simultáneas durante el scroll).

**Solución propuesta (medible, conserva estética):**
- Sustituir `mix-blend-mode: overlay` de `.scanlines` por un `background` semi-transparente simple (ej. `rgba(0,0,0,0.08)`) con `opacity` o desactivable por defecto en móvil.
- Quitar `backdrop-filter` de `.fav-btn` (usar fondo sólido translúcido `rgba(5,6,14,0.85)`) y reducir blur de `.topbar` en pantallas pequeñas o en "Modo Rendimiento".
- Consolidar `.bg-aura` + gradientes de `body` en un único fondo estático o un `<canvas>`/capa promocionada.
- Evitar `color-mix()` recalculado en capas pesadas cuando existan valores precomputados.

### 3.2 Animaciones que bloquean o saturan el hilo principal / compositor
- **`.xp-fill::after` (`css/styles.css:370-372`):** `@keyframes stripes { to { background-position: 24px 0; } }`. Animar `background-position` **no está compositado en GPU** y fuerza repaint continuo en `Home` y `Profile`.
  - *Solución:* usar `transform: translateX(...)` sobre un pseudo-elemento un poco más ancho (`width: calc(100% + 24px)`).
- **`.cover-glow` (`css/styles.css:211-214`):** `filter: blur(6px)` combinado con `animation: coverPulse 4.5s infinite` (escala y opacidad simultáneas en **cada tarjeta de juego**).
  - *Solución:* eliminar `filter: blur(6px)` (el `radial-gradient` ya difumina suavemente a costo casi nulo) y pausar animación en tarjetas fuera de viewport o activar solo en `:hover`.
- **`.cover-sprite svg` (`css/styles.css:216-217`):** aplica **dos `drop-shadow(...)`** encadenados por cada tarjeta/miniatura.
  - *Solución:* dejar un solo `drop-shadow` suave o moverlo solo a hover/hero.
- **`.boot-mark` (`css/styles.css:74`):** animación `bootFloat` infinita aunque `.boot.hidden` sea invisible; la pantalla de boot además permanece en el DOM tras 1.050 ms.
  - *Solución:* remover `#boot` del DOM tras finalizar la transición (`transitionend`) y saltar el boot en visitas recurrentes (`sessionStorage`).
- **`.hero-rings` (`css/styles.css:296-299`):** dos anillos CSS con rotación infinita y bordes dashed sobre gradiente. Bajo costo aislado, pero debe respetar `no-anim` y `IntersectionObserver` (o desactivarse en móvil de gama baja).
- **`.gamecard:hover::before` (`css/styles.css:231-235`):** anima `box-shadow` (propiedad de paint). Preferir `opacity` sobre un borde/brillo pre-pintado.

### 3.3 Canvas demasiado costosos
1. **Caché de sprites ausente (`js/art.js:49-63`):**
   - Cada llamada a `drawSprite()` ejecuta `runs(row)` sobre 16 filas, creando **16 arrays temporales por sprite por frame**, además de `ctx.save()`, `ctx.restore()` y decenas de `fillRect()`.
   - *Cálculo estático para Void Survivor (46 enemigos + 1 jugador):*
     $$47 \text{ sprites} \times 16 \text{ filas} \times 60 \text{ FPS} = 45.120 \text{ llamadas a } \texttt{runs()}/\text{s}$$
   - *Solución:* cachear cada sprite en un `<canvas>` offscreen a escala base (o por `(key, scaleKey)` entero) una sola vez y renderizar con `ctx.drawImage()` con `imageSmoothingEnabled = false`. Reduce ~45.120 arrays/s y cientos de miles de `fillRect`/s a **47 llamadas `drawImage`/frame** (mejora esperada muy alta; verificar en DevTools).
2. **`ctx.shadowBlur` en Canvas 2D:**
   - Presente en `Nova Strike` (`js/games.js:172`), `Pixel Runner` (`js/games.js:441,447`), `Block Cascade` (`js/games2.js:144`), y `Void Survivor` (`js/games2.js:328,335`).
   - *Solución:* sustituir `shadowBlur` en el loop por halos pre-dibujados (sprite/gradiente en canvas offscreen) o doble trazo semitransparente (línea ancha translúcida + núcleo brillante), mucho más rápido que el blur gaussiano por frame.
3. **Resolución y `draw()` innecesario:**
   - En `Nova Strike`, `Runner` y `Survivor`, se hace `draw()` una vez más tras terminar la partida (`api.end()`).
   - En `Block Cascade`, todo el tablero, rejilla y textos laterales se redibujan 60 veces/s incluso cuando ninguna pieza se movió ni está limpiando líneas. Solo necesita redibujar si hubo cambio de estado (*dirty flag*), salvo durante la animación `clearing`.
   - En todos los juegos Canvas, cuando `api.paused === true`, el loop sigue llamando `draw()` 60 veces/s sobre la misma escena tapada por el blur de pausa. Detener el render mientras `paused === true`.
4. **Canvas de fondo (`#bg-particles`, `js/core.js:270-310`):**
   - A 1920×1080 con DPR 2, el backing store es **3840×2160 (~8,3 millones de píxeles)** limpiados con `clearRect` 60 veces/s solo para 70 píxeles de 1–2 px.
   - *Solución:* usar `dpr = 1` para el canvas de partículas (los píxeles de 1–2 px no necesitan 4× píxeles), reducir a 35–45 partículas en móvil, y detener completamente el `requestAnimationFrame` cuando `particles === false`, `document.hidden === true` o esté activa una partida en `.play-view` fullscreen.

### 3.4 Timers innecesarios y desincronizados
| Ubicación | Timer actual | Problema | Solución |
|---|---|---|---|
| `js/core.js:287-300` | `requestAnimationFrame` continuo | Sigue corriendo si `particles = false` o pestaña oculta | Cancelar RAF y reanudar solo al activar |
| `js/core.js:121`, `js/views.js:611` | `setInterval` 300 ms (música) | Puede correr con `sfx = false` si se activa música desde ajustes | Respetar `music && sfx` en `applySettings()` |
| `js/games.js:260` | `setInterval` 250 ms (`Memory`) | `elapsed += 0.25` fijo se desfasa en throttling | Usar `performance.now()` delta real |
| `js/games.js:331` | `setInterval` 80 ms (`Hyper Click`) | `elapsed += 0.08` fijo se desfasa en lag | Usar `performance.now()` / RAF o delta real |
| `js/games2.js:409` | `setInterval` 250 ms (`Circuit`) | `elapsed += 0.25` fijo se desfasa | Usar `performance.now()` delta real |
| `js/games2.js:493` | `setInterval` 100 ms (`Commander`) | Polling constante solo para esperar 0,55 s del turno IA | Reemplazar por `setTimeout` cancelable pausable solo cuando `turn === 'ai'` |
| `js/core.js:104,109,110` | `setTimeout` para notas Web Audio | Jitter temporal, no cancelable al mutear | Usar `o.start(ctx.currentTime + offset)` |
| `js/play.js:202` | 46× `setTimeout(..., 2800)` (confeti) | No se cancelan en restart/cleanup | Usar `animationend` con `{ once: true }` o limpiar en `_cleanup()` |
| `js/views.js:191` | `setTimeout` 140 ms (búsqueda) | No se cancela al limpiar filtros o navegar fuera | Registrar cancelación en `_cleanup()` |
| `js/core.js:167` | `setTimeout` 60 ms (foco modal) | No se cancela si modal se cierra rápido | Guardar ID y `clearTimeout` en `close()` |

### 3.5 Event listeners que no se limpian o se acumulan
- `js/core.js:275`: listener `window.resize` en `initParticles()` nunca se remueve (aceptable si es singleton, pero añadir `throttle`/`debounce` de 150 ms).
- `js/core.js:160`: cada modal añade `keydown` a `document`; si el usuario pulsa `/` varias veces, se apilan listeners `keydown`. Garantizar modal único.
- `js/play.js:119-135`: `bindTouch()` añade 4 listeners por botón sin `AbortController`; usar delegación única en `controlsEl` con `{ signal: uiAC.signal }`.
- `js/games.js:252, 289`: IDs en `timers` nunca se borran al dispararse (fuga de referencias en el array durante partidas largas).
- `js/views.js:193, 207, 415, 510`: listeners en elementos internos de vista se liberan con `innerHTML`, pero las referencias a timers pendientes (`browse` L191) no.

### 3.6 Re-renderizados innecesarios y coste DOM
- **`ranking` (`js/views.js:465, 498`):** `buildLeaderboard()` recalcula y ordena 41 usuarios × 8 juegos (**328 llamadas a `mulberry32` + `hashStr`**) **dos veces** al abrir la vista, y en cada fila hace `list.indexOf(e)`. Memoizar por sesión/cambio de scores y usar `i + 1`.
- **`PV.sprite()` / `PV.icon()` (`js/art.js:20-47`):** cada vez que se renderiza una tarjeta, ranking o buscador, vuelve a parsear los mapas string con `runs()` y reconstruir el HTML SVG completo.
  - *Solución:* cachear el string SVG en un `Map` (`svgCache.get(cacheKey)`). Para iconos repetidos en pantalla (ej. `heart`, `star`, `users`), considerar un `<svg>` sprite oculto con `<defs><symbol>` y `<use href="#ico-star"/>` para reducir nodos `<rect>` en el DOM.
- **`app.js:82-84`:** al filtrar por categoría dentro de `#/browse`, ejecuta `route()` completo (destruyendo y reconstruyendo toolbar, search input, foco y scroll) en lugar de solo refrescar `#browse-results` y las chips activas.
- **`app.js:45-47`:** `void app.offsetWidth;` fuerza *synchronous reflow* en cada cambio de ruta solo para reiniciar la animación `.view-enter`.

### 3.7 Carga simultánea de todos los juegos
- **Hoy:** `js/games.js` (19.884 B) + `js/games2.js` (22.348 B) = **42.232 B** (19,5 % del proyecto) cargados síncronamente aunque el usuario solo visite `#/home` o `#/profile`.
- **Proyección a 20 juegos:** asumiendo ~5 KB–15 KB por juego (y más en Trivia/Basta/Impostor si incluyen diccionarios en el cliente), la carga inicial superaría **200–400 KB solo de lógica de juegos** sin contar assets ni Socket.IO.
- **Solución sin framework ni bundler pesado:**
  1. Separar metadatos ligeros en `js/catalog.js` (solo id, título, categorías, color, sprite, tags).
  2. Crear `js/games/<id>.js` por cada juego (1 archivo ES Module o script bajo demanda).
  3. Implementar `PV.loadGame(id)` con `Map` de promesas cacheadas (evita doble descarga si el usuario hace doble clic).
  4. **Precarga predictiva opcional:** iniciar `import()` al `pointerover` sobre el botón `JUGAR AHORA` o tarjeta de detalle.
  5. Para diccionarios/preguntas (Basta, Trivia, Impostor), cargarlos únicamente desde servidor o en JSON bajo demanda comprimido (Brotli/Gzip), nunca incrustados en el arranque.

### 3.8 Uso de memoria
- **Arrays `timers` en `Memory` y `Hyper Click`:** convertir a `Set` y hacer `timers.delete(id)` dentro del callback.
- **Partículas `parts` en `Nova Strike` (`js/games.js:61-66`):** añadir tope (p. ej., `if (parts.length > 120) parts.splice(0, parts.length - 120)` o pool circular reutilizable).
- **Canvas de dibujo (futuros juegos *Dibuja y adivina* y *Teléfono ilustrado*):** almacenar trazos como arrays compactos de deltas (`[x0,y0, x1,y1, ...]`) en vez de snapshots PNG base64 por trazo; en *Teléfono ilustrado*, comprimir la imagen enviada con `canvas.toBlob('image/webp', 0.65)` (con fallback `image/png`) y limitar resolución (ej. `640×400`).
- **DOM `#boot`:** removerlo del DOM tras ocultarse.

### 3.9 Recursos no optimizados
- **Google Fonts (`index.html:11`):** descarga 3 familias (`Press Start 2P`, `VT323`, `Rajdhani` con 4 pesos) desde CDN externo. Riesgo de retraso en FCP/LCP, FOIT y fallos offline.
  - *Solución:* alojar archivos `.woff2` locales (subconjunto `latin` / `latin-ext` con `font-display: swap`), o al menos asegurar fallbacks métricos y cacheo en Service Worker (Fase 7).
- **Sin compresión ni cache headers configurados** (aún no hay servidor/hosting): en producción, activar Brotli/Gzip y `Cache-Control: public, max-age=31536000, immutable` para JS/CSS con hash.
- **Sin minificación:** actualmente `css/styles.css` + `css/views.css` = 75 KB sin minificar y los 8 JS = 138 KB sin minificar. Un paso de build opcional (Vite/esbuild) reduciría sustancialmente bytes y solicitudes HTTP.

---

## 4. Plan de optimización y objetivos medibles

| Fase | Acción concreta | Métrica / Criterio verificable (post-cambio) | Dependencias nuevas |
|---|---|---|---|
| **Opt-1** | Cachear sprites en canvas offscreen en `js/art.js` | `runs()` se llama **1 vez por sprite** (0 veces por frame en loop) | Ninguna |
| **Opt-2** | Cachear strings SVG en `PV_ART` (`svgCache`) | `runs()` = 0 en re-renders de listas/tarjetas ya visitadas | Ninguna |
| **Opt-3** | Pausar RAF de `#bg-particles` con `particles=off`, `document.hidden` y `play-view` fullscreen; usar `dpr = 1` | **0 callbacks RAF** cuando está apagado o en pestaña oculta | Ninguna |
| **Opt-4** | Reemplazar `mix-blend-mode: overlay` en `.scanlines`, quitar `backdrop-filter` de `.fav-btn`, quitar `filter: blur(6px)` de `.cover-glow` | Reducción verificada de tiempo de `Paint`/`Composite` al hacer scroll (comparado con baseline) | Ninguna |
| **Opt-5** | Animar `.xp-fill::after` con `transform: translateX` en vez de `background-position` | **0 repaints** continuos en Home/Profile en DevTools Rendering (Paint flashing) | Ninguna |
| **Opt-6** | Detener `draw()` mientras `api.paused === true` y añadir *dirty flag* en `Block Cascade` | CPU en pausa ~0% en los 4 juegos Canvas | Ninguna |
| **Opt-7** | Sustituir `ctx.shadowBlur` en bucles por halos sin blur / offscreen | Frame time p95 más estable en `Nova`, `Runner`, `Survivor`, `Blocks` (medir vs baseline) | Ninguna |
| **Opt-8** | Corregir `timers` (`Set`), `confetti`, `browse` debounce y `audio.startMusic` | Heap estable y 0 timers activos tras salir de cada vista/juego | Ninguna |
| **Opt-9** | Separar `js/games/<id>.js` con lazy loader `PV.loadGame(id)` | JS de juegos descargado al entrar a `#/home` = **0 KB** | Ninguna |
| **Opt-10** | Eliminar doble `buildLeaderboard()` y `list.indexOf()` en ranking | Exactamente 1 cálculo al entrar a `#/ranking` (complejidad O(n log n)) | Ninguna |
| **Opt-11** | Añadir opción **"Modo Rendimiento"** en Configuración (baja partículas, sin blur, sin scanlines, sin sombras pesadas) | Disponible en móviles de gama baja y respeta `prefers-reduced-motion` | Ninguna |

> **Meta cualitativa y cuantitativa tras aplicar Opt-1..Opt-11:** scroll fluido a 60 FPS en escritorio y estable en móvil gama media, frame time `<16,6 ms` en los 4 juegos Canvas en escritorio (sin picos de GC), arranque ligero sin código de juegos no usados y cero dependencias de terceros en runtime. Todos los números finales deberán confirmarse midiendo en dispositivo real tras cada fase.
## Fase 3 — Etapa 1 (rediseño de tarjetas)

- Se añadió a las tarjetas compartidas información visible de modos SOLO/ONLINE, aforo y disponibilidad; el estado se deriva de los campos existentes `solo`, `online`, `minPlayers` y `maxPlayers`.
- La acción principal se mantiene dentro de las rutas existentes (`#/play/<id>`).
- El estado visual usa rellenos y bordes translúcidos en lugar de nuevos filtros de blur.
- Los estados interactivos continúan priorizando `transform`, `opacity` y resaltes ya pintados por CSS; no se añadieron listeners de scroll ni dependencias.
- La cuadrícula conserva configuraciones de 1–3 columnas según ancho y reduce el contenido auxiliar en móvil.
- `prefers-reduced-motion` ya desactiva animaciones globalmente; el modo de rendimiento mantiene los efectos desactivados.


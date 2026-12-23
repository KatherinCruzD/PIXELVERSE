# PIXELVERSE — Auditoría Técnica y Arquitectura de Evolución

> **Estado del documento:** Fase 1 (Auditoría, Arquitectura y Plan Maestro).  
> **Código fuente modificado:** Ninguno (solo lectura y análisis estático).  
> **Metodología:** Lectura completa de los **11 archivos** del proyecto (**3.850 líneas**, **216.269 bytes / ~211,2 KB**). No se ejecutaron pruebas en navegador ni benchmarks de runtime; los hallazgos marcados como *potenciales* requieren verificación empírica según el protocolo de `PIXELVERSE_PERFORMANCE_AUDIT.md`.

---

## 1. Resumen ejecutivo

Pixelverse es actualmente una **SPA estática cliente-puro** (HTML5, CSS3, JavaScript ES6 sin bundler, sin framework y sin backend) con enrutado por hash (`#/...`), persistencia en `localStorage`, audio sintetizado con Web Audio API, sprites pixel art definidos como matrices de texto y **8 minijuegos** jugables en local (4 basados en Canvas 2D y 4 basados en DOM/CSS).

**Fortalezas reales que deben conservarse:**
- Base visual coherente, moderna y ligera (~211 KB totales sin frameworks pesados).
- Separación funcional básica legible (`data.js`, `art.js`, `games.js`, `games2.js`, `core.js`, `views.js`, `play.js`, `app.js`).
- Uso de `AbortController` en `play.js` y en los 4 juegos de Canvas para limpiar listeners.
- Sanitización mediante `PV.esc()` en puntos puntuales (toasts, nombre de usuario, búsqueda).
- Soporte de temas por variables CSS (`neon`, `synthwave`, `matrix`, `amber`) y preferencias `no-anim`, `no-scanlines`, `no-particles`.

**Limitaciones estructurales para la visión multijugador:**
- **Cero backend / cero red:** los rankings son bots deterministas locales, las estadísticas de `plays`/`rating` son valores estáticos en `js/data.js`, y la progresión vive exclusivamente en `localStorage`.
- **Progreso inicial falso (`seed()`):** un usuario nuevo arranca con nivel/XP elevados, 14 partidas, 6 logros desbloqueados y récords altos en todos los juegos.
- **Carga acoplada y global:** todo se expone en `window.PV`, `window.PV_DATA`, `window.PV_ART`, `window.PV_GAMES`, `window.PV_GAMEKIT`, y todos los juegos se cargan síncronamente al arrancar.
- **Bugs reales de lógica, UX, controles y rendimiento** (detallados en la sección 3) que deben corregirse antes de escalar a 20+ juegos y multijugador.

---

## 2. Inventario actual del proyecto

| Archivo | Bytes | Líneas | Rol actual | Dependencias / Globals |
|---|---:|---:|---|---|
| `index.html` | 3.070 | 61 | Shell HTML, boot screen, capas de fondo, topbar, `<main id="app">`, bottomnav, scripts | Carga Google Fonts externas y los 8 JS en orden síncrono |
| `css/styles.css` | 34.799 | 477 | Tokens de tema, reset, fondo FX, boot, topbar, botones, chips, covers, cards, hero, quick, categorías, populares, XP, empty, toasts, modal, search, responsive base | Variables CSS `:root` y `[data-theme]` |
| `css/views.css` | 40.374 | 485 | Vistas (`browse`, `detail`, `categories`, `profile`, `achievements`, `ranking`, `settings`, `play`), tableros DOM (`mem`, `click`, `circuit`, `cmd`), `bottomnav`, controles táctiles, fullscreen, confetti | Depende de tokens de `css/styles.css` |
| `js/data.js` | 18.480 | 253 | Iconos 8×8, sprites 16×16, 9 categorías, 8 juegos, 12 logros, 40 nombres de bots (`NAMES`), 10 títulos de nivel | Define `window.PV_DATA` |
| `js/art.js` | 2.066 | 66 | Helper RLE (`runs`), `icon()`, `spriteSVG()`, `drawSprite()` en Canvas 2D | Lee `PV_DATA`; define `window.PV_ART` |
| `js/games.js` | 19.884 | 472 | `PV_GAMEKIT` (`rand`, `clamp`, `setupCanvas`, `pointer`) + 4 juegos: `nova`, `memory`, `hyperclick`, `runner` | Lee `PV_DATA`, `PV_ART`; define `PV_GAMES`, `PV_GAMEKIT` |
| `js/games2.js` | 22.348 | 503 | 4 juegos: `blocks`, `survivor`, `circuit`, `commander` | Lee `PV_DATA`, `PV_ART`, `PV_GAMEKIT`; amplía `PV_GAMES` |
| `js/core.js` | 22.903 | 492 | Namespace `PV`, helpers, `localStorage` + `seed()`, Web Audio (`PV.audio`), `toast`, `modal`, `confirm`, logros, XP, partículas de fondo, builders UI, chrome, buscador | Lee `PV_DATA`, `PV_ART`; define `window.PV` |
| `js/views.js` | 36.063 | 646 | Renderers de vistas: `home`, `browse`, `categories`, `game`, `profile`, `achievements`, `ranking`, `favorites`, `settings` | Lee `PV`, `PV_DATA`; define `PV.views` |
| `js/play.js` | 12.838 | 286 | Vista de juego, HUD, controles táctiles sintéticos, countdown `3-2-1-GO!`, pausa, confeti, pantalla de resultados, `PV._cleanup` | Lee `PV`, `PV_DATA`, `PV_GAMES` |
| `js/app.js` | 3.444 | 109 | Router hash, delegación global (`fav`, `data-cat`), audio de hover con `WeakSet`, bootstrap | Lee `PV` |
| **TOTAL** | **216.269** | **3.850** | **11 archivos (sin `package.json`, sin bundler, sin tests, sin backend)** | — |

---

## 3. Auditoría completa de problemas (clasificados por gravedad)

> Leyenda: **Estado** = `Abierto (auditado estáticamente)`. Ningún problema ha sido modificado todavía.

### 3.1 Gravedad CRÍTICA (afectan jugabilidad justa, navegación o escalabilidad base)

| ID | Archivo y líneas | Problema detectado | Impacto | Solución recomendada |
|---|---|---|---|---|
| **C-01** | `js/games2.js:64-100`, `189-196` | **Block Cascade permite mover, rotar y hacer `hardDrop` durante la animación de limpieza de líneas.** `lock()` no anula `piece` mientras `clearing.length > 0`; `move`, `hardDrop` y `doRotate` no comprueban `clearing.length`. | Puntos infinitos de `hardDrop`, llamadas repetidas a `lock()`, duplicación de `score`/`lines`/`level` y sobrescritura de `clearTimer`. | Comprobar `if (clearing.length) return;` en `move`, `hardDrop` y `doRotate` (o poner `piece = null` al iniciar el clear). |
| **C-02** | `js/play.js:266-270` | **Atajo global `R` secuestra `Ctrl+R` / `Cmd+R`.** El listener no verifica modificadores (`e.ctrlKey \|\| e.metaKey \|\| e.altKey`). | Impide recargar la página con teclado durante una partida y reinicia la partida por accidente. | Ignorar si `e.ctrlKey \|\| e.metaKey \|\| e.altKey`; considerar exigir `Shift+R` o solo cuando no haya modificadores y opcionalmente tras confirmación. |
| **C-03** | `js/core.js:24-56` | **Datos falsos pre-cargados (`seed()`) como estado inicial.** Un usuario nuevo recibe `xp: 1860`, `gamesPlayed: 14`, `comboBest: 12`, 6 logros, 4 favoritos y récords altos en los 8 juegos. | Rompe la progresión real, impide vivir los primeros logros/récords y contamina cualquier migración a cuenta online. | Iniciar cuentas nuevas con estado vacío (`xp: 0`, `gamesPlayed: 0`, etc.). Si se quiere vista previa llena, ofrecer un botón explícito de "Cargar demo" aislado de rankings reales. |
| **C-04** | `js/art.js:49-63` | **`drawSprite()` re-parsea strings de píxeles sin caché en cada frame.** Ejecuta `runs(row)` (16 arrays nuevos por sprite), `save()`/`restore()` y múltiples `fillRect()` por frame. | En `Void Survivor` con 46 enemigos a 60 FPS supera 44.000 llamadas a `runs()`/s y genera fuerte presión de GC. | Pre-renderizar cada sprite a un canvas offscreen (o `OffscreenCanvas` con fallback `<canvas>`) una sola vez y dibujar con `ctx.drawImage()`. |

### 3.2 Gravedad ALTA (bugs visibles de UX, jugabilidad, móvil o fugas)

| ID | Archivo y líneas | Problema detectado | Impacto | Solución recomendada |
|---|---|---|---|---|
| **A-01** | `js/games.js:90-108` | **Nova Strike: conflicto ratón/táctil vs teclado.** En cuanto `pointermove` fija `targetX`, cada frame arrastra la nave hacia `targetX`, peleando contra `ArrowLeft`/`ArrowRight`/`A`/`D`. | El teclado queda inutilizable o inestable tras rozar el canvas con el ratón. | Limpiar `targetX = null` cuando se pulse movimiento por teclado (igual que ya hace `Void Survivor` en `js/games2.js:269`) o activar seguimiento solo mientras `pointerdown` / movimiento reciente. |
| **A-02** | `js/games2.js:455-461`, `423-490` | **Grid Commander: empates marcados como derrota y marcador IA oculto.** Hay 25 celdas + 3 nodos dobles = **28 puntos** (par), por lo que 14–14 es posible, pero `win = playerPts > aiPts`. Nunca se muestra `aiPts` en pantalla. | Resultados injustos en empate y falta de feedback estratégico durante toda la partida. | Incorporar estado `'draw'` en `api.end(score, { outcome: 'win' \| 'loss' \| 'draw' })` y mostrar el marcador `TÚ vs IA` en HUD o sobre el tablero. |
| **A-03** | `css/styles.css:275`, `css/views.css:423`, `478` | **Deformación del canvas en móvil y fullscreen.** `.arena canvas` tiene `width:100%; height:100%` sin `object-fit: contain`. En móvil el contenedor cambia a `4/3` y en fullscreen a `100vw × 100vh` mientras el canvas es `800×500` (`16:10`). | Sprites y hitboxes visuales se estiran/achatan en pantallas no `16:10`. | Usar `object-fit: contain` (o centrar el canvas manteniendo `aspect-ratio: 16/10` con letterboxing negro en `.arena-shell:fullscreen` y móvil). |
| **A-04** | `css/views.css:421`, `422`, `437` | **Información y control ocultos en móvil (`<=700px`).** Se oculta `.hud-block.status` (`NIVEL`, `MOV`, `TU TURNO`, `IA PENSANDO`, multiplicador) y `.play-head-actions .icon-btn:nth-child(3)` (botón de sonido). | El jugador móvil no ve de quién es el turno ni el nivel, y no puede silenciar el audio desde la partida. | Reorganizar el HUD móvil en rejilla compacta manteniendo `status` cuando sea relevante y conservar acceso al botón de sonido (selector por `data-action="sound"`, no `:nth-child`). |
| **A-05** | `js/core.js:270-310` | **Partículas de fondo: RAF infinito cuando están apagadas, sin `visibilitychange` y sin refresco de tema.** `initParticles()` mantiene `requestAnimationFrame` corriendo 60Hz con `particles = false`; `cols` se lee una sola vez al arrancar; sin cleanup de `resize`. | Consumo innecesario de CPU/batería en segundo plano o con partículas desactivadas; colores desactualizados al cambiar de tema. | Cancelar `praf` cuando `particles === false` o `document.hidden === true` o esté en juego fullscreen; actualizar paleta en `applySettings()`. |
| **A-06** | `js/core.js:114-129`, `js/views.js:611` | **Timer de música fantasma si `sfx === false`.** `views.js:611` llama `PV.audio.startMusic()` sin comprobar `state.settings.sfx`, saltándose la guarda de `core.js:433`. | `setInterval` cada 300ms ejecutándose sin producir audio. | Eliminar la llamada redundante en `views.js:611` y centralizar en `PV.applySettings()`; además programar notas con `AudioContext.currentTime` en lugar de `setTimeout`. |
| **A-07** | `js/core.js:147-169`, `438-464` | **Modales apilables sin límite ni focus trap.** Pulsar `/` o `Ctrl+K` repetidas veces abre múltiples modales y listeners `keydown` en `document`; el `setTimeout` de foco (L167) no se cancela. | Bloqueo de UI, fuga temporal de listeners y mala accesibilidad con teclado. | Gestionar instancia única de modal activo (o stack controlado) y reutilizar/cerrar el buscador si ya está abierto. |
| **A-08** | `js/play.js:191-204`, `272-282` | **Confeti sin limpieza ni respeto a `settings.animations`.** Los 46 `setTimeout` de `confetti()` no se cancelan en `startRound()` ni `PV._cleanup()`. | Nodos/timers huérfanos tras reinicios o salidas rápidas; animaciones no desactivables. | Almacenar los IDs de timeout o usar `animationend` + limpiar con `AbortController`; omitir confeti si `!state.settings.animations`. |
| **A-09** | `js/core.js:149-155`, `js/views.js:288` | **Inyección HTML sin escape consistente (riesgo futuro de XSS).** `PV.modal()` acepta `title`/`body`/`label` como HTML crudo y `views.js:288` no escapa `g.controls` (a diferencia de `play.js:33`). Hoy los datos son locales estáticos. | Riesgo **crítico en cuanto lleguen datos de usuarios/backend** (nombres de salas, apodos, respuestas de Basta/Trivia, chat). | Adoptar regla estricta: escapar todo dato dinámico con `PV.esc()` o construir nodos con `textContent`. |
| **A-10** | `index.html:52-59` | **Carga síncrona de todos los juegos al inicio.** `games.js` + `games2.js` (~42 KB) se descargan y parsean siempre, aunque el usuario solo navegue el catálogo. | Escalabilidad deficiente al pasar de 8 a 20+ juegos (incluyendo nuevos módulos con diccionarios/canvas complejos). | Migrar a registro + carga diferida por juego (`PV.loadGame(id)` vía ES Modules `import()` o loader de `<script>` con caché). |

### 3.3 Gravedad MEDIA (bugs de lógica menor, desync de tiempo, duplicación y UX)

| ID | Archivo y líneas | Problema detectado | Impacto | Solución recomendada |
|---|---|---|---|---|
| **M-01** | `js/games.js:260-265`, `331-345`; `js/games2.js:409-414`, `493-499` | **Relojes de juego basados en incremento fijo (`elapsed += 0.08` / `0.25`) dentro de `setInterval`.** | Desfase temporal si el hilo se bloquea o se cambia de pestaña (throttling a 1s). | Calcular tiempo con delta real usando `performance.now()` (y pausar delta cuando `api.paused` o `document.hidden`). |
| **M-02** | `js/games.js:252-255` | **Memory Grid: el `setTimeout` de 700ms al fallar pareja sigue corriendo en pausa.** | Al pulsar `P` durante un fallo, las cartas se voltean mientras el juego dice estar pausado. | Usar temporizador pausable gestionado por delta o guardar tiempo restante al pausar. |
| **M-03** | `js/games.js:289`, `252` | **Arrays `timers` en Hyper Click y Memory Grid nunca se purgan.** | Crecen con cada clic/fallo durante toda la partida hasta `destroy()`. | Eliminar el ID del `Set` al ejecutarse el callback del timeout. |
| **M-04** | `js/games2.js:102-109` | **Block Cascade no ignora `e.repeat` en rotación/hardDrop.** | Mantener pulsada `Space` encadena múltiples `hardDrop` instantáneos y provoca derrota accidental. | Añadir `if (e.repeat) return;` para `ArrowUp` y `Space`. |
| **M-05** | `js/games2.js:66`, `75` | **Block Cascade reproduce `clear` y `coin` simultáneamente al limpiar línea.** | Audio solapado innecesario. | Unificar en un solo SFX (`clear` o acorde según líneas: 1–4). |
| **M-06** | `js/games2.js:311` | **Void Survivor elimina enemigos al tocar jugador incluso con `player.inv > 0`.** | Permite embestir enemigos durante invulnerabilidad sin perder vida ni recibir feedback/puntos. | Comprobar `if (player.inv > 0) continue;` o aplicar knockback/efecto visual de escudo. |
| **M-07** | `js/games.js:193-194`, `465-466`; `js/games2.js:359-360` | **`frame()` llama `draw()` una vez después de `api.end()`/`destroy()`.** | Redibujado inútil sobre canvas ya removido del DOM. | Comprobar `if (ended) return;` entre `update(dt)` y `draw()`. |
| **M-08** | `js/views.js:189-215` | **Debounce de búsqueda en `browse` sin cancelación.** El `setTimeout` de 140ms no se limpia al salir de la ruta ni al pulsar `LIMPIAR FILTROS`. | Puede sobrescribir `browse.q` con texto antiguo tras limpiar filtros o lanzar trabajo fuera de vista. | Guardar `t` en closure y cancelarlo en `clear-filters` y en `PV._cleanup()`. |
| **M-09** | `js/views.js:465`, `498`, `510-516` | **Ranking llama `buildLeaderboard()` 2 veces al cargar y no actualiza `#rank` del subtítulo al cambiar de pestaña.** Además `list.indexOf(e)` dentro de `.map()` es O(n²). | Trabajo duplicado y posición incorrecta mostrada en el encabezado al cambiar de juego. | Calcular el leaderboard una sola vez, actualizar el badge `#rank` con el cambio de pestaña y usar el índice `i + 1` del `map`. |
| **M-10** | `js/views.js:440-462` | **Ranking actual es 100% simulado en cliente** con `D.NAMES` + PRNG `mulberry32`. | No representa jugadores reales; se debe dejar explícito en UI como "Simulado / Local" hasta conectar PostgreSQL. | Etiquetar como ranking local/práctica y reemplazar por endpoint real en Fase 4. |
| **M-11** | `js/core.js:450` | **Posible `TypeError` en buscador.** `(PV.catById(c) \|\| {}).name.toLowerCase()` falla si una categoría no existe. | Excepción en runtime al añadir/renombrar categorías sin migrar juegos. | Usar `((PV.catById(c) && PV.catById(c).name) \|\| '').toLowerCase()`. |
| **M-12** | `js/core.js:244-246`, `js/games.js:317` | **Logro `combo10` se desbloquea en mitad de partida**, por lo que no aparece en `unlocked` de la pantalla de resultados (`recordPlay`). | Inconsistencia visual: el usuario sí recibe toast en juego, pero no lo ve resumido al final. | Guardar logros desbloqueados durante la ronda en un buffer temporal de `play.js` para mostrarlos también en resultados. |
| **M-13** | `js/games.js:278`, `281`, `314` | **Hyper Click: `setCombo(1)` inicial vs `combo = 0`, y variable `comboBest` nunca leída.** | Inconsistencia visual inicial (`x1` antes del primer acierto, luego `x0` al fallar). | Inicializar en `x0` (o explicar `x1`) y eliminar `comboBest` muerto. |
| **M-14** | `js/views.js:629-634` | **Guardar nombre no valida mínimo/caracteres ni actualiza vistas derivadas.** Además `state.favorites.length` cuenta IDs que podrían quedar huérfanos. | Posibles nombres de 1 carácter o solo símbolos; contador de favoritos inflado si se retira un juego. | Validar 3–16 chars `[A-Z0-9_-]` y filtrar `favorites` contra `D.GAMES` al cargar estado. |
| **M-15** | `js/play.js:16`, `244-247` | **Botón de sonido en partida no refleja estado visual (`aria-pressed` / icono mute).** | El usuario no sabe si el sonido está activo o silenciado sin probar. | Cambiar clase/icono y `aria-pressed` en `applySettings()` y al clicar. |
| **M-16** | `js/games2.js:162`, `index.html:11` | **Canvas de Block Cascade dibuja con Google Font `"Press Start 2P"` antes de garantizar carga.** | Texto desalineado o fuente fallback en conexiones lentas/offline. | Esperar `document.fonts.ready` o usar métricas seguras/DOM overlay para texto de UI. |
| **M-17** | `js/games.js:122`, `130` | **Hitboxes inconsistentes en Nova Strike** (nave-enemigo circular vs bala-enemigo rectangular) y **partículas `parts` sin límite máximo**. | Discrepancias sutiles de colisión y picos de partículas en destrucciones encadenadas. | Unificar helper de colisión en `PV_GAMEKIT` y capar `parts` (ej. máx. 120). |

### 3.4 Gravedad BAJA (código muerto, duplicaciones, accesibilidad, higiene)

| ID | Archivo y líneas | Hallazgo | Recomendación |
|---|---|---|---|
| **B-01** | `js/app.js:4,6,50`; `js/games.js:4`; `js/games2.js:4` | Variables sin usar: `D` en `app.js`, `games.js`, `games2.js`; `currentRoute` en `app.js`. | Eliminar al refactorizar. |
| **B-02** | `js/core.js:385-391` | `themeSwatches` duplica las paletas ya definidas en CSS (`:root` / `[data-theme]`). | Derivar desde un único mapa de temas o variables CSS. |
| **B-03** | `js/play.js:192` | `confetti()` usa colores neón fijos ignorando el tema activo. | Leer `--a1`, `--a2`, `--a3` con `getComputedStyle`. |
| **B-04** | `js/views.js:153`, `594-595` | Textos hardcodeados: `"Ocho minijuegos"`, `"8 minijuegos · 12 logros"`, `"v2.6.0"`. | Derivar de `D.GAMES.length`, `D.ACHIEVEMENTS.length` y constante `PV.VERSION`. |
| **B-05** | `css/styles.css:313` vs `js/play.js:33` | Estilo `.ctrl-key kbd` sin usar porque `play.js` renderiza texto plano. | Estructurar `controls` como `{ key, action }` para renderizar `<kbd>` correctamente. |
| **B-06** | `js/games.js:218`, `241`, `246` | Memory Grid no actualiza `aria-pressed` / `aria-label` / `disabled` al voltear/emparejar. | Mejorar accesibilidad para teclado y lectores de pantalla. |
| **B-07** | `js/games2.js:27-55` | Block Cascade usa azar puro (puede dar rachas sin pieza `I`) y no incluye botón táctil `↓` (soft drop) ni `hold`. | Implementar generador *7-bag* y botón táctil `↓` en Fase 1/2. |
| **B-08** | `js/core.js:61-66`, `js/data.js:248-250` | `LEVEL_TITLES` se queda fijo en nivel 10 (`DIOS PIXEL`); XP no tiene curva progresiva. | Definir fórmula de curva opcional (`500 * n` o `xpToNext`) antes de lanzar rankings reales. |
| **B-09** | `css/styles.css` y `css/views.css` | `.bottomnav` y estilos globales repartidos en `views.css` sin convención clara; no hay CSS de estados de red/salas. | Reorganizar en `tokens.css`, `layout.css`, `components.css`, `views.css`, `play.css` en Fase 3. |
| **B-10** | `index.html:1-15` | Sin `<noscript>`, sin meta Open Graph (`og:title`, `og:description`) para compartir enlaces de sala. | Añadir metadatos OG y `<noscript>` informativo. |
| **B-11** | Raíz del proyecto | Sin `.gitignore`, sin `README.md`, sin linter ni pruebas unitarias. | Inicializar Git + estructura mínima en Fase 0. |
| **B-12** | `js/play.js:118-136` | Controles táctiles despachan `KeyboardEvent` sintéticos en `window`, un acoplamiento frágil. | Pasar un objeto `input` / interfaz `onControl(action, pressed)` opcional al juego en la refactorización `GameModule v2`. |

---

## 4. Arquitectura objetivo (evolución incremental sin reescribir desde cero)

### 4.1 Principios de diseño
1. **Conservar el cliente Vanilla JS/HTML/CSS** para el hub y los 8 juegos actuales (cero migración traumática a React/Vue/Next).
2. **Estándar modular progresivo (`ES Modules` nativos o loader dinámico):** no requiere bundler obligatorio en desarrollo; opcionalmente se puede añadir **Vite** en Fase 3/4 solo para minificación y hashing de caché (dependencia de desarrollo gratuita, cero overhead en runtime).
3. **Contrato unificado `GameModule`:** todos los juegos (los 8 existentes adaptados + los 12 nuevos) exponen una interfaz consistente con metadatos, soporte de modos (`solo`, `offline`, `online`), cleanup determinista e integración opcional con adaptador de red.
4. **Backend mínimo, económico y autoritativo:** Node.js + Express + Socket.IO + PostgreSQL.

### 4.2 Contrato propuesto de módulo de juego (`GameModule v2`)

```js
// Ejemplo conceptual (NO implementado en Fase 1)
export const manifest = {
  id: 'connect4',
  title: 'CONECTA 4',
  modes: { soloAI: true, localPassPlay: true, onlineRoom: true, offline: true },
  players: { min: 2, optimal: 2, max: 2 },
  engine: 'dom', // 'canvas' | 'dom' | 'hybrid'
  netModel: 'turn-based', // 'turn-based' | 'realtime' | 'party-phase' | 'async-score'
  maxDurationSec: 300
};

export function mount(container, api) {
  // api incluye: hud, sfx, paused, end(result), net (si online), rng (seed compartida)
  return {
    onNetEvent(event, payload) {},   // solo en partidas online
    onPauseChange(paused) {},
    onResize(w, h) {},
    destroy() {}                     // obligatorio: cancela RAF, timers, AbortController
  };
}
```

### 4.3 Diagrama de arquitectura global objetivo

```mermaid
flowchart LR
  subgraph Client["Cliente Web (SPA Vanilla + ES Modules)"]
    UI["Hub, Perfil, Salas, Lobby, Ranking"]
    Loader["Lazy Game Loader (20+ módulos)"]
    Engine["GameKit v2 (Sprite Cache, Audio, RNG seed, Net Adapter)"]
    Local["LocalStorage / IndexedDB (caché, ajustes, offline)"]
    UI --> Loader --> Engine
    UI <--> Local
  end

  subgraph Edge["Estáticos (Gratis)"]
    CDN["Cloudflare Pages / GitHub Pages / Netlify"]
  end

  subgraph Backend["Backend Autoritativo (Node.js + Express + Socket.IO)"]
    API["REST API (/auth, /games, /rankings, /profile, /rooms)"]
    WS["Socket.IO (Salas, Turnos, Fases, Reconciliación)"]
    RoomMgr["Room Manager + Game Engines (servidor)"]
    AntiCheat["Validación de scores, Rate Limit, Moderación"]
    API --> AntiCheat
    WS --> RoomMgr
  end

  subgraph DB["Persistencia"]
    PG[("PostgreSQL (Neon / Supabase / Docker)")]
    MEM[("Estado efímero de salas en RAM (MVP)")]
  end

  Client -->|"HTTPS JSON"| API
  Client <-->|"WSS / Socket.IO"| WS
  API --> PG
  RoomMgr <--> MEM
  RoomMgr -->|"Resultados finales"| PG
  CDN -.->|"Sirve HTML/CSS/JS"| Client
```

---

## 5. Evaluación de arquitectura multijugador

### 5.1 Evaluación del stack solicitado

| Componente | Idoneidad | Justificación | Riesgo / Límite y mitigación |
|---|---|---|---|
| **Node.js (LTS)** | Alta | Mismo lenguaje que el cliente (facilita compartir lógica pura de reglas: Conecta 4, Reversi, validadores de palabras, física simple determinista). | Un solo hilo: evitar bloqueos síncronos largos; nunca procesar imágenes grandes en el hilo principal. |
| **Express** | Alta | Ligero, maduro, ideal para REST (`/api/auth`, `/api/profile`, `/api/rankings`, `/api/rooms`, `/api/health`). | Añadir `helmet`, `cors` estricto, validación (`zod` o manual ligera) y `express-rate-limit`. |
| **Socket.IO** | Alta | Reconexión automática, salas (`socket.join(roomId)`), acknowledgements, fallback a polling en redes restrictivas, namespaces limpios. | Mayor overhead que `ws` puro (aceptable para juegos de mesa, party y arcade ligero). Limitar tamaño de payload (`maxHttpBufferSize`) y frecuencia de eventos por socket. |
| **PostgreSQL** | Alta | Gratuito en varios proveedores, relacional ideal para usuarios, partidas, resultados, logros, amistades e índices de ranking. | Cuidar límites de conexiones en planes gratuitos: usar pool pequeño (`pg.Pool` `max: 5-10`) y **no escribir cada frame ni cada trazo** en BD. |

> **Alternativa evaluada (descartada para MVP):** Redis + microservicios. **No hace falta al inicio.** Con un solo proceso Node.js, el estado activo de las salas (turnos, rondas, trazos recientes) puede residir en memoria (`Map`), y solo los resultados persistentes van a PostgreSQL. Redis únicamente se justificaría si se escala a múltiples instancias horizontales.

### 5.2 Autenticación (económica y sin fricción)

1. **Modo invitado inmediato (Guest-first):** al entrar, un jugador puede jugar online sin registro obligatorio mediante un `guest_token` firmado (o sesión en cookie `HttpOnly` + `SameSite=Lax`). Permite probar salas en segundos.
2. **Cuenta registrada opcional:** registro con usuario + email + contraseña (`argon2` o `bcryptjs`) → JWT corto de acceso o sesión opaca en PostgreSQL.
3. **Actualización Invitado → Cuenta:** migra historial, XP, récords y logros verificados (y ofrece importar favoritos/ajustes locales). **Nunca** importa puntuaciones o XP arbitrarios del `localStorage` hacia el ranking global verificado.
4. **OAuth futuro (opcional):** Google/Discord solo cuando el MVP esté estable (sin costos obligatorios).

### 5.3 Salas privadas, públicas e invitaciones

- **Código de sala privada:** 6 caracteres legibles sin ambigüedad (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789` — sin `0/O/1/I`). ~1.07 × 10⁹ combinaciones.
- **Enlace directo:** `https://<dominio>/#/room/<CODE>` (además una ruta Express `/r/:code` opcional que devuelve HTML con meta Open Graph dinámicas y redirige al SPA para previsualizaciones en WhatsApp/Discord).
- **Salas públicas:** listado filtrable por juego, estado (`waiting` / `in_game`), jugadores actuales/máx y región/idioma. Actualización periódica vía evento `lobby:list` throttled (cada 2–3 s o por cambios).
- **Ciclo de vida de sala:** `CREATED` → `LOBBY` (ready, selección de juego/reglas, chat rápido) → `COUNTDOWN` → `IN_GAME` → `ROUND_END` / `MATCH_END` → `LOBBY` (revancha o rotar juego) → `CLOSED` (TTL tras inactividad).
- **Migración de host:** si el host se desconecta y agota la ventana de gracia, el rol pasa automáticamente al siguiente jugador conectado más antiguo.

### 5.4 Estado de partidas y reconexión

- **Dos modelos según juego (crítico para mantener bajos costos):**
  - *Turn-based / Party-phase* (Stop/Basta, Dibuja y adivina, Teléfono ilustrado, Trivia, Impostor, Mímica, Cadena, Conecta 4, Reversi, Grid Commander): **100% guiado por eventos** y timers en servidor. Consumo mínimo de CPU y ancho de banda.
  - *Realtime ligero* (Puzzle Rush, Maze Race, Rhythm Clash, y futuras variantes arcade): el servidor valida inputs/eventos clave y emite snapshots compactos (10–20 Hz en lugar de 60 Hz) o compara progreso con `seed` compartida.
- **Reconexión robusta:**
  - Al unirse, el servidor emite `playerSessionToken` (guardado en `sessionStorage`).
  - Ante corte de red, el jugador pasa a estado `disconnected` durante **45 s** (configurable por juego: 30 s en turnos rápidos, 60 s en party).
  - Al reconectarse (`room:rejoin` con el token), el servidor reenvía el **snapshot completo autorizado** (ocultando información privada como rol de Impostor o palabra secreta de otros jugadores) y reanuda el turno/estado.
  - Si no vuelve: en juegos de mesa pierde por abandono/turno saltado; en party se salta su turno sin bloquear al resto.

### 5.5 Validación de resultados y anti-cheat realista

1. **Multijugador en tiempo real / turnos (autoridad total en servidor):** el cliente solo envía *intenciones* (`move:col`, `word:submit`, `answer:pick`, `draw:stroke`). El servidor valida turno, legalidad, tiempo límite (margen ±500 ms por latencia) y calcula puntos y ganador.
2. **Individual online conectado (validación heurística):**
   - Al iniciar partida, el servidor emite `matchId` + `nonce` + `startedAt` + `seed` (si aplica).
   - Al terminar, el cliente envía `{ matchId, nonce, score, durationMs, summary }`.
   - El servidor valida: token de un solo uso, `durationMs` plausible (p. ej., Nova Strike dura ~60 s ± tolerancia), techo matemático de score según enemigos/combo posible, ritmo de peticiones (rate limit) y opcionalmente replay compacto de eventos clave para récords top 50.
   - Anomalías se guardan como `flagged = true` (fuera del ranking público) sin bloquear abruptamente al usuario.
3. **Offline:** se guarda en local con etiqueta `local_only` y **NO se sube automáticamente al ranking global competitivo** (se sincronizan ajustes, favoritos y práctica local).

### 5.6 Esquema de datos propuesto en PostgreSQL

| Tabla | Campos principales | Índices / Notas |
|---|---|---|
| `users` | `id (UUID PK)`, `username (UNIQUE CI)`, `email (UNIQUE NULL)`, `password_hash`, `avatar`, `is_guest`, `xp`, `level`, `created_at`, `last_seen_at` | Índice `LOWER(username)` |
| `sessions` | `id (UUID PK)`, `user_id (FK)`, `token_hash`, `expires_at`, `created_at` | Índice en `token_hash`, limpieza TTL |
| `games` | `id (TEXT PK)`, `title`, `is_multiplayer`, `score_cap`, `min_duration_sec`, `active` | Sembrada desde catálogo |
| `matches` | `id (UUID PK)`, `game_id (FK)`, `mode` (`solo`/`private`/`public`), `room_code`, `seed`, `status`, `started_at`, `ended_at` | Índice `(game_id, ended_at DESC)` |
| `match_players` | `match_id (FK)`, `user_id (FK)`, `score`, `outcome` (`win`/`loss`/`draw`/`dnf`), `xp_awarded`, `validated`, `flagged`, `meta_json` | PK `(match_id, user_id)` |
| `personal_bests` | `user_id (FK)`, `game_id (FK)`, `best_score`, `plays_count`, `wins_count`, `updated_at` | PK `(user_id, game_id)`; índice `(game_id, best_score DESC)` para ranking rápido |
| `achievements` | `id (TEXT PK)`, `title`, `xp_reward`, `rule_key` | Catálogo de logros |
| `user_achievements` | `user_id (FK)`, `achievement_id (FK)`, `unlocked_at` | PK `(user_id, achievement_id)` |
| `user_favorites` | `user_id (FK)`, `game_id (FK)`, `created_at` | PK `(user_id, game_id)` |
| `room_invites` | `code (TEXT PK)`, `game_id`, `host_user_id`, `is_public`, `expires_at`, `closed_at` | Auditoría básica de códigos activos |
| `game_content_packs` | `id (UUID PK)`, `game_id`, `lang`, `type` (`word`/`trivia`/`prompt`), `payload_json`, `active` | Para Trivia, Dibuja, Impostor, Mímica, Basta |

> **Ranking global eficiente:** mantener `personal_bests` actualizado en transacción al cerrar una partida validada. Consultar Top 100 por juego toma `O(log N)` usando el índice `(game_id, best_score DESC)`. Para ranking semanal/temporal, filtrar `matches` / `match_players` por fecha o usar una vista materializada refrescada cada 5–15 min.

### 5.7 Qué datos viven en el servidor vs en el cliente

| Dato / Estado | Dónde vive | Motivo |
|---|---|---|
| Credenciales, sesiones, permisos de host/admin | **Solo Servidor** | Seguridad e integridad. |
| XP oficial, nivel oficial, logros verificados | **Servidor** (caché lectura en cliente) | Evitar manipulación por `localStorage`/DevTools. |
| Rankings globales, semanales y por juego | **Servidor** (PostgreSQL) | Fuente única de verdad. |
| Estado de sala, turnos, reloj oficial, roles secretos (Impostor, palabra a dibujar) | **Solo Servidor** | Evitar trampas (ver roles o alterar tiempo). |
| Validación de jugadas y cálculo final de puntos | **Servidor** | Partidas justas y anti-cheat. |
| Preferencias locales (tema, volumen SFX/música, scanlines, partículas, animaciones) | **Cliente** (`localStorage`), sync opcional a cuenta | Respuesta instantánea, funciona offline. |
| Predicción local / interpolación visual / trazos locales antes de emit | **Cliente** | Fluidez percibida (la autoridad sigue siendo el servidor). |
| Caché de catálogo, assets de UI y partidas offline de práctica | **Cliente** (`localStorage` / `IndexedDB` + Service Worker futuro) | Modo offline instantáneo. |
| Favoritos y último juego jugado | **Cliente + Servidor** (sync con fusión por unión/timestamp) | Disponibilidad inmediata offline y persistencia multi-dispositivo. |

### 5.8 Estrategia de despliegue gratuita (sin servicios de pago obligatorios)

| Capa | Opciones gratuitas viables | Límites / Observaciones honestas |
|---|---|---|
| **Frontend estático** | Cloudflare Pages, GitHub Pages, Netlify | Ancho de banda muy amplio; ideal para SPA y assets estáticos con HTTPS y cache headers. |
| **Backend Node.js + Socket.IO** | Render Free, Koyeb Free, Oracle Cloud Always Free (VM), o self-host local para dev | Render/Koyeb gratuitos **duermen tras inactividad** (~15 min) con cold start de 30–60 s y cortan WebSockets al dormir. Para pruebas/MVP es aceptable mostrando indicador *"Despertando servidor..."*; para uptime continuo sin pago, VM Always Free (si hay disponibilidad) o entorno autohospedado. |
| **PostgreSQL** | Neon Free, Supabase Free, o PostgreSQL en Docker local | Planes gratuitos limitan almacenamiento (~0,5 GB), horas de cómputo o pausan proyectos inactivos. Con resultados compactos JSON y sin logs excesivos, 0,5 GB alcanza para **decenas de miles de partidas**. |
| **Desarrollo local** | Docker Compose (`postgres` + `node`) o Node + Postgres local | Costo cero, pruebas sin latencia ni límites de nube. |

---

## 6. Riesgos principales y decisiones pendientes para aprobación

1. **¿Qué hacer con `seed()` (C-03)?** Recomendación: iniciar usuarios nuevos en cero y relegar datos de ejemplo a un flag explícito `?demo=1` solo para previsualización.
2. **¿Usar Vite como build step opcional en Fase 3?** Recomendación: mantener ejecución directa sin build durante Fase 1–2; introducir Vite en Fase 3 únicamente para minificación, code splitting nativo y cache-busting (sin añadir React ni frameworks).
3. **¿Moderación en juegos de texto/dibujo (Basta, Dibuja, Teléfono)?** Recomendación: filtro básico de palabras ofensivas en servidor, botón de *reportar/expulsar* del host y salas privadas por defecto para grupos conocidos; salas públicas con chat rápido/presets en MVP antes de abrir texto libre.
4. **¿Límites de cuota de herramientas IA?** Todos los módulos están diseñados para poder implementarse y probarse de forma aislada según `PIXELVERSE_DEVELOPMENT_ROADMAP.md`.

> **Siguiente paso:** A la espera de tu aprobación para comenzar la Fase 0/1 sin alterar aún ningún archivo del proyecto.

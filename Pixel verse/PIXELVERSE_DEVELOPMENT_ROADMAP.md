# PIXELVERSE — Plan Maestro de Desarrollo (Roadmap)

> **Estado:** Fase 1 entregada (planificación). **Pendiente de tu aprobación antes de escribir código.**  
> **Enfoque:** Fases pequeñas, verificables y diseñadas para avanzar de forma realista con **cuotas gratuitas limitadas** en **OpenCode**, **GitHub Copilot** y **Codex**.  
> **Reglas estrictas:** no reescribir desde cero, no eliminar ninguno de los 8 juegos actuales, no instalar dependencias innecesarias ni servicios pagos obligatorios, no inventar resultados de pruebas.

---

## 1. Estrategia de reparto entre OpenCode, Copilot y Codex

| Herramienta | Fortalezas a aprovechar | Tipos de tarea asignados |
|---|---|---|
| **OpenCode** | Trabajo multi-archivo, refactors coordinados, migraciones, lectura de contexto amplio, cableado frontend↔backend. | Estructura de carpetas, loader modular, creación de backend Express/Socket.IO/PostgreSQL, integración de vistas de salas/lobby, correcciones que tocan 2–4 archivos. |
| **Copilot** | Baja latencia en editor, excelente para tareas puntuales de 1 archivo y poco contexto. | Fixes cortos (CSS, helpers, `PV.esc`, aria), estilos responsive de tableros, validaciones puntuales, pequeños componentes UI, JSDoc. |
| **Codex** | Razonamiento algorítmico aislado, generación de lógica pura, revisión de código y tests unitarios. | Motores puros de reglas (`connect4`, `reversi`, `mazerace`, `puzzlerush`), IA Minimax alfa-beta, máquina de estados de salas, validaciones anti-cheat, tests unitarios (`node --test`). |

### Regla de oro para ahorrar cuotas gratuitas
Cada sesión/prompt debe:
1. Apuntar a **1 sola micro-tarea** (máx. 1–3 archivos modificados).
2. Incluir solo las rutas exactas y las líneas relevantes (referenciar IDs de esta auditoría: ej. `C-01`, `A-03`, `Opt-1`).
3. Prohibir refactors no pedidos.
4. Cerrar con un **Criterio de Aceptación (DoD)** verificable manualmente o con `node --test`.

---

## 2. Mapa de fases y dependencias

```mermaid
flowchart TD
  F0["Fase 0: Base Git + Baseline"] --> F1["Fase 1: Fixes críticos y altos"]
  F1 --> F2["Fase 2: Rendimiento + Lazy Load + Móvil"]
  F2 --> F3["Fase 3: Contrato GameModule v2 + Capa API"]
  F3 --> F4["Fase 4: Backend MVP (Express + Postgres + Auth + Ranking)"]
  F4 --> F5["Fase 5: Salas y Tiempo Real (Socket.IO)"]
  F5 --> F6A["Fase 6A: Conecta 4, Reversi, Cadena, Basta"]
  F6A --> F6B["Fase 6B: Trivia, Impostor, Mímica, Dibuja, Teléfono"]
  F6B --> F6C["Fase 6C: Puzzle Rush, Maze Race, Rhythm Clash"]
  F6C --> F6D["Fase 6D: Online de los 8 juegos existentes"]
  F6D --> F7["Fase 7: Pulido, QA, Seguridad, PWA y Lanzamiento"]
```

---

## 3. Desglose detallado por fases (micro-tareas)

### Fase 0 — Higiene y línea base (sin cambiar comportamiento)
**Objetivo:** Poder revertir cambios con seguridad y medir mejoras reales.

| ID | Micro-tarea | Herramienta | Archivos | DoD verificable |
|---|---|---|---|---|
| **0.1** | Inicializar repositorio Git, `.gitignore` y primer commit limpio con el estado actual + los 4 `.md`. | Manual / OpenCode | `.gitignore`, `README.md` | `git status` limpio y tag `v2.6.0-baseline` creado. |
| **0.2** | Ejecutar y documentar el protocolo de medición baseline en Chrome DevTools (Home scroll, Void Survivor s35–55, Memory heap, Lighthouse). | Manual | `docs/baseline-metrics.md` | Capturas/datos reales registrados sin valores inventados. |
| **0.3** | Confirmar decisiones de producto pendientes (manejo de `seed()`, política de chat/moderación, build opcional). | Usuario + Arquitecto | — | Decisiones aprobadas por escrito. |

---

### Fase 1 — Estabilización crítica (corrección de bugs existentes)
**Objetivo:** Dejar los 8 juegos actuales, controles, pausa, sonido y estado inicial libres de bugs graves.

| ID | Micro-tarea | Ref. | Herramienta | Archivos | DoD verificable |
|---|---|---|---|---|---|
| **1.1** | Bloquear `move`, `hardDrop`, `doRotate` durante `clearing.length > 0` en Block Cascade; añadir `if (e.repeat) return;` y unificar SFX de línea. | C-01, M-04, M-05 | Copilot | `js/games2.js` | No es posible sumar puntos ni duplicar líneas durante el flash de limpieza. |
| **1.2** | Corregir atajo `R` para ignorar `ctrlKey`/`metaKey`/`altKey`; limpiar `confetti` timeouts y respetar `settings.animations`; reflejar estado visual del botón sonido. | C-02, A-08, M-15 | Copilot | `js/play.js` | `Ctrl+R` recarga la página normalmente; reiniciar 5 veces seguidas no deja confeti fantasma. |
| **1.3** | Arreglar conflicto ratón/teclado en Nova Strike (`targetX = null` al pulsar teclas), capar `parts` y cortar `draw()` tras `ended`. | A-01, M-07, M-17 | Copilot | `js/games.js` | Mover con ratón y luego usar flechas funciona sin resistencia. |
| **1.4** | Arreglar Grid Commander: detectar empate (`win`/`loss`/`draw`), mostrar marcador `TÚ vs IA` en HUD/tablero y cambiar polling 100 ms por timeout cancelable. | A-02, M-01 | Codex | `js/games2.js`, `js/play.js` | Una partida 14–14 se muestra como `EMPATE` y el marcador rival es visible en todo turno. |
| **1.5** | Arreglar Void Survivor (`inv > 0` no destruye enemigos silenciosamente), Memory Grid (pausa real del flip-back + `aria`), Hyper Click (limpiar `Set` de timers, `combo` inicial `0`, buffer `combo10` en resultados). | M-02, M-03, M-06, M-12, M-13, B-06 | OpenCode | `js/games.js`, `js/games2.js`, `js/play.js` | Pausar Memory en medio de un fallo no voltea cartas; `combo10` aparece en resultados. |
| **1.6** | Reemplazar `elapsed += fijo` por delta `performance.now()` en `Memory`, `Hyper Click`, `Circuit`, `Commander`. | M-01 | Codex | `js/games.js`, `js/games2.js` | Cambiar de pestaña 5 s no acelera ni congela erróneamente el reloj en partida. |
| **1.7** | Eliminar `seed()` falso como estado inicial (dejar progreso real en cero; opcional `?demo=1`). Validar `favorites` huérfanos y nombre de jugador (3–16 chars). | C-03, M-14 | OpenCode | `js/core.js`, `js/views.js` | Limpiar `localStorage` arranca en Nivel 1, 0 XP, 0 partidas y 0 logros. |
| **1.8** | Blindar `PV.modal()` (instancia única, cancelar focus timeout), `PV.openSearch()` (guarda contra categoría nula), `browse` debounce y `PV.esc()` en `views.js:288`. | A-07, A-09, M-08, M-11 | Copilot | `js/core.js`, `js/views.js` | Pulsar `/` 5 veces mantiene 1 solo modal; `LIMPIAR FILTROS` nunca es sobrescrito. |
| **1.9** | Corregir `views.js:611` (`startMusic` fantasma), centralizar colores/versión/contadores (`D.GAMES.length`), limpiar variables muertas y `buildLeaderboard()` duplicado + `#rank` dinámico. | A-06, M-09, B-01..B-04 | Copilot | `js/core.js`, `js/views.js`, `js/app.js` | Activar música con SFX off no deja `setInterval`; cambiar pestaña en ranking actualiza `#pos`. |

---

### Fase 2 — Optimización de rendimiento y UX móvil
**Objetivo:** Fluidez real en escritorio y móvil, y desbloqueo de escalabilidad a 20+ juegos.

| ID | Micro-tarea | Ref. | Herramienta | Archivos | DoD verificable |
|---|---|---|---|---|---|
| **2.1** | Caché de sprites en `<canvas>` offscreen (`drawImage`) + caché de strings SVG (`svgCache`) en `js/art.js`. | C-04, Opt-1, Opt-2 | Codex | `js/art.js` | `runs()` se ejecuta 1 sola vez por sprite/icono en toda la sesión. |
| **2.2** | Pausar RAF de `#bg-particles` con `particles=off`, `document.hidden` y fullscreen; bajar `dpr=1`; refrescar paleta al cambiar tema. | A-05, Opt-3 | Copilot | `js/core.js` | 0 callbacks RAF con partículas desactivadas; cambiar tema actualiza colores de inmediato. |
| **2.3** | Optimizar CSS pesado: quitar `mix-blend-mode` de `.scanlines`, quitar `backdrop-filter` de `.fav-btn`, quitar `filter: blur(6px)` de `.cover-glow`, pasar `.xp-fill::after` a `transform: translateX`, remover `#boot` del DOM y añadir "Modo Rendimiento". | Opt-4, Opt-5, Opt-11 | OpenCode | `css/styles.css`, `css/views.css`, `js/core.js`, `js/views.js` | Menos repaints en DevTools Paint Flashing y estética neón conservada. |
| **2.4** | Arreglar `object-fit: contain` del canvas en móvil/fullscreen, mantener `.hud-block.status` y botón sonido visibles en `<=700px`, añadir botón táctil `↓` en Block Cascade. | A-03, A-04, B-07 | Copilot | `css/styles.css`, `css/views.css`, `js/play.js` | Sin deformación en móvil vertical ni ultrawide; turno y mute accesibles en 375 px. |
| **2.5** | Detener `draw()` en pausa en juegos Canvas, sustituir `ctx.shadowBlur` en bucles por halos ligeros y añadir *dirty flag* en Block Cascade. | Opt-6, Opt-7 | Codex | `js/games/*.js` (o `games.js`/`games2.js`) | Mejora de frame time p95 medida frente a la línea base de Fase 0.2. |
| **2.6** | Programar SFX de Web Audio con `AudioContext.currentTime` en lugar de `setTimeout`. | A-06 | Copilot | `js/core.js` | Arpegios de `win`/`coin`/`clear` estables y sin timers sueltos. |
| **2.7** | Añadir **7-bag randomizer** a Block Cascade y optimizar `app.js` para filtrar `#/browse` sin reconstruir toda la vista ni forzar reflow innecesario. | B-07, Opt | Copilot | `js/games2.js`, `js/app.js` | Foco del buscador preservado al cambiar categorías dentro de `#/browse`. |
| **2.8** | Medir post-optimización con el mismo protocolo de Fase 0.2 y documentar comparación real *Antes vs Después*. | Manual | `docs/baseline-metrics.md` | Números reales comparados. |

---

### Fase 3 — Modularización y lazy loading (preparación para 20+ juegos)
**Objetivo:** Poder añadir 12 juegos y backend sin convertir los scripts en monolitos.

| ID | Micro-tarea | Herramienta | Archivos | DoD verificable |
|---|---|---|---|---|
| **3.1** | Definir `GameModule v2` (contrato `manifest`, `mount`, `destroy`, `onNetEvent`) y `js/shared/` (`rng.js`, `timer.js`, `collision.js`, `text.js`). | OpenCode | `js/shared/*`, `docs/game-module-contract.md` | Contrato documentado y helpers puros con `node --test`. |
| **3.2** | Dividir los 8 juegos existentes en `js/games/<id>.js` e implementar `PV.loadGame(id)` bajo demanda con caché de promesas y precarga al hover. | OpenCode | `js/games/*.js`, `js/play.js`, `index.html` | En `#/home` no se descarga ningún archivo de `js/games/*`. |
| **3.3** | Separar metadatos en `js/catalog.js` y añadir categorías futuras (`party`, `palabras`, `dibujo`, `trivia`, `ritmo`). | Copilot | `js/catalog.js`, `js/data.js` | Home/Browse cargan sin depender de lógica de juego. |
| **3.4** | Crear capa `js/services/storage.js` + `js/services/api.js` (modo offline fallback automático cuando no hay servidor) y reorganizar CSS (`tokens.css`, `layout.css`, `components.css`, `views.css`, `play.css`). | OpenCode | `js/services/*`, `css/*` | Todo sigue funcionando idéntico en local sin backend activo. |
| **3.5** | Agregar suite mínima de tests con `node:test` (sin dependencias externas) para helpers y reglas puras. | Codex | `tests/*.test.mjs`, `package.json` | `npm test` corre en <1 s y pasa 100%. |

---

### Fase 4 — Backend MVP económico (Node.js + Express + PostgreSQL)
**Objetivo:** Persistencia real, cuentas (con modo invitado), estadísticas y ranking global verdadero.

| ID | Micro-tarea | Herramienta | Archivos | DoD verificable |
|---|---|---|---|---|
| **4.1** | Crear estructura `server/` con Express, `dotenv`, `helmet`, `cors`, `express-rate-limit`, `/api/health` y `docker-compose.yml` opcional para Postgres local. | OpenCode | `server/*`, `docker-compose.yml` | `GET /api/health` responde `200 OK` en local. |
| **4.2** | Esquema SQL y migraciones idempotentes (`users`, `sessions`, `games`, `matches`, `match_players`, `personal_bests`, `achievements`, `user_achievements`, `user_favorites`, `room_invites`). | OpenCode | `server/db/schema.sql`, `server/db/migrate.js` | Migración ejecutable repetidamente sin errores en Postgres vacío. |
| **4.3** | Autenticación Guest-first + registro/login email+password (`bcryptjs`), sesiones seguras (`HttpOnly`), y upgrade de Invitado → Cuenta. | Codex | `server/routes/auth.js`, `server/middleware/auth.js` | Flujo completo probado: guest → login → conserva ID y récords verificados. |
| **4.4** | Endpoints de partidas individuales verificadas (`POST /api/matches/start`, `POST /api/matches/finish`) con nonce único, límites de duración y score ceiling (`flagged`). | Codex | `server/routes/matches.js`, `server/services/anticheat.js` | Rechaza nonces reusados y marca scores imposibles como `flagged=true`. |
| **4.5** | Endpoints `/api/rankings/:gameId` (global + semanal), `/api/profile/:id`, `/api/favorites` y conexión desde `js/services/api.js` (etiquetando claramente modo *Offline* vs *Online*). | OpenCode | `server/routes/rankings.js`, `js/views.js`, `js/services/api.js` | Ranking real muestra jugadores en Postgres; si cae la red, degrada a modo local sin romper. |

---

### Fase 5 — Motor Multijugador en tiempo real (Socket.IO)
**Objetivo:** Salas privadas por código/enlace, salas públicas, presencia y reconexión.

| ID | Micro-tarea | Herramienta | Archivos | DoD verificable |
|---|---|---|---|---|
| **5.1** | Integrar Socket.IO en `server/realtime/`, autenticación de socket, rate-limit de eventos por jugador y límite `maxHttpBufferSize`. | OpenCode | `server/realtime/io.js`, `server/realtime/rateLimit.js` | Rechaza payloads gigantes o spam de eventos sin tumbar el servidor. |
| **5.2** | `RoomManager`: códigos de 6 caracteres sin ambigüedad (`A-Z` sin `I/O`, `2-9`), salas privadas y públicas, `ready`, selección de juego, migración de host, TTL de inactividad y chat rápido/reacciones. | Codex | `server/realtime/roomManager.js`, `tests/roomManager.test.mjs` | Tests unitarios cubren crear, unir, expulsar, migrar host y cerrar sala vacía. |
| **5.3** | Reconexión con `playerSessionToken` (ventana de gracia 45 s) y reenvío de snapshot autorizado (ocultando secretos). | Codex | `server/realtime/reconnect.js` | Recargar pestaña durante una partida reincorpora al jugador al mismo estado. |
| **5.4** | Vistas frontend: `#/rooms` (explorar salas públicas + crear privada + unirse por código) y `#/room/:CODE` (lobby, copiar enlace, lista de jugadores, ready, iniciar). | OpenCode | `js/views/rooms.js`, `js/services/net.js`, `css/views.css` | Dos pestañas distintas crean/unen a la misma sala con código y ven estado en tiempo real. |
| **5.5** | Ruta opcional Express `/r/:code` con meta tags Open Graph para previsualización al compartir enlaces en WhatsApp/Discord. | Copilot | `server/routes/invite.js`, `index.html` | Enlace compartido muestra título y descripción de Pixelverse. |

---

### Fase 6 — Implementación de los 12 juegos nuevos + Online de los 8 existentes

#### Oleada 6A — Turnos y Palabras (bajo costo de servidor, alta rejugabilidad)
| ID | Juego | Reparto sugerido | Notas |
|---|---|---|---|
| **6A.1** | **Conecta 4** (`connect4`) | Codex (`rules.js` + IA alfa-beta + tests) · Copilot (UI CSS) · OpenCode (cableado Socket.IO) | Reutiliza `rules.js` idéntico en cliente (offline) y servidor. |
| **6A.2** | **Reversi** (`reversi`) | Codex (`rules.js` + IA posicional + tests) · Copilot (UI + animaciones flip) · OpenCode (Socket.IO) | Incluye auto-pass y resaltado opcional de jugadas legales. |
| **6A.3** | **Cadena de palabras** (`wordchain`) | OpenCode (motor fases + loader diccionario ES comprimido) · Codex (normalizador/validador) | Validar letras finales difíciles; offline completo. |
| **6A.4** | **Stop / Basta** (`stop`) | OpenCode (flujo `WRITING → VOTING → SCORE`) · Codex (agrupación/puntuación y tests) | Votación de palabras dudosas y botón *¡BASTA!*. |

#### Oleada 6B — Party, Dibujo y Social
| ID | Juego | Reparto sugerido | Notas |
|---|---|---|---|
| **6B.1** | **Trivia Arena** (`trivia`) | OpenCode (flujo preguntas + packs JSON) · Copilot (UI + barras % reveal) | Nunca enviar `correctIndex` antes de `REVEAL`. |
| **6B.2** | **Impostor** (`impostor`) | Codex (asignación secreta + estado turnos/votos) · OpenCode (UI Pass&Play + online) | Filtrar rol secreto por socket individual. |
| **6B.3** | **Mímica relámpago** (`mimic`) | Copilot (teclado emojis + UI presencial) · OpenCode (sincronización turnos) | Sin WebRTC/video para mantener costo cero. |
| **6B.4** | **Dibuja y adivina** (`drawguess`) | Codex (canvas deltas + Levenshtein + throttle) · OpenCode (UI sala + chat secreto) | Trazos compactos + pista progresiva. |
| **6B.5** | **Teléfono ilustrado** (`telephone`) | OpenCode (rotación de álbumes + reveal host) · Codex (compresión WebP/guarda memoria) | Imágenes efímeras en RAM; modo Pass&Play local. |

#### Oleada 6C — Tiempo real, Puzzle y Ritmo
| ID | Juego | Reparto sugerido | Notas |
|---|---|---|---|
| **6C.1** | **Puzzle Rush** (`puzzlerush`) | Codex (generadores con solución única verificada) · Copilot (UI rápida) | Misma `seed` en PvP; offline completo. |
| **6C.2** | **Maze Race** (`mazerace`) | Codex (generador seed + validación paredes + bot BFS) · OpenCode (Canvas + sync 10–15 Hz) | Corner assist móvil y modo niebla opcional. |
| **6C.3** | **Rhythm Clash** (`rhythm`) | Codex (reloj `AudioContext.currentTime` + chart validator) · Copilot (UI calibración offset) | Audio sintetizado localmente (0 archivos MP3). |

#### Oleada 6D — Adaptación online de los 8 juegos existentes
| ID | Tarea | Herramienta |
|---|---|---|
| **6D.1** | **Grid Commander PvP** (reemplaza IA por socket autoritativo). | OpenCode + Codex |
| **6D.2** | **Memory Grid** & **Circuit Logic** (duelo por turnos / carrera misma `seed`). | OpenCode |
| **6D.3** | **Nova Strike**, **Hyper Click**, **Pixel Runner**, **Void Survivor** (duelos por `seed` + progreso rival en vivo). | OpenCode |
| **6D.4** | **Block Cascade Battle** (misma bolsa 7-bag + envío de líneas basura en servidor). | Codex + OpenCode |

---

### Fase 7 — Pulido, seguridad, accesibilidad, PWA y despliegue gratuito
| ID | Micro-tarea | Herramienta | DoD verificable |
|---|---|---|---|
| **7.1** | Fuentes `.woff2` locales (`latin`/`latin-ext`) con `font-display: swap` + `<noscript>` + auditoría de accesibilidad (`aria`, contraste, foco). | Copilot | Sin peticiones bloqueantes externas y navegación completa con teclado. |
| **7.2** | Build de producción ligero opcional (esbuild/Vite) para minificar y cache-busting + Service Worker básico (cachea shell y juegos offline ya visitados). | OpenCode | Funciona offline en juegos marcados como offline tras primera visita. |
| **7.3** | Pruebas de carga locales (simulación 20–50 sockets simultáneos en salas de turnos/party) y verificación de reconexiones y cold start. | Codex | Reporte real de CPU, RAM y latencia medidos localmente. |
| **7.4** | Revisión de seguridad OWASP básica (CORS, CSRF/cookies, XSS, SQL parametrizado, rate limits, validación de inputs, filtro de chat). | Codex + OpenCode | Checklist de seguridad completado sin vulnerabilidades altas. |
| **7.5** | Despliegue en capa gratuita (Frontend en Cloudflare Pages/Netlify + Backend en Render/Koyeb/Oracle Always Free + Postgres en Neon/Supabase) con indicador UX de *"Despertando servidor..."* y monitor `/api/health`. | Manual + OpenCode | URL pública HTTPS operativa con sala privada compartible entre dos dispositivos reales. |

---

## 4. Plantilla de prompt para ahorrar cuotas (copiar/pegar)

```text
Contexto: Proyecto Pixelverse (SPA Vanilla HTML/CSS/JS).
Tarea única: [ID del roadmap, ej. 1.1] — [descripción en 1 línea].
Archivos permitidos: [lista exacta, ej. js/games2.js].
Restricciones: No refactorizar otros archivos. No instalar dependencias. No cambiar APIs fuera de lo pedido.
Criterio de aceptación: [DoD exacto].
Al terminar: indica solo qué líneas cambiaste y cómo probarlo manualmente.
```

---

## 5. Riesgos globales del proyecto y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Cold start / hibernación en hosting gratuito | Alta | Medio | Mostrar estado *"Conectando / Despertando servidor"* y mantener todos los modos offline funcionando sin backend. |
| Agotamiento de cuotas gratuitas de IA | Alta | Medio | Ejecutar 1 micro-tarea por prompt; reusar helpers y reglas puras; no pedir reescrituras completas. |
| Spam / abuso / contenido inapropiado en salas públicas | Media | Alto | Chat rápido en público, texto/dibujo libre solo en privadas por defecto, botón expulsar/silenciar del host y filtro básico en servidor. |
| Latencia / Bluetooth en Rhythm Clash | Alta | Medio | Calibrador manual de offset y sincronización con `AudioContext.currentTime`. |
| Desbalance entre juegos (algunos muy simples vs otros muy complejos) | Media | Bajo | Priorizar Oleada A y B para conseguir masa crítica multijugador rápido; dejar `Rhythm Clash` y `Block Cascade Battle` para el final. |

---

## 6. Siguiente paso (requiere tu aprobación)

Todos los entregables de la **Fase 1 (Auditoría, Arquitectura y Plan Maestro)** están listos y el código original permanece **intacto**:
- `PIXELVERSE_ARCHITECTURE.md`
- `PIXELVERSE_GAME_CATALOG.md`
- `PIXELVERSE_PERFORMANCE_AUDIT.md`
- `PIXELVERSE_DEVELOPMENT_ROADMAP.md`

Indícame si apruebas este plano (y tus preferencias sobre `seed()`, el orden de oleadas y el hosting gratuito) para iniciar la **Fase 0 / Fase 1 de implementación**.

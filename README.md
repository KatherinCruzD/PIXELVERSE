# PIXELVERSE

Plataforma de minijuegos pixel art (SPA estática en JavaScript vanilla) con backend propio para sesiones y **salas multijugador en tiempo real**.

- **14 minijuegos**: los 8 originales (Nova Strike, Memory Grid, Hyper Click, Pixel Runner, Block Cascade, Void Survivor, Circuit Logic/Grid Commander) en solitario con carga diferida; el **Grupo A** (Stop/Basta, Trivia Arena, Conecta 4) con modo solitario y modo online real; y el **Grupo B** (Dibuja y Adivina, Teléfono ilustrado, Impostor, v2.10.0), que son **solo online** (2–8, 2–8 y 3–8 jugadores).
- **Salas online reales (v2.10.0)**: crear sala pública o privada, unirse por código o enlace de invitación, participantes en vivo, listo, expulsión, cambio de anfitrión, reconexión y **partidas online autoritativas del servidor** para Stop/Basta (2–12), Trivia Arena (2–12), Conecta 4 (2), Dibuja y Adivina (2–8), Teléfono ilustrado (2–8) e Impostor (3–8), con resultados oficiales y revancha.
- **Importante**: los 8 minijuegos originales **aún no tienen modo online** (su ficha lo indica como «PRÓXIMAMENTE»); en ellos «Iniciar partida» solo abre una sesión sincronizada de la sala y se juegan en solitario. Los Grupos C (Mímica relámpago, Cadena de palabras, Reversi) y D (Puzzle Rush, Maze Race, Rhythm Clash) están pendientes.

Documentación: [`docs/CHANGELOG.md`](docs/CHANGELOG.md) (cambios por fase), `PIXELVERSE_ARCHITECTURE.md`, `PIXELVERSE_DEVELOPMENT_ROADMAP.md`, `PIXELVERSE_PERFORMANCE_AUDIT.md`.

## Requisitos

- Node.js **>= 20** (probado con Node 26).
- PostgreSQL **opcional**: si no se define `DATABASE_URL`, se usa PGlite local (Postgres en WASM) en `.data/pglite`, sin instalar nada más.

## Puesta en marcha

```bash
npm install
cp .env.example .env   # opcional: revisa puerto, base de datos, cookies…
npm start              # http://localhost:3000
```

- `npm run dev`: igual que `npm start` (sin watcher).
- `npm run migrate`: aplica el esquema SQL (`server/db/schema.sql`) y sale.
- Al arrancar, el servidor también aplica la migración automáticamente.
- El servidor sirve la SPA, la API (`/api/*`), las invitaciones (`/r/:code`) y Socket.IO en el mismo puerto.

### Variables de entorno

Copia `.env.example` a `.env`. Resumen:

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP (API + Socket.IO + SPA) |
| `HOST` | `0.0.0.0` | Interfaz de escucha (permite `127.0.0.1` y `localhost`) |
| `DATABASE_URL` | vacío | Connection string de PostgreSQL; si está vacío se usa PGlite |
| `PGLITE_DIR` | `.data/pglite` | Directorio de datos de PGlite (acepta `memory://` para pruebas) |
| `COOKIE_NAME` | `pv_sid` | Nombre de la cookie de sesión |
| `COOKIE_SECURE` | `0` (`1` en producción) | `1` = cookie `Secure` (requiere HTTPS) |
| `TRUST_PROXY` | `0` | `1` detrás de proxy inverso |
| `SESSION_TTL_MS` | 30 días | Duración de la sesión |
| `GUEST_MAX` | `60` | Plazas de invitado simultáneas |
| `CLIENT_ORIGIN` | vacío | Orígenes permitidos por CORS (lista separada por comas) |
| `ROOM_GRACE_MS` | `45000` | Tiempo de gracia para reconectar a una sala |
| `ROOM_TTL_MS` | `1800000` | Inactividad tras la cual se cierra una sala (30 min) |
| `ROOM_CLEANUP_MS` | `30000` | Intervalo del barrido de salas inactivas |

## Cómo probar las salas (el entregable actual)

1. Arranca el servidor con `npm start`.
2. Abre la app en **dos navegadores o perfiles distintos** (para tener cookies/sesión separadas). También sirve usar dos orígenes en el mismo navegador: `http://127.0.0.1:3000` y `http://localhost:3000`.
3. Entra en **Salas** (`#/rooms`): se crea automáticamente una sesión de invitado.
4. En la pestaña A crea una sala (pública o privada) y comparte el **código** o el **enlace** `/r/<CÓDIGO>`.
5. En la pestaña B entra en Salas y únete con el código (o abre el enlace de invitación). Verás a ambos participantes aparecer en vivo.
6. Prueba: marcar **Listo**, **Iniciar partida** / **Finalizar**, **Expulsar**, cambiar juego o visibilidad (solo host), **Salir** (el host migra al siguiente jugador), recargar la página (reenganche automático por token) o cortar la red.

Flujo de la sala: `lobby → in_game → lobby`. Si un jugador se desconecta durante una partida, la sala vuelve al lobby. Si se desconecta en el lobby, tiene `ROOM_GRACE_MS` para volver con su token antes de perder la plaza. Las salas vacías o inactivas se cierran.

## Tests

```bash
npm test               # todo (unitarios + integración)
npm run test:unit
npm run test:integration
```

- `tests/helpers.test.mjs`: utilidades (ids, validadores, cookies, rate limiter, lista blanca de estáticos).
- `tests/roomManager.test.mjs`: motor de salas (`server/realtime/roomManager.js`).
- `tests/integration.test.mjs`: servidor real + HTTP + Socket.IO (auth, salas, reconexión, límites, seguridad).
- `tests/gamesA.test.mjs`: motores online autoritativos del Grupo A (Stop/Basta, Trivia Arena, Conecta 4), `GameHub` y flujo Socket.IO de partida.
- `tests/gamesB.test.mjs`: `LineCanvas`, motores del Grupo B (Dibuja y Adivina, Teléfono ilustrado, Impostor) y flujo Socket.IO con secretos privados.

Estado actual: **50/50 pruebas correctas** (`npm test`, ~12 s). No necesitan PostgreSQL: usan PGlite en memoria (`memory://`).

## Arquitectura (resumen)

```
server/
  index.js            arranque y apagado ordenado
  app.js              Express 5: helmet/CSP, CORS, rate limit, API, /r, estáticos con lista blanca
  config.js           variables de entorno + overrides para tests
  db/                 conexión (pg o PGlite), migrate.js, schema.sql
  services/auth.js    invitado, registro (bcrypt), login, sesiones hasheadas, perfil
  routes/             auth.js (/api/auth, /api/profile), invite.js (/r/:code)
  middleware/auth.js  cookie de sesión → req.user
  realtime/
    roomManager.js    motor autoritativo de salas (en memoria, sin transporte)
    io.js             puerta Socket.IO, versión de estado, difusión de eventos
    rateLimit.js      token bucket por socket
js/
  services/net.js     API + Socket.IO en cliente (sin secretos; cookie HttpOnly)
  rooms.js            vistas Salas y Sala (reemplazan el placeholder de views.js)
  views.js / play.js / app.js / core.js / games/<id>.js
```

- **Autenticación**: invitado primero (`POST /api/auth/guest`), sesión opaca en cookie `HttpOnly` con token hasheado en BD. Registro (`POST /api/auth/register`) conserva el `id` del invitado; login por email o usuario; logout; `GET /api/auth/me`; `GET/PATCH /api/profile`.
- **API**: `GET /api/health`, `/api/auth/*`, `/api/profile`; el resto de `/api/*` responde 404 JSON.
- **Socket.IO**: autentica la cookie en el handshake (si no hay sesión: `connect_error` `unauthorized`). Eventos cliente→servidor: `lobby:list`, `room:create`, `room:join`, `room:rejoin`, `room:leave`, `room:ready`, `room:selectGame`, `room:setPublic`, `room:kick`, `room:start`, `room:end`. Las mutaciones aceptan `expectedVersion`; si la sala cambió se responde `stale_state` con el snapshot actualizado. Eventos servidor→cliente: `room:state`, `room:kicked`, `room:closed`, `match:aborted`, `lobby:update`.
- **Estáticos**: solo se sirven `/`, `/index.html`, `/css/*`, `/js/*`, `/assets/*`, `/favicon.ico`, `/manifest.webmanifest`, `/robots.txt`; el resto (incluido `/server`, `/docs`, `/tests`, `.env`) devuelve 404.

## Estado del roadmap

- [x] Fase 1 — Estabilización de los 8 minijuegos.
- [x] Fase 2 — Rendimiento y carga diferida.
- [x] Fase 3 — Backend, auth, salas en tiempo real y UI de salas (v2.8.0). Entregable base para aprobar antes de seguir.
- [x] Fase 4 — Motor multijugador común autoritativo (`GameHub`) + Grupo A: Stop/Basta, Trivia Arena y Conecta 4 con solitario y online (v2.9.0).
- [ ] Fase 5 — Modos online de los 8 minijuegos existentes.
- [ ] Fase 6 — 12 juegos nuevos por grupos: Grupo A hecho (v2.9.0); **Grupo B hecho** (Dibuja y Adivina, Teléfono ilustrado, Impostor; v2.10.0); pendientes Grupos C (Mímica relámpago, Cadena de palabras, Reversi) y D (Puzzle Rush, Maze Race, Rhythm Clash).

## Limitaciones conocidas (v2.10.0)

- **PostgreSQL real no probado**: el entorno de desarrollo no tenía PostgreSQL ni Docker; se verificó todo con el fallback PGlite (local y en memoria). Antes de producción hay que probar con `DATABASE_URL` apuntando a un PostgreSQL real.
- **Online parcial**: solo Stop/Basta, Trivia Arena, Conecta 4 (Grupo A) y Dibuja y Adivina, Teléfono ilustrado, Impostor (Grupo B) tienen partida online real. Los 8 juegos originales y los Grupos C/D aún no; en los originales iniciar/finalizar partida sigue siendo una sesión de lobby sincronizada.
- **Solitario**: los 8 originales y el Grupo A conservan su modo solitario; el **Grupo B no tiene modo solitario** (su ficha muestra «JUGAR ONLINE» y la vista de juego solo permite jugar en sala).
- **Dibujo en navegador**: el lienzo de Dibuja y Adivina / Teléfono ilustrado se verificó en Chromium con eventos de puntero sintéticos (ratón), no en pantalla táctil física; usa `PointerEvent` + `touch-action:none` para puntero táctil/lápiz.
- **Salas en memoria**: se pierden al reiniciar el servidor; no hay despliegue multi-instancia.
- **Rankings/XP**: siguen siendo locales/simulados en el cliente; las tablas `matches`, `match_players`, etc. existen pero aún no tienen endpoints.
- **Sin UI de cuenta**: el registro/login existe en la API y en tests, pero la SPA usa solo sesión de invitado automática.
- **Invitaciones `/r/:code`**: la página con metadatos Open Graph solo conoce salas activas en memoria; si la sala ya no existe, redirige a `/#/room/<CÓDIGO>` y la SPA muestra «Sala no encontrada».
- **Personaje/rediseño visual**: el creador de personajes, las skins y el rediseño visual completo siguen pendientes; el avatar de las salas usa los sprites existentes.

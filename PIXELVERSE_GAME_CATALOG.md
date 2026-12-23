# PIXELVERSE — Catálogo Maestro de Juegos (8 existentes + 12 nuevos)

> **Estado:** Fase 1 (diseño técnico y de producto). **Ningún juego nuevo ha sido programado todavía** y los 8 existentes no han sido modificados.  
> **Objetivo:** Catálogo de **20 juegos** cohesionados, escalables a multijugador en tiempo real (salas privadas por código/enlace y salas públicas) y con modo offline siempre que la mecánica lo permita.

---

## 1. Primitivas compartidas para no duplicar código

Antes de construir los 12 juegos nuevos, conviene contar con bloques reutilizables en `js/shared/` (y sus contrapartes autoritativas en servidor cuando aplique):

| Primitiva | Juegos que la reutilizan | Qué resuelve |
|---|---|---|
| **Temporizador autoritativo con delta real** | Todos (20) | Sincronización de fase/ronda, soporte de pausa y tolerancia a latencia |
| **Generador PRNG con seed compartida** (`mulberry32`) | Puzzle Rush, Maze Race, Rhythm Clash, Block Cascade, Nova, Runner | Misma secuencia de piezas/laberinto/oleadas para todos los jugadores de una sala |
| **Motor de turnos y reconexión** | Grid Commander, Conecta 4, Reversi, Impostor, Teléfono, Cadena | Gestión de `currentTurn`, skip por timeout, abandono y snapshot de reconexión |
| **Lienzo de dibujo sincronizado por deltas** | Dibuja y adivina, Teléfono ilustrado | Trazos compactos `[x,y,...]`, pincel/color/goma/deshacer, exportar WebP/PNG ligero |
| **Sistema de rondas / fases / votación** | Stop/Basta, Trivia Arena, Impostor, Mímica, Dibuja, Teléfono | Transiciones `PROMPT → ACT → VOTE/REVEAL → SCOREBOARD → NEXT` |
| **Normalizador y validador léxico (ES)** | Stop/Basta, Cadena de palabras, Dibuja y adivina | Quitar tildes/mayúsculas, distancia de edición leve (*casi acierta*), filtro profano básico |
| **Chat rápido y reacciones** | Todos los multijugador | Reacciones emoji/frases predefinidas seguras para salas públicas |
| **IA modular básica (offline)** | Grid Commander, Conecta 4, Reversi, Maze Race, Trivia (bots) | Oponente local/offline con niveles Fácil/Medio/Difícil |

---

## 2. Inventario y evolución de los 8 juegos existentes

| # | ID | Nombre | Motor actual | Estado técnico auditado (ver `PIXELVERSE_ARCHITECTURE.md`) | Modo Offline | Evolución Online propuesta |
|---|---|---|---|---|---|---|
| 1 | `nova` | **NOVA STRIKE** | Canvas 2D (`800×500`) | Jugable. Bugs: `A-01` (ratón secuestra teclado), `M-07` (`draw` post-end), `M-17` (hitboxes / partículas), `C-04` (sprite cache). | Sí (completo) | **Score Duel con misma `seed`** (60 s paralelos + HUD de puntuación rival en vivo) y ranking global validado. |
| 2 | `memory` | **MEMORY GRID** | DOM 4×4 | Jugable. Bugs: `M-01` (reloj fijo), `M-02` (flip-back en pausa), `M-03` (`timers`), `B-06` (`aria`). | Sí (completo) | **Duelo por turnos** (mismo tablero en servidor; acierta = repite turno) o **Carrera paralela** (misma `seed`, gana quien acabe antes). |
| 3 | `hyperclick` | **HYPER CLICK** | DOM absoluto | Jugable. Bugs: `M-01` (reloj fijo), `M-03` (`timers`), `M-12` (`combo10`), `M-13` (`comboBest` / `x1` inicial). | Sí (completo) | **Duelo 30 s sincronizado**: orbes generados por `seed` en servidor; comparación de score y combo en vivo. |
| 4 | `runner` | **PIXEL RUNNER** | Canvas 2D (`800×500`) | Jugable. Bugs: `M-07` (`draw` post-end), `A-03` (ratio en móvil/fullscreen), `C-04` (sprite cache). | Sí (completo) | **Carrera Ghost / Live (2–8 jugadores)**: misma secuencia de obstáculos por `seed`; el servidor muestra la distancia/estado (vivo/caído) de rivales. |
| 5 | `blocks` | **BLOCK CASCADE** | Canvas 2D (`10×16`) | Jugable. Bugs: `C-01` (**crítico**: mover/hardDrop durante `clearing`), `M-04` (`e.repeat`), `M-05` (doble SFX), `B-07` (7-bag y botón `↓`). | Sí (completo) | **Versus 1v1 / Battle Royale (2–6)**: misma bolsa 7-bag; limpiar 2/3/4 líneas envía *líneas basura* al rival; snapshot ligero a 5–10 Hz. |
| 6 | `survivor` | **VOID SURVIVOR** | Canvas 2D (`800×500`) | Jugable. Bugs: `C-04` (sprite cache, alto impacto), `M-06` (enemigos destruidos en invuln), `M-07` (`draw` post-end). | Sí (completo) | **Supervivencia paralela / ranking por seed** (60 s; quién aguanta más vida y score); co-op 2 jugadores solo como fase futura. |
| 7 | `circuit` | **CIRCUIT LOGIC** | DOM 5×5 | Jugable. Bugs: `M-01` (reloj fijo), puntuación inicial salta `0 → 1455`. | Sí (completo) | **Carrera mental 1v1–4**: todos reciben exactamente el mismo patrón inicial; gana quien restaure la red en menos movimientos/tiempo. |
| 8 | `commander` | **GRID COMMANDER** | DOM 5×5 | Jugable. Bugs: `A-02` (**empate 14–14 contado como derrota** y sin marcador IA), `M-01` (polling 100 ms). | Sí (vs IA + posible Pass&Play local) | **PvP 1v1 por turnos autoritativo** en servidor (reemplaza la IA por jugador real, reutilizando la misma lógica de tablero). |

> **Nuevas categorías sugeridas en `data.js` al crecer a 20 juegos:** añadir `party` (Social / Fiesta), `palabras` (Palabras), `dibujo` (Dibujo), `trivia` (Trivia / Cultura) y `ritmo` (Ritmo), manteniendo las 9 existentes.

---

## 3. Diseño detallado de los 12 juegos nuevos

### 3.1 Stop / Basta
- **ID propuesto:** `stop` · **Categorías:** `palabras`, `party`, `velocidad` · **Dificultad:** Media · **Motor:** DOM · **Duración media:** 6–10 min (5 rondas).
- **Jugadores:** Mín. 2 · Óptimo 4–8 · Máx. 12.
- **Reglas:** Se sortea una letra (evitando letras muy difíciles o configurable) y 5–6 categorías (ej. *Nombre, Animal, País/Ciudad, Comida, Objeto, Videojuego*). Todos escriben una palabra que empiece por esa letra. Cuando alguien completa todas las categorías, pulsa **¡BASTA!**: los demás tienen 10 s (o corte inmediato configurable).
- **Puntuación:**
  - Respuesta válida y **única**: **100 pts**.
  - Respuesta válida y **repetida** por otro jugador: **50 pts**.
  - Vacía o inválida: **0 pts**.
  - Bonus opcional de +20 pts al primero en pulsar ¡BASTA! si todas sus respuestas son válidas.
- **Flujo de partida:**
  `LOBBY` → `LETTER_SPIN` (3 s) → `WRITING` (60 s o hasta ¡BASTA! + 10 s) → `VALIDATION` (automática por diccionario + impugnación/votación rápida de 25 s para palabras dudosas) → `ROUND_SCORE` (6 s) → Siguiente ronda → `FINAL_PODIUM` → Revancha.
- **Modo Online:** Autoritativo en servidor. Servidor sortea letra/categorías, gestiona reloj, bloquea ediciones tras `LOCK`, agrupa/normaliza respuestas y calcula puntuación tras votación de validez (`accept` / `reject` por mayoría simple).
- **Modo Offline:** **Sí (Parcial / Solitario contrarreloj o Pass-and-Play).** En solo: el jugador intenta completar 6 categorías en 60 s contra su récord / lista de categorías validadas con diccionario local ligero o auto-evaluación.
- **Contenido / Riesgos:** Lista curada de letras y packs de categorías en español; diccionario JSON por categoría para auto-validación parcial + moderación de palabras ofensivas. Riesgo principal: falsos negativos de diccionario → mitigado con votación de la sala.

---

### 3.2 Dibuja y adivina
- **ID propuesto:** `drawguess` · **Categorías:** `dibujo`, `party`, `velocidad` · **Dificultad:** Fácil · **Motor:** Canvas 2D (dibujo) + DOM (chat/palabras) · **Duración media:** 6–12 min.
- **Jugadores:** Mín. 2 · Óptimo 4–8 · Máx. 12.
- **Reglas:** En cada turno un jugador es el **dibujante**, elige 1 de 3 palabras secretas (Fácil/Media/Difícil) y dibuja en 75 s **sin letras ni números**. Los demás intentan adivinar escribiendo en el chat. Al pasar el tiempo aparecen pistas progresivas de guiones (`_ _ A _ _`).
- **Puntuación:** Quien adivina antes gana más (ej. 100–400 pts según tiempo restante); el dibujante gana puntos por cada jugador que acierte (máx. bonus si casi todos aciertan). Los aciertos **no se muestran** al chat para no revelar la palabra.
- **Flujo de partida:**
  `LOBBY` → `WORD_CHOICE` (12 s; si no elige, auto-elige) → `DRAWING` (75 s o hasta que todos acierten) → `REVEAL` (5 s mostrando la palabra) → Siguiente dibujante (2 vueltas por defecto) → `FINAL_PODIUM`.
- **Modo Online:** El servidor mantiene la palabra secreta (**nunca la envía a los adivinadores**), retransmite trazos compactos en lotes (throttled ~30–50 ms), detecta aciertos exactos y *"¡Muy cerca!"* (distancia Levenshtein ≤ 2).
- **Modo Offline:** **Parcial (Modo práctica/solo pizarra libre o reto de dibujo rápido local sin adivinador IA).** Para la experiencia real es **principalmente online** (o Pass-and-Play verbal).
- **Contenido / Riesgos:** Banco de 300+ palabras en español por dificultad y temas (anime, retro, animales, comida, objetos). Riesgos: ancho de banda/flood de trazos → limitar puntos por segundo y resolución lógica `640×400`; botón de *saltar/reportar* para dibujos inapropiados.

---

### 3.3 Teléfono ilustrado
- **ID propuesto:** `telephone` · **Categorías:** `dibujo`, `party` · **Dificultad:** Fácil · **Motor:** Canvas 2D + DOM · **Duración media:** 8–15 min.
- **Jugadores:** Mín. 3 · Óptimo 5–8 · Máx. 10 (ideal número par o impar con cadena circular).
- **Reglas:** Cada jugador inicia un *álbum* escribiendo una frase graciosa o loca. En cada fase el álbum pasa al siguiente jugador alternando: **Escribir frase → Dibujar esa frase → Describir el dibujo → Dibujar la descripción...** hasta completar el ciclo. Al final se reproducen todos los álbumes en modo presentación para reír con la transformación.
- **Puntuación:** Opcional/casual (sin presión competitiva): al final cada jugador vota su cadena/dibujo favorito (*Mejor obra*, *Más loco*) y todos reciben XP de participación + bonus de votos.
- **Flujo de partida:**
  `LOBBY` → `PROMPT_PHASE` (35 s) → `ALTERNATING_ROUND_1..N` (dibujo: 65 s, texto: 30 s; avanza cuando todos pulsan *Listo* o acaba el reloj) → `REVEAL_SHOW` (el host controla *Siguiente paso* / auto-avance) → `VOTING` (15 s, opcional) → `END`.
- **Modo Online:** Totalmente en servidor por fases. Los dibujos se serializan como `canvas.toBlob('image/webp', 0.65)` (con fallback `png`) o array vectorial compacto; el servidor **solo mantiene imágenes en memoria durante la partida** y las descarta al cerrar la sala (ahorro total de almacenamiento PostgreSQL).
- **Modo Offline:** **Pass-and-Play local** (un mismo dispositivo pasado entre jugadores, cubriendo la pantalla con cortina *"Pasa el dispositivo a..."*).
- **Riesgos:** Tamaño de payload en Socket.IO → limitar a `<120 KB` por dibujo; si alguien se desconecta, se salta su enlace o se sustituye por el paso previo.

---

### 3.4 Trivia Arena
- **ID propuesto:** `trivia` · **Categorías:** `trivia`, `party`, `velocidad` · **Dificultad:** Media · **Motor:** DOM · **Duración media:** 4–7 min (10 o 15 preguntas).
- **Jugadores:** Mín. 1 (solo) · Óptimo 3–10 · Máx. 20.
- **Reglas:** Preguntas de opción múltiple (4 opciones) por rondas temáticas (Videojuegos, Ciencia, Cultura general, Cine/Música, Geografía, Tecnología). Rondas especiales opcionales: *Rápida x2*, *Final Doble*.
- **Puntuación:** Acierto base **500 pts** + bonus de velocidad (hasta **+500 pts**) + racha (*streak* x1.1 / x1.25 / x1.5). Error: 0 pts y reinicia racha.
- **Flujo de partida:**
  `LOBBY` (elige pack/dificultad/cantidad) → `QUESTION_INTRO` (2 s) → `ANSWERING` (15 s; termina antes si todos responden) → `REVEAL` (4 s mostrando respuesta correcta y distribución %) → `LEADERBOARD` (3 s cada 3 preguntas) → `FINAL_PODIUM`.
- **Modo Online:** El servidor envía solo la pregunta y opciones (**sin `correctIndex`** hasta `REVEAL`), registra timestamp exacto en servidor para calcular velocidad justa y valida respuestas únicas por ronda.
- **Modo Offline:** **Sí (completo).** Pack local compacto de preguntas (JSON) con récords de puntuación y modo supervivencia (*3 vidas*).
- **Contenido / Riesgos:** Evitar preguntas desactualizadas o ambiguas; estructura JSON versionada por idioma (`es`). Evitar trampa de leer respuesta en cliente (ya cubierto por autoridad en servidor).

---

### 3.5 Impostor
- **ID propuesto:** `impostor` · **Categorías:** `party`, `estrategia`, `palabras` · **Dificultad:** Media · **Motor:** DOM · **Duración media:** 5–10 min por partida.
- **Jugadores:** Mín. 3 · Óptimo 5–8 · Máx. 12 (1 impostor para 3–6 jugadores; 2 impostores para 7–12).
- **Reglas:** Todos los jugadores reciben la misma **palabra secreta** excepto el **Impostor**, que solo conoce la **categoría** (opcionalmente ni la categoría en modo difícil). Por turnos, cada jugador da una **pista de 1–2 palabras** relacionada sin ser demasiado obvio. Luego se debate brevemente y se vota quién es el impostor.
- **Condiciones de victoria:**
  - **Inocentes ganan** si expulsan al impostor y (en variante clásica) este no logra adivinar la palabra secreta en 10 s.
  - **Impostor gana** si no es el más votado o si, al ser descubierto, acierta la palabra secreta.
- **Flujo de partida:**
  `LOBBY` → `ROLE_REVEAL` (privado a cada jugador, 6 s) → `CLUE_TURNS` (orden aleatorio, 20 s/jugador; 1 o 2 vueltas) → `DISCUSSION` (45 s con chat rápido/libre o presencial) → `VOTING` (20 s, incluye *Saltar*) → `IMP_LAST_GUESS` (12 s si fue descubierto) → `REVEAL_AND_SCORE`.
- **Modo Online:** Roles y palabra secreta enviados **exclusivamente al socket de cada jugador**. En reconexión se reenvía solo el rol propio.
- **Modo Offline:** **Sí — Pass-and-Play presencial** (muy popular para jugar con amigos en persona usando un solo teléfono: cada jugador mantiene pulsado para ver su rol secreto y pasa el dispositivo).
- **Contenido / Riesgos:** Lista de 250+ palabras cotidianas agrupadas por categorías (Lugares, Comida, Deportes, Profesiones, Películas, Videojuegos). Riesgo: trolleo en chat público → recomendar salas privadas o modo de pistas rápidas en público.

---

### 3.6 Mímica relámpago
- **ID propuesto:** `mimic` · **Categorías:** `party`, `velocidad` · **Dificultad:** Fácil · **Motor:** DOM · **Duración media:** 5–10 min.
- **Jugadores:** Mín. 2 (2 equipos o todos contra todos) · Óptimo 4–10 · Máx. 16.
- **Reglas:** Adaptación ágil de charadas/tabú en dos variantes compatibles con la plataforma (sin exigir cámara obligatoria):
  - **Variante A — Presencial / Videollamada (Pass-and-Play o Sala):** un jugador recibe la palabra secreta (y 2–3 palabras prohibidas opcionales) y actúa en persona/cámara; la sala marca *¡Acertó!* / *Pasar* (60 s por turno, máx. 2–3 pases).
  - **Variante B — Mímica con Emojis (100% Online sin cámara):** el actor **solo puede usar hasta 5 emojis** para describir la película/acción/objeto en 30 s, y el resto adivina escribiendo.
- **Puntuación:** +100 pts por acierto rápido (+bonus de tiempo en Variante B); +100 pts para el actor.
- **Flujo de partida:**
  `LOBBY` (elige variante: *Presencial* o *Emoji*) → `ACT_PREP` (5 s) → `TURN_ACTIVE` (60 s presencial / 45 s emoji) → `ROUND_RESULT` → Siguiente actor → `FINAL_PODIUM`.
- **Modo Online:** Totalmente viable en Variante Emoji (solo texto/emojis) y como tarjeta sincronizada/cronómetro en Variante Presencial (cero necesidad de WebRTC/video caro en servidor).
- **Modo Offline:** **Sí (completo en Variante Presencial).** Muy útil para reuniones y familia con un solo móvil, tipo *"Heads Up / Charadas"*.
- **Contenido / Riesgos:** Packs de acciones, películas, animales y situaciones cotidianas. En Variante Emoji, restringir el selector a un teclado de emojis integrado para impedir letras/números.

---

### 3.7 Cadena de palabras
- **ID propuesto:** `wordchain` · **Categorías:** `palabras`, `velocidad`, `logica` · **Dificultad:** Media · **Motor:** DOM · **Duración media:** 3–6 min.
- **Jugadores:** Mín. 1 (solo contrarreloj) · Óptimo 2–6 · Máx. 10.
- **Reglas:** Aparece una sílaba o las últimas 1–2 letras de la palabra anterior (configurable: *última letra* = fácil, *últimas 2 letras* = medio, *sílaba final* = difícil). En su turno, el jugador debe escribir una palabra válida en español que **no se haya repetido** antes de que explote la mecha (10–12 s, reduciéndose cada ronda). Fallar o agotarse el tiempo quita 1 vida (3 vidas totales).
- **Condiciones de victoria:** Último jugador en pie (o mayor racha/puntuación en modo solo).
- **Flujo de partida:**
  `LOBBY` → `START_WORD` → `PLAYER_TURN` (12 s → baja hasta 6 s) → `CHECK_WORD` (instantáneo en servidor) → Elimina vida si falla / Pasa turno si acierta → `LAST_STANDING` → `FINAL_PODIUM`.
- **Modo Online:** El servidor valida diccionario, unicidad (`Set` de usadas normalizadas), prefijo correcto y tiempo de turno. Emite estado compacto.
- **Modo Offline:** **Sí (completo).** Reto de supervivencia contra reloj (o 2 jugadores Pass-and-Play) con diccionario español comprimido bajo demanda.
- **Contenido / Riesgos:** Lista de palabras comunes en español sin tildes (aprox. 30.000–50.000 palabras comprimidas con gzip pesan solo ~100–160 KB y se cachean en navegador). Cuidar las letras trampa (ej. `X`, `Ñ`, `Z` al final → permitir regla de fallback si no existen palabras suficientes).

---

### 3.8 Conecta 4
- **ID propuesto:** `connect4` · **Categorías:** `estrategia`, `logica` · **Dificultad:** Media · **Motor:** DOM / CSS Grid (`7×6`) · **Duración media:** 2–5 min.
- **Jugadores:** Mín. 2 · Óptimo 2 · Máx. 2 (espectadores opcionales en sala).
- **Reglas:** Tablero clásico de 7 columnas × 6 filas. Cada jugador deja caer una ficha en su turno; cae hasta la fila libre más baja. Gana quien alinee **4 fichas consecutivas** horizontal, vertical o diagonalmente. Si se llenan las 42 celdas sin 4 en línea: **Empate**.
- **Flujo de partida:**
  `LOBBY` (elige primero/aleatorio y reloj de turno: 20 s) → `TURN` (jugador clic columna) → `DROP_ANIM` (350 ms) → `CHECK_WIN` → Cambio de turno o `RESULT` (iluminando las 4 fichas ganadoras) → Revancha automática alternando primer jugador.
- **Modo Online:** Modelo perfecto `turn-based` en servidor. Cliente envía `move: { col }`; servidor verifica turno, columna no llena, aplica gravedad, detecta 4 en línea y actualiza ELO/ranking/estadísticas.
- **Modo Offline:** **Sí (completo).**
  - **Vs IA** (Fácil: aleatoria con bloqueo obvio; Media: heurística; Difícil: Minimax con poda alfa-beta profundidad 5–6).
  - **Local 2 jugadores** (mismo dispositivo).
- **Riesgos:** Ninguno grave; reutilizar la lógica pura `connect4Rules.js` idéntica en cliente (offline/predicción) y servidor (autoridad).

---

### 3.9 Reversi
- **ID propuesto:** `reversi` · **Categorías:** `estrategia`, `logica` · **Dificultad:** Difícil · **Motor:** DOM / CSS Grid (`8×8`) · **Duración media:** 4–10 min.
- **Jugadores:** Mín. 2 · Óptimo 2 · Máx. 2 (espectadores opcionales).
- **Reglas:** Tablero 8×8 con 4 fichas iniciales alternas en el centro. En cada turno el jugador debe colocar una ficha flanqueando una o más fichas rivales en línea recta (8 direcciones), volteándolas a su color. Si un jugador no tiene movimientos válidos, **pasa turno automáticamente**. Termina cuando ninguno puede mover o se llena el tablero; gana quien tenga más fichas (o empate).
- **Flujo de partida:**
  `LOBBY` → `TURN` (resalta movimientos legales opcionalmente) → `FLIP_ANIM` → Auto-check de pass / fin → `RESULT` → Revancha.
- **Modo Online:** 100% autoritativo en servidor compartiendo `reversiRules.js` entre frontend y backend.
- **Modo Offline:** **Sí (completo).**
  - **Vs IA** (Fácil, Media posicional ponderando esquinas/bordes, Difícil Minimax alfa-beta).
  - **Local 2 jugadores**.
- **Riesgos:** Mostrar siempre de forma clara los *turnos saltados* y los *movimientos válidos* para jugadores nuevos (reduce frustración).

---

### 3.10 Puzzle Rush
- **ID propuesto:** `puzzlerush` · **Categorías:** `puzzle`, `logica`, `velocidad` · **Dificultad:** Media · **Motor:** DOM o Canvas ligero · **Duración media:** 2–3 min.
- **Jugadores:** Mín. 1 (solo) · Óptimo 2–8 · Máx. 16.
- **Reglas:** Batería rápida de micro-puzzles lógicos en **90 segundos** (o modo **Supervivencia 3 errores**): secuencias numéricas, operaciones rápidas, *"encuentra el intruso"*, rotaciones/simetría de matrices pixel 3×3 y mini-circuitos Lights Out 3×3. La dificultad escala con cada acierto.
- **Puntuación:** +100 pts base + bonus por racha + tiempo restante (modo carrera a 10 puzzles). En PvP, todos resuelven **exactamente la misma secuencia** generada por `seed`.
- **Flujo de partida:**
  `LOBBY` → `COUNTDOWN` → `SOLVING` (90 s; servidor envía o valida puzzle a puzzle) → `END` → Comparativa de precisión, racha y tiempo medio por puzzle → Revancha.
- **Modo Online:** El servidor genera la secuencia con `seed` compartida, valida cada respuesta (sin mandar la solución en el payload) y emite progreso (índice actual, errores, score) en tiempo real a la sala.
- **Modo Offline:** **Sí (completo).** Generación procedural determinista en cliente sin necesitar servidor ni grandes archivos de datos.
- **Riesgos:** Garantizar matemáticamente que cada puzzle generado tenga **una única solución válida** (especialmente en secuencias y *"intruso"*).

---

### 3.11 Maze Race
- **ID propuesto:** `mazerace` · **Categorías:** `arcade`, `velocidad`, `puzzle` · **Dificultad:** Media · **Motor:** Canvas 2D · **Duración media:** 1,5–3 min (al mejor de 3 laberintos).
- **Jugadores:** Mín. 1 (contrarreloj) · Óptimo 2–6 · Máx. 8.
- **Reglas:** Todos los jugadores arrancan en la misma esquina de un laberinto pixel-art generado proceduralmente por `seed` (algoritmo *Recursive Backtracker* / *Prim*). El objetivo es llegar primero al portal de salida recogiendo opcionalmente *cristales de velocidad/atajo*. Variantes: **Clásico**, **Niebla de guerra** (solo ves radio cercano) y **Checkpoints**.
- **Flujo de partida:**
  `LOBBY` → `MAZE_PREVIEW` (2 s) → `RACING` (hasta que lleguen todos o 15 s tras el primero) → `ROUND_SCORE` → Siguiente laberinto más grande (15×11 → 21×15 → 27×19) → `FINAL_PODIUM`.
- **Modo Online:** Laberinto idéntico generado por `seed` en cliente y servidor. Los clientes mueven localmente y envían posición/input a ~10–15 Hz; el servidor valida no atravesar paredes (grid binario ligero) y orden oficial de llegada.
- **Modo Offline:** **Sí (completo).** Modo contrarreloj por medallas (Bronce/Plata/Oro) o contra un **bot fantasma** (BFS/DFS con velocidad variable y errores simulados).
- **Riesgos:** En móvil los giros en pasillos estrechos frustran → añadir *corner assist / input buffering* y D-pad / swipe táctil fluido.

---

### 3.12 Rhythm Clash
- **ID propuesto:** `rhythm` · **Categorías:** `ritmo`, `velocidad`, `accion` · **Dificultad:** Media-Difícil · **Motor:** Canvas 2D + Web Audio API · **Duración media:** 1,5–2,5 min por pista.
- **Jugadores:** Mín. 1 (solo) · Óptimo 2–4 · Máx. 8.
- **Reglas:** Notas descienden por **4 carriles** (`D / F / J / K` o flechas / touch inferior) al compás de pistas chiptune **sintetizadas localmente con Web Audio API** (cero archivos MP3 pesados ni problemas de copyright). Juicios de precisión: **PERFECT** (≤50 ms), **GREAT** (≤100 ms), **GOOD** (≤150 ms), **MISS**.
- **Puntuación:** Puntos por juicio × multiplicador de combo (hasta x4). Duelo online: gana mayor precisión/score; modo *Battle* opcional añade efecto visual de interferencia al encadenar combos x20.
- **Flujo de partida:**
  `LOBBY` (elige pista/dificultad: Fácil/Normal/Difícil) → `SYNC_START` (servidor envía `startAt` + offset de reloj estimado) → `PLAYING` (reloj basado estrictamente en `AudioContext.currentTime`) → `SCORE_SUBMIT` → `RESULTS` (precisión %, max combo, gráfica de aciertos).
- **Modo Online:** Cero envío de audio por red. Todos reproducen el mismo *chart JSON* + síntesis Web Audio local sincronizada; envían resumen de combo/score cada 1 s y resultado final validado contra el chart (máximo teórico de notas).
- **Modo Offline:** **Sí (completo).** Ideal para practicar y mejorar precisión/calibración de offset de audio.
- **Contenido / Riesgos:** Principal desafío técnico: **sincronización audio-visual y latencia de dispositivos Bluetooth**. Mitigación obligatoria: asistente de calibración de offset (`-150 ms` a `+150 ms`) guardado en `localStorage`, y usar siempre `AudioContext.currentTime` como reloj maestro (nunca `setInterval`).

---

## 4. Matriz maestra del catálogo completo (20 juegos)

| # | ID | Juego | Estado | Tipo red | Jugadores | Offline | Oleada recomendada |
|---|---|---|---|---|---|---|---|
| 1 | `nova` | Nova Strike | Existente | Async / Seed duel | 1 (2+ duel) | Sí | Fix Fase 1 · Online D |
| 2 | `memory` | Memory Grid | Existente | Turn / Seed race | 1–2 | Sí | Fix Fase 1 · Online D |
| 3 | `hyperclick` | Hyper Click | Existente | Seed duel | 1–8 | Sí | Fix Fase 1 · Online D |
| 4 | `runner` | Pixel Runner | Existente | Seed race (ghost) | 1–8 | Sí | Fix Fase 1 · Online D |
| 5 | `blocks` | Block Cascade | Existente | Realtime ligero | 1–6 | Sí | Fix Fase 1 · Online D |
| 6 | `survivor` | Void Survivor | Existente | Seed duel / Co-op | 1–4 | Sí | Fix Fase 1 · Online D |
| 7 | `circuit` | Circuit Logic | Existente | Seed race | 1–4 | Sí | Fix Fase 1 · Online D |
| 8 | `commander` | Grid Commander | Existente | Turn-based | 1–2 | Sí (IA) | Fix Fase 1 · Online D |
| 9 | `connect4` | Conecta 4 | Nuevo | Turn-based | 2 | Sí (IA + local) | **Oleada A** |
| 10 | `reversi` | Reversi | Nuevo | Turn-based | 2 | Sí (IA + local) | **Oleada A** |
| 11 | `wordchain` | Cadena de palabras | Nuevo | Turn-based | 1–10 | Sí (Solo + local) | **Oleada A** |
| 12 | `stop` | Stop / Basta | Nuevo | Party-phase | 2–12 | Parcial (Solo) | **Oleada A** |
| 13 | `trivia` | Trivia Arena | Nuevo | Party-phase | 1–20 | Sí (Solo) | **Oleada B** |
| 14 | `impostor` | Impostor | Nuevo | Party-phase | 3–12 | Sí (Pass&Play) | **Oleada B** |
| 15 | `mimic` | Mímica relámpago | Nuevo | Party-phase | 2–16 | Sí (Presencial) | **Oleada B** |
| 16 | `drawguess` | Dibuja y adivina | Nuevo | Party + Canvas sync | 2–12 | Parcial (Pizarra) | **Oleada B** |
| 17 | `telephone` | Teléfono ilustrado | Nuevo | Party-phase | 3–10 | Sí (Pass&Play) | **Oleada B** |
| 18 | `puzzlerush` | Puzzle Rush | Nuevo | Seed race | 1–16 | Sí (Solo) | **Oleada C** |
| 19 | `mazerace` | Maze Race | Nuevo | Realtime ligero | 1–8 | Sí (Bot/Solo) | **Oleada C** |
| 20 | `rhythm` | Rhythm Clash | Nuevo | Sync chart/Audio | 1–8 | Sí (Solo) | **Oleada C** |

> **Por qué este orden de oleadas:** la **Oleada A** tiene bajo consumo de servidor, reutiliza reglas puras compartibles y entrega rápido 4 clásicos multijugador muy rejugables. La **Oleada B** construye el motor de salas party (el mayor diferenciador social). La **Oleada C** aborda tiempo real, generación de laberintos y sincronización Web Audio.

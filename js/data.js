/* PIXELVERSE — data layer: sprites, icons, games, categories, achievements */
(function () {
  'use strict';

  const ICONS = {
    home: [ '...##...', '..####..', '.######.', '########', '.##..##.', '.##..##.', '.##..##.', '........' ],
    grid: [ '........', '.###.###', '.###.###', '........', '.###.###', '.###.###', '........', '........' ],
    gamepad: [ '........', '.##..##.', '########', '##.##.##', '##.##.##', '########', '.##..##.', '........' ],
    trophy: [ '.######.', '#.####.#', '#.####.#', '.######.', '..####..', '...##...', '...##...', '..####..' ],
    medal: [ '.######.', '##....##', '#..##..#', '#..##..#', '##....##', '.######.', '...##...', '..####..' ],
    heart: [ '.##..##.', '########', '########', '.######.', '..####..', '...##...', '....#...', '........' ],
    user: [ '..####..', '..####..', '...##...', '.######.', '########', '##....##', '##....##', '........' ],
    users: [ '.##..##.', '.##..##.', '........', '.######.', '.#.##.#.', '.######.', '.##..##.', '.##..##.' ],
    gear: [ '..#..#..', '.######.', '.######.', '##.##.##', '##.##.##', '.######.', '.######.', '..#..#..' ],
    search: [ '.#####..', '##...##.', '#.....#.', '#.....#.', '##...##.', '.#####.#', '......##', '.......#' ],
    play: [ '..#.....', '..##....', '..###...', '..####..', '..####..', '..###...', '..##....', '..#.....' ],
    star: [ '...##...', '...##...', '########', '.######.', '..####..', '.##..##.', '##....##', '........' ],
    clock: [ '..####..', '.#....#.', '#..#...#', '#..##..#', '#......#', '.#....#.', '..####..', '........' ],
    fire: [ '...#....', '..##.#..', '..####..', '.######.', '.######.', '########', '.######.', '..####..' ],
    lock: [ '..####..', '..#..#..', '..####..', '.######.', '.##..##.', '.##..##.', '.######.', '........' ],
    check: [ '......#.', '.....##.', '....##..', '#..##...', '.##.....', '.#......', '........', '........' ],
    bolt: [ '...####.', '..####..', '.####...', '######..', '..####..', '.####...', '####....', '.##.....' ],
    left: [ '......##', '.....##.', '....##..', '...##...', '....##..', '.....##.', '......##', '........' ],
    right: [ '##......', '.##.....', '..##....', '...##...', '..##....', '.##.....', '##......', '........' ],
    pause: [ '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '........' ],
    restart: [ '..####..', '.#....#.', '#..##..#', '#..##..#', '#......#', '.#....##', '..#####.', '........' ],
    close: [ '#.....#.', '.#...#..', '..#.#...', '...#....', '..#.#...', '.#...#..', '#.....#.', '........' ],
    sound: [ '....#...', '...##..#', '..###..#', '.#####.#', '.#####.#', '..###..#', '...##..#', '....#...' ],
    music: [ '.....##.', '.....##.', '.....##.', '....##..', '...##...', '..###...', '..##....', '........' ],
    palette: [ '..####..', '.#....#.', '#..##..#', '#.#..#.#', '#..##..#', '.#....#.', '..####..', '........' ],
    plus: [ '...#....', '...#....', '...#....', '########', '...#....', '...#....', '...#....', '........' ],
    brain: [ '..####..', '.######.', '##.##.##', '#.#..#.#', '##.##.##', '.######.', '..####..', '........' ],
    circuit: [ '.######.', '.#....#.', '.#.##.#.', '.#.##.#.', '.#....#.', '.######.', '..#..#..', '..#..#..' ],
    flag: [ '.##.....', '.####...', '.######.', '.##.....', '.##.....', '.##.....', '.##.....', '........' ],
    runner: [ '...##...', '..####..', '...##...', '.######.', '##.##.##', '...##...', '..##.##.', '.##...##' ],
    blocks: [ '........', '.##..##.', '.##..##.', '........', '.##..##.', '.##..##.', '........', '........' ],
    skull: [ '.######.', '########', '#.##.##.', '#.##.##.', '########', '.##..##.', '..#..#..', '........' ],
    shield: [ '.######.', '##....##', '##.##.##', '##.##.##', '##....##', '.######.', '..####..', '........' ],
    spark: [ '...#....', '.#.#....', '...#..##', '##...#..', '...#....', '.#.#..#.', '...#....', '........' ],
    expand: [ '##....##', '#......#', '........', '........', '........', '........', '#......#', '##....##' ],
    down: [ '........', '........', '##....##', '.##..##.', '..####..', '...##...', '........', '........' ],
    mute: [ '...#....', '..##..#.', '.###...#', '####.#.#', '####.#.#', '.###...#', '..##..#.', '...#....' ],
    copy: [ '######..', '#....#..', '#.##.#..', '#....#..', '#..#####', '#..#...#', '####...#', '...#####' ],
    door: [ '..####..', '..#..#..', '..#..#..', '..#.##..', '..#..#..', '..#..#..', '..#..#..', '..####..' ],
    crown: [ '#......#', '##....##', '##.##.##', '########', '########', '.######.', '........', '........' ],
    wifi: [ '..####..', '.######.', '##....##', '........', '..####..', '.#....#.', '........', '...#....' ]
  };

  const SPRITES = {
    shipArt: {
      palette: { c: '#22e6ff', m: '#ff2bd6', w: '#e9f7ff', y: '#ffe93c' },
      map: [
        '................', '.......cc.......', '......cccc......', '......cmmc......',
        '.....ccmmcc.....', '.....cccccc.....', '....cccccccc....', '...ccwwwwwwcc...',
        '...cwwwwwwwwc...', '..ccwwwwwwwwcc..', '..cccccccccccc..', '...cccccccccc...',
        '....cc.cc.cc....', '....m..yy..m....', '...yy..yy..yy...', '..y.y..yy..y.y..'
      ]
    },
    brainArt: {
      palette: { p: '#ff2bd6', l: '#ff8fe8', c: '#22e6ff' },
      map: [
        '................', '....pppppppp....', '..ppllppppllpp..', '.ppllppppppllpp.',
        '.ppppccccccpppp.', 'ppppccllccccpppp', 'pppccllllccccppp', 'pppccllllccccppp',
        'ppppccllccccpppp', '.ppppccccccpppp.', '.pppppppppppppp.', '..pppppppppppp..',
        '...pppppppppp...', '....pppppppp....', '.....pppppp.....', '................'
      ]
    },
    boltArt: {
      palette: { y: '#ffe93c', o: '#ff7a2f', w: '#fffbe0' },
      map: [
        '................', '........yyyy....', '.......yyyyy....', '......yyyyy.....',
        '.....yyyyy......', '....yyyyy.......', '...yyyyyyyyyy...', '..yyyyyyyyyyy...',
        '.....yyyyy......', '....yyyyy.......', '...yyyyy........', '..yyyyy.........',
        '..yyyy..........', '.yyyy...........', '.yyy............', '................'
      ]
    },
    runnerArt: {
      palette: { c: '#22e6ff', m: '#ff2bd6', w: '#ffffff', k: '#0a0c1c' },
      map: [
        '................', '......cccc......', '.....cccccc.....', '.....cwwwwc.....',
        '.....cwkwwc.....', '.....cwwwwc.....', '......cccc......', '....cccccccc....',
        '...mccccccccm...', '...mccccccccm...', '....cccccccc....', '....ccc..ccc....',
        '....cc....cc....', '...cc......cc...', '..cc........cc..', '................'
      ]
    },
    blocksArt: {
      palette: { c: '#22e6ff', m: '#ff2bd6', y: '#ffe93c', l: '#9dff3c', p: '#9d4dff', o: '#ff7a2f' },
      map: [
        '................', '................', '..cccc....yyyy..', '..cccc....yyyy..',
        '..cccc..mm..mm..', '..cccc..mm..mm..', '..llllllmmllmm..', '..llllllmmllmm..',
        '..ll..pppppppp..', '..ll..pppppppp..', '..ll..pp..oo....', '..ll..pp..oo....',
        '..oooooooooooo..', '..oooooooooooo..', '................', '................'
      ]
    },
    alienArt: {
      palette: { l: '#9dff3c', k: '#0a0c1c', r: '#ff2bd6' },
      map: [
        '................', '....llllllll....', '..llllllllllll..', '.llllllllllllll.',
        '.llllllllllllll.', '.llkkllllllkkll.', '.llkkllllllkkll.', '.llllllllllllll.',
        '.lllllkkkklllll.', '.llllkrrrrkllll.', '..llllkkkkllll..', '..llllllllllll..',
        '...llllllllll...', '....llllllll....', '.....llllll.....', '................'
      ]
    },
    chipArt: {
      palette: { c: '#22e6ff', g: '#9dff3c', k: '#0a0c1c', y: '#ffe93c' },
      map: [
        '................', '...kkkkkkkkkk...', '..kkggggggggkk..', '..kgkkkkkkkkgk..',
        '..kgkcccccckgk..', '..kgkcyyyyckgk..', '..kgkcyyyyckgk..', '..kgkcccccckgk..',
        '..kgkkkkkkkkgk..', '..kkggggggggkk..', '...kkkkkkkkkk...', '..k..k....k..k..',
        '.k..k......k..k.', 'k..k........k..k', '................', '................'
      ]
    },
    flagArt: {
      palette: { c: '#22e6ff', m: '#ff2bd6', k: '#0a0c1c', y: '#ffe93c' },
      map: [
        '................', '..kk............', '..kkkkkkkkkk....', '..kkcccccccck...',
        '..kkcccccccck...', '..kkkkkkkkkk....', '..kk............', '..kk............',
        '..kk............', '..kk............', '..kk............', '..kk............',
        '..kk............', '..kk............', '..kk............', '................'
      ]
    },
    robot: {
      palette: { c: '#22e6ff', m: '#ff2bd6', w: '#e9f7ff', k: '#0a0c1c', y: '#ffe93c' },
      map: [
        '................', '....cccccccc....', '...cccccccccc...', '..ccmmmmmmmmcc..',
        '..ccmmmmmmmmcc..', '..ccwwmmmmwwcc..', '..ccwkmmmmkwcc..', '..ccmmmmmmmmcc..',
        '...cccccccccc...', '....cmmmmmmc....', '...cccccccccc...', '..ccwwccccwwcc..',
        '..cc..cccc..cc..', '..cc..c..c..cc..', '......c..c......', '................'
      ]
    },
    ninja: {
      palette: { k: '#0a0c1c', m: '#ff2bd6', w: '#e9f7ff', c: '#22e6ff' },
      map: [
        '................', '....kkkkkkkk....', '...kkkkkkkkkk...', '..kkkkkkkkkkkk..',
        '..kkmmmmmmmmkk..', '..kkmmmmmmmmkk..', '..kkwkkkkkkwkk..', '..kkwkkkkkkwkk..',
        '..kkkkkkkkkkkk..', '...kkkkkkkkkk...', '..kkkkkkkkkkkk..', '..kkkkmmmmkkkk..',
        '...kkkkkkkkkk...', '....kk....kk....', '....kk....kk....', '................'
      ]
    },
    knight: {
      palette: { c: '#9d4dff', w: '#e9f7ff', y: '#ffe93c', k: '#0a0c1c' },
      map: [
        '................', '......cccc......', '.....cccccc.....', '....ccwwwwcc....',
        '....ccwkwwcc....', '....ccwwwwcc....', '.....cccccc.....', '....cccccccc....',
        '...cccccccccc...', '..cccccccccccc..', '..ccyyccccyycc..', '..cccccccccccc..',
        '...cccccccccc...', '....cc....cc....', '....cc....cc....', '................'
      ]
    }
  };

  const CATEGORIES = [
    { id: 'accion', name: 'Acción', icon: 'bolt', color: '#FF6B5B', desc: 'Reflejos y adrenalina', world: 'accion' },
    { id: 'arcade', name: 'Arcade', icon: 'gamepad', color: '#2AD4E8', desc: 'Clásicos infinitos', world: 'accion' },
    { id: 'logica', name: 'Lógica', icon: 'circuit', color: '#7EE081', desc: 'Engaña a tu mente', world: 'mente' },
    { id: 'memoria', name: 'Memoria', icon: 'brain', color: '#C06CFF', desc: 'Recuerda cada patrón', world: 'mente' },
    { id: 'velocidad', name: 'Velocidad', icon: 'clock', color: '#FFC857', desc: 'Más rápido que el reloj', world: 'accion' },
    { id: 'estrategia', name: 'Estrategia', icon: 'flag', color: '#9E7BFF', desc: 'Piensa antes de actuar', world: 'mente' },
    { id: 'plataformas', name: 'Plataformas', icon: 'runner', color: '#5CE6A0', desc: 'Salta y corre', world: 'accion' },
    { id: 'supervivencia', name: 'Supervivencia', icon: 'shield', color: '#8BE25A', desc: 'Aguanta hasta el final', world: 'accion' },
    { id: 'puzzle', name: 'Puzzle', icon: 'blocks', color: '#FF7F3E', desc: 'Encaja las piezas', world: 'mente' },
    { id: 'party', name: 'Fiesta', icon: 'users', color: '#FFC857', desc: 'Juega con amigos', world: 'social' },
    { id: 'palabras', name: 'Palabras', icon: 'spark', color: '#FF6B5B', desc: 'Ingenio y vocabulario', world: 'social' },
    { id: 'dibujo', name: 'Dibujo', icon: 'palette', color: '#FF6B9D', desc: 'Dibuja y adivina', world: 'social' },
    { id: 'trivia', name: 'Trivia', icon: 'trophy', color: '#9E7BFF', desc: 'Cultura y preguntas', world: 'social' },
    { id: 'ritmo', name: 'Ritmo', icon: 'music', color: '#5CE6A0', desc: 'Próximamente en el salón', world: 'proximo' }
  ];

  const GAMES = [
    {
      id: 'nova', title: 'NOVA STRIKE', tagline: 'La última nave contra una invasión infinita.',
      desc: 'El sector 7 ha caído. Eres el piloto de la Nova-9, la única nave capaz de atravesar la tormenta de asteroides y detener el enjambre. Esquiva, dispara y encadena destrucciones para sobrevivir 60 segundos de caos astral.',
      categories: ['arcade', 'accion'], color: '#2AD4E8', color2: '#FF6B9D', sprite: 'shipArt',
      coverThumb: 'assets/covers/nova-thumb.jpg', coverHero: 'assets/covers/nova-hero.jpg',
      difficulty: 'Media', diff: 2, rating: 4.8, plays: 128400, released: '2026-09-14',
      featured: true, badge: 'DESTACADO', controls: ['← → / A D — mover', 'ESPACIO / CLIC — disparar', 'P — pausa'],
      tip: 'Mantén el disparo pulsado y elimina primero a los enemigos grandes.'
    },
    {
      id: 'memory', title: 'MEMORY GRID', tagline: 'Encuentra las parejas antes de que el sistema se corrompa.',
      desc: 'Una matriz de datos ha perdido su sincronización. Voltea los nodos y empareja los símbolos para restaurar el núcleo. Cada error consume tiempo; cada acierto estabiliza la red. ¿Podrás recordar el patrón completo?',
      categories: ['memoria', 'logica'], color: '#C06CFF', color2: '#2AD4E8', sprite: 'brainArt',
      coverThumb: 'assets/covers/memory-thumb.jpg', coverHero: 'assets/covers/memory-hero.jpg',
      difficulty: 'Fácil', diff: 1, rating: 4.6, plays: 96400, released: '2026-08-02',
      featured: true, badge: 'CLÁSICO', controls: ['CLIC — voltear nodo', 'Encuentra las 8 parejas', 'P — pausa'],
      tip: 'Empieza por las esquinas: son las posiciones más fáciles de recordar.'
    },
    {
      id: 'hyperclick', title: 'HYPER CLICK', tagline: 'Velocidad pura. Un objetivo. Treinta segundos.',
      desc: 'El reactor necesita pulsos de energía precisos. Golpea los orbes luminosos, evita las bombas rojas y mantén el combo para multiplicar tu puntuación antes de que el tiempo llegue a cero.',
      categories: ['velocidad', 'accion'], color: '#FFC857', color2: '#FF6B35', sprite: 'boltArt',
      coverThumb: 'assets/covers/hyperclick.svg', coverHero: 'assets/covers/hyperclick.svg',
      difficulty: 'Media', diff: 2, rating: 4.7, plays: 142800, released: '2026-10-01',
      featured: true, badge: 'REFLEJOS', controls: ['CLIC / TAP — golpear orbe', 'Evita los orbes rojos', 'Encadena para subir el combo'],
      tip: 'No persigas cada orbe: prioriza los que están cerca de tu cursor.'
    },
    {
      id: 'runner', title: 'PIXEL RUNNER', tagline: 'Corre sin fin por la autopista de datos.',
      desc: 'La ciudad sintética se desmorona bajo tus pies. Salta los obstáculos, acelera y aguanta todo lo que puedas. La distancia es tu única salida y cada segundo cuenta.',
      categories: ['plataformas', 'arcade'], color: '#5CE6A0', color2: '#2AD4E8', sprite: 'runnerArt',
      coverThumb: 'assets/covers/runner-thumb.jpg', coverHero: 'assets/covers/runner-hero.jpg',
      difficulty: 'Media', diff: 2, rating: 4.5, plays: 87500, released: '2026-07-19',
      featured: false, badge: 'ARCADE', controls: ['ESPACIO / ↑ / CLIC — saltar', 'La velocidad aumenta con la distancia', 'P — pausa'],
      tip: 'Salta tarde: la altura del salto es fija, pero el momento lo es todo.'
    },
    {
      id: 'blocks', title: 'BLOCK CASCADE', tagline: 'Encaja las piezas. Limpia líneas. No colapses.',
      desc: 'Piezas de energía caen desde la red. Rótalas, encájalas y completa líneas para liberar el núcleo. Cada nivel acelera la caída; un solo bloque mal colocado puede terminar la partida.',
      categories: ['puzzle', 'logica'], color: '#FF7F3E', color2: '#FFC857', sprite: 'blocksArt',
      coverThumb: 'assets/covers/blocks-thumb.jpg', coverHero: 'assets/covers/blocks-hero.jpg',
      difficulty: 'Difícil', diff: 3, rating: 4.9, plays: 156200, released: '2026-06-11',
      featured: true, badge: 'TOP RATED', controls: ['← → — mover', '↑ — rotar', '↓ — bajar', 'ESPACIO — caída instantánea', 'C / SHIFT — reservar pieza'],
      tip: 'Deja siempre una columna libre para las piezas largas.'
    },
    {
      id: 'survivor', title: 'VOID SURVIVOR', tagline: 'Sobrevive 60 segundos al vacío que devora todo.',
      desc: 'Atrapado en una simulación corrupta, tu única defensa es moverte. Las criaturas del vacío te rodean y tu arma dispara sola al enemigo más cercano. Aguanta sesenta segundos y escapa.',
      categories: ['supervivencia', 'accion'], color: '#8BE25A', color2: '#B54CFF', sprite: 'alienArt',
      coverThumb: 'assets/covers/survivor-thumb.jpg', coverHero: 'assets/covers/survivor-hero.jpg',
      difficulty: 'Difícil', diff: 3, rating: 4.7, plays: 73300, released: '2026-10-08',
      featured: false, badge: 'INTENSO', controls: ['WASD / FLECHAS — mover', 'Disparo automático', 'P — pausa'],
      tip: 'Muévete en círculos amplios: los enemigos se agrupan y se vuelven predecibles.'
    },
    {
      id: 'circuit', title: 'CIRCUIT LOGIC', tagline: 'Restaura la red encendiendo todos los nodos.',
      desc: 'Un pulso corrupto ha apagado la red de energía. Cada nodo que activas altera también a sus vecinos. Encuentra la secuencia correcta y devuelve la luz al sistema antes de que se agote el tiempo.',
      categories: ['logica', 'puzzle'], color: '#2AD4E8', color2: '#7EE081', sprite: 'chipArt',
      coverThumb: 'assets/covers/circuit.svg', coverHero: 'assets/covers/circuit.svg',
      difficulty: 'Difícil', diff: 3, rating: 4.6, plays: 61800, released: '2026-09-28',
      featured: false, badge: 'MENTAL', controls: ['CLIC — activar nodo', 'Activa los 5 vecinos en cruz', 'Objetivo: encender todos'],
      tip: 'Resuelve desde las esquinas hacia el centro; los cambios se propagan.'
    },
    {
      id: 'commander', title: 'GRID COMMANDER', tagline: 'Conquista el tablero antes que la IA.',
      desc: 'Dos inteligencias compiten por el control de la cuadrícula. Reclama celdas, captura nodos de energía y bloquea a la IA. Al llenarse el tablero, quien controle más energía gana la partida.',
      categories: ['estrategia', 'logica'], color: '#8A6BFF', color2: '#38C6FF', sprite: 'flagArt',
      coverThumb: 'assets/covers/commander-thumb.jpg', coverHero: 'assets/covers/commander-hero.jpg',
      difficulty: 'Media', diff: 2, rating: 4.4, plays: 52900, released: '2026-08-21',
      featured: false, badge: 'TÁCTICO', controls: ['CLIC — reclamar celda', 'Los nodos amarillos valen doble', 'La IA responde tras cada turno'],
      tip: 'Corta las líneas de la IA antes de expandirte: el territorio vale más que la cantidad.'
    },
    {
      id: 'stop', title: 'STOP / BASTA', tagline: 'La letra manda: escribe una respuesta por categoría antes de que alguien grite ¡BASTA!',
      desc: 'Una letra, cinco categorías y un reloj en contra. Escribe nombre, animal, ciudad o país, comida y objeto que empiecen por la letra sorteada. Cuando alguien grite ¡BASTA! solo quedan unos segundos para terminar, y después empieza la validación: impugna las respuestas dudosas de tus rivales y defiende las tuyas.',
      categories: ['party', 'palabras', 'velocidad'], color: '#FFC857', color2: '#FF6B5B', sprite: 'flagArt',
      coverThumb: 'assets/covers/stop.svg', coverHero: 'assets/covers/stop.svg',
      difficulty: 'Media', diff: 2, rating: 4.8, plays: 48200, released: '2026-11-10',
      featured: true, badge: 'PARTY 2–12',
      controls: ['TECLADO — escribe una respuesta por categoría', 'ENTER — pasar a la siguiente categoría', '¡BASTA! — cerrar la ronda (quedan 10 s)', 'CLIC — impugnar respuestas dudosas en la validación'],
      tip: 'No lo pienses demasiado: una respuesta válida siempre puntúa más que dejar el hueco vacío.',
      rules: [
        'Se juegan 5 rondas. Cada ronda sortea una letra y debes escribir una respuesta de cada categoría (NOMBRE, ANIMAL, CIUDAD O PAÍS, COMIDA y OBJETO) que empiece por esa letra y tenga al menos 2 letras.',
        'En online, cualquiera puede pulsar ¡BASTA! para cerrar la ronda: aún quedan 10 segundos para terminar de escribir. Si nadie lo pulsa, la ronda se cierra a los 60 segundos.',
        'En online, durante la validación los demás jugadores pueden impugnar respuestas dudosas. Una respuesta se rechaza si la impugnan al menos la mitad + 1 de los demás jugadores.',
        'Puntuación por categoría: 100 pts si es válida y única, 50 pts si es válida pero se repite con otro jugador y 0 pts si está vacía, no empieza por la letra, es demasiado corta o resulta impugnada.',
        'Bonus: quien pulsó ¡BASTA! suma 20 pts extra si sus 5 respuestas son válidas. En online gana quien más puntos acumule tras 5 rondas. En solitario juegas 5 rondas de 30 segundos y ganas al llegar a 1.300 pts.'
      ],
      solo: true, online: true, minPlayers: 2, maxPlayers: 12
    },
    {
      id: 'trivia', title: 'TRIVIA ARENA', tagline: 'Diez preguntas, un reloj y una racha que multiplica tus puntos.',
      desc: 'Demuestra cuánto sabes y demuestra que lo sabes rápido. Diez preguntas de cultura general con cuatro opciones y quince segundos para responder. La velocidad y las rachas de aciertos multiplican tus puntos, pero un solo fallo rompe la cadena. En online, la respuesta correcta solo se revela cuando todos han respondido o se agota el tiempo.',
      categories: ['trivia', 'party', 'velocidad'], color: '#9E7BFF', color2: '#2AD4E8', sprite: 'brainArt',
      coverThumb: 'assets/covers/trivia.svg', coverHero: 'assets/covers/trivia.svg',
      difficulty: 'Media', diff: 2, rating: 4.7, plays: 39100, released: '2026-11-14',
      featured: true, badge: 'QUIZ SHOW',
      controls: ['CLIC — elegir respuesta', '1–4 / A–D — elegir respuesta', '15 s por pregunta', 'Responde rápido: la velocidad suma puntos'],
      tip: 'No arriesgues al azar si dudas: fallar rompe la racha y las rachas largas valen hasta ×1,5.',
      rules: [
        'Cada partida tiene 10 preguntas de cultura general repartidas por categorías. Cada pregunta muestra 4 opciones y un reloj de 15 segundos.',
        'Puntuación por acierto: 500 pts base + hasta 500 pts de velocidad según lo rápido que respondas, multiplicado por tu racha (×1,1 desde 2 aciertos seguidos, ×1,25 desde 3 y ×1,5 desde 5).',
        'Fallar o quedarse sin tiempo rompe la racha y otorga 0 pts. La respuesta correcta nunca se muestra antes de tiempo: se revela cuando todos los jugadores conectados responden o al agotarse el reloj.',
        'En online gana quien más puntos sume tras las 10 preguntas. En solitario respondes las 10 preguntas y ganas si aciertas al menos 7.'
      ],
      solo: true, online: true, minPlayers: 2, maxPlayers: 12
    },
    {
      id: 'connect4', title: 'CONECTA 4', tagline: 'Suelta fichas, bloquea a tu rival y alinea cuatro antes de que se agote tu turno.',
      desc: 'El clásico de estrategia llega con reloj: tablero de 7 columnas por 6 filas, fichas que caen hasta la casilla libre más baja y un turno de 25 segundos. Alinea cuatro en horizontal, vertical o diagonal. En online el servidor valida cada jugada, detecta las líneas de cuatro y suelta una ficha automática si dejas pasar el tiempo.',
      categories: ['estrategia', 'logica', 'party'], color: '#2AD4E8', color2: '#FFC857', sprite: 'blocksArt',
      coverThumb: 'assets/covers/connect4-thumb.jpg', coverHero: 'assets/covers/connect4-hero.jpg',
      difficulty: 'Media', diff: 2, rating: 4.6, plays: 44800, released: '2026-11-18',
      featured: false, badge: 'DUELO 1v1',
      controls: ['CLIC — soltar ficha en la columna', '1–7 — soltar ficha en esa columna', '25 s por turno (si se agota, se suelta una ficha automática)', 'P — pausa (solo en solitario)'],
      tip: 'Controla la columna central y vigila las tres en raya del rival: bloquéalas antes de crear la tuya.',
      rules: [
        'Tablero de 7 columnas × 6 filas. Los jugadores se turnan para soltar una ficha y esta cae hasta la casilla libre más baja de la columna.',
        'Las fichas no se mueven ni se saltan. Una columna llena no admite jugadas: elige otra.',
        'Gana quien alinee cuatro fichas en línea (horizontal, vertical o diagonal). Si el tablero se llena sin una línea de cuatro, es empate.',
        'Online: 2 jugadores y 25 segundos por turno. Si se agota el tiempo, el servidor suelta una ficha automáticamente en una columna válida.',
        'Puntuación: 1000 pts por victoria, 500 por empate y 100 por derrota. Si un jugador abandona, el otro gana automáticamente.',
        'Solitario: empiezas tú (ficha azul) contra una IA que responde tras cada jugada; ganas 1000 pts si haces cuatro en línea.'
      ],
      solo: true, online: true, minPlayers: 2, maxPlayers: 2
    },
    {
      id: 'drawguess', title: 'DIBUJA Y ADIVINA', tagline: 'Una palabra secreta, sesenta segundos de lienzo y un montón de adivinadores.',
      desc: 'Un jugador ve una palabra secreta y tiene sesenta segundos para dibujarla en el lienzo. El resto mira los trazos en tiempo real y escribe sus respuestas: cuanto antes acierten, más puntos suman. Cada ronda cambia de dibujante y la palabra solo se revela cuando termina. En online el servidor elige las palabras, valida cada trazo y reparte los puntos.',
      categories: ['party', 'dibujo', 'velocidad'], color: '#FF6B9D', color2: '#2AD4E8', sprite: 'robot',
      coverThumb: 'assets/covers/drawguess-thumb.jpg', coverHero: 'assets/covers/drawguess-hero.jpg',
      difficulty: 'Fácil', diff: 1, rating: 4.7, plays: 41800, released: '2026-12-02',
      featured: true, badge: 'DIBUJO EN VIVO',
      controls: ['CLIC / ARRASTRA — dibujar en el lienzo', 'CLIC — elegir palabra y color', 'DESHACER / BORRAR — corregir el dibujo', 'ENTER — enviar respuesta'],
      tip: 'Dibuja lo esencial primero: los aciertos rápidos valen más y cada acierto extra suma al dibujante.',
      rules: [
        'Cada ronda tiene un dibujante y el resto adivina. El dibujante elige en secreto una de 3 palabras (15 s): si no elige a tiempo, se le asigna una automáticamente.',
        'Con la palabra elegida, el dibujante tiene 60 segundos para dibujarla en el lienzo. Solo el dibujante ve la palabra y puede dibujar, deshacer o borrar; los demás ven los trazos en directo y nunca ven la palabra hasta la revelación.',
        'Los adivinadores pueden intentarlo tantas veces como quieran. Al acertar, la ronda termina para todos y se revela la palabra, el dibujo y los puntos.',
        'Puntuación: 300 pts base por acierto + hasta 200 pts según la velocidad (más rápido = más puntos). El dibujante suma 150 pts por cada jugador que acierte.',
        'Se juegan min(jugadores, 4) rondas: cada jugador dibuja una vez y, si hay más de 4, se rotan los turnos. Tras cada ronda hay 5 segundos de revelación y la siguiente empieza automáticamente.',
        'Gana quien más puntos acumule al terminar todas las rondas. Si un jugador abandona, se cierra la ronda y se recolocan los turnos; si queda un solo jugador activo, la partida termina y los abandonos cuentan como DNF.'
      ],
      solo: false, online: true, minPlayers: 2, maxPlayers: 8
    },
    {
      id: 'telephone', title: 'TELÉFONO ILUSTRADO', tagline: 'Dibuja lo que lees, adivina lo que ves y mira cómo se transforma la cadena.',
      desc: 'El mensaje viaja de jugador en jugador: uno dibuja un reto, el siguiente adivina qué es, otro dibuja esa respuesta y el siguiente la interpreta. Cada paso alterna dibujo y adivinanza hasta completar todas las cadenas. Al final se revela cada cadena completa con todos sus pasos y puntos. En online el servidor valida los trazos, guarda los borradores y calcula la puntuación.',
      categories: ['party', 'dibujo', 'palabras'], color: '#2AD4E8', color2: '#7EE081', sprite: 'ninja',
      coverThumb: 'assets/covers/telephone.svg', coverHero: 'assets/covers/telephone.svg',
      difficulty: 'Fácil', diff: 1, rating: 4.8, plays: 38400, released: '2026-12-06',
      featured: true, badge: 'CADENA CREATIVA',
      controls: ['CLIC / ARRASTRA — dibujar en el lienzo', 'DESHACER / BORRAR — corregir el dibujo', 'ENTER — enviar dibujo o respuesta', 'La cadena avanza cuando todos envían'],
      tip: 'No intentes ser perfecto: un dibujo claro y rápido vale más que uno bonito que se queda sin enviar.',
      rules: [
        'Cada cadena empieza con un reto distinto para cada jugador. Los pasos se alternan entre dibujo (60 s) y adivinanza (40 s), y cada jugador recibe el trabajo del anterior.',
        'En los pasos de dibujo ves el reto (o la respuesta que escribió el jugador anterior) y lo dibujas en el lienzo. Puedes deshacer, borrar y enviar cuando quieras; tu borrador se autoguarda cada pocos segundos.',
        'En los pasos de adivinanza ves el dibujo anterior (o un aviso si quedó en blanco) y escribes qué crees que es. Tu borrador de texto también se guarda.',
        'Puntuación: +100 pts por un dibujo no vacío; +100 pts por una respuesta válida, +300 si es muy parecida a la idea original y +600 si es exacta. Un dibujo o respuesta en blanco suma 0.',
        'Cuando todos envían o se agota el tiempo, se pasa al siguiente paso (se usa el último borrador de dibujo guardado). Al completar todos los pasos se revelan todas las cadenas completas con sus puntos.',
        'En la revelación puedes pulsar «Estoy listo» para acelerar el final (máximo 10 s). Si un jugador abandona la partida, esta termina y se muestran los resultados.'
      ],
      solo: false, online: true, minPlayers: 2, maxPlayers: 8
    },
    {
      id: 'impostor', title: 'IMPOSTOR', tagline: 'Todos conocen la palabra… menos uno. Da pistas, observa y vota antes de que te engañen.',
      desc: 'La tripulación comparte una palabra secreta; el impostor solo conoce la categoría. Por turnos, cada jugador da una pista sin poder decir la palabra y todos intentan detectar quién está improvisando. Después llega la votación secreta: si expulsan al impostor gana la tripulación; si hay empate o nadie vota, el impostor sobrevive. En online las pistas y los votos se validan en el servidor.',
      categories: ['party', 'logica', 'palabras'], color: '#FF5C72', color2: '#9E7BFF', sprite: 'alienArt',
      coverThumb: 'assets/covers/impostor.svg', coverHero: 'assets/covers/impostor.svg',
      difficulty: 'Media', diff: 2, rating: 4.8, plays: 46200, released: '2026-12-10',
      featured: true, badge: 'DEDUCCIÓN',
      controls: ['TECLADO — escribe tu pista y pulsa ENTER', 'CLIC — votar a un sospechoso', 'El voto es secreto y se puede cambiar', '25 s por pista · 30 s de votación'],
      tip: 'Como tripulación, desconfía de las pistas demasiado vagas; como impostor, repite el estilo de los demás sin decir la palabra.',
      rules: [
        'Se reparte 1 impostor aleatorio y una palabra secreta con su categoría. La tripulación ve la palabra; el impostor solo ve la categoría y nunca ve la palabra hasta el resultado.',
        'Ronda de pistas: por turnos (orden aleatorio, 25 s cada uno) cada jugador escribe una pista. No se puede escribir la palabra secreta ni su raíz; si se agota el tiempo se registra «SIN PISTA» y pasa el turno.',
        'Votación secreta (30 s): nadie puede votarse a sí mismo y cada jugador puede cambiar su voto mientras no vote todo el mundo. Nadie ve los votos ajenos hasta el resultado.',
        'Resultado: si el más votado es el impostor (sin empate), la tripulación gana. Si hay empate o nadie vota, el impostor sobrevive y gana.',
        'Puntuación: tripulación +500 pts si gana (+100 extra si votó al impostor); impostor +1.000 pts si sobrevive. Si el impostor abandona, la tripulación gana; si quedan menos de 3 jugadores activos, la partida termina y gana el impostor.',
        'Tras el resultado se revela la palabra, el impostor y los votos durante 6 segundos o hasta que todos pulsen «Estoy listo».'
      ],
      solo: false, online: true, minPlayers: 3, maxPlayers: 8
    }
  ];
  /* Defaults for the original catalogue: they keep solo mode and have no online engine yet. */
  GAMES.forEach(g => {
    if (g.online === undefined) g.online = false;
    if (g.solo === undefined) g.solo = true;
  });

  const ACHIEVEMENTS = [
    { id: 'first', title: 'PRIMER SALTO', desc: 'Juega tu primer minijuego.', icon: 'play', color: '#2AD4E8', xp: 60, group: 'general', rarity: 'comun' },
    { id: 'explorer', title: 'EXPLORADOR', desc: 'Descubre 5 juegos distintos.', icon: 'grid', color: '#7EE081', xp: 90, group: 'general', rarity: 'comun' },
    { id: 'score1000', title: 'PUNTUACIÓN MAESTRA', desc: 'Consigue 1.000 puntos en un juego.', icon: 'star', color: '#FFC857', xp: 120, group: 'general', rarity: 'raro' },
    { id: 'score5000', title: 'LEYENDA', desc: 'Consigue 5.000 puntos en un juego.', icon: 'trophy', color: '#FF7F3E', xp: 250, group: 'general', rarity: 'holo' },
    { id: 'collector', title: 'COLECCIONISTA', desc: 'Guarda 3 juegos en favoritos.', icon: 'heart', color: '#FF6B9D', xp: 80, group: 'coleccion', rarity: 'comun' },
    { id: 'survivor', title: 'SUPERVIVIENTE', desc: 'Completa una partida de Void Survivor.', icon: 'shield', color: '#8BE25A', xp: 180, group: 'arcade', rarity: 'epico' },
    { id: 'circuit', title: 'INGENIERO', desc: 'Resuelve Circuit Logic.', icon: 'circuit', color: '#2AD4E8', xp: 180, group: 'arcade', rarity: 'epico' },
    { id: 'memory', title: 'MEMORIA DE ACERO', desc: 'Completa Memory Grid.', icon: 'brain', color: '#C06CFF', xp: 150, group: 'arcade', rarity: 'raro' },
    { id: 'combo10', title: 'COMBO x10', desc: 'Alcanza un combo x10 en Hyper Click.', icon: 'bolt', color: '#FFC857', xp: 140, group: 'arcade', rarity: 'raro' },
    { id: 'level5', title: 'NIVEL 5', desc: 'Alcanza el nivel 5 de jugador.', icon: 'crown', color: '#9E7BFF', xp: 200, group: 'general', rarity: 'epico' },
    { id: 'marathon', title: 'MARATONISTA', desc: 'Juega 10 partidas en total.', icon: 'clock', color: '#FF6B5B', xp: 160, group: 'general', rarity: 'raro' },
    { id: 'perfectionist', title: 'PERFECCIONISTA', desc: 'Supera 3.000 puntos en 3 juegos.', icon: 'medal', color: '#2AD4E8', xp: 300, group: 'coleccion', rarity: 'holo' },
    { id: 'stop_win', title: '¡BASTA! A TIEMPO', desc: 'Completa y gana una partida de Stop / Basta.', icon: 'flag', color: '#FFC857', xp: 160, group: 'online', rarity: 'raro', gameId: 'stop' },
    { id: 'trivia_win', title: 'MENTE VELOZ', desc: 'Gana una partida de Trivia Arena.', icon: 'trophy', color: '#9E7BFF', xp: 160, group: 'online', rarity: 'raro', gameId: 'trivia' },
    { id: 'connect4_win', title: 'CUATRO EN LÍNEA', desc: 'Consigue una victoria en Conecta 4.', icon: 'blocks', color: '#2AD4E8', xp: 160, group: 'online', rarity: 'raro', gameId: 'connect4' },
    { id: 'stylist', title: 'ESTILO PROPIO', desc: 'Personaliza tu avatar en el Taller.', icon: 'palette', color: '#FF6B9D', xp: 90, group: 'coleccion', rarity: 'comun' }
  ];

  const NAMES = [
    'NEONFOX', 'BYTEBLADE', 'GLITCHKING', 'PIXELWOLF', 'CYBERCAT', 'VOIDWALKER', 'LASERDUDE', 'MEGABYTE',
    'SYNTHRIDER', 'ARCADE_ACE', 'NANONINJA', 'QUANTUM', 'STARDUST', 'HEXAGON', 'OVERDRIVE', 'ROBOCOP_X',
    'CRYPTIC', 'FLUX', 'TURBO', 'ZEROG', 'PIXELPUNK', 'NEONRAIN', 'BITCRUSHER', 'GLITCH', 'SHADOW',
    'VECTOR', 'CIRCUIT', 'PLASMA', 'NEBULA', 'CHRONO', 'MATRIX', 'ECHO', 'NOVA', 'ORBIT', 'SPECTRE',
    'TITAN', 'ULTRA', 'VORTEX', 'WRAITH', 'XENON'
  ];

  const LEVEL_TITLES = [
    'INICIADO', 'APRENDIZ', 'PILOTO', 'CAZADOR', 'VETERANO', 'ÉLITE', 'MAESTRO', 'LEYENDA', 'MITO', 'DIOS PIXEL'
  ];

  window.PV_DATA = { ICONS, SPRITES, CATEGORIES, GAMES, ACHIEVEMENTS, NAMES, LEVEL_TITLES };
})();

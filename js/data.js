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
    },
    pacmanArt: {
      palette: { y: '#facc15', w: '#fef08a', k: '#090d1f' },
      map: [
        '................', '.....yyyyyy.....', '...yyyyyyyyyy...', '..yyyyyykyyyyy..',
        '.yyyyyyyyyyyyy..', '.yyyyyyyyyyy....', '.yyyyyyyyy......', '.yyyyyyy........',
        '.yyyyyyy........', '.yyyyyyyyy......', '.yyyyyyyyyyy....', '.yyyyyyyyyyyyy..',
        '..yyyyyyyyyyyy..', '...yyyyyyyyyy...', '.....yyyyyy.....', '................'
      ]
    },
    superpixelArt: {
      palette: { r: '#ff5c72', s: '#fed7aa', h: '#1e293b', b: '#2ad4e8', y: '#facc15', k: '#0f172a', o: '#d97706' },
      map: [
        '................', '.....hhhhhh.....', '....hhyyyyhh....', '...hhyksskyhh...',
        '...hhksssskhh...', '....hssssssh....', '....ssksscss....', '....ssssssss....',
        '.rrr.rrrrrr.rrr.', 'rr..bbbbbbbb..rr', '...byyyyyyyyb...', '...bbbbbbbbbb...',
        '....bb....bb....', '...oo......oo...', '..ooo......ooo..', '................'
      ]
    },
    obbyArt: {
      palette: { c: '#00e5ff', m: '#ff5e9c', y: '#facc15', g: '#34d399', o: '#ff6b1a', w: '#ffffff', k: '#0f172a' },
      map: [
        '................', '....y..yy..y....', '....yyyyyyyy....', '.....yyyyyy.....',
        '......wwww......', '.....wckkcw.....', '......cccc......', '.....mccccm.....',
        '......cccc......', '...gggggggggg...', '................', '......mmmmmm....',
        '..cccccc........', '........yyyyyy..', 'oooooooooooooooo', 'oooooooooooooyoo'
      ]
    },
    hideseekArt: {
      palette: { r: '#ff5c72', y: '#facc15', c: '#00e5ff', g: '#22c55e', d: '#14532d', w: '#f8fafc', k: '#0f172a' },
      map: [
        '................', '......yyyy......', '.....yrrrry.....', '....kkkkkkkk....',
        '....krrwwrrk....', '....kkkkkkkk....', '...rrrrrrrrrr...', '...rrryyyyrrr...',
        '...rrrrrrrrrr...', '....kk....kk....', '.gggkkggggkkggg.', 'gggggddddddddggg',
        'gddggdwkwwkdwggd', 'ggggggddddgggggg', '.gggggggggggggg.', '..dddddddddddd..'
      ]
    },
    snakeArt: {
      palette: { g: '#22c55e', l: '#34d399', c: '#22e6ff', r: '#ff4d6d', y: '#facc15', k: '#071021' },
      map: [
        '................', '................', '............rr..', '...........rrrr.',
        '...........rrrr.', '....cccccc..rr..', '...cckcckcc.....', '...cccccccc.....',
        '...cc....cc.....', '...ll....ll.....', '...ll.gggg......', '...ggggggg......',
        '....ggggg.......', '................', '................', '................'
      ]
    },
    mariobrosArt: {
      palette: { r: '#e52521', b: '#1d4ed8', s: '#fdba74', k: '#0f172a', y: '#facc15', o: '#5c2c16', g: '#16a34a' },
      map: [
        '................', '.....rrrrrr.....', '....rrrrrrrrr...', '....ooosssks....',
        '...osossssskss..', '...ossssooooo...', '.....sssssss....', '....rrbrrrbr....',
        '...rrrbrrrbrrr..', '..rrrrbbbbbrrrr.', '..ss..bbybby..ss', '......bbbbbb....',
        '.....bbb..bbb...', '....ooo....ooo..', '...oooo....oooo.', '................'
      ]
    },
    puzzlesArt: {
      palette: { c: '#22d3ee', v: '#a855f7', y: '#facc15', g: '#4ade80', w: '#f8fafc', k: '#0f172a' },
      map: [
        '................', '..cccccc.vvvvv..', '..ccccccvvvvvvv.', '..cccccccvvvvv..',
        '...cccc..vvvvv..', '..ccccccvvv.....', '....cc..vvvvv...', '..gggggg.yyyyy..',
        '..ggggggyyyyyyy.', '..gggggggyyyyy..', '..gggggg.yyyyy..', '..gggggg.yyyyy..',
        '....gg....yy....', '................', '................', '................'
      ]
    },
    pixelkartArt: {
      palette: { r: '#ef4444', y: '#facc15', c: '#00e5ff', k: '#0f172a', w: '#f8fafc', m: '#ff5e9c' },
      map: [
        '................', '................', '......wwww......', '.....wwccww.....',
        '......rrrr......', '.cc..rrrrrr.....', '..ccrrrrrrrrrr..', '...rrrrrrrrrrrr.',
        '..rrrrryyrrrrrr.', '..kkkkkrrkkkkkk.', '..kwkk....kkwkk.', '..kkkk....kkkkk.',
        '...kk......kk...', '................', '................', '................'
      ]
    },
    pixelsoccerArt: {
      palette: { w: '#f8fafc', k: '#0f172a', c: '#00e5ff', g: '#22c55e', y: '#facc15' },
      map: [
        '................', '.....wwwwww.....', '...wwkkwwkkww...', '..wwkwwkkwwkww..',
        '.wwkwwwwwwwwkww.', '.wwwwkkwwkkwwww.', '.wwwkwwwwwwkwww.', '.wwwwwwkkwwwwww.',
        '.wwkkwwwwwwkkww.', '..wwkwwwwwwkww..', '...wwkkwwkkww...', '.....wwwwww.....',
        '..ggccccccccgg..', '.ggggyyyyyygggg.', 'gggggggggggggggg', '................'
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
      id: 'runner', title: 'PIXEL RUNNER', tagline: 'Salta cactus, agáchate bajo pterodáctilos y sobrevive al ciclo día/noche.',
      desc: 'El clásico dinosaurio corredor sin internet llega a PixelVerse: salta cactus variados, agáchate para esquivar pterodáctilos a diferentes alturas y acelera sin parar mientras el cielo alterna entre día y noche. Cada 100 puntos suena un hito para celebrar tu racha.',
      categories: ['plataformas', 'arcade'], color: '#5CE6A0', color2: '#2AD4E8', sprite: 'runnerArt',
      coverThumb: 'assets/covers/runner-thumb.jpg', coverHero: 'assets/covers/runner-hero.jpg',
      difficulty: 'Media', diff: 2, rating: 4.5, plays: 87500, released: '2026-07-19',
      featured: false, badge: 'CLÁSICO DINO', controls: ['ESPACIO / ↑ / CLIC — saltar', '↓ / S — agacharse (y caída rápida)', 'P — pausa'],
      tip: 'Cuando veas un pterodáctilo alto, agáchate para pasar seguro por debajo; en el aire pulsa ↓ para caer rápido.'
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
        'Dos modalidades en sala: Modo Clásico (7 categorías fijas: Nombre, Apellido, Ciudad, Cosa, Animal, Fruta, Color) y Modo Random (banco amplio de categorías creativas que rotan sin repetirse).',
        'En escritura, cualquiera puede pulsar ¡BASTA! para cerrar la ronda (quedan 10 s). Si nadie lo pulsa, se cierra a los 60 s.',
        'En la fase de Revisión / Votación no hay reloj forzado: todos votan cada palabra como Válida o Inválida y el anfitrión avanza categoría por categoría o calcula los puntos.',
        'Puntuación por categoría aprobada por mayoría: 100 pts única, 0 pts repetida (invalidada automáticamente), 0 pts si fue invalidada o vacía (+20 bonus para quien pulsó ¡BASTA! si todas sus respuestas son válidas).'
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
        'Cada jugador tiene su propio álbum. En Normal escribes una frase libre en el turno 1; luego las cadenas rotan alternando dibujar y adivinar.',
        '9 modos en el lobby: Normal, Imitación, Animación (onion skin + bucle), Rompehielos, Cadáver Exquisito, Complementar, Obra Maestra (sin reloj), Historia y Falta una parte.',
        'Lienzo completo con pincel, borrador, bote de pintura (relleno), deshacer, limpiar, grosores y paleta viva de 16 colores (ratón y táctil).',
        'Al terminar, la Presentación de álbumes no tiene reloj forzado: el anfitrión avanza paso a paso y álbum por álbum, con descarga en PNG.'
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
    },
    {
      id: 'pacman', title: 'PAC-MAN NEON', tagline: 'Devora el laberinto, esquiva a los 4 fantasmas y activa las pastillas de poder.',
      desc: 'El clásico arcade llega en versión neón: recorre un laberinto simétrico con túneles laterales, come todas las bolitas y usa las 4 pastillas de poder para perseguir a Blinky, Pinky, Inky y Clyde. Recoge frutas de bonificación, alcanza 10.000 puntos para ganar una vida extra y supera niveles cada vez más rápidos.',
      categories: ['arcade', 'accion'], color: '#FACC15', color2: '#00E5FF', sprite: 'pacmanArt',
      coverThumb: 'assets/covers/pacman.svg', coverHero: 'assets/covers/pacman.svg',
      difficulty: 'Media', diff: 2, rating: 4.9, plays: 164500, released: '2026-12-28',
      featured: true, badge: 'CLÁSICO ARCADE',
      controls: ['FLECHAS / WASD — mover', 'SWIPE / D-PAD — girar en celular', 'P — pausa', 'R — reiniciar'],
      tip: 'Anticipa tus giros antes de llegar a la esquina y usa los túneles laterales para escapar.',
      rules: [
        'Come todas las bolitas (10 pts) y las 4 pastillas de poder (50 pts) para superar cada nivel.',
        'Blinky, Pinky, Inky y Clyde tienen patrones propios de persecución y dispersión. Con pastilla de poder se vuelven azules y dan 200 → 400 → 800 → 1600 pts en cadena.',
        'Aparecen frutas de bonificación en el centro del laberinto; al llegar a 10.000 pts ganas una vida extra (1-UP).',
        'Tienes 3 vidas. Cada nivel aumenta la velocidad de los fantasmas y acorta la duración de las pastillas.'
      ],
      solo: true, online: false
    },
    {
      id: 'superpixel', title: 'LUMINA QUEST', tagline: 'Aventura 2D de 5 mundos y 20 niveles con Astra y Moss, en solitario o cooperativo online.',
      desc: 'Una aventura de plataformas 2D original con arte ilustrado, paralaje multicapa y música propia por mundo. Recorre los 5 mundos (Praderas Luminosas, Cuevas Cristalinas, Reino de las Nubes, Tierras Volcánicas y Fortaleza Mecánica) con 20 niveles y 5 jefes. Juega solo o en cooperativo online de 2 jugadores: el anfitrión controla a Astra y su compañero a Moss, compartiendo gemas, interruptores, enemigos y portal de salida.',
      categories: ['plataformas', 'arcade', 'accion', 'party'], color: '#2AD4E8', color2: '#FF6B5B', sprite: 'superpixelArt',
      coverThumb: 'assets/covers/superpixel.svg', coverHero: 'assets/covers/superpixel.svg',
      difficulty: 'Media', diff: 2, rating: 4.9, plays: 178200, released: '2026-12-28',
      featured: true, badge: 'CO-OP 2D · 5 MUNDOS',
      controls: ['← → / A D — mover', 'ESPACIO / W / ↑ — salto variable y doble salto', 'SHIFT — correr', 'S / ↓ — agacharse', 'ESC / P — pausa y audio (solo)'],
      tip: 'En cooperativo online, si un jugador cae o se queda atrás, el sistema lo rescata junto a su compañero vivo. ¡Coordinen los interruptores y jefes!',
      rules: [
        'Juega en solitario eligiendo a Astra o Moss, o crea una sala online de 2 jugadores (Anfitrión = Astra, Compañero = Moss).',
        'Campaña completa de 5 mundos y 20 niveles únicos con 3 gemas ocultas, zonas secretas y checkpoints por nivel.',
        'Cada mundo introduce su propia mecánica: bloques rompibles, cristales frágiles, corrientes de aire, lava y cintas/interruptores.',
        'En cooperativo online ambos comparten monedas, gemas, interruptores, daño a jefes y vidas; lleguen juntos al portal de salida para avanzar.'
      ],
      solo: true, online: true, minPlayers: 2, maxPlayers: 2
    },
    {
      id: 'obby', title: 'OBBY: TORRE DEL CAOS', tagline: 'Escala la torre 3D en espiral, esquiva la lava y conquista la corona en la cima.',
      desc: 'El primer juego 3D completo de PixelVerse impulsado por Three.js. Asciende una torre flotante en espiral con plataformas de colores, puentes deslizantes, vigas giratorias, barriles empujadores y zonas de lava brillante. Activa los 4 checkpoints luminosos, supera tu mejor tiempo y reclama la corona en la cima.',
      categories: ['plataformas', 'accion', 'arcade'], color: '#00E5FF', color2: '#FF5E9C', sprite: 'obbyArt',
      coverThumb: 'assets/covers/obby.svg', coverHero: 'assets/covers/obby.svg',
      difficulty: 'Media', diff: 2, rating: 4.9, plays: 192400, released: '2026-12-28',
      featured: true, badge: '3D OBBY',
      controls: ['WASD / FLECHAS — mover', 'ESPACIO — saltar', 'SHIFT — sprint', 'Q / E o ARRASTRAR — cámara', 'MÓVIL — joystick + SALTAR + deslizar arriba'],
      tip: 'Usa la sombra bajo tu personaje para calcular cada aterrizaje y gira la cámara antes de los saltos en espiral.',
      rules: [
        'Tienes 5 vidas para llegar a la corona en la cima de la Torre del Caos.',
        'Los 4 checkpoints luminosos guardan tu progreso: si tocas lava o caes al vacío, pierdes 1 vida y reapareces en el último checkpoint.',
        'Combina saltos precisos sobre plataformas flotantes y deslizantes mientras esquivas vigas giratorias y barriles empujadores.',
        'El cronómetro mide tu tiempo en vivo y guarda tu récord personal; cuanto más rápido y con más vidas llegues a la meta, mayor puntuación.'
      ],
      is3d: true, solo: true, online: false
    },
    {
      id: 'hideseek', title: 'HIDE & SEEK 3D', tagline: 'Escóndete en un parque voxel 3D o caza a todos antes de que acabe el reloj.',
      desc: 'El clásico escondite cobra vida en multijugador 3D en tiempo real para 2–8 jugadores. Explora un parque voxel lleno de edificios bajos, muros, cajas, arbustos, pasillos y rampas elevadas. Un jugador es el Buscador con visión bloqueada durante la fase de escondite; cuando empieza la caza, debe atrapar a todos antes de que termine el temporizador.',
      categories: ['party', 'accion', 'plataformas'], color: '#FF5C72', color2: '#00E5FF', sprite: 'hideseekArt',
      coverThumb: 'assets/covers/hideseek.svg', coverHero: 'assets/covers/hideseek.svg',
      difficulty: 'Media', diff: 2, rating: 4.9, plays: 0, released: '2026-12-28',
      featured: true, badge: '3D ONLINE 2–8',
      controls: ['WASD / FLECHAS — mover', 'ESPACIO — saltar', 'SHIFT — correr', 'Q / E o ARRASTRAR — cámara', 'E / CLIC — atrapar (Buscador)', 'MÓVIL — joystick + SALTAR + ATRAPAR'],
      tip: 'Usa los arbustos, las esquinas de los pabellones y las terrazas elevadas para romper la línea de visión del Buscador.',
      rules: [
        'Salas privadas o públicas de 2 a 8 jugadores reales en tiempo real (sin bots).',
        'Un jugador es elegido Buscador y el resto son Escondidos. Durante los 20–30 s de escondite, el Buscador permanece bloqueado en el centro mientras todos se ocultan.',
        'Al abrirse la fase de búsqueda (120–180 s), el Buscador sale a cazar. Acércate lo suficiente y pulsa ATRAPAR (o toca al rival) para capturarlo.',
        'Cada jugador atrapado pasa a modo espectador libre con chat separado para no delatar posiciones.',
        'Gana el Buscador si atrapa a todos antes de tiempo; ganan los Escondidos si al menos uno sobrevive al llegar a cero.'
      ],
      is3d: true, solo: false, online: true, minPlayers: 2, maxPlayers: 8
    },
    {
      id: 'snake', title: 'SNAKE NEON', tagline: 'Come manzanas, crece sin fin y esquiva tu propia cola.',
      desc: 'El gusanito clásico vuelve en versión neón: devora manzanas rojas para crecer y acelerar progresivamente, atrapa las manzanas doradas bonus (+300 pts) antes de que desaparezcan y supera tu récord global. Control preciso en PC con Flechas/WASD y en celular con D-pad o gestos swipe.',
      categories: ['arcade', 'velocidad'], color: '#22C55E', color2: '#22E6FF', sprite: 'snakeArt',
      coverThumb: 'assets/covers/snake.svg', coverHero: 'assets/covers/snake.svg',
      difficulty: 'Fácil', diff: 1, rating: 4.8, plays: 112400, released: '2026-12-28',
      featured: true, badge: 'CLÁSICO',
      controls: ['FLECHAS / WASD — girar', 'SWIPE / D-PAD — mover en celular', 'P — pausa', 'R — reiniciar'],
      tip: 'Mantén una ruta en zig-zag cerca del borde y ve por las manzanas doradas solo cuando tengas salida libre.',
      rules: [
        'Cada manzana roja otorga +100 pts, alarga la serpiente en 1 segmento y aumenta la velocidad.',
        'Cada 5 manzanas aparece una manzana dorada bonus (+300 pts) durante 7 segundos.',
        'Chocar contra las paredes o tu propio cuerpo termina la partida.'
      ],
      solo: true, online: false
    },
    {
      id: 'mariobros', title: 'SUPER MARIO BROS', tagline: 'El clásico de plataformas con Mario y Luigi, solo o cooperativo online 2P.',
      desc: 'Corre, derrapa y salta a través de 4 niveles clásicos (Pradera Clásica, Subterráneo Azul, Puentes en las Alturas y Castillo de Lava). Golpea bloques ?, consigue el Súper Champiñón para romper ladrillos, usa la Flor de Fuego para lanzar bolas de fuego, aplasta Goombas, patea caparazones de Koopa y esquiva Plantas Piraña. Juega solo eligiendo a Mario o Luigi, o en cooperativo online para 2 jugadores.',
      categories: ['plataformas', 'arcade', 'accion', 'party'], color: '#E52521', color2: '#FACC15', sprite: 'mariobrosArt',
      coverThumb: 'assets/covers/mariobros.svg', coverHero: 'assets/covers/mariobros.svg',
      difficulty: 'Media', diff: 2, rating: 4.9, plays: 214000, released: '2026-12-28',
      featured: true, badge: 'CO-OP · 4 NIVELES',
      controls: ['← → / A D — mover y derrapar', 'ESPACIO / W / ↑ — salto variable', 'SHIFT / F / X — correr / bola de fuego', '↓ / S — agacharse (Super/Fuego)'],
      tip: 'Mario es equilibrado; Luigi salta más alto y flota ligeramente. ¡Patea un caparazón de Koopa para barrer filas de enemigos!',
      rules: [
        'Elige a Mario (equilibrado) o Luigi (salto más alto y flotante) en modo individual, o juega en sala online 2P (Anfitrión = Mario, Compañero = Luigi).',
        'Bloques ?: monedas (+100 pts, 100 monedas = +1 vida), Súper Champiñón (crece y rompe ladrillos) y Flor de Fuego (bolas de fuego rebotando).',
        'Enemigos clásicos: Goombas aplastables, Koopas (1er toque → caparazón, 2do toque → patear) y Plantas Piraña en tuberías.',
        'Recorre los 4 niveles (1-1 a 1-4) con checkpoint a mitad de recorrido, bandera con bonificación por altura y castillo final.'
      ],
      solo: true, online: true, minPlayers: 2, maxPlayers: 2
    },
    {
      id: 'puzzles', title: 'PIXEL PUZZLES', tagline: 'Arma rompecabezas de 12 a 500 piezas solo o con amigos online.',
      desc: 'Piezas reales con curvas Bézier, bisel luminoso y encaje magnético. Explora 12 categorías originales (24 escenas sin copyright), sube tu propia foto desde tu dispositivo (con recorte y compresión) y arma el mismo tablero en cooperativo online o compite en carrera para ver quién termina primero.',
      categories: ['puzzle', 'logica', 'party'], color: '#22D3EE', color2: '#A855F7', sprite: 'puzzlesArt',
      coverThumb: 'assets/covers/puzzles.svg', coverHero: 'assets/covers/puzzles.svg',
      difficulty: 'Fácil', diff: 1, rating: 4.9, plays: 128500, released: '2026-12-28',
      featured: true, badge: '12–500 PZS · CO-OP',
      controls: ['Arrastrar — mover pieza', 'R / Clic derecho — rotar (modo rotación)', 'Rueda / + − — zoom y paneo', 'Bordes / Vista previa — ayudas del tablero'],
      tip: 'Activa el filtro «Bordes» primero para armar el marco rápido y usa «Vista previa» si te quedas atascado.',
      rules: [
        'Elige entre 12, 24, 48, 100, 200, 300 o 500 piezas reales con curvas Bézier y encaje magnético exacto.',
        'Cronómetro ascendente sin límite de tiempo: en individual puedes pausar, guardar y reanudar en cualquier momento.',
        'Sube tus propias imágenes (JPG, PNG o WebP); en salas privadas se comparten comprimidas solo en memoria.',
        'En sala online (2–8 jugadores) elige entre Cooperativo (mismo tablero con bloqueo por pieza) o Carrera Competitiva.'
      ],
      solo: true, online: true, minPlayers: 2, maxPlayers: 8
    },
    {
      id: 'pixelkart', title: 'PIXEL KART', tagline: 'Carreras arcade 3D PBR en 4 circuitos con derrapes, turbo y Neon Drift.',
      desc: 'Sube a tu kart o nave antigravedad y domina 4 circuitos 3D originales: Forest Rush, Cyber City, Desert Storm y Sky Circuit. Compite en Grand Prix (copa de 4 carreras), Carrera Rápida, Contrarreloj con récords, Neon Drift con combos de derrape o salas multijugador online de 2 a 8 jugadores. Personaliza pintura, llantas, luces y estelas gratis.',
      categories: ['velocidad', 'accion', 'arcade', 'party'], color: '#EF4444', color2: '#00E5FF', sprite: 'pixelkartArt',
      coverThumb: 'assets/covers/pixelkart.svg', coverHero: 'assets/covers/pixelkart.svg',
      difficulty: 'Media', diff: 2, rating: 4.9, plays: 162000, released: '2026-12-28',
      featured: true, badge: '3D PBR · ONLINE 2–8',
      controls: ['W / ↑ — acelerar', 'S / ↓ — frenar / reversa', 'A / D o ← / → — girar', 'ESPACIO — derrapar (mini-turbo)', 'SHIFT — turbo / impulso'],
      tip: 'Mantén ESPACIO al entrar a una curva para cargar chispas cian o doradas y suelta para disparar un mini-turbo.',
      rules: [
        '4 circuitos cerrados con curvas, atajos, barreras y 8 checkpoints secuenciales anti-trampa.',
        'Modos individuales: Grand Prix (4 carreras), Carrera Rápida, Contrarreloj y Neon Drift antigravedad.',
        'Multijugador online (2–8 jugadores): elige circuito, modo (Karts o Neon Drift), vueltas (2, 3 o 5) y tu vehículo antes de la parrilla sincronizada con clasificación en vivo.',
        'Personaliza gratis la pintura, llantas, luces y estela de impulso de tus 6 vehículos.'
      ],
      is3d: true, solo: true, online: true, minPlayers: 2, maxPlayers: 8
    },
    {
      id: 'pixelsoccer', title: 'PIXEL SOCCER 3D', tagline: 'Fútbol arcade 3D PBR en 4 estadios con físicas reales de balón, IA táctica y torneo.',
      desc: 'Salta al campo 3D con físicas deterministas de balón, rebotes, postes metálicos y redes reales. Domina 4 estadios originales (Pixel Arena, Neon Stadium, Tropical Field y Sky Dome), personaliza gratis tu uniforme, dorsal, emblema y accesorios, y compite en Partido Rápido, Torneo Copa (Cuartos → Semifinal → Final), Entrenamiento o Multijugador Online 1v1 y 2v2 con señales rápidas.',
      categories: ['accion', 'arcade', 'velocidad', 'estrategia'], color: '#22C55E', color2: '#00E5FF', sprite: 'pixelsoccerArt',
      coverThumb: 'assets/covers/pixelsoccer.svg', coverHero: 'assets/covers/pixelsoccer.svg',
      difficulty: 'Media', diff: 2, rating: 4.9, plays: 0, released: '2026-12-28',
      featured: true, badge: '3D PBR · ONLINE 1v1/2v2',
      controls: ['WASD / Flechas — mover 360°', 'SHIFT — sprint', 'J / Z — pase corto', 'K / X — pase largo / cambiar jugador', 'ESPACIO / L — tiro (mantener: tiro potente)', 'E — entrada defensiva · C — salto · Q — cambiar'],
      tip: 'Mantén ESPACIO para cargar un tiro potente con estela de energía; usa K/X sin balón o Q para cambiar al compañero más cercano.',
      rules: [
        '4 estadios originales PBR con público animado, banderas y césped reglamentario: Pixel Arena, Neon Stadium, Tropical Field y Sky Dome.',
        'Físicas 3D del balón con gravedad, rebotes, fricción, rotación, postes y travesaños sólidos con detección exacta de gol.',
        'Modos individuales: Partido Rápido (2, 3 o 5 min), Torneo Copa de 8 equipos (Cuartos → Semifinal → Final) y Entrenamiento (tiros, pases y penaltis).',
        'Multijugador Online 1v1 y 2v2: elige estadio, duración y equipo (Azul o Rojo), usa señales rápidas (1–4) y juega con simulación autoritativa de balón y goles en servidor.'
      ],
      is3d: true, solo: true, online: true, minPlayers: 2, maxPlayers: 4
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

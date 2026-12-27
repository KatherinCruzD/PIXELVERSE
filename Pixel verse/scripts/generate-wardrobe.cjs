/* Generates the shared SVG wardrobe and its additive catalog seed. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const names = {
  outfits: ['Piloto solar','Guardia orbital','Cartógrafo','Navegante polar','Mecánico lunar','Explorador coral','Capitán prisma'],
  hats: ['Boina orbital','Casco de ala','Corona cometa','Capucha polar','Gorra radar','Antenas gemelas','Diadema prisma'],
  hair: ['Onda lateral','Puntas solares','Trenzas dobles','Cresta curva','Rizo nube','Flequillo recto','Melena escalonada'],
  styles: ['Aurora','Cobre','Laguna','Lavanda','Cometa','Bosque','Ámbar'],
  faces: ['Sonrisa suave','Mirada alerta','Sorpresa','Guiño','Concentración','Risa','Calma'],
  extras: ['Insignia solar','Bufanda','Insignia hexagonal','Bolsa lateral','Medalla','Capa corta','Micrófono']
};
const shapes = {
  outfits: [
    'M29 73 L43 70 L50 78 L57 70 L71 73 L76 94 H24 Z',
    'M30 71 L50 76 L70 71 L77 94 H23 Z',
    'M28 73 Q50 64 72 73 L76 94 H24 Z',
    'M30 71 L43 74 L50 69 L57 74 L70 71 L77 94 H23 Z',
    'M27 72 H43 L46 79 H54 L57 72 H73 L77 94 H23 Z',
    'M29 72 L45 70 L50 76 L55 70 L71 72 L75 94 H25 Z',
    'M28 73 L38 69 L50 77 L62 69 L72 73 L77 94 H23 Z'
  ],
  hats: [
    'M23 29 Q25 10 49 12 Q70 12 78 28 Q49 22 23 32 Z',
    'M25 28 Q28 9 50 9 Q72 9 75 28 L85 31 H18 Z',
    'M29 29 L27 11 L41 21 L50 7 L59 21 L73 11 L71 29 Z',
    'M21 34 Q23 8 50 7 Q77 8 79 34 L71 29 Q50 15 29 29 Z',
    'M24 29 Q30 13 54 14 Q70 15 74 27 L90 32 L52 29 Z',
    'M30 29 L24 10 L29 8 L39 25 L61 25 L71 8 L76 10 L70 29 Z',
    'M25 29 L35 15 L50 23 L65 15 L75 29 L50 25 Z'
  ],
  hair: [
    'M23 41 Q20 13 49 13 Q76 13 77 39 Q60 21 42 32 Q34 40 23 41 Z',
    'M23 38 L29 18 L38 24 L46 10 L55 22 L66 13 L78 38 L59 30 L40 34 Z',
    'M24 36 Q25 15 50 15 Q76 15 76 36 L71 57 L65 53 L68 33 Q50 25 32 34 L35 53 L29 57 Z',
    'M30 34 Q38 6 53 9 Q68 13 72 32 Q51 23 30 34 Z',
    'M22 37 Q16 27 28 23 Q27 12 40 15 Q49 7 57 15 Q72 10 75 24 Q85 28 77 39 Q50 25 22 37 Z',
    'M24 38 Q25 15 50 15 Q74 15 76 38 L69 33 L65 37 L57 32 L51 37 L43 32 L36 38 L30 33 Z',
    'M23 39 Q22 15 50 13 Q78 15 77 39 L71 35 L66 29 L58 34 L51 27 L43 34 L35 29 L29 39 Z'
  ],
  extras: [
    'M62 78 L69 82 L62 87 L55 82 Z',
    'M29 72 Q50 80 72 72 L68 79 L39 80 L35 91 L27 89 Z',
    'M59 77 L66 77 L70 82 L66 88 L59 88 L55 82 Z',
    'M24 79 L35 79 L37 92 H22 Z M25 77 L33 77',
    'M62 77 L66 81 L62 89 L58 81 Z',
    'M25 72 L39 78 L33 94 H17 Z M75 72 L61 78 L67 94 H83 Z',
    'M75 52 Q82 67 63 66 L60 64 M60 62 L66 62 L66 67 L60 67 Z'
  ]
};
const colors = [
  ['#2AD4E8','#9E7BFF'],['#C47942','#FFE0A1'],['#13A9A0','#9AE9D4'],['#A48EF2','#F5B8F0'],
  ['#FF6B5B','#FFC857'],['#3C9D68','#C7E96A'],['#FFC857','#D86C36']
];
const editions = {
  outfits: ['Eclipse','Aurora','Marea','Ceniza','Vórtice','Horizonte','Espectro','Brasa','Néon','Estuario','Cometa','Órbita','Cúmulo','Destello'],
  hats: ['de vuelo','de desfile','de guardia','de expedición','de pulso','de eco','de hielo','de cobre','de vacío','de amanecer','de eclipse','de señal','de cristal','de tormenta'],
  hair: ['en espiral','en abanico','en cascada','en arco','en remolino','en capas','en zigzag','en pliegue','en rizos','en cresta','en abanico doble','en punta doble','en bucle','en flecha'],
  styles: ['estriada','facetada','estriada','facetada','estriada','facetada','estriada','facetada','estriada','facetada','estriada','facetada','estriada','facetada'],
  faces: ['de lado','de frente','de asombro','juguetona','seria','risueña','serena','breve','atenta','abierta','pícara','firme','amplia','soñolienta'],
  extras: ['de navegación','de viaje','de equipo','de exploración','de mérito','de vuelo','de radio','de señal','de mapas','de misión','de campo','de honor','de piloto','de enlace']
};
const detail = [
  '<path d="M34 80 L50 87 L66 80" fill="none" stroke="{{s}}" stroke-width="3"/>',
  '<path d="M38 79 V92 M50 79 V92 M62 79 V92" fill="none" stroke="{{s}}" stroke-width="2"/>',
  '<path d="M35 84 L40 79 L45 84 L40 89 Z M55 84 L60 79 L65 84 L60 89 Z" fill="{{s}}"/>'
];
function fragment(category, i) {
  const family = i % 7, finish = Math.floor(i / 7);
  if (category === 'styles') {
    const [p,s] = colors[family];
    return { primary: p, secondary: s, pattern: finish, svg: '' };
  }
  if (category === 'faces') {
    const eyes = [
      '<circle cx="39" cy="46" r="4"/><circle cx="61" cy="46" r="4"/>',
      '<path d="M34 42 L44 46 L35 49 Z M66 42 L56 46 L65 49 Z"/>',
      '<circle cx="39" cy="46" r="5"/><circle cx="61" cy="46" r="5"/>',
      '<path d="M34 47 Q39 41 44 47" fill="none" stroke="{{p}}" stroke-width="3"/><circle cx="61" cy="46" r="4"/>',
      '<path d="M34 44 L44 44 L42 49 L36 49 Z M56 44 L66 44 L64 49 L58 49 Z"/>',
      '<path d="M34 47 Q39 39 44 47 M56 47 Q61 39 66 47" fill="none" stroke="{{p}}" stroke-width="3"/>',
      '<path d="M34 46 Q39 50 44 46 M56 46 Q61 50 66 46" fill="none" stroke="{{p}}" stroke-width="3"/>'
    ][family];
    const mouth = ['M43 56 Q50 62 57 56','M44 59 L56 59','M47 56 Q50 52 53 56 L53 61 H47 Z'][finish];
    return { svg: '<rect x="30" y="37" width="40" height="27" rx="10" fill="#10152b"/><g fill="{{p}}">'+eyes+'<path d="'+mouth+'" fill="none" stroke="{{s}}" stroke-width="2.5" stroke-linecap="round"/></g>' };
  }
  const shape = shapes[category][family];
  const ornament = category === 'outfits' ? detail[finish] :
    finish === 0 ? '<circle cx="50" cy="24" r="3" fill="{{s}}"/>' :
    finish === 1 ? '<path d="M36 26 L50 18 L64 26" fill="none" stroke="{{s}}" stroke-width="2"/>' :
    '<path d="M47 21 L50 17 L53 21 L50 25 Z" fill="{{s}}"/>';
  if (category === 'extras') {
    const [x,y] = [[62,82],[48,76],[62,82],[29,85],[62,82],[26,83],[66,65]][family];
    const mark = finish === 1 ? '<circle cx="'+x+'" cy="'+y+'" r="2.5" fill="{{s}}"/>' :
      finish === 2 ? '<path d="M'+(x-3)+' '+y+' l3 -3 3 3 -3 3 Z" fill="{{s}}"/>' : '';
    return { svg: '<path d="'+shape+'" fill="{{p}}" stroke="{{s}}" stroke-width="'+(1.5+finish*.6)+'" stroke-linejoin="round"/>'+mark };
  }
  const scale = finish === 1 ? ' transform="translate(4 0) scale(.92 1)"' : finish === 2 ? ' transform="translate(-3 -2) scale(1.06 1.08)"' : '';
  return { svg: '<g'+scale+'><path d="'+shape+'" fill="{{p}}" stroke="{{s}}" stroke-width="2" stroke-linejoin="round"/>' + ornament + '</g>' };
}
const catalog = {};
for (const [category, families] of Object.entries(names)) {
  catalog[category] = Array.from({ length: 21 }, (_, i) => {
    const finish = Math.floor(i / 7), family = i % 7;
    const rarity = ['comun','poco_comun','raro','epico','legendario'][Math.min(4, Math.floor(i / 5))];
    return { id: 'ward_'+category+'_'+String(i+1).padStart(2,'0'), name: families[family]+(finish ? ' '+editions[category][(finish-1)*7+family] : ''),
      rarity, price: [80,160,320,650,1200][Math.min(4, Math.floor(i/5))],
      unlock: { type: 'purchase' }, ...fragment(category, i) };
  });
}
fs.writeFileSync(path.join(root,'js/wardrobe-catalog.js'), '/* Generated by scripts/generate-wardrobe.cjs */\n(function(root,data){if(typeof module==="object"&&module.exports)module.exports=data;else root.PV_WARDROBE=data;})(globalThis,'+JSON.stringify(catalog)+');\n');
const quote = s => "'"+String(s).replace(/'/g,"''")+"'";
const rows = Object.values(catalog).flat().map(i => '('+[quote(i.id), "'accessory'", quote(i.name), quote(({poco_comun:'comun',legendario:'holo'})[i.rarity]||i.rarity), i.price, "'{\"type\":\"purchase\"}'::jsonb"].join(',')+')');
fs.writeFileSync(path.join(root,'server/db/wardrobe_seed.sql'), '-- Additive wardrobe catalog. Apply with npm run migrate.\nINSERT INTO public.catalog_items (id,kind,name,rarity,price_coins,unlock_rule) VALUES\n'+rows.join(',\n')+'\nON CONFLICT (id) DO NOTHING;\n');

'use strict';
const CLASSIC_CATEGORIES = ['NOMBRE', 'APELLIDO', 'CIUDAD', 'COSA', 'ANIMAL', 'FRUTA', 'COLOR'];
const TRADITIONAL = ['NOMBRE', 'APELLIDO', 'CIUDAD', 'COSA', 'ANIMAL', 'FRUTA', 'COLOR', 'PAÍS', 'COMIDA', 'OBJETO'];
const CHAOS = {
  facil: [
    'Cosas que regalan en una boda', 'Cosas que ruedan', 'Cosas azules', 'Algo que llevas a la playa',
    'Algo que cabe en un bolsillo', 'Excusa para llegar tarde', 'Cosas debajo de una cama', 'Objetos de cocina',
    'Cosas que dan miedo', 'Objetos de una isla desierta', 'Cosas que hacen ruido', 'Regalos extraños',
    'Cosas de una fiesta', 'Objetos de un baño', 'Cosas de una mochila', 'Cosas de un jardín',
    'Objetos de un escritorio', 'Cosas que vuelan', 'Comidas de picnic', 'Objetos de un supermercado'
  ],
  dificil: [
    'Objetos de una nave espacial', 'Personajes que salvarían el mundo', 'Objetos de una película de terror',
    'Cosas de una casa embrujada', 'Inventos de un científico', 'Objetos de un faro', 'Cosas de una expedición polar',
    'Herramientas de un relojero', 'Objetos de un submarino', 'Cosas de un teatro', 'Objetos de un castillo',
    'Cosas de una estación meteorológica', 'Instrumentos de un astrónomo', 'Objetos de una excavación',
    'Cosas de un laboratorio', 'Objetos de un tren antiguo', 'Cosas de un puerto', 'Herramientas de un artesano',
    'Objetos de una expedición', 'Cosas de una feria tecnológica'
  ],
  absurdo: [
    'Cosas que nunca llevarías al colegio', 'Cosas que comprarías siendo millonario',
    'Objetos que nadie sabe para qué sirven', 'Cosas que explotan de risa', 'Cosas que no deberían estar en un baño',
    'Mascotas de un alcalde lunar', 'Regalos de un robot despistado', 'Excusas de un vampiro',
    'Objetos que odia un gato', 'Cosas que llevaría un fantasma', 'Comidas de un dinosaurio gourmet',
    'Oficios de un extraterrestre', 'Regalos de un ogro elegante', 'Objetos de una boda de robots',
    'Cosas que teme un dragón', 'Cosas que colecciona una nube', 'Juguetes de un pulpo',
    'Objetos de una escuela submarina', 'Excusas de una tostadora', 'Premios de un campeonato de siestas'
  ],
  creativo: [
    'Cosas que llevarías a una cita', 'Objetos para un apocalipsis zombi', 'Nombres de planetas imaginarios',
    'Títulos de películas inventadas', 'Inventos para ahorrar tiempo', 'Poderes de un héroe cotidiano',
    'Regalos para un viajero del tiempo', 'Nombres de bandas musicales', 'Mascotas de una escuela mágica',
    'Objetos de un detective espacial', 'Nombres de restaurantes fantásticos', 'Inventos para días de lluvia',
    'Tesoros de un pirata amable', 'Nombres de festivales imposibles', 'Objetos de un mundo diminuto',
    'Misiones de un explorador galáctico', 'Nombres de cuentos de misterio', 'Ideas para una feria de inventos',
    'Objetos de un mercado mágico', 'Nombres de un equipo de héroes'
  ]
};
const RANDOM_POOL = Object.values(CHAOS).flat();
module.exports = { CLASSIC_CATEGORIES, TRADITIONAL, CHAOS, RANDOM_POOL };

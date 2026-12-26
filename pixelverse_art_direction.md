# Pixelverse — Dirección artística: Arcade Astral

## Dirección aplicada

La identidad combina superficies índigo oscuras, acentos cian y coral, ilustración de portadas y detalles pixel art puntuales. El objetivo es un salón de juegos legible y cálido, con jerarquías claras para descubrir juegos y entrar a partidas.

## Fundamentos

- Tokens compartidos en `css/design-system.css`: superficies, texto, bordes, acentos, radios y sombras.
- Bricolage Grotesque para títulos, Plus Jakarta Sans para lectura, JetBrains Mono para datos y Press Start 2P para detalles breves. Hay fuentes de sistema de respaldo.
- Temas ambientales Astral, Sunset Club, Bio Lab y Arcade Lounge, con preferencias locales.
- Movimiento reducido y modo rendimiento disponibles en CSS y configuración.

## Portadas y navegación

- Los 14 títulos del catálogo tienen una portada propia en `assets/covers/`. Se conservan los JPG existentes y se usan ilustraciones SVG para el resto; las vistas comparten el sistema de recorte y degradado.
- Navegación principal: Inicio, Juegos, Salas, Eventos y Perfil. Personaje, Inventario, Logros, Favoritos y Ranking se encuentran en las pestañas de Perfil.
- Las tarjetas distinguen juego individual y sala online. Los eventos enlazan a la modalidad disponible y muestran su horario o formato.

## Personalización y progreso

- El taller permite elegir personaje, paleta, expresión, accesorio, marco y fondo. El inventario permite equipar coleccionables desbloqueados y títulos.
- Las preferencias se guardan en `pixelverse_state_v2` mediante `localStorage`, manteniendo los datos anteriores. Los cambios de personaje y coleccionables son locales; la sala muestra el avatar base remoto.
- Los eventos son una agenda de acceso a juegos. No conceden recompensas de evento ni tienen un calendario de servidor. Las victorias online de Stop, Trivia y Conecta 4 conceden sus logros locales al recibir el resultado.

## Límites y revisión pendiente

- Las portadas usan una mezcla de formatos; no se ha producido una colección uniforme de 14 renders 3D.
- La revisión visual en navegador, incluidos tamaños móvil y tablet, requiere abrir la app local y comprobar recortes, contraste y navegación. No se certifica aquí esa revisión.
- La sincronización de cosméticos completos entre jugadores y las recompensas de eventos requieren integración adicional con el backend.

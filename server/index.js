'use strict';
/* PIXELVERSE server entrypoint: creates the server, listens and shuts down gracefully. */
const { createPixelverseServer } = require('./app');
const { buildConfig } = require('./config');

async function main() {
  const config = buildConfig();
  const server = await createPixelverseServer();
  const { port } = await server.listen();
  const shown = config.host === '0.0.0.0' || config.host === '::' ? 'localhost' : config.host;
  console.log('[pixelverse] servidor escuchando en http://' + shown + ':' + port);
  console.log('[pixelverse] base de datos: ' + server.db.driver + (config.databaseUrl ? ' (DATABASE_URL)' : ' (PGlite local: ' + config.pgliteDir + ')'));
  console.log('[pixelverse] salas en memoria · Socket.IO en /socket.io');

  let stopping = false;
  const shutdown = signal => {
    if (stopping) return;
    stopping = true;
    console.log('[pixelverse] ' + signal + ' recibido, cerrando…');
    const force = setTimeout(() => process.exit(1), 6000);
    if (force.unref) force.unref();
    server.close().then(() => process.exit(0)).catch(err => {
      console.error('[pixelverse] error al cerrar:', err);
      process.exit(1);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch(err => {
  console.error('[pixelverse] no se pudo iniciar el servidor:', err);
  process.exit(1);
});

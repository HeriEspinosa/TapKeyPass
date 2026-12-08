/**
 * Punto de entrada ejecutable del servidor Relay Zero-Knowledge de TapKeyPass.
 * Autor: Ing. Heri Espinosa
 */

import { loadRelayConfig } from './common/config.js';
import { createRelayServer } from './infrastructure/server.js';

async function bootstrap(): Promise<void> {
  const config = loadRelayConfig();
  const { app, closeGracefully } = await createRelayServer(config);

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Iniciando cierre ordenado del servidor Relay TapKeyPass');
    await closeGracefully();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    { host: config.host, port: config.port },
    'TapKeyPass Zero-Knowledge Relay Server activo',
  );
}

bootstrap().catch((error: unknown) => {
  console.error('Error fatal al iniciar TapKeyPass Relay Server:', error);
  process.exit(1);
});

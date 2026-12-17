import { defineConfig } from 'vitest/config';

/**
 * Configuración de Vitest del relay.
 * Autor: Ing. Heri Espinosa
 *
 * Con `TEST_DATABASE_URL`, las suites del buzón y de organizaciones comparten la misma base de
 * PostgreSQL y cada una simula su propio reloj. La limpieza de caducados del relay es global
 * (correcta en producción, donde hay un solo reloj), así que si corrieran en paralelo una suite
 * podría borrar los tokens de la otra. Por eso, con base de datos real, los archivos se ejecutan
 * uno tras otro. Sin base de datos (repositorios en memoria) siguen en paralelo.
 */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    fileParallelism: !process.env['TEST_DATABASE_URL'],
  },
});

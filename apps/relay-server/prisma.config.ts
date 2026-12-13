/**
 * Configuración de Prisma 7 para el buzón del relay.
 * Autor: Ing. Heri Espinosa
 *
 * La URL de la base de datos solo se lee de la variable de entorno `DATABASE_URL`
 * (nunca se escribe en el repositorio). `prisma generate` no la necesita.
 */

import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DATABASE_URL'] ?? '',
  },
});

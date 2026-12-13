/**
 * Buzón cifrado contra PostgreSQL real con Prisma (prueba de integración).
 * Autor: Ing. Heri Espinosa
 *
 * Se ejecuta cuando existe `TEST_DATABASE_URL` (por ejemplo, un PostgreSQL efímero en Docker
 * o el servicio de CI) con las migraciones aplicadas (`prisma migrate deploy`). Cada prueba usa
 * identificadores aleatorios, así que no necesita vaciar tablas entre ejecuciones.
 */

import { afterAll, describe } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import {
  createPrismaClient,
  createPrismaMailboxRepositories,
} from '../infrastructure/mailbox/prisma-repositories.js';
import { defineMailboxSuite } from './support/mailbox-suite.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];

describe.skipIf(!databaseUrl)('PostgreSQL (TEST_DATABASE_URL)', () => {
  let prisma: PrismaClient | null = null;
  const repositories = () => {
    prisma ??= createPrismaClient(databaseUrl ?? '');
    return createPrismaMailboxRepositories(prisma);
  };
  defineMailboxSuite('PostgreSQL + Prisma', repositories);
  afterAll(async () => {
    await prisma?.$disconnect();
  });
});

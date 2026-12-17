/**
 * Organizaciones contra PostgreSQL real con Prisma (prueba de integración, Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Se ejecuta cuando existe `TEST_DATABASE_URL` con las migraciones aplicadas
 * (`pnpm --filter @tapkeypass/relay-server prisma:migrate:deploy`). Cada prueba crea sus propias
 * organizaciones y dispositivos con identificadores aleatorios: no necesita vaciar tablas.
 */

import { afterAll, describe } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createPrismaClient, createPrismaMailboxRepositories } from '../infrastructure/mailbox/prisma-repositories.js';
import { createPrismaOrganizationRepositories } from '../infrastructure/organization/prisma-repositories.js';
import { defineOrganizationSuite } from './support/organization-suite.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];

describe.skipIf(!databaseUrl)('PostgreSQL (TEST_DATABASE_URL)', () => {
  let prisma: PrismaClient | null = null;
  defineOrganizationSuite('organizaciones con PostgreSQL + Prisma', () => {
    prisma ??= createPrismaClient(databaseUrl ?? '');
    return { mailbox: createPrismaMailboxRepositories(prisma), organizations: createPrismaOrganizationRepositories(prisma) };
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });
});

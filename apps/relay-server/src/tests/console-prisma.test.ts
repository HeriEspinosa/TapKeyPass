/**
 * Consola con SSO contra PostgreSQL real con Prisma (prueba de integración, Fase 7c).
 * Autor: Ing. Heri Espinosa
 *
 * Se ejecuta cuando existe `TEST_DATABASE_URL` con las migraciones aplicadas. Cada relay de la
 * batería usa un emisor OIDC propio y organizaciones nuevas: no necesita vaciar tablas.
 */

import { afterAll, describe } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createPrismaConsoleRepositories } from '../infrastructure/console/prisma-repositories.js';
import { createPrismaClient, createPrismaMailboxRepositories } from '../infrastructure/mailbox/prisma-repositories.js';
import { createPrismaOrganizationRepositories } from '../infrastructure/organization/prisma-repositories.js';
import { defineConsoleSuite } from './support/console-suite.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];

describe.skipIf(!databaseUrl)('PostgreSQL (TEST_DATABASE_URL)', () => {
  let prisma: PrismaClient | null = null;
  defineConsoleSuite('consola con SSO con PostgreSQL + Prisma', () => {
    prisma ??= createPrismaClient(databaseUrl ?? '');
    return {
      mailbox: createPrismaMailboxRepositories(prisma),
      organizations: createPrismaOrganizationRepositories(prisma),
      console: createPrismaConsoleRepositories(prisma),
    };
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });
});

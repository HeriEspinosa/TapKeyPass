/**
 * Repositorios de la consola con SSO sobre PostgreSQL con Prisma 7. Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * - Las columnas JSON (concesiones y grupos) se validan con Zod al leerlas: un registro alterado
 *   en la base de datos nunca llega al núcleo con una forma inesperada.
 * - El índice único sobre `idTokenHash` hace atómica la regla «un ID token, una sola sesión»:
 *   dos canjes simultáneos del mismo token no pueden crear dos sesiones.
 */

import { SsoGrantSchema, SsoIssuerSchema, SsoRefSchema } from '@tapkeypass/shared-types';
import { z } from 'zod';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import type { ConsoleRepositories, ConsoleSessionRecord, SsoConfigRecord } from '../../core/console/ports.js';
import { ms, parseColumn } from '../mailbox/prisma-repositories.js';

const GrantsColumnSchema = z.array(SsoGrantSchema);
const GroupsColumnSchema = z.record(z.string(), z.array(z.string()));

interface ConfigRow {
  orgId: string;
  issuer: string;
  clientId: string;
  groupsClaim: string;
  grants: unknown;
  updatedAt: Date;
}

interface SessionRow {
  tokenHash: string;
  idTokenHash: string;
  issuer: string;
  clientId: string;
  subject: string;
  ref: string;
  email: string | null;
  groups: unknown;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

function toConfig(row: ConfigRow): SsoConfigRecord {
  return {
    orgId: row.orgId,
    issuer: parseColumn(SsoIssuerSchema, row.issuer, 'OrgSsoConfig.issuer'),
    clientId: row.clientId,
    groupsClaim: row.groupsClaim,
    grants: parseColumn(GrantsColumnSchema, row.grants, 'OrgSsoConfig.grants'),
    updatedAt: ms(row.updatedAt),
  };
}

function toSession(row: SessionRow): ConsoleSessionRecord {
  return {
    tokenHash: row.tokenHash,
    idTokenHash: row.idTokenHash,
    issuer: row.issuer,
    clientId: row.clientId,
    subject: row.subject,
    ref: parseColumn(SsoRefSchema, row.ref, 'ConsoleSession.ref'),
    email: row.email,
    groups: parseColumn(GroupsColumnSchema, row.groups, 'ConsoleSession.groups'),
    createdAt: ms(row.createdAt),
    expiresAt: ms(row.expiresAt),
    revokedAt: row.revokedAt ? ms(row.revokedAt) : null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function createPrismaConsoleRepositories(prisma: PrismaClient): ConsoleRepositories {
  return {
    configs: {
      put: async (record) => {
        const data = {
          issuer: record.issuer,
          clientId: record.clientId,
          groupsClaim: record.groupsClaim,
          grants: record.grants.map((grant) => ({ ...grant })),
          updatedAt: new Date(record.updatedAt),
        };
        await prisma.orgSsoConfig.upsert({ where: { orgId: record.orgId }, create: { orgId: record.orgId, ...data }, update: data });
      },
      find: async (orgId) => {
        const row = await prisma.orgSsoConfig.findUnique({ where: { orgId } });
        return row ? toConfig(row) : null;
      },
      remove: async (orgId) => (await prisma.orgSsoConfig.deleteMany({ where: { orgId } })).count > 0,
      listByIssuer: async (issuer) => (await prisma.orgSsoConfig.findMany({ where: { issuer } })).map(toConfig),
    },
    sessions: {
      create: async (record) => {
        try {
          await prisma.consoleSession.create({
            data: {
              tokenHash: record.tokenHash,
              idTokenHash: record.idTokenHash,
              issuer: record.issuer,
              clientId: record.clientId,
              subject: record.subject,
              ref: record.ref,
              email: record.email,
              groups: Object.fromEntries(Object.entries(record.groups).map(([claim, values]) => [claim, [...values]])),
              createdAt: new Date(record.createdAt),
              expiresAt: new Date(record.expiresAt),
              revokedAt: null,
            },
          });
          return true;
        } catch (error) {
          if (isUniqueViolation(error)) {
            return false;
          }
          throw error;
        }
      },
      find: async (tokenHash) => {
        const row = await prisma.consoleSession.findUnique({ where: { tokenHash } });
        return row ? toSession(row) : null;
      },
      revoke: async (tokenHash, nowMs) => {
        await prisma.consoleSession.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date(nowMs) } });
      },
      purgeExpired: async (nowMs) =>
        (await prisma.consoleSession.deleteMany({ where: { expiresAt: { lte: new Date(nowMs) } } })).count,
    },
  };
}

/**
 * Repositorios del buzón sobre PostgreSQL con Prisma 7 (adaptador oficial `@prisma/adapter-pg`).
 * Autor: Ing. Heri Espinosa
 *
 * - Cada columna JSON se valida con Zod al leerla: un registro alterado en la base de datos
 *   nunca llega al núcleo con una forma inesperada.
 * - Todas las consultas filtran por el dispositivo autenticado (sin IDOR): por ejemplo,
 *   `acknowledge` solo borra sobres cuyo destinatario es quien confirma.
 * - El reto se consume con `deleteMany` + lectura previa dentro de una transacción (un solo uso).
 */

import {
  DeviceApprovalSchema,
  DeviceIdentityPublicSchema,
  DevicePlatformSchema,
  MailboxItemKindSchema,
  RecoveryBackupSchema,
  SealedEnvelopeSchema,
  SignedKemPrekeySchema,
} from '@tapkeypass/shared-types';
import { PrismaPg } from '@prisma/adapter-pg';
import type { z } from 'zod';
import { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type { DeviceRecord, MailboxItemRecord, MailboxRepositories } from '../../core/mailbox/ports.js';

/** Guarda de tipo: valor JSON puro (sin funciones, `undefined`, fechas ni clases). */
function isInputJsonValue(value: unknown): value is Prisma.InputJsonValue {
  if (typeof value === 'string' || typeof value === 'boolean') {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (Array.isArray(value)) {
    return value.every((entry) => entry === null || isInputJsonValue(entry));
  }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.values(value).every((entry) => entry === null || entry === undefined || isInputJsonValue(entry));
  }
  return false;
}

function toJson(value: unknown): Prisma.InputJsonValue {
  if (!isInputJsonValue(value)) {
    throw new Error('El valor a guardar no es JSON válido.');
  }
  return value;
}

export function parseColumn<T>(schema: z.ZodType<T>, value: unknown, column: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`La columna ${column} contiene datos con un formato inesperado.`);
  }
  return parsed.data;
}

export const ms = (date: Date): number => date.getTime();

interface DeviceRow {
  id: string;
  accountId: string;
  platform: string;
  identity: Prisma.JsonValue;
  prekey: Prisma.JsonValue;
  pushToken: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
  approval: string;
}

function toDeviceRecord(row: DeviceRow): DeviceRecord {
  return {
    deviceId: row.id,
    accountId: row.accountId,
    platform: parseColumn(DevicePlatformSchema, row.platform, 'Device.platform'),
    identity: parseColumn(DeviceIdentityPublicSchema, row.identity, 'Device.identity'),
    prekey: parseColumn(SignedKemPrekeySchema, row.prekey, 'Device.prekey'),
    pushToken: row.pushToken,
    createdAt: ms(row.createdAt),
    lastSeenAt: ms(row.lastSeenAt),
    revokedAt: row.revokedAt ? ms(row.revokedAt) : null,
    approval: parseColumn(DeviceApprovalSchema, row.approval, 'Device.approval'),
  };
}

interface MailboxRow {
  id: string;
  recipientDeviceId: string;
  senderDeviceId: string;
  kind: string;
  envelope: Prisma.JsonValue;
  sizeBytes: number;
  receivedAt: Date;
  expiresAt: Date;
}

function toMailboxRecord(row: MailboxRow): MailboxItemRecord {
  return {
    id: row.id,
    recipientDeviceId: row.recipientDeviceId,
    senderDeviceId: row.senderDeviceId,
    kind: parseColumn(MailboxItemKindSchema, row.kind, 'MailboxItem.kind'),
    envelope: parseColumn(SealedEnvelopeSchema, row.envelope, 'MailboxItem.envelope'),
    sizeBytes: row.sizeBytes,
    receivedAt: ms(row.receivedAt),
    expiresAt: ms(row.expiresAt),
  };
}

/**
 * Crea el cliente Prisma conectado a PostgreSQL. La cadena de conexión llega de `DATABASE_URL`.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export function createPrismaMailboxRepositories(prisma: PrismaClient): MailboxRepositories {
  return {
    devices: {
      findById: async (deviceId) => {
        const row = await prisma.device.findUnique({ where: { id: deviceId } });
        return row ? toDeviceRecord(row) : null;
      },
      findMany: async (deviceIds) => {
        if (deviceIds.length === 0) {
          return [];
        }
        const rows = await prisma.device.findMany({ where: { id: { in: [...deviceIds] } } });
        return rows.map(toDeviceRecord);
      },
      create: async (record) => {
        await prisma.account.create({
          data: {
            id: record.accountId,
            devices: {
              create: {
                id: record.deviceId,
                platform: record.platform,
                identity: toJson(record.identity),
                prekey: toJson(record.prekey),
                pushToken: record.pushToken,
                createdAt: new Date(record.createdAt),
                lastSeenAt: new Date(record.lastSeenAt),
                approval: record.approval,
              },
            },
          },
        });
      },
      updatePrekey: async (deviceId, prekey) => {
        await prisma.device.update({ where: { id: deviceId }, data: { prekey: toJson(prekey) } });
      },
      updatePushToken: async (deviceId, pushToken) => {
        await prisma.device.update({ where: { id: deviceId }, data: { pushToken } });
      },
      touch: async (deviceId, nowMs) => {
        await prisma.device.update({ where: { id: deviceId }, data: { lastSeenAt: new Date(nowMs) } });
      },
      markRevoked: async (deviceId, nowMs) => {
        await prisma.device.update({
          where: { id: deviceId },
          data: { revokedAt: new Date(nowMs), pushToken: null },
        });
      },
      erase: async (deviceId) => {
        // La cuenta se crea con su dispositivo: borrarla elimina en cascada el dispositivo, sus
        // sobres y su pertenencia a una organización.
        const row = await prisma.device.findUnique({ where: { id: deviceId }, select: { accountId: true } });
        if (row) {
          await prisma.account.deleteMany({ where: { id: row.accountId } });
        }
      },
      countActive: async () => prisma.device.count({ where: { revokedAt: null } }),
      list: async (filter) => {
        const rows = await prisma.device.findMany({
          where: {
            ...(filter.includeRevoked ? {} : { revokedAt: null }),
            ...(filter.approval ? { approval: filter.approval } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: filter.limit,
        });
        return rows.map(toDeviceRecord);
      },
      setApproval: async (deviceId, approval) => {
        await prisma.device.update({ where: { id: deviceId }, data: { approval } });
      },
    },
    challenges: {
      save: async (challenge) => {
        await prisma.authChallenge.create({
          data: {
            id: challenge.challengeId,
            deviceId: challenge.deviceId,
            nonce: challenge.nonceB64,
            expiresAt: new Date(challenge.expiresAt),
          },
        });
      },
      consume: async (challengeId) =>
        prisma.$transaction(async (tx) => {
          const row = await tx.authChallenge.findUnique({ where: { id: challengeId } });
          if (!row) {
            return null;
          }
          const { count } = await tx.authChallenge.deleteMany({ where: { id: challengeId } });
          return count === 1
            ? { challengeId: row.id, deviceId: row.deviceId, nonceB64: row.nonce, expiresAt: ms(row.expiresAt) }
            : null;
        }),
      purgeExpired: async (nowMs) =>
        (await prisma.authChallenge.deleteMany({ where: { expiresAt: { lte: new Date(nowMs) } } })).count,
    },
    tokens: {
      save: async (tokenHash, deviceId, expiresAt) => {
        await prisma.accessToken.create({ data: { tokenHash, deviceId, expiresAt: new Date(expiresAt) } });
      },
      findDevice: async (tokenHash, nowMs) => {
        const row = await prisma.accessToken.findUnique({ where: { tokenHash } });
        return row && ms(row.expiresAt) > nowMs ? row.deviceId : null;
      },
      revokeAllForDevice: async (deviceId) => {
        await prisma.accessToken.deleteMany({ where: { deviceId } });
      },
      purgeExpired: async (nowMs) =>
        (await prisma.accessToken.deleteMany({ where: { expiresAt: { lte: new Date(nowMs) } } })).count,
    },
    mailbox: {
      countPending: async (recipientDeviceId, nowMs) =>
        prisma.mailboxItem.count({ where: { recipientDeviceId, expiresAt: { gt: new Date(nowMs) } } }),
      deposit: async (item) => {
        try {
          await prisma.mailboxItem.create({
            data: {
              id: item.id,
              envelopeId: item.envelope.envelopeId,
              recipientDeviceId: item.recipientDeviceId,
              senderDeviceId: item.senderDeviceId,
              kind: item.kind,
              envelope: toJson(item.envelope),
              sizeBytes: item.sizeBytes,
              receivedAt: new Date(item.receivedAt),
              expiresAt: new Date(item.expiresAt),
            },
          });
          return true;
        } catch (error) {
          // P2002 = violación de unicidad: el mismo sobre ya se había entregado.
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            return false;
          }
          throw error;
        }
      },
      listPending: async (recipientDeviceId, nowMs, limit) => {
        const rows = await prisma.mailboxItem.findMany({
          where: { recipientDeviceId, expiresAt: { gt: new Date(nowMs) } },
          orderBy: { receivedAt: 'asc' },
          take: limit,
        });
        return rows.map(toMailboxRecord);
      },
      acknowledge: async (recipientDeviceId, ids) =>
        (await prisma.mailboxItem.deleteMany({ where: { recipientDeviceId, id: { in: [...ids] } } })).count,
      deleteAllFor: async (recipientDeviceId) => {
        await prisma.mailboxItem.deleteMany({ where: { recipientDeviceId } });
      },
      purgeExpired: async (nowMs) =>
        (await prisma.mailboxItem.deleteMany({ where: { expiresAt: { lte: new Date(nowMs) } } })).count,
    },
    recovery: {
      find: async (recoveryId) => {
        const row = await prisma.recoveryBackup.findUnique({ where: { id: recoveryId } });
        return row
          ? { authKeyHash: row.authKeyHash, backup: parseColumn(RecoveryBackupSchema, row.backup, 'RecoveryBackup.backup') }
          : null;
      },
      upsert: async (recoveryId, authKeyHash, backup, sizeBytes, nowMs) => {
        const data = { authKeyHash, backup: toJson(backup), sizeBytes, updatedAt: new Date(nowMs) };
        await prisma.recoveryBackup.upsert({ where: { id: recoveryId }, create: { id: recoveryId, ...data }, update: data });
      },
      delete: async (recoveryId) => {
        await prisma.recoveryBackup.deleteMany({ where: { id: recoveryId } });
      },
    },
  };
}

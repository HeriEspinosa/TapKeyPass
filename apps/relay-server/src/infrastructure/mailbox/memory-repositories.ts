/**
 * Repositorios del buzón en memoria (desarrollo local y pruebas).
 * Autor: Ing. Heri Espinosa
 *
 * Implementan exactamente los mismos puertos que el adaptador Prisma. Todo se pierde al
 * reiniciar el proceso: en producción se usa PostgreSQL (`DATABASE_URL`).
 */

import type { RecoveryBackup, SignedKemPrekey } from '@tapkeypass/shared-types';
import type {
  ChallengeRecord,
  DeviceRecord,
  MailboxItemRecord,
  MailboxRepositories,
  StoredRecoveryBackup,
} from '../../core/mailbox/ports.js';

export function createMemoryMailboxRepositories(): MailboxRepositories {
  const devices = new Map<string, DeviceRecord>();
  const challenges = new Map<string, ChallengeRecord>();
  const tokens = new Map<string, { deviceId: string; expiresAt: number }>();
  const items = new Map<string, MailboxItemRecord>();
  const envelopeIds = new Set<string>();
  const recovery = new Map<string, StoredRecoveryBackup>();

  const updateDevice = (deviceId: string, patch: Partial<DeviceRecord>): void => {
    const current = devices.get(deviceId);
    if (current) {
      devices.set(deviceId, { ...current, ...patch });
    }
  };

  const pendingFor = (recipientDeviceId: string, nowMs: number): MailboxItemRecord[] =>
    Array.from(items.values())
      .filter((item) => item.recipientDeviceId === recipientDeviceId && item.expiresAt > nowMs)
      .sort((a, b) => a.receivedAt - b.receivedAt);

  const purge = <T extends { expiresAt: number }>(map: Map<string, T>, nowMs: number): number => {
    let removed = 0;
    for (const [key, value] of map) {
      if (value.expiresAt <= nowMs) {
        map.delete(key);
        removed += 1;
      }
    }
    return removed;
  };

  return {
    devices: {
      findById: async (deviceId) => devices.get(deviceId) ?? null,
      findMany: async (deviceIds) =>
        deviceIds.map((deviceId) => devices.get(deviceId)).filter((device): device is DeviceRecord => device !== undefined),
      create: async (record) => {
        devices.set(record.deviceId, record);
      },
      updatePrekey: async (deviceId, prekey: SignedKemPrekey) => updateDevice(deviceId, { prekey }),
      updatePushToken: async (deviceId, pushToken) => updateDevice(deviceId, { pushToken }),
      touch: async (deviceId, nowMs) => updateDevice(deviceId, { lastSeenAt: nowMs }),
      markRevoked: async (deviceId, nowMs) => updateDevice(deviceId, { revokedAt: nowMs, pushToken: null }),
      erase: async (deviceId) => {
        devices.delete(deviceId);
        for (const [id, item] of items) {
          if (item.recipientDeviceId === deviceId) {
            items.delete(id);
          }
        }
      },
      countActive: async () => Array.from(devices.values()).filter((device) => device.revokedAt === null).length,
      list: async (filter) =>
        Array.from(devices.values())
          .filter((device) => filter.includeRevoked || device.revokedAt === null)
          .filter((device) => !filter.approval || device.approval === filter.approval)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, filter.limit),
      setApproval: async (deviceId, approval) => updateDevice(deviceId, { approval }),
    },
    challenges: {
      save: async (challenge) => {
        challenges.set(challenge.challengeId, challenge);
      },
      consume: async (challengeId) => {
        const challenge = challenges.get(challengeId) ?? null;
        challenges.delete(challengeId);
        return challenge;
      },
      purgeExpired: async (nowMs) => purge(challenges, nowMs),
    },
    tokens: {
      save: async (tokenHash, deviceId, expiresAt) => {
        tokens.set(tokenHash, { deviceId, expiresAt });
      },
      findDevice: async (tokenHash, nowMs) => {
        const token = tokens.get(tokenHash);
        return token && token.expiresAt > nowMs ? token.deviceId : null;
      },
      revokeAllForDevice: async (deviceId) => {
        for (const [hash, token] of tokens) {
          if (token.deviceId === deviceId) {
            tokens.delete(hash);
          }
        }
      },
      purgeExpired: async (nowMs) => purge(tokens, nowMs),
    },
    mailbox: {
      countPending: async (recipientDeviceId, nowMs) => pendingFor(recipientDeviceId, nowMs).length,
      deposit: async (item) => {
        if (envelopeIds.has(item.envelope.envelopeId)) {
          return false;
        }
        envelopeIds.add(item.envelope.envelopeId);
        items.set(item.id, item);
        return true;
      },
      listPending: async (recipientDeviceId, nowMs, limit) => pendingFor(recipientDeviceId, nowMs).slice(0, limit),
      acknowledge: async (recipientDeviceId, ids) => {
        let removed = 0;
        for (const id of ids) {
          const item = items.get(id);
          if (item && item.recipientDeviceId === recipientDeviceId) {
            items.delete(id);
            removed += 1;
          }
        }
        return removed;
      },
      deleteAllFor: async (recipientDeviceId) => {
        for (const [id, item] of items) {
          if (item.recipientDeviceId === recipientDeviceId) {
            items.delete(id);
          }
        }
      },
      purgeExpired: async (nowMs) => purge(items, nowMs),
    },
    recovery: {
      find: async (recoveryId) => recovery.get(recoveryId) ?? null,
      upsert: async (recoveryId, authKeyHash, backup: RecoveryBackup) => {
        recovery.set(recoveryId, { authKeyHash, backup });
      },
      delete: async (recoveryId) => {
        recovery.delete(recoveryId);
      },
    },
  };
}

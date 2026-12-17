/**
 * Repositorios en memoria de la consola con SSO (desarrollo y pruebas). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * Mismo contrato que la versión PostgreSQL: el ID token canjeado es único entre sesiones y
 * cerrar sesión la marca como revocada sin borrarla (hasta que caduque).
 */

import type { ConsoleRepositories, ConsoleSessionRecord, SsoConfigRecord } from '../../core/console/ports.js';

export function createMemoryConsoleRepositories(): ConsoleRepositories {
  const configs = new Map<string, SsoConfigRecord>();
  const sessions = new Map<string, ConsoleSessionRecord>();

  return {
    configs: {
      put: async (record) => {
        configs.set(record.orgId, record);
      },
      find: async (orgId) => configs.get(orgId) ?? null,
      remove: async (orgId) => configs.delete(orgId),
      listByIssuer: async (issuer) => Array.from(configs.values()).filter((config) => config.issuer === issuer),
    },
    sessions: {
      create: async (record) => {
        const reused = Array.from(sessions.values()).some((session) => session.idTokenHash === record.idTokenHash);
        if (reused || sessions.has(record.tokenHash)) {
          return false;
        }
        sessions.set(record.tokenHash, record);
        return true;
      },
      find: async (tokenHash) => sessions.get(tokenHash) ?? null,
      revoke: async (tokenHash, nowMs) => {
        const current = sessions.get(tokenHash);
        if (current && current.revokedAt === null) {
          sessions.set(tokenHash, { ...current, revokedAt: nowMs });
        }
      },
      purgeExpired: async (nowMs) => {
        let purged = 0;
        for (const [tokenHash, session] of sessions) {
          if (session.expiresAt <= nowMs) {
            sessions.delete(tokenHash);
            purged += 1;
          }
        }
        return purged;
      },
    },
  };
}

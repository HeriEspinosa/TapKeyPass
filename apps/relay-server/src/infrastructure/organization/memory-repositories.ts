/**
 * Repositorios de organizaciones en memoria (desarrollo local y pruebas). Fase 7b.
 * Autor: Ing. Heri Espinosa
 *
 * Implementan exactamente los mismos puertos que el adaptador Prisma. Todo se pierde al
 * reiniciar el proceso: en producción se usa PostgreSQL (`DATABASE_URL`).
 * Node ejecuta JavaScript en un solo hilo, así que `consume` y `append` ya son atómicos aquí.
 */

import type { AuditEvent } from '@tapkeypass/shared-types';
import type {
  InviteRecord,
  MemberRecord,
  OrganizationRecord,
  OrganizationRepositories,
} from '../../core/organization/ports.js';

export function createMemoryOrganizationRepositories(): OrganizationRepositories {
  const organizations = new Map<string, OrganizationRecord>();
  const members = new Map<string, MemberRecord>();
  const deviceToMember = new Map<string, string>();
  const invites = new Map<string, InviteRecord>();
  const audit = new Map<string, AuditEvent[]>();

  const updateMember = (memberId: string, patch: Partial<MemberRecord>): void => {
    const current = members.get(memberId);
    if (current) {
      members.set(memberId, { ...current, ...patch });
    }
  };

  const activeMembers = (orgId: string): MemberRecord[] =>
    Array.from(members.values())
      .filter((member) => member.orgId === orgId && member.removedAt === null)
      .sort((a, b) => a.joinedAt - b.joinedAt);

  const isUsable = (invite: InviteRecord, nowMs: number): boolean =>
    invite.usedAt === null && invite.revokedAt === null && invite.expiresAt > nowMs;

  return {
    organizations: {
      create: async (organization) => {
        organizations.set(organization.orgId, organization);
      },
      findById: async (orgId) => organizations.get(orgId) ?? null,
      list: async (limit) =>
        Array.from(organizations.values())
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, limit),
      update: async (orgId, patch) => {
        const current = organizations.get(orgId);
        if (!current) {
          return null;
        }
        const updated: OrganizationRecord = {
          ...current,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.plan !== undefined ? { plan: patch.plan } : {}),
          ...(patch.maxDevicesPerMember !== undefined ? { maxDevicesPerMember: patch.maxDevicesPerMember } : {}),
          ...(patch.planExpiresAt !== undefined ? { planExpiresAt: patch.planExpiresAt } : {}),
        };
        organizations.set(orgId, updated);
        return updated;
      },
    },
    members: {
      create: async (member) => {
        members.set(member.memberId, member);
      },
      findById: async (memberId) => members.get(memberId) ?? null,
      listActive: async (orgId) => activeMembers(orgId),
      countActiveOwners: async (orgId) => activeMembers(orgId).filter((member) => member.role === 'owner').length,
      setRole: async (memberId, role) => updateMember(memberId, { role }),
      markRemoved: async (memberId, nowMs) => updateMember(memberId, { removedAt: nowMs }),
    },
    orgDevices: {
      attach: async (deviceId, memberId) => {
        if (deviceToMember.has(deviceId)) {
          throw new Error('El dispositivo ya pertenece a un miembro.');
        }
        deviceToMember.set(deviceId, memberId);
      },
      memberOf: async (deviceId) => deviceToMember.get(deviceId) ?? null,
      devicesOf: async (memberId) =>
        Array.from(deviceToMember.entries())
          .filter(([, owner]) => owner === memberId)
          .map(([deviceId]) => deviceId),
      detach: async (deviceId) => {
        deviceToMember.delete(deviceId);
      },
      detachAll: async (memberId) => {
        for (const [deviceId, owner] of deviceToMember) {
          if (owner === memberId) {
            deviceToMember.delete(deviceId);
          }
        }
      },
    },
    invites: {
      create: async (invite) => {
        invites.set(invite.inviteId, invite);
      },
      consume: async (codeHash, nowMs) => {
        const invite = Array.from(invites.values()).find((candidate) => candidate.codeHash === codeHash);
        if (!invite || !isUsable(invite, nowMs)) {
          return null;
        }
        const used: InviteRecord = { ...invite, usedAt: nowMs };
        invites.set(invite.inviteId, used);
        return used;
      },
      findById: async (inviteId) => invites.get(inviteId) ?? null,
      listActive: async (orgId, nowMs) =>
        Array.from(invites.values())
          .filter((invite) => invite.orgId === orgId && isUsable(invite, nowMs))
          .sort((a, b) => b.createdAt - a.createdAt),
      revoke: async (inviteId, nowMs) => {
        const invite = invites.get(inviteId);
        if (invite) {
          invites.set(inviteId, { ...invite, revokedAt: nowMs });
        }
      },
    },
    audit: {
      append: async (orgId, build) => {
        const chain = audit.get(orgId) ?? [];
        const last = chain.at(-1);
        const event = build(last ? { seq: last.seq, hash: last.hash } : null);
        audit.set(orgId, [...chain, event]);
        return event;
      },
      list: async (orgId, afterSeq, limit) =>
        (audit.get(orgId) ?? []).filter((event) => event.seq > afterSeq).slice(0, limit),
    },
  };
}

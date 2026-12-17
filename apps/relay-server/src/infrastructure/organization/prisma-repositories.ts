/**
 * Repositorios de organizaciones sobre PostgreSQL con Prisma 7. Fase 7b.
 * Autor: Ing. Heri Espinosa
 *
 * - Cada columna con valores cerrados (plan, rol, acción) se valida con Zod al leerla: un registro
 *   alterado en la base de datos nunca llega al núcleo con una forma inesperada.
 * - `consume` gasta la invitación con un `updateMany` condicionado (no usada, no revocada, vigente):
 *   dos peticiones simultáneas con el mismo código no pueden gastarlo las dos.
 * - `append` encadena el evento dentro de una transacción; si otra escritura tomó el mismo número
 *   de secuencia (índice único `orgId + seq`), se reintenta con el nuevo último eslabón.
 */

import {
  AuditActionSchema,
  AuditActorSchema,
  OrgRoleSchema,
  PlanIdSchema,
  type AuditActor,
  type AuditEvent,
} from '@tapkeypass/shared-types';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import type {
  InviteRecord,
  MemberRecord,
  OrganizationRecord,
  OrganizationRepositories,
} from '../../core/organization/ports.js';
import { ms, parseColumn } from '../mailbox/prisma-repositories.js';

const AUDIT_APPEND_ATTEMPTS = 5;

interface OrganizationRow {
  id: string;
  name: string;
  plan: string;
  maxDevicesPerMember: number | null;
  createdAt: Date;
  planExpiresAt: Date | null;
}

interface MemberRow {
  id: string;
  orgId: string;
  role: string;
  label: string;
  primaryDeviceId: string;
  joinedAt: Date;
  removedAt: Date | null;
}

interface InviteRow {
  id: string;
  orgId: string;
  codeHash: string;
  role: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
}

interface AuditRow {
  id: string;
  seq: number;
  at: Date;
  actorType: string;
  actorMemberId: string | null;
  actorRef: string | null;
  action: string;
  targetMemberId: string | null;
  targetDeviceId: string | null;
  detail: string | null;
  prevHash: string;
  hash: string;
}

function toOrganization(row: OrganizationRow): OrganizationRecord {
  return {
    orgId: row.id,
    name: row.name,
    plan: parseColumn(PlanIdSchema, row.plan, 'Organization.plan'),
    maxDevicesPerMember: row.maxDevicesPerMember,
    createdAt: ms(row.createdAt),
    planExpiresAt: row.planExpiresAt ? ms(row.planExpiresAt) : null,
  };
}

function toMember(row: MemberRow): MemberRecord {
  return {
    memberId: row.id,
    orgId: row.orgId,
    role: parseColumn(OrgRoleSchema, row.role, 'OrgMember.role'),
    label: row.label,
    primaryDeviceId: row.primaryDeviceId,
    joinedAt: ms(row.joinedAt),
    removedAt: row.removedAt ? ms(row.removedAt) : null,
  };
}

function toInvite(row: InviteRow): InviteRecord {
  return {
    inviteId: row.id,
    orgId: row.orgId,
    codeHash: row.codeHash,
    role: parseColumn(OrgRoleSchema, row.role, 'OrgInvite.role'),
    createdAt: ms(row.createdAt),
    expiresAt: ms(row.expiresAt),
    usedAt: row.usedAt ? ms(row.usedAt) : null,
    revokedAt: row.revokedAt ? ms(row.revokedAt) : null,
  };
}

function toActor(row: AuditRow): AuditActor {
  if (row.actorType === 'member' && row.actorMemberId) {
    return { type: 'member', memberId: row.actorMemberId };
  }
  if (row.actorType === 'operator') {
    return { type: 'operator' };
  }
  if (row.actorType === 'sso' && row.actorRef) {
    return parseColumn(AuditActorSchema, { type: 'sso', ref: row.actorRef }, 'AuditEvent.actorRef');
  }
  throw new Error('La columna AuditEvent.actorType contiene datos con un formato inesperado.');
}

function toAuditEvent(row: AuditRow): AuditEvent {
  return {
    eventId: row.id,
    seq: row.seq,
    at: ms(row.at),
    actor: toActor(row),
    action: parseColumn(AuditActionSchema, row.action, 'AuditEvent.action'),
    targetMemberId: row.targetMemberId,
    targetDeviceId: row.targetDeviceId,
    detail: row.detail,
    prevHash: row.prevHash,
    hash: row.hash,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function createPrismaOrganizationRepositories(prisma: PrismaClient): OrganizationRepositories {
  const usableInvite = (nowMs: number) => ({ usedAt: null, revokedAt: null, expiresAt: { gt: new Date(nowMs) } });

  return {
    organizations: {
      create: async (organization) => {
        await prisma.organization.create({
          data: {
            id: organization.orgId,
            name: organization.name,
            plan: organization.plan,
            maxDevicesPerMember: organization.maxDevicesPerMember,
            createdAt: new Date(organization.createdAt),
            planExpiresAt: organization.planExpiresAt === null ? null : new Date(organization.planExpiresAt),
          },
        });
      },
      findById: async (orgId) => {
        const row = await prisma.organization.findUnique({ where: { id: orgId } });
        return row ? toOrganization(row) : null;
      },
      list: async (limit) => {
        const rows = await prisma.organization.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
        return rows.map(toOrganization);
      },
      update: async (orgId, patch) => {
        const result = await prisma.organization.updateMany({
          where: { id: orgId },
          data: {
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.plan !== undefined ? { plan: patch.plan } : {}),
            ...(patch.maxDevicesPerMember !== undefined ? { maxDevicesPerMember: patch.maxDevicesPerMember } : {}),
            ...(patch.planExpiresAt !== undefined
              ? { planExpiresAt: patch.planExpiresAt === null ? null : new Date(patch.planExpiresAt) }
              : {}),
          },
        });
        if (result.count === 0) {
          return null;
        }
        const row = await prisma.organization.findUnique({ where: { id: orgId } });
        return row ? toOrganization(row) : null;
      },
    },
    members: {
      create: async (member) => {
        await prisma.orgMember.create({
          data: {
            id: member.memberId,
            orgId: member.orgId,
            role: member.role,
            label: member.label,
            primaryDeviceId: member.primaryDeviceId,
            joinedAt: new Date(member.joinedAt),
          },
        });
      },
      findById: async (memberId) => {
        const row = await prisma.orgMember.findUnique({ where: { id: memberId } });
        return row ? toMember(row) : null;
      },
      listActive: async (orgId) => {
        const rows = await prisma.orgMember.findMany({ where: { orgId, removedAt: null }, orderBy: { joinedAt: 'asc' } });
        return rows.map(toMember);
      },
      countActiveOwners: async (orgId) => prisma.orgMember.count({ where: { orgId, removedAt: null, role: 'owner' } }),
      setRole: async (memberId, role) => {
        await prisma.orgMember.update({ where: { id: memberId }, data: { role } });
      },
      markRemoved: async (memberId, nowMs) => {
        await prisma.orgMember.update({ where: { id: memberId }, data: { removedAt: new Date(nowMs) } });
      },
    },
    orgDevices: {
      attach: async (deviceId, memberId, nowMs) => {
        await prisma.orgDevice.create({ data: { deviceId, memberId, attachedAt: new Date(nowMs) } });
      },
      memberOf: async (deviceId) => (await prisma.orgDevice.findUnique({ where: { deviceId } }))?.memberId ?? null,
      devicesOf: async (memberId) =>
        (await prisma.orgDevice.findMany({ where: { memberId }, orderBy: { attachedAt: 'asc' } })).map((row) => row.deviceId),
      detach: async (deviceId) => {
        await prisma.orgDevice.deleteMany({ where: { deviceId } });
      },
      detachAll: async (memberId) => {
        await prisma.orgDevice.deleteMany({ where: { memberId } });
      },
    },
    invites: {
      create: async (invite) => {
        await prisma.orgInvite.create({
          data: {
            id: invite.inviteId,
            orgId: invite.orgId,
            codeHash: invite.codeHash,
            role: invite.role,
            createdAt: new Date(invite.createdAt),
            expiresAt: new Date(invite.expiresAt),
          },
        });
      },
      consume: async (codeHash, nowMs) => {
        const spent = await prisma.orgInvite.updateMany({
          where: { codeHash, ...usableInvite(nowMs) },
          data: { usedAt: new Date(nowMs) },
        });
        if (spent.count !== 1) {
          return null;
        }
        const row = await prisma.orgInvite.findUnique({ where: { codeHash } });
        return row ? toInvite(row) : null;
      },
      findById: async (inviteId) => {
        const row = await prisma.orgInvite.findUnique({ where: { id: inviteId } });
        return row ? toInvite(row) : null;
      },
      listActive: async (orgId, nowMs) => {
        const rows = await prisma.orgInvite.findMany({
          where: { orgId, ...usableInvite(nowMs) },
          orderBy: { createdAt: 'desc' },
        });
        return rows.map(toInvite);
      },
      revoke: async (inviteId, nowMs) => {
        await prisma.orgInvite.updateMany({ where: { id: inviteId, revokedAt: null }, data: { revokedAt: new Date(nowMs) } });
      },
    },
    audit: {
      append: async (orgId, build) => {
        for (let attempt = 1; ; attempt += 1) {
          try {
            return await prisma.$transaction(async (tx) => {
              const last = await tx.auditEvent.findFirst({ where: { orgId }, orderBy: { seq: 'desc' } });
              const event = build(last ? { seq: last.seq, hash: last.hash } : null);
              await tx.auditEvent.create({
                data: {
                  id: event.eventId,
                  orgId,
                  seq: event.seq,
                  at: new Date(event.at),
                  actorType: event.actor.type,
                  actorMemberId: event.actor.type === 'member' ? event.actor.memberId : null,
                  actorRef: event.actor.type === 'sso' ? event.actor.ref : null,
                  action: event.action,
                  targetMemberId: event.targetMemberId,
                  targetDeviceId: event.targetDeviceId,
                  detail: event.detail,
                  prevHash: event.prevHash,
                  hash: event.hash,
                },
              });
              return event;
            });
          } catch (error) {
            if (!isUniqueViolation(error) || attempt >= AUDIT_APPEND_ATTEMPTS) {
              throw error;
            }
          }
        }
      },
      list: async (orgId, afterSeq, limit) => {
        const rows = await prisma.auditEvent.findMany({
          where: { orgId, seq: { gt: afterSeq } },
          orderBy: { seq: 'asc' },
          take: limit,
        });
        return rows.map(toAuditEvent);
      },
    },
  };
}

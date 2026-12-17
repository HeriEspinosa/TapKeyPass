/**
 * Pruebas de los contratos de organización (Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Jerarquía de roles: el dueño asigna todo, el administrador solo miembros y lectores, y los
 *   demás nada.
 * - Que el lector no pueda invitar a espacios ni entregar sus claves, pero sí responder y salir.
 * - Límite de 1 navegador + 1 teléfono por persona en el plan Gratis y sin límite propio en el resto.
 * - Textos visibles normalizados y sin caracteres de control ni marcas bidireccionales.
 * - Códigos de invitación de 128 bits en base64url.
 * - Texto canónico del hash de auditoría: cualquier campo distinto cambia el texto.
 */

import { describe, expect, it } from 'vitest';
import {
  MAILBOX_KIND_FEATURE,
  MailboxItemKindSchema,
  MemberLabelSchema,
  ORG_ROLE_BLOCKED_KINDS,
  ORGANIZATION_LIMITS,
  OrgInviteCodeSchema,
  OrgNameSchema,
  OrganizationUpdateRequestSchema,
  PLAN_DEVICE_LIMITS,
  PLAN_MEMBER_LIMITS,
  OrganizationSchema,
  auditEventHashInput,
  isOrgPlanActive,
  canManageOrgRole,
  isOrgManager,
  type AuditEvent,
} from '../index.js';

describe('roles de organización', () => {
  it('el dueño gestiona todos los roles; el administrador solo miembros y lectores', () => {
    expect(canManageOrgRole('owner', 'owner')).toBe(true);
    expect(canManageOrgRole('owner', 'admin')).toBe(true);
    expect(canManageOrgRole('admin', 'member')).toBe(true);
    expect(canManageOrgRole('admin', 'viewer')).toBe(true);
    expect(canManageOrgRole('admin', 'admin')).toBe(false);
    expect(canManageOrgRole('admin', 'owner')).toBe(false);
    expect(canManageOrgRole('member', 'viewer')).toBe(false);
    expect(canManageOrgRole('viewer', 'viewer')).toBe(false);
  });

  it('solo dueños y administradores administran', () => {
    expect(isOrgManager('owner')).toBe(true);
    expect(isOrgManager('admin')).toBe(true);
    expect(isOrgManager('member')).toBe(false);
    expect(isOrgManager('viewer')).toBe(false);
  });

  it('el lector no puede invitar a espacios ni entregar claves, pero sí responder y salir', () => {
    expect(ORG_ROLE_BLOCKED_KINDS.viewer).toEqual(['workspace_invite', 'workspace_grant']);
    expect(ORG_ROLE_BLOCKED_KINDS.viewer).not.toContain('workspace_invite_reply');
    expect(ORG_ROLE_BLOCKED_KINDS.viewer).not.toContain('workspace_exit');
    expect(ORG_ROLE_BLOCKED_KINDS.viewer).not.toContain('trust_revocation');
    expect(ORG_ROLE_BLOCKED_KINDS.member).toEqual([]);
  });

  it('la atestación de organización viaja por el buzón sin depender del plan', () => {
    expect(MailboxItemKindSchema.options).toContain('org_attachment');
    expect(MAILBOX_KIND_FEATURE.org_attachment).toBeNull();
  });
});

describe('plan individual y caducidad del plan', () => {
  it('Plus es para una persona; los demás planes no limitan personas', () => {
    expect(PLAN_MEMBER_LIMITS).toEqual({ free: null, plus: 1, teams: null, enterprise: null });
  });

  it('un plan sin fecha no caduca; con fecha vale hasta ese instante (exclusivo)', () => {
    expect(isOrgPlanActive({ planExpiresAt: null }, Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(isOrgPlanActive({ planExpiresAt: 1_000 }, 999)).toBe(true);
    expect(isOrgPlanActive({ planExpiresAt: 1_000 }, 1_000)).toBe(false);
  });

  it('una organización de un relay anterior (sin planExpiresAt) se lee como sin caducidad', () => {
    const legacy = { orgId: crypto.randomUUID(), name: 'Agencia', plan: 'plus', maxDevicesPerMember: null, createdAt: 1 };
    expect(OrganizationSchema.parse(legacy).planExpiresAt).toBeNull();
  });

  it('el operador puede renovar o quitar la caducidad', () => {
    expect(OrganizationUpdateRequestSchema.parse({ planExpiresAt: 5_000 })).toEqual({ planExpiresAt: 5_000 });
    expect(OrganizationUpdateRequestSchema.parse({ planExpiresAt: null })).toEqual({ planExpiresAt: null });
    expect(OrganizationUpdateRequestSchema.safeParse({ planExpiresAt: -1 }).success).toBe(false);
  });
});

describe('límites por plan', () => {
  it('Gratis: 1 navegador y 1 teléfono por persona; los demás sin límite propio', () => {
    expect(PLAN_DEVICE_LIMITS.free).toEqual({ browser_extension: 1, mobile: 1 });
    expect(PLAN_DEVICE_LIMITS.plus).toBeNull();
    expect(PLAN_DEVICE_LIMITS.teams).toBeNull();
    expect(PLAN_DEVICE_LIMITS.enterprise).toBeNull();
  });
});

describe('textos visibles y códigos', () => {
  it('normaliza y recorta nombres válidos', () => {
    expect(OrgNameSchema.parse('  Agencia Norte  ')).toBe('Agencia Norte');
    expect(MemberLabelSchema.parse('Ana\u0301')).toBe('Aná');
  });

  it('rechaza vacíos, demasiado largos, controles y marcas bidireccionales', () => {
    expect(OrgNameSchema.safeParse('   ').success).toBe(false);
    expect(OrgNameSchema.safeParse('x'.repeat(ORGANIZATION_LIMITS.NAME_MAX_CHARS + 1)).success).toBe(false);
    expect(MemberLabelSchema.safeParse('Ana\nAdmin').success).toBe(false);
    expect(MemberLabelSchema.safeParse('Ana\u202Enimda').success).toBe(false);
    expect(MemberLabelSchema.safeParse('Ana\u2028Admin').success).toBe(false);
    // Al final, el separador es espacio en blanco y se recorta: el valor resultante no lo contiene.
    expect(MemberLabelSchema.parse('Ana\u2028')).toBe('Ana');
  });

  it('el código de invitación son 22 caracteres base64url', () => {
    expect(OrgInviteCodeSchema.safeParse('A'.repeat(22)).success).toBe(true);
    expect(OrgInviteCodeSchema.safeParse('A'.repeat(21)).success).toBe(false);
    expect(OrgInviteCodeSchema.safeParse(`${'A'.repeat(21)}=`).success).toBe(false);
  });

  it('un cambio de organización sin campos se rechaza', () => {
    expect(OrganizationUpdateRequestSchema.safeParse({}).success).toBe(false);
    expect(OrganizationUpdateRequestSchema.safeParse({ plan: 'teams' }).success).toBe(true);
  });
});

describe('hash de auditoría', () => {
  const ORG_ID = '7f3a1a3e-4b9e-4d5c-9a63-2b7c1d9e8f10';
  const base: Omit<AuditEvent, 'hash'> = {
    eventId: '0b8d4c2e-6a1f-4e3b-8c7d-5f9a2b1c3d4e',
    seq: 1,
    at: 1_800_000_000_000,
    actor: { type: 'operator' },
    action: 'org_created',
    targetMemberId: null,
    targetDeviceId: null,
    detail: 'teams',
    prevHash: ORGANIZATION_LIMITS.AUDIT_GENESIS_HASH,
  };

  it('cualquier campo distinto produce otro texto canónico', () => {
    const reference = auditEventHashInput(ORG_ID, base);
    const variants: Omit<AuditEvent, 'hash'>[] = [
      { ...base, seq: 2 },
      { ...base, at: base.at + 1 },
      { ...base, action: 'org_updated' },
      { ...base, detail: 'free' },
      { ...base, actor: { type: 'member', memberId: base.eventId } },
      { ...base, prevHash: 'f'.repeat(64) },
    ];
    for (const variant of variants) {
      expect(auditEventHashInput(ORG_ID, variant)).not.toBe(reference);
    }
    expect(auditEventHashInput('00000000-0000-4000-8000-000000000000', base)).not.toBe(reference);
  });
});

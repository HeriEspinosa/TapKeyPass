/**
 * Pruebas de las reglas de organización del teléfono (Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Que la interfaz ofrece a cada rol solo los roles que el relay le deja asignar.
 * - Que solo dueños y administradores ven las herramientas de administración.
 * - Que nadie se gestiona a sí mismo y que un administrador no toca a otros administradores.
 * - Que solo se envía atestación a dispositivos propios que aún no están (activos) en el miembro.
 */

import type { OrgMember, OrgMembership, OrgRole } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { assignableRoles, canAdminister, canManageMember, needsAttestation } from '../core/organization.js';

const NOW = 1_800_000_000_000;

function member(memberId: string, role: OrgRole, devices: OrgMember['devices'] = []): OrgMember {
  return {
    memberId,
    role,
    label: `Persona ${memberId.slice(0, 4)}`,
    primaryDeviceId: '00000000-0000-4000-8000-0000000000aa',
    joinedAt: NOW,
    removedAt: null,
    devices,
  };
}

function membershipAs(role: OrgRole, devices: OrgMember['devices'] = []): OrgMembership {
  return {
    organization: { orgId: '00000000-0000-4000-8000-000000000001', name: 'Agencia Norte', plan: 'teams', maxDevicesPerMember: null, createdAt: NOW, planExpiresAt: null },
    member: member('00000000-0000-4000-8000-000000000010', role, devices),
  };
}

describe('roles en la interfaz', () => {
  it('ofrece a cada rol solo lo que el relay le deja asignar', () => {
    expect(assignableRoles('owner')).toEqual(['owner', 'admin', 'member', 'viewer']);
    expect(assignableRoles('admin')).toEqual(['member', 'viewer']);
    expect(assignableRoles('member')).toEqual([]);
    expect(assignableRoles('viewer')).toEqual([]);
  });

  it('solo dueños y administradores administran', () => {
    expect(canAdminister(null)).toBe(false);
    expect(canAdminister(membershipAs('owner'))).toBe(true);
    expect(canAdminister(membershipAs('admin'))).toBe(true);
    expect(canAdminister(membershipAs('member'))).toBe(false);
  });

  it('nadie se gestiona a sí mismo y el administrador no toca a otros administradores', () => {
    const admin = membershipAs('admin');
    expect(canManageMember(admin, admin.member)).toBe(false);
    expect(canManageMember(admin, member('00000000-0000-4000-8000-000000000020', 'member'))).toBe(true);
    expect(canManageMember(admin, member('00000000-0000-4000-8000-000000000021', 'admin'))).toBe(false);
    expect(canManageMember(membershipAs('owner'), member('00000000-0000-4000-8000-000000000022', 'admin'))).toBe(true);
  });
});

describe('atestaciones pendientes', () => {
  const browserId = '00000000-0000-4000-8000-0000000000bb';

  it('pide atestación para un dispositivo propio que aún no está o fue dado de baja', () => {
    expect(needsAttestation(membershipAs('member'), browserId)).toBe(true);
    const revoked = membershipAs('member', [
      { deviceId: browserId, platform: 'browser_extension', approval: 'approved', lastSeenAt: NOW, revokedAt: NOW },
    ]);
    expect(needsAttestation(revoked, browserId)).toBe(true);
  });

  it('no repite la atestación de un dispositivo ya sumado', () => {
    const attached = membershipAs('member', [
      { deviceId: browserId, platform: 'browser_extension', approval: 'approved', lastSeenAt: NOW, revokedAt: null },
    ]);
    expect(needsAttestation(attached, browserId)).toBe(false);
  });
});

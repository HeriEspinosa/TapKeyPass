/**
 * Reglas de organización en el teléfono (núcleo puro, sin SDK nativo). Fase 7b.
 * Autor: Ing. Heri Espinosa
 *
 * El relay hace cumplir los roles y los límites; estas funciones solo deciden qué ofrece la
 * interfaz para no mostrar acciones que el relay va a rechazar:
 * - Qué roles puede asignar quien administra (los mismos que `ORG_ASSIGNABLE_ROLES`).
 * - A qué miembros puede gestionar (nunca a sí mismo: para eso está «Salir»).
 * - Qué dispositivos propios todavía necesitan su atestación para sumarse.
 */

import {
  ORG_ASSIGNABLE_ROLES,
  canManageOrgRole,
  isOrgManager,
  type OrgMember,
  type OrgMembership,
  type OrgRole,
} from '@tapkeypass/shared-types';

/** Roles que la persona puede elegir al invitar o al cambiar el rol de otra. */
export function assignableRoles(role: OrgRole): readonly OrgRole[] {
  return ORG_ASSIGNABLE_ROLES[role];
}

/** ¿Muestra la interfaz las herramientas de administración (invitar, ver miembros)? */
export function canAdminister(membership: OrgMembership | null): boolean {
  return membership !== null && isOrgManager(membership.member.role);
}

/** ¿Puede quien administra cambiar el rol o quitar a este miembro? */
export function canManageMember(membership: OrgMembership, target: OrgMember): boolean {
  return target.memberId !== membership.member.memberId && canManageOrgRole(membership.member.role, target.role);
}

/** ¿Este dispositivo propio todavía no figura (activo) entre los dispositivos del miembro? */
export function needsAttestation(membership: OrgMembership, deviceId: string): boolean {
  return !membership.member.devices.some((device) => device.deviceId === deviceId && device.revokedAt === null);
}

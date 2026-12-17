/**
 * Qué puede hacer cada rol de consola (núcleo puro, sin React ni Next.js). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * Refleja en la interfaz las reglas que IMPONE el relay (la consola solo oculta botones; el relay
 * vuelve a comprobar todo en cada petición):
 * - `admin`: invita y gestiona con los límites de un administrador de la organización
 *   (`ORG_ASSIGNABLE_ROLES.admin`: miembros y lectores). Nunca toca dueños ni administradores.
 * - `auditor`: solo lectura.
 */
import { ORG_ASSIGNABLE_ROLES, type ConsoleRole, type OrgRole } from '@tapkeypass/shared-types';

export interface ConsoleCapabilities {
  readonly canWrite: boolean;
  /** Roles que puede invitar o asignar. */
  readonly assignableRoles: readonly OrgRole[];
}

export function capabilitiesFor(role: ConsoleRole): ConsoleCapabilities {
  return role === 'admin'
    ? { canWrite: true, assignableRoles: ORG_ASSIGNABLE_ROLES.admin }
    : { canWrite: false, assignableRoles: [] };
}

/** ¿Puede cambiar de rol o quitar a alguien con rol `target`? */
export function canManageMember(capabilities: ConsoleCapabilities, target: OrgRole): boolean {
  return capabilities.canWrite && capabilities.assignableRoles.includes(target);
}

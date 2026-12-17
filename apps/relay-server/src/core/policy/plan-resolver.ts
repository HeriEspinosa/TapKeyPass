/**
 * Resolución del plan y del rol de organización de un dispositivo (patrón Strategy).
 * Autor: Ing. Heri Espinosa
 *
 * - Fase 7a: un único plan para todo el relay (`RELAY_DEFAULT_PLAN`).
 * - Fase 7b: `OrganizationService` (en `core/organization/`) implementa este puerto: cada
 *   dispositivo recibe el plan de su organización y su rol; los dispositivos sin organización
 *   siguen con `RELAY_DEFAULT_PLAN`. Los casos de uso del buzón solo conocen este puerto.
 *
 * `deviceId = null` representa operaciones sin dispositivo autenticado (el respaldo de
 * recuperación se localiza con el código de 24 palabras, no con una cuenta). Si el teléfono
 * presenta además su token al subir el respaldo, se usa el plan de ese teléfono (Plus individual).
 *
 * El plan de una organización vale mientras no pase su `planExpiresAt`; después se aplica el
 * plan por defecto del relay.
 */

import type { OrgRole, PlanId } from '@tapkeypass/shared-types';

export interface PlanResolverPort {
  planFor: (deviceId: string | null) => Promise<PlanId>;
  /** Rol del dispositivo en su organización, o `null` si no pertenece a ninguna. */
  roleFor: (deviceId: string) => Promise<OrgRole | null>;
}

/**
 * Pertenencia de un dispositivo a una organización, vista desde el buzón. Antes de borrar un
 * dispositivo del relay (derecho de supresión), el buzón le pide a la organización que lo separe.
 */
export interface DeviceMembershipPort {
  forgetDevice: (deviceId: string) => Promise<void>;
}

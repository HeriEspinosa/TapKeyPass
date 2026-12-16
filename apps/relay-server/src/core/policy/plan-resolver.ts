/**
 * Resolución del plan de un dispositivo (patrón Strategy).
 * Autor: Ing. Heri Espinosa
 *
 * - Fase 7a: `StaticPlanResolver`, un único plan para todo el relay (`RELAY_DEFAULT_PLAN`).
 *   Es el caso de una instalación propia, donde la organización entera tiene el mismo plan.
 * - Fase 7b: un resolvedor por organización sustituirá a este sin tocar los casos de uso.
 *
 * `deviceId = null` representa operaciones sin dispositivo autenticado (el respaldo de
 * recuperación se localiza con el código de 24 palabras, no con una cuenta).
 */

import type { PlanId } from '@tapkeypass/shared-types';

export interface PlanResolverPort {
  planFor: (deviceId: string | null) => Promise<PlanId>;
}

export class StaticPlanResolver implements PlanResolverPort {
  private readonly plan: PlanId;

  public constructor(plan: PlanId) {
    this.plan = plan;
  }

  public async planFor(): Promise<PlanId> {
    return this.plan;
  }
}

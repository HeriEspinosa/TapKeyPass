/**
 * Políticas del relay aplicadas en el teléfono (núcleo puro, sin SDK nativo).
 * Autor: Ing. Heri Espinosa
 *
 * Fase 7a: una empresa que instala su propio relay puede publicar políticas en `GET /v1/policy`
 * (por ejemplo, bloqueo automático más corto). El relay NO es de confianza, así que el teléfono
 * aplica una regla simple: una política del relay solo puede ENDURECER los límites locales,
 * nunca relajarlos. Un relay malicioso que publique un bloqueo de una hora no consigue nada:
 * se queda el límite propio de la app.
 */

import { SECURITY_LIMITS, type RelayPolicyDocument } from '@tapkeypass/shared-types';

/**
 * Tiempo en segundo plano tras el cual se bloquea la bóveda: el menor entre el límite propio
 * de la app y el que exija la política del relay (si hay política y fija uno).
 */
export function effectiveAutoLockMs(
  policy: RelayPolicyDocument | null,
  appLimitMs: number = SECURITY_LIMITS.VAULT_AUTO_LOCK_MS,
): number {
  const policyLimit = policy?.maxAutoLockMs;
  if (policyLimit === null || policyLimit === undefined || policyLimit <= 0) {
    return appLimitMs;
  }
  return Math.min(appLimitMs, policyLimit);
}

/**
 * Indica si el teléfono tiene motivos para consultar la política del relay de la app.
 * Por privacidad, un teléfono que no usa el relay (sin navegadores, teléfonos vinculados ni
 * recuperación en línea) no lo contacta solo por leer la política.
 */
export function shouldFetchRelayPolicy(usage: {
  readonly trustedBrowsers: number;
  readonly syncActive: boolean;
  readonly recoveryEnabled: boolean;
}): boolean {
  return usage.trustedBrowsers > 0 || usage.syncActive || usage.recoveryEnabled;
}

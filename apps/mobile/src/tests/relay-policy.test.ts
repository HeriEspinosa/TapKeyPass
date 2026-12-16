/**
 * Pruebas de las políticas del relay en el teléfono (Fase 7a).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Que sin política (o sin límite de bloqueo) se usa el límite propio de la app.
 * - Que una política más estricta acorta el bloqueo automático.
 * - Que una política más laxa NUNCA alarga el bloqueo (el relay no es de confianza).
 * - Que el teléfono solo consulta la política si ya usa el relay (privacidad).
 */

import { SECURITY_LIMITS, type RelayPolicyDocument } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { effectiveAutoLockMs, shouldFetchRelayPolicy } from '../core/relay-policy.js';

function policyWith(maxAutoLockMs: number | null): RelayPolicyDocument {
  return {
    plan: 'enterprise',
    features: ['vault', 'policies'],
    requireKem1024: false,
    deviceApproval: false,
    networkRestricted: false,
    accessHours: null,
    maxAutoLockMs,
  };
}

describe('effectiveAutoLockMs', () => {
  it('usa el límite de la app si no hay política o no fija bloqueo', () => {
    expect(effectiveAutoLockMs(null)).toBe(SECURITY_LIMITS.VAULT_AUTO_LOCK_MS);
    expect(effectiveAutoLockMs(policyWith(null))).toBe(SECURITY_LIMITS.VAULT_AUTO_LOCK_MS);
  });

  it('acorta el bloqueo cuando la política es más estricta', () => {
    expect(effectiveAutoLockMs(policyWith(30_000))).toBe(30_000);
  });

  it('nunca alarga el bloqueo aunque la política lo pida', () => {
    expect(effectiveAutoLockMs(policyWith(120_000), 60_000)).toBe(60_000);
  });
});

describe('shouldFetchRelayPolicy', () => {
  it('no contacta el relay si el teléfono no lo usa', () => {
    expect(shouldFetchRelayPolicy({ trustedBrowsers: 0, syncActive: false, recoveryEnabled: false })).toBe(false);
  });

  it.each([
    { trustedBrowsers: 1, syncActive: false, recoveryEnabled: false },
    { trustedBrowsers: 0, syncActive: true, recoveryEnabled: false },
    { trustedBrowsers: 0, syncActive: false, recoveryEnabled: true },
  ])('consulta la política cuando el relay ya está en uso (%o)', (usage) => {
    expect(shouldFetchRelayPolicy(usage)).toBe(true);
  });
});

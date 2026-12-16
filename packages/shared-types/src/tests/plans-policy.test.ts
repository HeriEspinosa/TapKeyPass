/**
 * Planes, derechos y contratos de política del relay (Fase 7a).
 * Autor: Ing. Heri Espinosa
 */
import { describe, expect, it } from 'vitest';
import {
  featuresForPlan,
  isLimitedFeature,
  PLAN_FEATURE_IDS,
  PLAN_FEATURE_MATRIX,
  PLAN_IDS,
  PLANS,
  planIncludes,
} from '../core/plans.js';
import { MailboxItemKindSchema } from '../protocol/mailbox.js';
import {
  AccessHoursSchema,
  AdminDeviceFilterSchema,
  MAILBOX_KIND_FEATURE,
  RECOVERY_UPLOAD_FEATURE,
  RelayPolicyDocumentSchema,
} from '../protocol/relay-policy.js';

describe('planes', () => {
  it('declara cada plan una vez y en orden', () => {
    expect(PLANS.map((plan) => plan.id)).toEqual([...PLAN_IDS]);
  });

  it('la bóveda sin límite y las funciones de seguridad básicas están en todos los planes', () => {
    for (const planId of PLAN_IDS) {
      for (const featureId of ['vault', 'autofill', 'totp', 'recoveryKit'] as const) {
        expect(planIncludes(planId, featureId), `${planId}/${featureId}`).toBe(true);
      }
    }
  });

  it('cada plan superior incluye todo lo del anterior', () => {
    for (let index = 1; index < PLAN_IDS.length; index += 1) {
      const previous = PLAN_IDS[index - 1];
      const current = PLAN_IDS[index];
      if (previous === undefined || current === undefined) {
        throw new Error('Índice de plan fuera de rango');
      }
      for (const featureId of featuresForPlan(previous)) {
        expect(planIncludes(current, featureId), `${current} ⊇ ${previous}: ${featureId}`).toBe(true);
      }
    }
  });

  it('toda celda «limited» tiene un texto de límite declarado', () => {
    for (const featureId of PLAN_FEATURE_IDS) {
      for (const planId of PLAN_IDS) {
        if (PLAN_FEATURE_MATRIX[featureId][planId] === 'limited') {
          expect(isLimitedFeature(featureId), `${featureId}/${planId}`).toBe(true);
        }
      }
    }
  });
});

describe('derechos que aplica el relay', () => {
  it('cubre todos los tipos de sobre', () => {
    expect(Object.keys(MAILBOX_KIND_FEATURE).sort()).toEqual([...MailboxItemKindSchema.options].sort());
  });

  it('nunca limita revocar un vínculo ni salir de un espacio', () => {
    expect(MAILBOX_KIND_FEATURE.trust_revocation).toBeNull();
    expect(MAILBOX_KIND_FEATURE.workspace_exit).toBeNull();
  });

  it('el plan Gratis no puede sincronizar teléfonos, compartir ni subir el respaldo en línea', () => {
    expect(planIncludes('free', 'phoneSync')).toBe(false);
    expect(planIncludes('free', 'sharedWorkspaces')).toBe(false);
    expect(planIncludes('free', RECOVERY_UPLOAD_FEATURE)).toBe(false);
    expect(planIncludes('enterprise', RECOVERY_UPLOAD_FEATURE)).toBe(true);
  });
});

describe('contratos de política', () => {
  const document = {
    plan: 'enterprise',
    features: ['vault'],
    requireKem1024: true,
    deviceApproval: true,
    networkRestricted: false,
    accessHours: { start: '08:00', end: '20:00', timeZone: 'America/Mexico_City', days: ['mon', 'fri'] },
    maxAutoLockMs: 30_000,
  };

  it('acepta un documento válido', () => {
    expect(RelayPolicyDocumentSchema.parse(document)).toEqual(document);
  });

  it('rechaza horas mal formadas o una franja vacía', () => {
    expect(AccessHoursSchema.safeParse({ ...document.accessHours, start: '24:00' }).success).toBe(false);
    expect(AccessHoursSchema.safeParse({ ...document.accessHours, end: '08:00' }).success).toBe(false);
    expect(AccessHoursSchema.safeParse({ ...document.accessHours, days: [] }).success).toBe(false);
  });

  it('no acepta un bloqueo automático fuera de 15–120 s', () => {
    expect(RelayPolicyDocumentSchema.safeParse({ ...document, maxAutoLockMs: 5_000 }).success).toBe(false);
    expect(RelayPolicyDocumentSchema.safeParse({ ...document, maxAutoLockMs: 600_000 }).success).toBe(false);
  });

  it('el filtro de administración por defecto excluye los dispositivos dados de baja', () => {
    expect(AdminDeviceFilterSchema.parse({})).toEqual({ includeRevoked: false });
    expect(AdminDeviceFilterSchema.parse({ approval: 'pending', includeRevoked: 'true' })).toEqual({
      approval: 'pending',
      includeRevoked: true,
    });
  });
});

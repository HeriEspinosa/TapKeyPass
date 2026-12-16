/**
 * Planes de TapKeyPass y sus derechos (Fase 7): fuente única para el sitio público, el relay y
 * las apps.
 * Autor: Ing. Heri Espinosa
 *
 * Reglas:
 * - Una función solo se marca como incluida si ya existe en el código. Los planes cuyas
 *   funciones aún dependen de trabajo pendiente se marcan `inDevelopment`.
 * - Los precios de los planes de pago no están decididos («Precio por anunciar»).
 * - Los planes son acumulativos: cada plan incluye todo lo del anterior (lo comprueba una prueba).
 * - Un plan NUNCA impide revocar dispositivos, autenticarse ni recuperar o borrar los datos
 *   propios: solo limita funciones que consumen infraestructura (ver `relay-policy.ts`).
 */

import { z } from 'zod';

export const PLAN_IDS = ['free', 'plus', 'teams', 'enterprise'] as const;
export const PlanIdSchema = z.enum(PLAN_IDS);
export type PlanId = z.infer<typeof PlanIdSchema>;

/** `available`: todas sus funciones existen hoy. `inDevelopment`: parte llega en la Fase 7b. */
export type PlanStatus = 'available' | 'inDevelopment';
export type PlanPrice = 'free' | 'toBeAnnounced';

export interface PlanDefinition {
  readonly id: PlanId;
  readonly status: PlanStatus;
  readonly price: PlanPrice;
  readonly highlighted: boolean;
}

export const PLANS: readonly PlanDefinition[] = [
  { id: 'free', status: 'available', price: 'free', highlighted: false },
  { id: 'plus', status: 'available', price: 'toBeAnnounced', highlighted: true },
  { id: 'teams', status: 'inDevelopment', price: 'toBeAnnounced', highlighted: false },
  { id: 'enterprise', status: 'inDevelopment', price: 'toBeAnnounced', highlighted: false },
];

export const PLAN_FEATURE_IDS = [
  'vault',
  'devices',
  'autofill',
  'totp',
  'health',
  'recoveryKit',
  'passkeys',
  'phoneSync',
  'onlineRecovery',
  'sharedWorkspaces',
  'auditLog',
  'selfHostedRelay',
  'policies',
] as const;
export const PlanFeatureIdSchema = z.enum(PLAN_FEATURE_IDS);
export type PlanFeatureId = z.infer<typeof PlanFeatureIdSchema>;

/** `limited`: incluido con un límite que el texto de la celda explica. */
export type FeatureAvailability = 'included' | 'limited' | 'excluded';

type Row = Readonly<Record<PlanId, FeatureAvailability>>;

const ALL: Row = { free: 'included', plus: 'included', teams: 'included', enterprise: 'included' };
const PAID: Row = { free: 'excluded', plus: 'included', teams: 'included', enterprise: 'included' };
const TEAMS_UP: Row = { free: 'excluded', plus: 'excluded', teams: 'included', enterprise: 'included' };
const ENTERPRISE_ONLY: Row = { free: 'excluded', plus: 'excluded', teams: 'excluded', enterprise: 'included' };

export const PLAN_FEATURE_MATRIX: Readonly<Record<PlanFeatureId, Row>> = {
  vault: ALL,
  devices: { free: 'limited', plus: 'included', teams: 'included', enterprise: 'included' },
  autofill: ALL,
  totp: ALL,
  health: ALL,
  recoveryKit: ALL,
  passkeys: PAID,
  phoneSync: PAID,
  onlineRecovery: PAID,
  sharedWorkspaces: TEAMS_UP,
  auditLog: TEAMS_UP,
  selfHostedRelay: ENTERPRISE_ONLY,
  policies: ENTERPRISE_ONLY,
};

/**
 * Funciones con un texto de límite en el sitio (`Pricing.limits.<id>`). Una prueba comprueba
 * que toda celda `limited` pertenece a una de ellas.
 */
export const LIMITED_FEATURE_IDS = ['devices'] as const satisfies readonly PlanFeatureId[];
export type LimitedFeatureId = (typeof LIMITED_FEATURE_IDS)[number];

export function isLimitedFeature(featureId: PlanFeatureId): featureId is LimitedFeatureId {
  return (LIMITED_FEATURE_IDS as readonly PlanFeatureId[]).includes(featureId);
}

/** Funciones que un plan incluye (total o con límite), en el orden de la matriz. */
export function featuresForPlan(planId: PlanId): readonly PlanFeatureId[] {
  return PLAN_FEATURE_IDS.filter((featureId) => PLAN_FEATURE_MATRIX[featureId][planId] !== 'excluded');
}

/** ¿El plan incluye la función (aunque sea con límite)? */
export function planIncludes(planId: PlanId, featureId: PlanFeatureId): boolean {
  return PLAN_FEATURE_MATRIX[featureId][planId] !== 'excluded';
}

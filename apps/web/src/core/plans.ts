/**
 * Planes de TapKeyPass y su matriz de funciones, tal como se muestran en el sitio.
 * Autor: Ing. Heri Espinosa
 *
 * Regla: una función solo se marca como incluida si ya existe en el código. Lo que aún no está
 * construido se marca con el estado del plan (`inDevelopment`). Los precios de los planes de
 * pago no están decididos, así que el sitio muestra «Precio por anunciar».
 *
 * Nota de arquitectura: en la Fase 7 los derechos de cada plan pasan a
 * `packages/shared-types/src/core/plans.ts` para que el relay los aplique como cuotas; en ese
 * momento este módulo debe leer de allí en lugar de declarar su propia matriz.
 */

export const PLAN_IDS = ['free', 'plus', 'teams', 'enterprise'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/** `available`: todas sus funciones existen hoy. `inDevelopment`: parte llega en la Fase 7. */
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
export type PlanFeatureId = (typeof PLAN_FEATURE_IDS)[number];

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
 * Funciones que tienen un texto de límite en i18n (`Pricing.limits.<id>`). La prueba
 * `plans.test.ts` comprueba que toda celda `limited` pertenece a una de ellas.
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

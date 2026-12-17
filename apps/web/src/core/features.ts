/**
 * Capacidades del producto que muestra la portada y los pasos de «Cómo funciona».
 * Autor: Ing. Heri Espinosa
 *
 * Solo ids: los textos viven en i18n y los iconos los asigna la capa de presentación.
 */

export const CAPABILITY_IDS = [
  'oneTapFill',
  'phishingCheck',
  'totp',
  'passkeys',
  'saveLogins',
  'workspaces',
  'health',
  'sharing',
  'recovery',
] as const;
export type CapabilityId = (typeof CAPABILITY_IDS)[number];

/** Pasos del flujo principal (iniciar sesión con un toque). */
export const TAP_STEP_IDS = ['ask', 'verify', 'tap'] as const;
export type TapStepId = (typeof TAP_STEP_IDS)[number];

/** Flujos que se explican en pestañas en «Cómo funciona». */
export const FLOW_IDS = ['signIn', 'saveLogin', 'oneTimeCode', 'passkey'] as const;
export type FlowId = (typeof FLOW_IDS)[number];

/** Cada flujo se cuenta en tres pasos. */
export const FLOW_STEP_IDS = ['one', 'two', 'three'] as const;
export type FlowStepId = (typeof FLOW_STEP_IDS)[number];

/** Primer emparejamiento: pasos que el usuario hace una sola vez. */
export const SETUP_STEP_IDS = ['install', 'pair', 'confirm'] as const;
export type SetupStepId = (typeof SETUP_STEP_IDS)[number];

/** Cosas que TapKeyPass decide NO hacer (sección «Lo que no hacemos»). */
export const NON_GOAL_IDS = ['noCloudVault', 'noBrowserStorage', 'noReadableRelay', 'noTracking'] as const;
export type NonGoalId = (typeof NON_GOAL_IDS)[number];

/** Capacidades para la página de Empresas. */
export const BUSINESS_POINT_IDS = ['clientWorkspaces', 'roles', 'selfHosted', 'policies', 'audit'] as const;
export type BusinessPointId = (typeof BUSINESS_POINT_IDS)[number];

/** Estado real de cada punto de Empresas (lo planificado se marca como tal). */
export const BUSINESS_POINT_STATUS: Readonly<Record<BusinessPointId, 'available' | 'planned'>> = {
  clientWorkspaces: 'available',
  roles: 'available',
  selfHosted: 'available',
  policies: 'available',
  audit: 'available',
};

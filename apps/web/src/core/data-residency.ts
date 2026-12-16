/**
 * «Dónde vive cada dato»: la tabla central de la página de Seguridad.
 * Autor: Ing. Heri Espinosa
 *
 * Describe, para cada tipo de dato, qué hace con él cada pieza del sistema. Es la versión
 * pública del modelo de datos de `docs/TECHNICAL.md`.
 */

export const DATA_LOCATIONS = ['phone', 'browser', 'relay'] as const;
export type DataLocation = (typeof DATA_LOCATIONS)[number];

/**
 * - `stored`: se guarda cifrado en el dispositivo.
 * - `transient`: solo en memoria, el tiempo justo para usarlo tras tu aprobación.
 * - `sealed`: pasa (o espera hasta 14 días) como paquete cifrado que el relay no puede abrir.
 * - `publicOnly`: solo se conocen claves públicas.
 * - `plain`: se guarda sin cifrar porque el servicio lo necesita para funcionar.
 * - `never`: nunca llega.
 */
export type ResidencyMode = 'stored' | 'transient' | 'sealed' | 'publicOnly' | 'plain' | 'never';

export const DATA_KINDS = [
  'passwords',
  'totpSecrets',
  'passkeyKeys',
  'workspaceKeys',
  'deviceKeys',
  'pushToken',
] as const;
export type DataKind = (typeof DATA_KINDS)[number];

export const DATA_RESIDENCY: Readonly<Record<DataKind, Readonly<Record<DataLocation, ResidencyMode>>>> = {
  passwords: { phone: 'stored', browser: 'transient', relay: 'sealed' },
  // El navegador recibe solo el código de 6 dígitos ya calculado, nunca el secreto.
  totpSecrets: { phone: 'stored', browser: 'never', relay: 'sealed' },
  passkeyKeys: { phone: 'stored', browser: 'never', relay: 'sealed' },
  workspaceKeys: { phone: 'stored', browser: 'never', relay: 'sealed' },
  deviceKeys: { phone: 'stored', browser: 'stored', relay: 'publicOnly' },
  pushToken: { phone: 'stored', browser: 'never', relay: 'plain' },
};

export const RESIDENCY_MODES: readonly ResidencyMode[] = ['stored', 'transient', 'sealed', 'publicOnly', 'plain', 'never'];

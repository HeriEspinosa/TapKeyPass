/**
 * Traducción de los códigos de error del relay a claves de texto de la consola (núcleo puro).
 * Autor: Ing. Heri Espinosa
 *
 * El relay responde `{ "error": "<CÓDIGO>" }` sin detalles. La consola muestra un mensaje claro por
 * código y uno genérico para cualquier otro, sin exponer nunca la respuesta cruda.
 */

export const CONSOLE_ERROR_KEYS = [
  'permissionDenied',
  'accessDenied',
  'sessionExpired',
  'invalidRequest',
  'relayUnavailable',
  'policyDenied',
  'unexpected',
] as const;
export type ConsoleErrorKey = (typeof CONSOLE_ERROR_KEYS)[number];

const KEY_BY_CODE: Readonly<Record<string, ConsoleErrorKey>> = {
  ORG_PERMISSION_DENIED: 'permissionDenied',
  CONSOLE_ACCESS_DENIED: 'accessDenied',
  CONSOLE_SESSION_INVALID: 'sessionExpired',
  VALIDATION_ERROR: 'invalidRequest',
  RELAY_UNAVAILABLE: 'relayUnavailable',
  POLICY_DENIED: 'policyDenied',
};

export function errorKeyFor(code: string): ConsoleErrorKey {
  return KEY_BY_CODE[code] ?? 'unexpected';
}

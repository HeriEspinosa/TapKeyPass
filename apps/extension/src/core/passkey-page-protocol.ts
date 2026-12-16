/**
 * Protocolo entre el interceptor de WebAuthn (mundo de la página) y el puente de la extensión
 * (mundo aislado) para las llaves de acceso (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Los dos scripts comparten el DOM de la pestaña pero no el JavaScript: se hablan con eventos
 * `CustomEvent` sobre `window` cuyo `detail` es JSON en texto (los objetos no cruzan mundos de
 * forma fiable en todos los navegadores).
 *
 * Seguridad: la página puede ver y fabricar estos eventos, pero eso no le da nada que no tenga
 * ya: fabricar una petición equivale a llamar a `navigator.credentials` ella misma, y el ORIGEN
 * lo pone el Service Worker a partir de la pestaña real. Este archivo solo contiene tipos y
 * constantes para que el script de la página no arrastre dependencias.
 */

import type { PasskeyResult, PasskeyUser } from '@tapkeypass/shared-types';

export const PASSKEY_REQUEST_EVENT = 'tapkeypass:passkey-request';
export const PASSKEY_RESPONSE_EVENT = 'tapkeypass:passkey-response';

/** Petición tal como la construye el interceptor a partir de las opciones de la página. */
export interface PagePasskeyRequest {
  readonly id: string;
  readonly operation: 'create' | 'get';
  /** Si falta, el Service Worker usa el host de la pestaña, como hace el navegador. */
  readonly rpId?: string;
  readonly rpName?: string;
  readonly challengeB64: string;
  readonly user?: PasskeyUser;
  readonly credentialIdsB64: readonly string[];
  readonly timeoutMs?: number;
}

export interface PagePasskeyResponse {
  readonly id: string;
  readonly result: PasskeyResult;
}

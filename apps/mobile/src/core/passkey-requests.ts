/**
 * Decisiones del teléfono ante una petición de llave de acceso del navegador (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Módulo puro (sin almacenamiento, red ni interfaz). La store lo usa así:
 *
 * 1. `planPasskeyRequest` decide qué mostrar:
 *    - `reject`: el `rpId` no corresponde al origen real de la pestaña. Nunca se firma.
 *    - `create`: el sitio pide una llave nueva y el teléfono no guarda ninguna de las excluidas.
 *    - `excluded`: ya hay una llave de esa cuenta; el usuario lo confirma antes de avisar al sitio
 *      (así una página no puede sondear en silencio qué cuentas existen).
 *    - `choose`: hay llaves para el sitio; el usuario elige con cuál entrar.
 *    - `fallback`: no hay llaves para el sitio; el navegador usa su propio método sin molestar.
 * 2. Tras la biometría, `completePasskeyCreation` o `completePasskeyAssertion` producen la
 *    respuesta para el navegador con el autenticador de `shared-crypto`.
 */

import {
  createPasskey,
  decodeBase64Url,
  encodeBase64Url,
  signPasskeyAssertion,
  zeroize,
} from '@tapkeypass/shared-crypto';
import {
  ValidationError,
  isPasskeyItem,
  isValidWebAuthnRpId,
  type CreatePasskeyInput,
  type PasskeyItem,
  type PasskeyRequest,
  type PasskeyResult,
  type VaultItem,
} from '@tapkeypass/shared-types';

/** Margen para que la respuesta llegue antes de que el navegador deje de esperar. */
export const PASSKEY_RESPONSE_MARGIN_MS = 5_000;

export type PasskeyPlan =
  | { readonly action: 'reject' }
  | { readonly action: 'create' }
  | { readonly action: 'excluded'; readonly existing: PasskeyItem }
  | { readonly action: 'choose'; readonly candidates: readonly PasskeyItem[] }
  | { readonly action: 'fallback' };

/** Llaves guardadas para ese sitio, limitadas a las que el sitio permite si dio una lista. */
export function passkeysForRequest(items: readonly VaultItem[], request: PasskeyRequest): PasskeyItem[] {
  const allowed = new Set(request.credentialIdsB64);
  return items
    .filter(isPasskeyItem)
    .filter((passkey) => passkey.rpId === request.rpId)
    .filter((passkey) => request.operation === 'create' || allowed.size === 0 || allowed.has(passkey.credentialIdB64))
    .sort((a, b) => (b.lastUsedAt ?? b.createdAt).localeCompare(a.lastUsedAt ?? a.createdAt));
}

export function planPasskeyRequest(items: readonly VaultItem[], request: PasskeyRequest): PasskeyPlan {
  if (!isValidWebAuthnRpId(request.rpId, request.origin)) {
    return { action: 'reject' };
  }
  if (request.operation === 'create') {
    if (!request.user) {
      return { action: 'reject' };
    }
    const excluded = new Set(request.credentialIdsB64);
    const existing = passkeysForRequest(items, request).find((passkey) => excluded.has(passkey.credentialIdB64));
    return existing ? { action: 'excluded', existing } : { action: 'create' };
  }
  const candidates = passkeysForRequest(items, request);
  return candidates.length > 0 ? { action: 'choose', candidates } : { action: 'fallback' };
}

/** Momento a partir del cual el teléfono ya no responde (el navegador habrá dejado de esperar). */
export function passkeyDeadline(receivedAt: number, request: PasskeyRequest): number {
  return receivedAt + request.timeoutMs - PASSKEY_RESPONSE_MARGIN_MS;
}

/** Crea la llave: devuelve lo que se guarda en la bóveda y la respuesta para el navegador. */
export function completePasskeyCreation(request: PasskeyRequest): {
  readonly input: CreatePasskeyInput;
  readonly result: PasskeyResult;
} {
  if (request.operation !== 'create' || !request.user) {
    throw new ValidationError('La petición no es de creación de llave.');
  }
  const created = createPasskey({
    rpId: request.rpId,
    origin: request.origin,
    challenge: decodeBase64Url(request.challengeB64),
  });
  try {
    const credentialIdB64 = encodeBase64Url(created.credentialId);
    return {
      input: {
        rpId: request.rpId,
        rpName: request.rpName,
        credentialIdB64,
        userHandleB64: request.user.idB64,
        userName: request.user.name,
        userDisplayName: request.user.displayName,
        privateKeyB64: encodeBase64Url(created.secretKey),
      },
      result: {
        outcome: 'created',
        credentialIdB64,
        clientDataJsonB64: encodeBase64Url(created.clientDataJson),
        attestationObjectB64: encodeBase64Url(created.attestationObject),
        authenticatorDataB64: encodeBase64Url(created.authenticatorData),
        publicKeySpkiB64: encodeBase64Url(created.publicKeySpki),
      },
    };
  } finally {
    zeroize(created.secretKey);
  }
}

/** Firma el inicio de sesión con la llave elegida. */
export function completePasskeyAssertion(request: PasskeyRequest, passkey: PasskeyItem): PasskeyResult {
  if (request.operation !== 'get' || passkey.rpId !== request.rpId) {
    throw new ValidationError('La llave no corresponde a esta petición.');
  }
  const secretKey = decodeBase64Url(passkey.privateKeyB64);
  try {
    const assertion = signPasskeyAssertion({
      rpId: request.rpId,
      origin: request.origin,
      challenge: decodeBase64Url(request.challengeB64),
      secretKey,
      signCount: passkey.signCount,
    });
    return {
      outcome: 'asserted',
      credentialIdB64: passkey.credentialIdB64,
      clientDataJsonB64: encodeBase64Url(assertion.clientDataJson),
      authenticatorDataB64: encodeBase64Url(assertion.authenticatorData),
      signatureB64: encodeBase64Url(assertion.signature),
      userHandleB64: passkey.userHandleB64,
    };
  } finally {
    zeroize(secretKey);
  }
}

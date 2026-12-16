/**
 * Interceptor de `navigator.credentials` para usar el teléfono como autenticador (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Se instala en el mundo de la PÁGINA (MAIN) solo en los sitios donde el usuario activó las
 * llaves de acceso. Envuelve `create` y `get`:
 *
 * 1. Si la petición no es de clave pública, es «condicional» (el autocompletado del navegador),
 *    exige el autenticador del propio equipo o no admite ES256, llama al método original.
 * 2. Si no, la reenvía al puente de la extensión y espera la respuesta del teléfono:
 *    - `created` / `asserted`: devuelve un `PublicKeyCredential` con los datos del teléfono.
 *    - `fallback`: llama al método original (el usuario prefirió otro método o el teléfono no
 *      tiene llave para el sitio o no está conectado).
 *    - `cancelled`: `NotAllowedError`, igual que si el usuario cancelara el diálogo del navegador.
 *    - `excluded`: `InvalidStateError`, como exige WebAuthn si la cuenta ya tiene esa llave.
 *
 * El objeto devuelto hereda de los prototipos reales (`instanceof PublicKeyCredential` funciona)
 * y expone `toJSON()`, `getPublicKey()` y demás métodos que usan las librerías de los sitios.
 *
 * No importa nada en tiempo de ejecución: el script de página debe ser pequeño y autónomo.
 */

import type { PasskeyResult } from '@tapkeypass/shared-types';
import {
  PASSKEY_REQUEST_EVENT,
  PASSKEY_RESPONSE_EVENT,
  type PagePasskeyRequest,
  type PagePasskeyResponse,
} from './passkey-page-protocol.js';

/** Algoritmo COSE de ES256, el único que firma el teléfono. */
const ES256 = -7;
const INSTALLED_MARKER = Symbol.for('tapkeypass.passkeys');

/** Lo mínimo de `window` que necesita el interceptor (permite probarlo con dobles). */
export interface PasskeyWindow extends EventTarget {
  readonly navigator: { readonly credentials?: CredentialsContainer };
  readonly crypto: { randomUUID: () => string };
  readonly PublicKeyCredential?: { readonly prototype: object };
  readonly AuthenticatorAttestationResponse?: { readonly prototype: object };
  readonly AuthenticatorAssertionResponse?: { readonly prototype: object };
}

type CreatedResult = Extract<PasskeyResult, { outcome: 'created' }>;
type AssertedResult = Extract<PasskeyResult, { outcome: 'asserted' }>;

function bufferSourceToBytes(source: BufferSource): Uint8Array {
  if (source instanceof ArrayBuffer) {
    return new Uint8Array(source.slice(0));
  }
  if (ArrayBuffer.isView(source)) {
    return new Uint8Array(source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength));
  }
  throw new TypeError('BufferSource inválido.');
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeToArrayBuffer(base64Url: string): ArrayBuffer {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    view[i] = binary.charCodeAt(i);
  }
  return buffer;
}

function isPageResponse(value: unknown): value is PagePasskeyResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { id?: unknown; result?: unknown };
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.result === 'object' &&
    candidate.result !== null &&
    typeof (candidate.result as { outcome?: unknown }).outcome === 'string'
  );
}

function notAllowed(): DOMException {
  return new DOMException('La operación no se permitió o se canceló.', 'NotAllowedError');
}

function withAbort<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('La operación se abortó.', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new DOMException('La operación se abortó.', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : notAllowed());
      },
    );
  });
}

/** Da a un objeto el prototipo real de la clase WebAuthn si el navegador la expone. */
function adopt<T extends object>(target: T, klass: { readonly prototype: object } | undefined): T {
  if (klass) {
    Reflect.setPrototypeOf(target, klass.prototype);
  }
  return target;
}

function buildRegistration(win: PasskeyWindow, result: CreatedResult, credProps: boolean): PublicKeyCredential {
  const response = adopt(
    {
      clientDataJSON: decodeToArrayBuffer(result.clientDataJsonB64),
      attestationObject: decodeToArrayBuffer(result.attestationObjectB64),
      getAuthenticatorData: (): ArrayBuffer => decodeToArrayBuffer(result.authenticatorDataB64),
      getPublicKey: (): ArrayBuffer => decodeToArrayBuffer(result.publicKeySpkiB64),
      getPublicKeyAlgorithm: (): number => ES256,
      getTransports: (): string[] => ['internal'],
    },
    win.AuthenticatorAttestationResponse,
  );
  const extensions: AuthenticationExtensionsClientOutputs = credProps ? { credProps: { rk: true } } : {};
  const credential = {
    id: result.credentialIdB64,
    rawId: decodeToArrayBuffer(result.credentialIdB64),
    type: 'public-key' as const,
    authenticatorAttachment: 'cross-platform',
    response,
    getClientExtensionResults: (): AuthenticationExtensionsClientOutputs => extensions,
    toJSON: () => ({
      id: result.credentialIdB64,
      rawId: result.credentialIdB64,
      type: 'public-key',
      authenticatorAttachment: 'cross-platform',
      clientExtensionResults: extensions,
      response: {
        clientDataJSON: result.clientDataJsonB64,
        attestationObject: result.attestationObjectB64,
        authenticatorData: result.authenticatorDataB64,
        transports: ['internal'],
        publicKey: result.publicKeySpkiB64,
        publicKeyAlgorithm: ES256,
      },
    }),
  };
  return adopt(credential, win.PublicKeyCredential);
}

function buildAssertion(win: PasskeyWindow, result: AssertedResult): PublicKeyCredential {
  const response = adopt(
    {
      clientDataJSON: decodeToArrayBuffer(result.clientDataJsonB64),
      authenticatorData: decodeToArrayBuffer(result.authenticatorDataB64),
      signature: decodeToArrayBuffer(result.signatureB64),
      userHandle: decodeToArrayBuffer(result.userHandleB64),
    },
    win.AuthenticatorAssertionResponse,
  );
  const credential = {
    id: result.credentialIdB64,
    rawId: decodeToArrayBuffer(result.credentialIdB64),
    type: 'public-key' as const,
    authenticatorAttachment: 'cross-platform',
    response,
    getClientExtensionResults: (): AuthenticationExtensionsClientOutputs => ({}),
    toJSON: () => ({
      id: result.credentialIdB64,
      rawId: result.credentialIdB64,
      type: 'public-key',
      authenticatorAttachment: 'cross-platform',
      clientExtensionResults: {},
      response: {
        clientDataJSON: result.clientDataJsonB64,
        authenticatorData: result.authenticatorDataB64,
        signature: result.signatureB64,
        userHandle: result.userHandleB64,
      },
    }),
  };
  return adopt(credential, win.PublicKeyCredential);
}

/** Instala el interceptor una sola vez. Devuelve `false` si no hay WebAuthn o ya estaba. */
export function installPasskeyInterceptor(win: PasskeyWindow): boolean {
  const container = win.navigator.credentials;
  if (!container || typeof container.create !== 'function' || INSTALLED_MARKER in container) {
    return false;
  }
  const nativeCreate = container.create.bind(container);
  const nativeGet = container.get.bind(container);
  const waiting = new Map<string, (result: PasskeyResult) => void>();

  win.addEventListener(PASSKEY_RESPONSE_EVENT, (event) => {
    const detail: unknown = (event as CustomEvent<unknown>).detail;
    if (typeof detail !== 'string') {
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(detail);
    } catch {
      return;
    }
    if (!isPageResponse(parsed)) {
      return;
    }
    const resolve = waiting.get(parsed.id);
    if (resolve) {
      waiting.delete(parsed.id);
      resolve(parsed.result);
    }
  });

  const askPhone = (request: Omit<PagePasskeyRequest, 'id'>): Promise<PasskeyResult> =>
    new Promise<PasskeyResult>((resolve) => {
      const id = win.crypto.randomUUID();
      waiting.set(id, resolve);
      const message: PagePasskeyRequest = { ...request, id };
      win.dispatchEvent(new CustomEvent(PASSKEY_REQUEST_EVENT, { detail: JSON.stringify(message) }));
    });

  async function create(options?: CredentialCreationOptions): Promise<Credential | null> {
    const publicKey = options?.publicKey;
    if (!publicKey) {
      return nativeCreate(options);
    }
    const params = publicKey.pubKeyCredParams;
    // Sin parámetros, WebAuthn asume ES256 y RS256.
    const acceptsEs256 = params.length === 0 || params.some((param) => param.type === 'public-key' && param.alg === ES256);
    if (!acceptsEs256 || publicKey.authenticatorSelection?.authenticatorAttachment === 'platform') {
      return nativeCreate(options);
    }
    let request: Omit<PagePasskeyRequest, 'id'>;
    try {
      request = {
        operation: 'create',
        rpId: publicKey.rp.id,
        rpName: publicKey.rp.name,
        challengeB64: encodeBase64Url(bufferSourceToBytes(publicKey.challenge)),
        user: {
          idB64: encodeBase64Url(bufferSourceToBytes(publicKey.user.id)),
          name: publicKey.user.name,
          displayName: publicKey.user.displayName,
        },
        credentialIdsB64: (publicKey.excludeCredentials ?? []).map((item) => encodeBase64Url(bufferSourceToBytes(item.id))),
        timeoutMs: publicKey.timeout,
      };
    } catch {
      return nativeCreate(options);
    }
    const result = await withAbort(askPhone(request), options.signal);
    switch (result.outcome) {
      case 'created':
        return buildRegistration(win, result, publicKey.extensions?.credProps === true);
      case 'fallback':
        return nativeCreate(options);
      case 'excluded':
        throw new DOMException('Esta cuenta ya tiene una llave de acceso en el autenticador.', 'InvalidStateError');
      default:
        throw notAllowed();
    }
  }

  async function get(options?: CredentialRequestOptions): Promise<Credential | null> {
    const publicKey = options?.publicKey;
    // La mediación condicional es el autocompletado del navegador: se deja en sus manos.
    if (!publicKey || options.mediation === 'conditional') {
      return nativeGet(options);
    }
    let request: Omit<PagePasskeyRequest, 'id'>;
    try {
      request = {
        operation: 'get',
        rpId: publicKey.rpId,
        challengeB64: encodeBase64Url(bufferSourceToBytes(publicKey.challenge)),
        credentialIdsB64: (publicKey.allowCredentials ?? []).map((item) => encodeBase64Url(bufferSourceToBytes(item.id))),
        timeoutMs: publicKey.timeout,
      };
    } catch {
      return nativeGet(options);
    }
    const result = await withAbort(askPhone(request), options.signal);
    switch (result.outcome) {
      case 'asserted':
        return buildAssertion(win, result);
      case 'fallback':
        return nativeGet(options);
      default:
        throw notAllowed();
    }
  }

  Object.defineProperty(container, 'create', { value: create, configurable: true, writable: true });
  Object.defineProperty(container, 'get', { value: get, configurable: true, writable: true });
  Object.defineProperty(container, INSTALLED_MARKER, { value: true });
  return true;
}

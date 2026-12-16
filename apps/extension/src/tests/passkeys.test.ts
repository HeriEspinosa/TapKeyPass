/**
 * Pruebas de las llaves de acceso en la extensión (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Interceptor de `navigator.credentials` (mundo de la página):
 * - Reenvía `create`/`get` con el reto y las listas de llaves, y construye un
 *   `PublicKeyCredential` con los métodos que usan las librerías (`getPublicKey`, `toJSON`…).
 * - `fallback` llama al método original; `cancelled` y `excluded` dan los errores de WebAuthn.
 * - Deja en manos del navegador la mediación condicional, ES256 ausente y el abortado.
 *
 * Controlador del Service Worker:
 * - Solo actúa con el ajuste activo y canal con el teléfono; si no, `fallback`.
 * - El origen sale de la pestaña real; un `rpId` ajeno nunca llega al teléfono.
 * - Una petición a la vez, con caducidad, y respuestas ajenas ignoradas.
 */

import type { DecryptedChannelMessage, PasskeyResult } from '@tapkeypass/shared-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PASSKEY_REQUEST_EVENT,
  PASSKEY_RESPONSE_EVENT,
  type PagePasskeyRequest,
} from '../core/passkey-page-protocol.js';
import { installPasskeyInterceptor, type PasskeyWindow } from '../core/passkey-interceptor.js';
import { PasskeyController, clampPasskeyTimeout } from '../infrastructure/sw/passkey-controller.js';
import { ExtensionStateRepository } from '../infrastructure/sw/state-repository.js';

const CHALLENGE = Uint8Array.from({ length: 32 }, (_, i) => i);
const CHALLENGE_B64 = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';

/** Clases de prueba que hacen de las clases WebAuthn del navegador (solo importa `instanceof`). */
class FakePublicKeyCredential {
  public readonly kind = 'credential';
}
class FakeAttestationResponse {
  public readonly kind = 'attestation';
}
class FakeAssertionResponse {
  public readonly kind = 'assertion';
}

interface Harness {
  readonly win: PasskeyWindow;
  readonly nativeCreate: ReturnType<typeof vi.fn>;
  readonly nativeGet: ReturnType<typeof vi.fn>;
  readonly requests: PagePasskeyRequest[];
  answer: (request: PagePasskeyRequest) => PasskeyResult | null;
}

/** Ventana de prueba con un puente simulado que responde como lo haría el teléfono. */
function harness(): Harness {
  const nativeCreate = vi.fn(() => Promise.resolve(null));
  const nativeGet = vi.fn(() => Promise.resolve(null));
  const credentials: CredentialsContainer = {
    create: nativeCreate,
    get: nativeGet,
    preventSilentAccess: () => Promise.resolve(),
    store: () => Promise.resolve(),
  };
  const events = new EventTarget();
  let counter = 0;
  const win: PasskeyWindow = Object.assign(events, {
    navigator: { credentials },
    crypto: { randomUUID: () => `id-${String((counter += 1))}` },
    PublicKeyCredential: FakePublicKeyCredential,
    AuthenticatorAttestationResponse: FakeAttestationResponse,
    AuthenticatorAssertionResponse: FakeAssertionResponse,
  });
  const state: Harness = {
    win,
    nativeCreate,
    nativeGet,
    requests: [],
    answer: () => ({ outcome: 'fallback' }),
  };
  events.addEventListener(PASSKEY_REQUEST_EVENT, (event) => {
    const request = JSON.parse((event as CustomEvent<string>).detail) as PagePasskeyRequest;
    state.requests.push(request);
    const result = state.answer(request);
    if (result) {
      queueMicrotask(() =>
        events.dispatchEvent(
          new CustomEvent(PASSKEY_RESPONSE_EVENT, { detail: JSON.stringify({ id: request.id, result }) }),
        ),
      );
    }
  });
  installPasskeyInterceptor(win);
  return state;
}

function creationOptions(overrides: Partial<PublicKeyCredentialCreationOptions> = {}): CredentialCreationOptions {
  return {
    publicKey: {
      rp: { id: 'example.com', name: 'Example' },
      user: { id: Uint8Array.of(7, 7, 7), name: 'ana@example.com', displayName: 'Ana' },
      challenge: CHALLENGE,
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: [{ type: 'public-key', id: Uint8Array.of(1, 2, 3) }],
      timeout: 60_000,
      extensions: { credProps: true },
      ...overrides,
    },
  };
}

const CREATED: PasskeyResult = {
  outcome: 'created',
  credentialIdB64: 'AAECAwQFBgcICQoLDA0ODw',
  clientDataJsonB64: 'eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIiwiY2hhbGxlbmdlIjoiQUFFQyJ9',
  attestationObjectB64: 'o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YVglAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  authenticatorDataB64: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  publicKeySpkiB64: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
};

describe('Interceptor de navigator.credentials', () => {
  it('reenvía la creación y devuelve un PublicKeyCredential utilizable', async () => {
    const h = harness();
    h.answer = () => CREATED;
    const credential = (await h.win.navigator.credentials?.create(creationOptions())) as PublicKeyCredential;

    expect(h.requests[0]).toMatchObject({
      operation: 'create',
      rpId: 'example.com',
      rpName: 'Example',
      challengeB64: CHALLENGE_B64,
      user: { idB64: 'BwcH', name: 'ana@example.com', displayName: 'Ana' },
      credentialIdsB64: ['AQID'],
      timeoutMs: 60_000,
    });
    expect(credential).toBeInstanceOf(FakePublicKeyCredential);
    expect(credential.response).toBeInstanceOf(FakeAttestationResponse);
    expect(credential.id).toBe(CREATED.credentialIdB64);
    expect(new Uint8Array(credential.rawId)).toEqual(Uint8Array.from({ length: 16 }, (_, i) => i));
    const response = credential.response as AuthenticatorAttestationResponse;
    expect(response.getPublicKeyAlgorithm()).toBe(-7);
    expect(response.getPublicKey()?.byteLength).toBeGreaterThan(0);
    expect(credential.getClientExtensionResults()).toEqual({ credProps: { rk: true } });
    expect(credential.toJSON()).toMatchObject({ id: CREATED.credentialIdB64, type: 'public-key' });
    expect(h.nativeCreate).not.toHaveBeenCalled();
  });

  it('firma inicios de sesión con la lista de llaves permitidas', async () => {
    const h = harness();
    h.answer = () => ({
      outcome: 'asserted',
      credentialIdB64: CREATED.credentialIdB64,
      clientDataJsonB64: CREATED.clientDataJsonB64,
      authenticatorDataB64: CREATED.authenticatorDataB64,
      signatureB64: 'MEUCIQ',
      userHandleB64: 'BwcH',
    });
    const credential = (await h.win.navigator.credentials?.get({
      publicKey: { challenge: CHALLENGE, rpId: 'example.com', allowCredentials: [{ type: 'public-key', id: Uint8Array.of(9) }] },
    })) as PublicKeyCredential;
    expect(h.requests[0]).toMatchObject({ operation: 'get', rpId: 'example.com', credentialIdsB64: ['CQ'] });
    expect(credential.response).toBeInstanceOf(FakeAssertionResponse);
    const response = credential.response as AuthenticatorAssertionResponse;
    expect(new Uint8Array(response.userHandle ?? new ArrayBuffer(0))).toEqual(Uint8Array.of(7, 7, 7));
  });

  it('usa el método del navegador cuando el teléfono responde «fallback»', async () => {
    const h = harness();
    const options = creationOptions();
    await h.win.navigator.credentials?.create(options);
    expect(h.nativeCreate).toHaveBeenCalledWith(options);
  });

  it('cancelar da NotAllowedError y una llave existente InvalidStateError', async () => {
    const h = harness();
    h.answer = () => ({ outcome: 'cancelled' });
    await expect(h.win.navigator.credentials?.create(creationOptions())).rejects.toMatchObject({ name: 'NotAllowedError' });
    h.answer = () => ({ outcome: 'excluded' });
    await expect(h.win.navigator.credentials?.create(creationOptions())).rejects.toMatchObject({
      name: 'InvalidStateError',
    });
  });

  it('no intercepta la mediación condicional, ni sitios sin ES256, ni el autenticador del equipo', async () => {
    const h = harness();
    await h.win.navigator.credentials?.get({ mediation: 'conditional', publicKey: { challenge: CHALLENGE } });
    await h.win.navigator.credentials?.create(creationOptions({ pubKeyCredParams: [{ type: 'public-key', alg: -257 }] }));
    await h.win.navigator.credentials?.create(
      creationOptions({ authenticatorSelection: { authenticatorAttachment: 'platform' } }),
    );
    expect(h.requests).toHaveLength(0);
    expect(h.nativeGet).toHaveBeenCalledTimes(1);
    expect(h.nativeCreate).toHaveBeenCalledTimes(2);
  });

  it('respeta el AbortSignal de la página', async () => {
    const h = harness();
    h.answer = () => null; // el teléfono todavía no responde
    const controller = new AbortController();
    const pending = h.win.navigator.credentials?.create({ ...creationOptions(), signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('se instala una sola vez', () => {
    const h = harness();
    expect(installPasskeyInterceptor(h.win)).toBe(false);
  });
});

describe('Controlador de llaves del Service Worker', () => {
  let sent: DecryptedChannelMessage[];
  let enabled: boolean;
  let session: boolean;
  let controller: PasskeyController;
  const source = { url: 'https://login.example.com/entrar', title: 'Entrar' };
  const pageRequest = {
    id: 'pagina-1',
    operation: 'get' as const,
    rpId: 'example.com',
    challengeB64: CHALLENGE_B64,
    credentialIdsB64: [],
    timeoutMs: 45_000,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    enabled = true;
    session = true;
    const repository = new ExtensionStateRepository();
    vi.spyOn(repository, 'publish').mockImplementation(() => Promise.resolve(repository.current));
    controller = new PasskeyController({
      repository,
      sendToMobile: (message) => sent.push(message),
      hasActiveSession: () => session,
      isEnabled: () => Promise.resolve(enabled),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const lastRequestId = (): string => {
    const message = sent.at(-1);
    return message?.kind === 'passkey_request' ? message.requestId : '';
  };

  it('delega en el navegador si el ajuste está apagado o no hay teléfono', async () => {
    enabled = false;
    await expect(controller.handleRequest(source, pageRequest)).resolves.toEqual({ outcome: 'fallback' });
    enabled = true;
    session = false;
    await expect(controller.handleRequest(source, pageRequest)).resolves.toEqual({ outcome: 'fallback' });
    expect(sent).toHaveLength(0);
  });

  it('un rpId ajeno a la pestaña nunca llega al teléfono', async () => {
    const phishing = { url: 'https://example.com.phish.site/login', title: 'Falso' };
    await expect(controller.handleRequest(phishing, pageRequest)).resolves.toEqual({ outcome: 'fallback' });
    await expect(controller.handleRequest({ url: 'http://example.com/', title: '' }, pageRequest)).resolves.toEqual({
      outcome: 'fallback',
    });
    expect(sent).toHaveLength(0);
  });

  it('envía el origen real de la pestaña y entrega la respuesta del teléfono', async () => {
    const pending = controller.handleRequest(source, pageRequest);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      kind: 'passkey_request',
      operation: 'get',
      origin: 'https://login.example.com',
      rpId: 'example.com',
      tabTitle: 'Entrar',
      timeoutMs: 45_000,
    });
    // Una respuesta de otra petición se ignora.
    await controller.handleResponse({
      kind: 'passkey_response',
      requestId: '00000000-0000-4000-8000-000000000000',
      result: { outcome: 'cancelled' },
      respondedAt: Date.now(),
    });
    await controller.handleResponse({
      kind: 'passkey_response',
      requestId: lastRequestId(),
      result: { outcome: 'fallback' },
      respondedAt: Date.now(),
    });
    await expect(pending).resolves.toEqual({ outcome: 'fallback' });
  });

  it('usa el host de la pestaña si la página no indica rpId', async () => {
    void controller.handleRequest(source, { ...pageRequest, rpId: undefined });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ rpId: 'login.example.com' });
  });

  it('caduca con «cancelled» y una petición nueva cancela la anterior', async () => {
    const first = controller.handleRequest(source, pageRequest);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const second = controller.handleRequest(source, { ...pageRequest, id: 'pagina-2' });
    await expect(first).resolves.toEqual({ outcome: 'cancelled' });
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    await vi.advanceTimersByTimeAsync(45_001);
    await expect(second).resolves.toEqual({ outcome: 'cancelled' });
  });

  it('retos fuera de los límites del teléfono van al método del navegador', async () => {
    await expect(controller.handleRequest(source, { ...pageRequest, challengeB64: 'AAEC' })).resolves.toEqual({
      outcome: 'fallback',
    });
  });

  it('acota la espera entre 30 s y 2 min', () => {
    expect(clampPasskeyTimeout(undefined)).toBe(120_000);
    expect(clampPasskeyTimeout(1_000)).toBe(30_000);
    expect(clampPasskeyTimeout(600_000)).toBe(120_000);
  });
});

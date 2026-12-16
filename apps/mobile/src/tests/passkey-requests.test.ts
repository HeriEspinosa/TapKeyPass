/**
 * Pruebas de las decisiones del teléfono ante peticiones de llaves de acceso (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * - Plan: rechazar un dominio ajeno al origen, crear, avisar de llave existente, elegir o
 *   delegar en el navegador cuando el teléfono no tiene llaves del sitio.
 * - Ciclo completo: crear la llave, guardarla como elemento de la bóveda, firmar un inicio de
 *   sesión y verificarlo con WebCrypto usando la clave pública que recibió el sitio.
 */

import { decodeBase64Url, encodeBase64Url, randomBytes } from '@tapkeypass/shared-crypto';
import { PasskeyItemSchema, type PasskeyItem, type PasskeyRequest, type VaultItem } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  PASSKEY_RESPONSE_MARGIN_MS,
  completePasskeyAssertion,
  completePasskeyCreation,
  passkeyDeadline,
  planPasskeyRequest,
} from '../core/passkey-requests.js';

const WORKSPACE_ID = '9f0b7a4e-2d43-4d8b-9a37-0f2a6c1d5e11';

/**
 * Firma ECDSA DER (`30 len 02 rlen r 02 slen s`) → r||s de 64 bytes, el formato de WebCrypto.
 * Se hace a mano para no depender de la misma librería que firma.
 */
function derToRawSignature(der: Uint8Array): Uint8Array {
  const readInteger = (offset: number): { value: Uint8Array; next: number } => {
    if (der[offset] !== 0x02) {
      throw new Error('Firma DER inválida.');
    }
    const length = der[offset + 1] ?? 0;
    const bytes = der.slice(offset + 2, offset + 2 + length);
    const trimmed = bytes[0] === 0x00 ? bytes.slice(1) : bytes;
    const padded = new Uint8Array(32);
    padded.set(trimmed, 32 - trimmed.length);
    return { value: padded, next: offset + 2 + length };
  };
  if (der[0] !== 0x30) {
    throw new Error('Firma DER inválida.');
  }
  const r = readInteger(2);
  const s = readInteger(r.next);
  const raw = new Uint8Array(64);
  raw.set(r.value);
  raw.set(s.value, 32);
  return raw;
}

function request(overrides: Partial<PasskeyRequest> = {}): PasskeyRequest {
  return {
    kind: 'passkey_request',
    requestId: '3f6c2f2e-6c1a-4a39-9d8e-0d6c8a1b2c3d',
    operation: 'get',
    origin: 'https://login.example.com',
    rpId: 'example.com',
    tabTitle: 'Entrar',
    challengeB64: encodeBase64Url(randomBytes(32)),
    credentialIdsB64: [],
    timeoutMs: 60_000,
    requestedAt: Date.now(),
    ...overrides,
  };
}

const createRequest = (overrides: Partial<PasskeyRequest> = {}): PasskeyRequest =>
  request({
    operation: 'create',
    user: { idB64: encodeBase64Url(randomBytes(16)), name: 'ana@example.com', displayName: 'Ana' },
    ...overrides,
  });

/** Crea una llave real y la convierte en elemento de la bóveda, como hace la store. */
function storedPasskey(id: string, rpId = 'example.com'): { item: PasskeyItem; spkiB64: string } {
  const { input, result } = completePasskeyCreation(createRequest({ rpId, origin: `https://${rpId}` }));
  if (result.outcome !== 'created') {
    throw new Error('Se esperaba una llave creada.');
  }
  const item = PasskeyItemSchema.parse({
    type: 'passkey',
    id,
    workspaceId: WORKSPACE_ID,
    ...input,
    createdAt: '2026-12-16T10:00:00.000Z',
    updatedAt: '2026-12-16T10:00:00.000Z',
  });
  return { item, spkiB64: result.publicKeySpkiB64 };
}

describe('planPasskeyRequest', () => {
  it('rechaza un rpId que no corresponde al origen real de la pestaña', () => {
    expect(planPasskeyRequest([], request({ origin: 'https://example.com.phish.site' })).action).toBe('reject');
    expect(planPasskeyRequest([], createRequest({ origin: 'http://example.com' })).action).toBe('reject');
  });

  it('rechaza crear sin datos de usuario', () => {
    expect(planPasskeyRequest([], request({ operation: 'create' })).action).toBe('reject');
  });

  it('propone crear, o avisa si la cuenta ya tiene una llave excluida por el sitio', () => {
    const { item } = storedPasskey('5b1e3f2a-7c4d-4e8b-a1f0-3d2c6b9e8a71');
    expect(planPasskeyRequest([item], createRequest()).action).toBe('create');
    const plan = planPasskeyRequest([item], createRequest({ credentialIdsB64: [item.credentialIdB64] }));
    expect(plan).toEqual({ action: 'excluded', existing: item });
  });

  it('delega en el navegador si no hay llaves del sitio', () => {
    const { item } = storedPasskey('5b1e3f2a-7c4d-4e8b-a1f0-3d2c6b9e8a71', 'otro-sitio.com');
    expect(planPasskeyRequest([item], request()).action).toBe('fallback');
  });

  it('respeta la lista de llaves permitidas del sitio', () => {
    const first = storedPasskey('5b1e3f2a-7c4d-4e8b-a1f0-3d2c6b9e8a71').item;
    const second = storedPasskey('7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c21').item;
    const items: VaultItem[] = [first, second];
    const all = planPasskeyRequest(items, request());
    expect(all.action === 'choose' ? all.candidates.length : 0).toBe(2);
    const onlySecond = planPasskeyRequest(items, request({ credentialIdsB64: [second.credentialIdB64] }));
    expect(onlySecond).toEqual({ action: 'choose', candidates: [second] });
    expect(planPasskeyRequest(items, request({ credentialIdsB64: ['AAAAAAAAAAAAAAAAAAAAAA'] })).action).toBe('fallback');
  });
});

describe('Ciclo completo de una llave de acceso', () => {
  it('la firma del teléfono la verifica el sitio con la clave pública del registro', async () => {
    const { item, spkiB64 } = storedPasskey('5b1e3f2a-7c4d-4e8b-a1f0-3d2c6b9e8a71');
    const signIn = request();
    const result = completePasskeyAssertion(signIn, item);
    expect(result.outcome).toBe('asserted');
    if (result.outcome !== 'asserted') {
      return;
    }
    expect(result.credentialIdB64).toBe(item.credentialIdB64);
    expect(result.userHandleB64).toBe(item.userHandleB64);

    const clientData = JSON.parse(new TextDecoder().decode(decodeBase64Url(result.clientDataJsonB64))) as Record<
      string,
      unknown
    >;
    expect(clientData).toMatchObject({ type: 'webauthn.get', challenge: signIn.challengeB64, origin: signIn.origin });

    const subtle = globalThis.crypto.subtle;
    const key = await subtle.importKey('spki', decodeBase64Url(spkiB64), { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'verify',
    ]);
    const clientDataHash = new Uint8Array(await subtle.digest('SHA-256', decodeBase64Url(result.clientDataJsonB64)));
    const authData = decodeBase64Url(result.authenticatorDataB64);
    const signed = new Uint8Array(authData.length + clientDataHash.length);
    signed.set(authData);
    signed.set(clientDataHash, authData.length);
    const rawSignature = derToRawSignature(decodeBase64Url(result.signatureB64));
    await expect(subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, rawSignature, signed)).resolves.toBe(true);
  });

  it('no firma con una llave de otro sitio', () => {
    const { item } = storedPasskey('5b1e3f2a-7c4d-4e8b-a1f0-3d2c6b9e8a71', 'otro-sitio.com');
    expect(() => completePasskeyAssertion(request(), item)).toThrow();
  });

  it('cierra la petición antes de que el navegador deje de esperar', () => {
    const pending = request({ timeoutMs: 60_000 });
    expect(passkeyDeadline(1_000, pending)).toBe(1_000 + 60_000 - PASSKEY_RESPONSE_MARGIN_MS);
  });
});

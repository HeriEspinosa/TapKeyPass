/**
 * Pruebas de los contratos de llaves de acceso (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * - Regla de WebAuthn del `rpId` frente al origen (subdominios, sufijos públicos, IP, HTTP).
 * - Esquemas de la petición y del elemento `passkey` de la bóveda.
 */

import { describe, expect, it } from 'vitest';
import { isValidWebAuthnRpId } from '../common/domain.js';
import { PasskeyItemSchema } from '../core/vault-v2.js';
import { DecryptedChannelMessageSchema } from '../protocol/messages.js';

describe('isValidWebAuthnRpId', () => {
  it('acepta el propio host y sus dominios padre registrables', () => {
    expect(isValidWebAuthnRpId('example.com', 'https://example.com')).toBe(true);
    expect(isValidWebAuthnRpId('example.com', 'https://login.example.com')).toBe(true);
    expect(isValidWebAuthnRpId('login.example.com', 'https://login.example.com:8443')).toBe(true);
    expect(isValidWebAuthnRpId('ejemplo.co.uk', 'https://cuentas.ejemplo.co.uk')).toBe(true);
  });

  it('rechaza un subdominio hermano o hijo del host', () => {
    expect(isValidWebAuthnRpId('login.example.com', 'https://www.example.com')).toBe(false);
    expect(isValidWebAuthnRpId('a.login.example.com', 'https://login.example.com')).toBe(false);
  });

  it('rechaza otro sitio aunque se parezca', () => {
    expect(isValidWebAuthnRpId('example.com', 'https://example.com.phish.site')).toBe(false);
    expect(isValidWebAuthnRpId('bank.com', 'https://notbank.com')).toBe(false);
  });

  it('rechaza sufijos públicos', () => {
    expect(isValidWebAuthnRpId('com', 'https://example.com')).toBe(false);
    expect(isValidWebAuthnRpId('co.uk', 'https://ejemplo.co.uk')).toBe(false);
  });

  it('solo admite HTTPS o http://localhost, y nunca direcciones IP', () => {
    expect(isValidWebAuthnRpId('example.com', 'http://example.com')).toBe(false);
    expect(isValidWebAuthnRpId('localhost', 'http://localhost:4177')).toBe(true);
    expect(isValidWebAuthnRpId('127.0.0.1', 'http://127.0.0.1:4177')).toBe(false);
    expect(isValidWebAuthnRpId('example.com', 'not a url')).toBe(false);
    expect(isValidWebAuthnRpId('exa mple.com', 'https://example.com')).toBe(false);
  });
});

describe('Esquemas de llaves de acceso', () => {
  const challengeB64 = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';

  it('acepta una petición de creación válida', () => {
    const parsed = DecryptedChannelMessageSchema.safeParse({
      kind: 'passkey_request',
      requestId: '3f6c2f2e-6c1a-4a39-9d8e-0d6c8a1b2c3d',
      operation: 'create',
      origin: 'https://example.com',
      rpId: 'example.com',
      tabTitle: 'Crear cuenta',
      challengeB64,
      user: { idB64: 'dXNlci0x', name: 'ana@example.com', displayName: 'Ana' },
      credentialIdsB64: [],
      timeoutMs: 60_000,
      requestedAt: Date.now(),
    });
    expect(parsed.success).toBe(true);
  });

  it('rechaza retos demasiado cortos y ventanas fuera de rango', () => {
    const base = {
      kind: 'passkey_request',
      requestId: '3f6c2f2e-6c1a-4a39-9d8e-0d6c8a1b2c3d',
      operation: 'get',
      origin: 'https://example.com',
      rpId: 'example.com',
      tabTitle: '',
      credentialIdsB64: [],
      requestedAt: Date.now(),
    };
    expect(DecryptedChannelMessageSchema.safeParse({ ...base, challengeB64: 'AAEC', timeoutMs: 60_000 }).success).toBe(
      false,
    );
    expect(DecryptedChannelMessageSchema.safeParse({ ...base, challengeB64, timeoutMs: 5_000 }).success).toBe(false);
  });

  it('el elemento passkey exige una clave privada P-256 de 32 bytes', () => {
    const item = {
      type: 'passkey',
      id: '5b1e3f2a-7c4d-4e8b-a1f0-3d2c6b9e8a71',
      workspaceId: '9f0b7a4e-2d43-4d8b-9a37-0f2a6c1d5e11',
      rpId: 'example.com',
      credentialIdB64: 'AAECAwQFBgcICQoLDA0ODw',
      userHandleB64: 'dXNlci0x',
      userName: 'ana@example.com',
      userDisplayName: 'Ana',
      privateKeyB64: challengeB64,
      createdAt: '2026-12-16T10:00:00.000Z',
      updatedAt: '2026-12-16T10:00:00.000Z',
    };
    expect(PasskeyItemSchema.safeParse(item).success).toBe(true);
    expect(PasskeyItemSchema.safeParse({ ...item, privateKeyB64: 'AAEC' }).success).toBe(false);
  });
});

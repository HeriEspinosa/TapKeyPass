/**
 * Pruebas del adaptador HTTP del buzón (Fase 7a): documento de políticas y códigos nuevos.
 * Autor: Ing. Heri Espinosa
 *
 * Verifica, con un `fetch` simulado (sin red):
 * - Que la política se pide con GET a `/v1/policy` del origen del relay y se valida con Zod.
 * - Que una política con formato inesperado no llega a la app (`MAILBOX_UNAVAILABLE`).
 * - Que los códigos `DEVICE_PENDING_APPROVAL`, `POLICY_DENIED` y `PLAN_FEATURE_UNAVAILABLE`
 *   se conservan, y que un código desconocido del relay nunca se propaga tal cual.
 */

import { RECOVERY_BACKUP_FORMAT, type RecoveryBackup, type RelayPolicyDocument } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { FetchMailboxApi, type MailboxFetch } from '../index.js';

const ORIGIN = 'https://relay.example.test';

const POLICY: RelayPolicyDocument = {
  plan: 'enterprise',
  features: ['vault', 'phoneSync'],
  requireKem1024: true,
  deviceApproval: true,
  networkRestricted: false,
  accessHours: { start: '08:00', end: '18:00', timeZone: 'America/Mexico_City', days: ['mon', 'tue'] },
  maxAutoLockMs: 30_000,
};

interface RecordedCall {
  readonly url: string;
  readonly method: string;
}

function fakeFetch(status: number, body: unknown, calls: RecordedCall[] = []): MailboxFetch {
  return async (url, init) => {
    calls.push({ url, method: init.method });
    return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
  };
}

describe('FetchMailboxApi.policy', () => {
  it('pide GET /v1/policy al origen del relay y devuelve el documento validado', async () => {
    const calls: RecordedCall[] = [];
    const api = new FetchMailboxApi(fakeFetch(200, POLICY, calls));

    await expect(api.policy(`${ORIGIN}/ignored/path`)).resolves.toEqual(POLICY);
    expect(calls).toEqual([{ url: `${ORIGIN}/v1/policy`, method: 'GET' }]);
  });

  it('rechaza una política con formato inesperado', async () => {
    const api = new FetchMailboxApi(fakeFetch(200, { ...POLICY, maxAutoLockMs: 5 }));

    await expect(api.policy(ORIGIN)).rejects.toMatchObject({ code: 'MAILBOX_UNAVAILABLE' });
  });

  it('solo habla con orígenes http(s)', async () => {
    const api = new FetchMailboxApi(fakeFetch(200, POLICY));

    await expect(api.policy('file:///etc/passwd')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('FetchMailboxApi: códigos de política', () => {
  it.each(['DEVICE_PENDING_APPROVAL', 'POLICY_DENIED', 'PLAN_FEATURE_UNAVAILABLE'] as const)(
    'conserva el código %s que responde el relay',
    async (code) => {
      const api = new FetchMailboxApi(fakeFetch(403, { error: code }));

      await expect(api.challenge(ORIGIN, crypto.randomUUID())).rejects.toMatchObject({
        code,
        details: { status: 403 },
      });
    },
  );

  it('traduce un código desconocido a MAILBOX_UNAVAILABLE', async () => {
    const api = new FetchMailboxApi(fakeFetch(403, { error: 'SOMETHING_ELSE' }));

    await expect(api.challenge(ORIGIN, crypto.randomUUID())).rejects.toMatchObject({ code: 'MAILBOX_UNAVAILABLE' });
  });
});

describe('FetchMailboxApi: supresión y respaldo con el plan del teléfono', () => {
  interface HeaderCall {
    readonly url: string;
    readonly method: string;
    readonly authorization: string | undefined;
  }

  function recordingFetch(calls: HeaderCall[]): MailboxFetch {
    return async (url, init) => {
      calls.push({ url, method: init.method, authorization: init.headers['Authorization'] });
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
    };
  }

  const LOCATOR = { recoveryId: 'A'.repeat(22), authKeyB64: 'B'.repeat(43) };
  const BACKUP: RecoveryBackup = {
    format: RECOVERY_BACKUP_FORMAT,
    wordlist: 'es',
    kdf: 'ARGON2ID',
    kdfParams: { memoryKiB: 8_192, iterations: 2, parallelism: 1 },
    saltB64: 'C'.repeat(43),
    wrappedRootKey: { nonceB64: 'D'.repeat(32), ciphertextB64: 'E'.repeat(64) },
    sealedVault: { format: 'opaque', revision: 1 },
    updatedAt: 1_766_000_000_000,
  };

  it('borra el dispositivo con DELETE /v1/devices/me y su token', async () => {
    const calls: HeaderCall[] = [];
    await new FetchMailboxApi(recordingFetch(calls)).eraseDevice(ORIGIN, 'token-del-telefono');
    expect(calls).toEqual([{ url: `${ORIGIN}/v1/devices/me`, method: 'DELETE', authorization: 'Bearer token-del-telefono' }]);
  });

  it('sube el respaldo con el token solo si se lo dan', async () => {
    const calls: HeaderCall[] = [];
    const api = new FetchMailboxApi(recordingFetch(calls));
    await api.putRecovery(ORIGIN, LOCATOR, BACKUP);
    await api.putRecovery(ORIGIN, LOCATOR, BACKUP, 'token-del-telefono');
    expect(calls.map((call) => call.authorization)).toEqual([undefined, 'Bearer token-del-telefono']);
  });
});

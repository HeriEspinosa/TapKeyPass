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

import type { RelayPolicyDocument } from '@tapkeypass/shared-types';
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

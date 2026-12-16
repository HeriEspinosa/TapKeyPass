/**
 * Adaptador HTTP (`fetch`) de la API del buzón, común al teléfono y a la extensión.
 * Autor: Ing. Heri Espinosa
 *
 * - Solo habla con orígenes `http:`/`https:` ya validados; las rutas son constantes.
 * - Cada respuesta se valida con Zod antes de devolverla (el relay no es de confianza).
 * - Los errores del relay se traducen a `TapKeyPassError` con su código; los de red, a
 *   `MAILBOX_UNAVAILABLE`. Nunca se registran tokens ni cuerpos.
 *
 * Fase 7a: lectura del documento público de políticas (`GET /v1/policy`) y los códigos
 * `DEVICE_PENDING_APPROVAL`, `POLICY_DENIED` y `PLAN_FEATURE_UNAVAILABLE`.
 */

import {
  AuthenticateResponseSchema,
  ChallengeResponseSchema,
  PendingItemsResponseSchema,
  PrekeyLookupResponseSchema,
  RecoveryBackupSchema,
  RelayPolicyDocumentSchema,
  type RelayPolicyDocument,
  TapKeyPassError,
  type TapKeyPassErrorCode,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import type { MailboxApi } from './mailbox-client.js';

export type MailboxFetch = (
  url: string,
  init: {
    readonly method: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: string;
    readonly signal?: AbortSignal;
  },
) => Promise<{ readonly ok: boolean; readonly status: number; text: () => Promise<string> }>;

const KNOWN_ERROR_CODES: readonly TapKeyPassErrorCode[] = [
  'VALIDATION_ERROR',
  'ENVELOPE_INVALID',
  'MAILBOX_AUTH_FAILED',
  'DEVICE_NOT_TRUSTED',
  'RECOVERY_NOT_FOUND',
  'MAILBOX_QUOTA_EXCEEDED',
  'DEVICE_PENDING_APPROVAL',
  'POLICY_DENIED',
  'PLAN_FEATURE_UNAVAILABLE',
];

const ErrorBodySchema = z.object({ error: z.string() });
const AnyOkSchema = z.unknown();
const RecoveryFetchResponseSchema = z.object({ backup: RecoveryBackupSchema });

function isKnownCode(code: string): code is TapKeyPassErrorCode {
  return KNOWN_ERROR_CODES.some((known) => known === code);
}

function parseJson(text: string): unknown {
  try {
    return text.length > 0 ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * Lectura de las políticas que publica el relay. Es un puerto aparte de `MailboxApi` porque no
 * forma parte del protocolo del buzón: solo lo consultan las apps para mostrarlo y para
 * endurecer (nunca relajar) sus propios límites locales.
 */
export interface RelayPolicyApi {
  policy: (origin: string) => Promise<RelayPolicyDocument>;
}

export class FetchMailboxApi implements MailboxApi, RelayPolicyApi {
  private readonly fetchFn: MailboxFetch;
  private readonly timeoutMs: number;

  public constructor(fetchFn: MailboxFetch = (url, init) => fetch(url, init), timeoutMs = 10_000) {
    this.fetchFn = fetchFn;
    this.timeoutMs = timeoutMs;
  }

  public async register(origin: string, request: Parameters<MailboxApi['register']>[1]): Promise<void> {
    await this.call(origin, 'POST', '/v1/devices', AnyOkSchema, { body: request });
  }

  /** Documento público de políticas del relay, validado con Zod (sin autenticación). */
  public policy(origin: string): Promise<RelayPolicyDocument> {
    return this.call(origin, 'GET', '/v1/policy', RelayPolicyDocumentSchema);
  }

  public challenge(origin: string, deviceId: string) {
    return this.call(origin, 'POST', '/v1/auth/challenge', ChallengeResponseSchema, { body: { deviceId } });
  }

  public authenticate(origin: string, request: Parameters<MailboxApi['authenticate']>[1]) {
    return this.call(origin, 'POST', '/v1/auth/token', AuthenticateResponseSchema, { body: request });
  }

  public lookupPrekey(origin: string, token: string, deviceId: string) {
    const safeId = z.string().uuid().parse(deviceId);
    return this.call(origin, 'GET', `/v1/devices/${safeId}/prekey`, PrekeyLookupResponseSchema, { token });
  }

  public async deposit(origin: string, token: string, envelope: Parameters<MailboxApi['deposit']>[2]): Promise<void> {
    await this.call(origin, 'POST', '/v1/mailbox', AnyOkSchema, { token, body: { envelope } });
  }

  public async fetchPending(origin: string, token: string) {
    return (await this.call(origin, 'GET', '/v1/mailbox', PendingItemsResponseSchema, { token })).items;
  }

  public async acknowledge(origin: string, token: string, ids: readonly string[]): Promise<void> {
    // El relay admite 100 identificadores por llamada.
    for (let start = 0; start < ids.length; start += 100) {
      await this.call(origin, 'POST', '/v1/mailbox/ack', AnyOkSchema, { token, body: { ids: ids.slice(start, start + 100) } });
    }
  }

  public async setPushToken(origin: string, token: string, pushToken: string | null): Promise<void> {
    await this.call(origin, 'PUT', '/v1/devices/me/push-token', AnyOkSchema, { token, body: { token: pushToken } });
  }

  public async putRecovery(origin: string, locator: Parameters<MailboxApi['putRecovery']>[1], backup: Parameters<MailboxApi['putRecovery']>[2]): Promise<void> {
    await this.call(origin, 'PUT', '/v1/recovery', AnyOkSchema, { body: { ...locator, backup } });
  }

  public async fetchRecovery(origin: string, locator: Parameters<MailboxApi['fetchRecovery']>[1]) {
    return (await this.call(origin, 'POST', '/v1/recovery/fetch', RecoveryFetchResponseSchema, { body: locator })).backup;
  }

  public async deleteRecovery(origin: string, locator: Parameters<MailboxApi['deleteRecovery']>[1]): Promise<void> {
    await this.call(origin, 'POST', '/v1/recovery/delete', AnyOkSchema, { body: locator });
  }

  private async call<T>(
    origin: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    schema: z.ZodType<T>,
    options: { readonly token?: string; readonly body?: unknown } = {},
  ): Promise<T> {
    const base = new URL(origin);
    if (base.protocol !== 'https:' && base.protocol !== 'http:') {
      throw new TapKeyPassError('VALIDATION_ERROR', 'El origen del relay debe ser http(s).');
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Awaited<ReturnType<MailboxFetch>>;
    try {
      response = await this.fetchFn(`${base.origin}${path}`, {
        method,
        headers,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        signal: controller.signal,
      });
    } catch {
      throw new TapKeyPassError('MAILBOX_UNAVAILABLE', 'No se pudo contactar el buzón del relay.');
    } finally {
      clearTimeout(timer);
    }

    const json = parseJson(await response.text());
    if (!response.ok) {
      const errorBody = ErrorBodySchema.safeParse(json);
      const code = errorBody.success && isKnownCode(errorBody.data.error) ? errorBody.data.error : 'MAILBOX_UNAVAILABLE';
      throw new TapKeyPassError(code, `El buzón respondió ${response.status}.`, { status: response.status });
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new TapKeyPassError('MAILBOX_UNAVAILABLE', 'El buzón devolvió una respuesta con formato inesperado.');
    }
    return parsed.data;
  }
}

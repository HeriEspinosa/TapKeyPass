/**
 * Cliente HTTP de la API de consola del relay (`/v1/console/...`), solo para el servidor de la consola.
 * Autor: Ing. Heri Espinosa
 *
 * - El relay no es de confianza para la forma de los datos: cada respuesta se valida con Zod.
 * - Los identificadores que van en la ruta se validan como UUID antes de construirla.
 * - Errores: `RelayConsoleError` con el código del relay (o `RELAY_UNAVAILABLE` si no responde).
 *   Nunca se registra el token de sesión ni el ID token.
 * - Sin caché (`no-store`) y con tiempo máximo por llamada.
 */
import {
  AuditListResponseSchema,
  ConsoleSessionCreatedSchema,
  ConsoleSessionViewSchema,
  OrgInviteCreatedSchema,
  OrgInviteListResponseSchema,
  OrgMemberListResponseSchema,
  OrgMemberSchema,
  type AuditEvent,
  type ConsoleSessionCreated,
  type ConsoleSessionView,
  type OrgInvite,
  type OrgInviteCreated,
  type OrgMember,
  type OrgRole,
} from '@tapkeypass/shared-types';
import { z } from 'zod';

export type RelayFetch = (url: string, init: RequestInit) => Promise<Response>;

export class RelayConsoleError extends Error {
  public readonly code: string;

  public constructor(code: string) {
    super(`El relay respondió ${code}.`);
    this.name = 'RelayConsoleError';
    this.code = code;
  }
}

const ErrorBodySchema = z.object({ error: z.string().max(64) });
const OkSchema = z.object({ ok: z.literal(true) });
const MemberEnvelopeSchema = z.object({ member: OrgMemberSchema });
const SAFE_ID = z.string().uuid();
const REQUEST_TIMEOUT_MS = 10_000;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export class RelayConsoleApi {
  private readonly origin: string;
  private readonly fetchFn: RelayFetch;

  public constructor(origin: string, fetchFn: RelayFetch = (url, init) => fetch(url, init)) {
    this.origin = new URL(origin).origin;
    this.fetchFn = fetchFn;
  }

  public signIn(idToken: string): Promise<ConsoleSessionCreated> {
    return this.call('POST', '/v1/console/session', ConsoleSessionCreatedSchema, { body: { idToken } });
  }

  public session(token: string): Promise<ConsoleSessionView> {
    return this.call('GET', '/v1/console/session', ConsoleSessionViewSchema, { token });
  }

  public async signOut(token: string): Promise<void> {
    await this.call('DELETE', '/v1/console/session', OkSchema, { token });
  }

  public async listMembers(token: string, orgId: string): Promise<OrgMember[]> {
    return (await this.call('GET', `${this.orgPath(orgId)}/members`, OrgMemberListResponseSchema, { token })).members;
  }

  public async setMemberRole(token: string, orgId: string, memberId: string, role: OrgRole): Promise<OrgMember> {
    const path = `${this.orgPath(orgId)}/members/${SAFE_ID.parse(memberId)}/role`;
    return (await this.call('PUT', path, MemberEnvelopeSchema, { token, body: { role } })).member;
  }

  public async removeMember(token: string, orgId: string, memberId: string): Promise<void> {
    await this.call('DELETE', `${this.orgPath(orgId)}/members/${SAFE_ID.parse(memberId)}`, OkSchema, { token });
  }

  public async listInvites(token: string, orgId: string): Promise<OrgInvite[]> {
    return (await this.call('GET', `${this.orgPath(orgId)}/invites`, OrgInviteListResponseSchema, { token })).invites;
  }

  public createInvite(token: string, orgId: string, role: OrgRole, ttlHours: number): Promise<OrgInviteCreated> {
    return this.call('POST', `${this.orgPath(orgId)}/invites`, OrgInviteCreatedSchema, { token, body: { role, ttlHours } });
  }

  public async revokeInvite(token: string, orgId: string, inviteId: string): Promise<void> {
    await this.call('DELETE', `${this.orgPath(orgId)}/invites/${SAFE_ID.parse(inviteId)}`, OkSchema, { token });
  }

  public auditPage(token: string, orgId: string, afterSeq: number): Promise<{ events: AuditEvent[]; nextAfterSeq: number | null }> {
    const cursor = z.number().int().min(0).parse(afterSeq);
    return this.call('GET', `${this.orgPath(orgId)}/audit?afterSeq=${cursor}`, AuditListResponseSchema, { token });
  }

  private orgPath(orgId: string): string {
    return `/v1/console/orgs/${SAFE_ID.parse(orgId)}`;
  }

  private async call<T>(
    method: Method,
    path: string,
    schema: z.ZodType<T>,
    options: { readonly token?: string; readonly body?: unknown } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    let response: Response;
    try {
      response = await this.fetchFn(`${this.origin}${path}`, {
        method,
        headers,
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
    } catch {
      throw new RelayConsoleError('RELAY_UNAVAILABLE');
    }
    const text = await response.text();
    let json: unknown;
    try {
      json = text.length > 0 ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!response.ok) {
      const parsedError = ErrorBodySchema.safeParse(json);
      throw new RelayConsoleError(parsedError.success ? parsedError.data.error : 'RELAY_UNAVAILABLE');
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new RelayConsoleError('INVALID_RESPONSE');
    }
    return parsed.data;
  }
}

/**
 * Casos de uso de la consola con inicio de sesión único (núcleo del relay). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * Operador del relay (token de administración):
 * - `configureSso` / `getSso` / `removeSso`: enlaza una organización con su proveedor de
 *   identidad y decide qué correos verificados o grupos entran y con qué rol. Queda en auditoría.
 *
 * Consola (sin token de operador):
 * - `signIn`: canjea un ID token por una sesión propia del relay, en este orden:
 *   1. Mira (sin fiarse) emisor y audiencias del token para encontrar organizaciones candidatas.
 *      Si ninguna encaja, rechaza sin contactar a nadie: el relay solo habla con emisores que el
 *      operador configuró (sin peticiones a destinos arbitrarios).
 *   2. Verifica firma, emisor, audiencia, caducidad y que el token tenga menos de 5 minutos.
 *   3. Calcula el rol en cada organización con sus concesiones. Sin ninguna: acceso denegado.
 *   4. Crea la sesión (token de 256 bits; se guarda su SHA-256). Si ese ID token ya se canjeó,
 *      lo rechaza: un ID token robado de un registro no sirve dos veces.
 *   5. Deja `console_signed_in` en la auditoría de cada organización con la referencia seudónima.
 * - `session`, `signOut` y `actorFor`: el acceso se RECALCULA en cada petición con la
 *   configuración vigente; quitar una concesión corta el acceso al momento.
 */

import { encodeBase64Url } from '@tapkeypass/shared-crypto';
import {
  CONSOLE_LIMITS,
  ConsoleSessionTokenSchema,
  TapKeyPassError,
  type ConsoleOrgAccess,
  type ConsoleRole,
  type ConsoleSessionCreated,
  type ConsoleSessionView,
  type OrgSsoConfig,
  type OrgSsoConfigView,
} from '@tapkeypass/shared-types';
import type { OrgActor, OrganizationService } from '../organization/organization-service.js';
import type { ConsoleRepositories, ConsoleSessionRecord, IdTokenVerifierPort, SsoConfigRecord, VerifiedIdToken } from './ports.js';
import { groupsFromClaims, roleFromGrants, sha256Hex, ssoRef, type SsoIdentity } from './sso-grants.js';

export interface ConsoleRuntimePort {
  now: () => number;
  randomBytes: (length: number) => Uint8Array;
}

export interface ConsoleServiceDeps {
  readonly repositories: ConsoleRepositories;
  readonly organizations: OrganizationService;
  readonly verifier: IdTokenVerifierPort;
  readonly runtime: ConsoleRuntimePort;
}

export type ConsoleActor = Extract<OrgActor, { type: 'console' }>;

function invalidToken(): TapKeyPassError {
  return new TapKeyPassError('SSO_TOKEN_INVALID', 'El inicio de sesión no es válido o caducó.');
}

function invalidSession(): TapKeyPassError {
  return new TapKeyPassError('CONSOLE_SESSION_INVALID', 'La sesión de la consola no es válida o caducó.');
}

function accessDenied(): TapKeyPassError {
  return new TapKeyPassError('CONSOLE_ACCESS_DENIED', 'Esta cuenta no tiene acceso a la consola de esa organización.');
}

/** Detalle breve de auditoría: solo el host del emisor (nunca correos ni grupos). */
function issuerHost(issuer: string): string {
  return new URL(issuer).host.slice(0, 64);
}

export class ConsoleService {
  private readonly deps: ConsoleServiceDeps;

  public constructor(deps: ConsoleServiceDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.runtime.now();
  }

  // ───────────────────────────── Operador del relay ─────────────────────────────

  public async configureSso(orgId: string, config: OrgSsoConfig): Promise<OrgSsoConfigView> {
    if (!(await this.deps.organizations.findOrganization(orgId))) {
      throw new TapKeyPassError('VALIDATION_ERROR', 'La organización no existe.');
    }
    const record: SsoConfigRecord = { orgId, ...config, updatedAt: this.now() };
    await this.deps.repositories.configs.put(record);
    await this.deps.organizations.recordEvent(orgId, { type: 'operator' }, 'sso_configured', issuerHost(config.issuer));
    return record;
  }

  public getSso(orgId: string): Promise<OrgSsoConfigView | null> {
    return this.deps.repositories.configs.find(orgId);
  }

  public async removeSso(orgId: string): Promise<void> {
    if (await this.deps.repositories.configs.remove(orgId)) {
      await this.deps.organizations.recordEvent(orgId, { type: 'operator' }, 'sso_removed');
    }
  }

  // ───────────────────────────── Consola ─────────────────────────────

  public async signIn(idToken: string): Promise<ConsoleSessionCreated> {
    const nowMs = this.now();
    const peeked = this.deps.verifier.peek(idToken);
    if (!peeked) {
      throw invalidToken();
    }
    const candidates = (await this.deps.repositories.configs.listByIssuer(peeked.issuer)).filter((config) =>
      peeked.audiences.includes(config.clientId),
    );
    if (candidates.length === 0) {
      throw invalidToken();
    }

    // Una verificación por client_id distinto (casi siempre uno). Vale si al menos una pasa.
    const accepted: SsoConfigRecord[] = [];
    let verified: VerifiedIdToken | null = null;
    let lastError: unknown = invalidToken();
    for (const clientId of new Set(candidates.map((config) => config.clientId))) {
      try {
        verified = await this.deps.verifier.verify(idToken, {
          issuer: peeked.issuer,
          clientId,
          maxAgeMs: CONSOLE_LIMITS.ID_TOKEN_MAX_AGE_MS,
          nowMs,
        });
        accepted.push(...candidates.filter((config) => config.clientId === clientId));
      } catch (error) {
        lastError = error;
      }
    }
    if (!verified || accepted.length === 0) {
      throw lastError;
    }

    const email = verified.emailVerified && verified.email ? verified.email.trim().toLowerCase() : null;
    const groups: Record<string, string[]> = {};
    for (const config of accepted) {
      groups[config.groupsClaim] = groupsFromClaims(verified.claims, config.groupsClaim);
    }
    const ref = ssoRef(verified.issuer, verified.subject);
    const clientId = accepted[0]?.clientId ?? '';
    const record: ConsoleSessionRecord = {
      tokenHash: '',
      idTokenHash: sha256Hex(idToken),
      issuer: verified.issuer,
      clientId,
      subject: verified.subject,
      ref,
      email,
      groups,
      createdAt: nowMs,
      expiresAt: nowMs + CONSOLE_LIMITS.SESSION_TTL_MS,
      revokedAt: null,
    };
    const access = await this.accessOf(record, accepted.filter((config) => config.clientId === clientId));
    if (access.length === 0) {
      throw accessDenied();
    }

    const token = encodeBase64Url(this.deps.runtime.randomBytes(CONSOLE_LIMITS.SESSION_TOKEN_BYTES));
    if (!(await this.deps.repositories.sessions.create({ ...record, tokenHash: sha256Hex(token) }))) {
      throw invalidToken();
    }
    for (const entry of access) {
      await this.deps.organizations.recordEvent(entry.organization.orgId, { type: 'sso', ref }, 'console_signed_in', entry.role);
    }
    return { token, ...this.view(record, access) };
  }

  public async session(token: string): Promise<ConsoleSessionView> {
    const record = await this.requireSession(token);
    return this.view(record, await this.accessOf(record));
  }

  public async signOut(token: string): Promise<void> {
    if (!ConsoleSessionTokenSchema.safeParse(token).success) {
      return;
    }
    await this.deps.repositories.sessions.revoke(sha256Hex(token), this.now());
  }

  /** Actor de consola sobre `orgId`, con el rol que conceda HOY la configuración de esa organización. */
  public async actorFor(token: string, orgId: string): Promise<ConsoleActor> {
    const record = await this.requireSession(token);
    const config = await this.deps.repositories.configs.find(orgId);
    const role = config ? this.roleIn(record, config) : null;
    if (!role) {
      throw accessDenied();
    }
    return { type: 'console', orgId, role, ref: record.ref };
  }

  public purgeExpired(): Promise<number> {
    return this.deps.repositories.sessions.purgeExpired(this.now());
  }

  // ───────────────────────────── Internos ─────────────────────────────

  private async requireSession(token: string): Promise<ConsoleSessionRecord> {
    if (!ConsoleSessionTokenSchema.safeParse(token).success) {
      throw invalidSession();
    }
    const record = await this.deps.repositories.sessions.find(sha256Hex(token));
    if (!record || record.revokedAt !== null || record.expiresAt <= this.now()) {
      throw invalidSession();
    }
    return record;
  }

  /** Rol en una organización según su configuración vigente (debe ser del mismo emisor y cliente). */
  private roleIn(record: ConsoleSessionRecord, config: SsoConfigRecord): ConsoleRole | null {
    if (config.issuer !== record.issuer || config.clientId !== record.clientId) {
      return null;
    }
    const identity: SsoIdentity = { email: record.email, groups: record.groups[config.groupsClaim] ?? [] };
    return roleFromGrants(config.grants, identity);
  }

  private async accessOf(record: ConsoleSessionRecord, known?: readonly SsoConfigRecord[]): Promise<ConsoleOrgAccess[]> {
    const configs = known ?? (await this.deps.repositories.configs.listByIssuer(record.issuer));
    const access: ConsoleOrgAccess[] = [];
    for (const config of configs) {
      const role = this.roleIn(record, config);
      const organization = role ? await this.deps.organizations.findOrganization(config.orgId) : null;
      if (role && organization) {
        access.push({ organization, role });
      }
    }
    return access.sort((a, b) => a.organization.name.localeCompare(b.organization.name));
  }

  private view(record: ConsoleSessionRecord, organizations: ConsoleOrgAccess[]): ConsoleSessionView {
    return {
      identity: { ref: record.ref, issuer: record.issuer, email: record.email },
      expiresAt: record.expiresAt,
      organizations,
    };
  }
}

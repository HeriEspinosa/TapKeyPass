/**
 * Batería de la consola con SSO (Fase 7c), compartida por el adaptador en memoria y el de PostgreSQL.
 * Autor: Ing. Heri Espinosa
 *
 * Usa el servidor real (`app.inject`) con un verificador de ID tokens SIMULADO que aplica las
 * mismas reglas que el de `jose` (firma, emisor, audiencia, antigüedad); el de `jose` se prueba
 * aparte contra un proveedor OIDC local (`console-jose.test.ts`). Cubre:
 * - El operador enlaza una organización con su proveedor (validación, auditoría y permisos).
 * - Canje: correo verificado, grupos con claim propia, el rol más alto gana, correo sin verificar
 *   no cuenta, emisor/audiencia/firma/antigüedad incorrectos, y un ID token no sirve dos veces
 *   (ni después de cerrar sesión).
 * - Sesión: consulta, cierre, caducidad y token mal formado.
 * - Permisos: el administrador invita y gestiona solo miembros y lectores; el auditor solo lee;
 *   sin acceso a otra organización (IDOR); quitar una concesión corta el acceso al momento.
 * - Auditoría: `console_signed_in` y los cambios quedan con la referencia seudónima (sin correo)
 *   y la cadena sigue verificando.
 */

import { encodeBase64Url, randomUuid, signOrgEnroll, utf8ToBytes } from '@tapkeypass/shared-crypto';
import {
  AuditListResponseSchema,
  AuditVerifyResponseSchema,
  ConsoleSessionCreatedSchema,
  ConsoleSessionViewSchema,
  OrgInviteCreatedSchema,
  OrgMemberListResponseSchema,
  OrgMembershipResponseSchema,
  OrgSsoConfigResponseSchema,
  OrganizationSchema,
  TapKeyPassError,
  type OrgRole,
} from '@tapkeypass/shared-types';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadRelayConfig } from '../../common/config.js';
import type { ConsoleRepositories, IdTokenVerifierPort } from '../../core/console/ports.js';
import type { MailboxRepositories } from '../../core/mailbox/ports.js';
import type { OrganizationRepositories } from '../../core/organization/ports.js';
import { createRelayServer, type RelayServerHandle } from '../../infrastructure/server.js';
import { call, createTestDevice, registrationFor } from './mailbox-fixtures.js';

const NOW = Date.UTC(2026, 11, 18, 12, 0);
const ADMIN_TOKEN = 'token-de-operador-de-consola-abcdefghijklmnop';
const ADMIN_TOKEN_SHA256 = createHash('sha256').update(ADMIN_TOKEN).digest('hex');
const CLIENT_ID = 'tapkeypass-console';
const VALID_SIGNATURE = 'firmaValidaDePrueba';

export interface ConsoleSuiteRepositories {
  readonly mailbox: MailboxRepositories;
  readonly organizations: OrganizationRepositories;
  readonly console: ConsoleRepositories;
}

type Claims = Record<string, unknown>;

function decodeClaims(idToken: string): Claims | null {
  const payload = idToken.split('.')[1];
  if (!payload) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    return parsed !== null && typeof parsed === 'object' ? (parsed as Claims) : null;
  } catch {
    return null;
  }
}

function audiencesOf(claims: Claims): string[] {
  const aud = claims['aud'];
  return typeof aud === 'string' ? [aud] : Array.isArray(aud) ? aud.filter((value): value is string => typeof value === 'string') : [];
}

/** Verificador simulado: «firma» fija y las mismas comprobaciones de claims que el real. */
const fakeVerifier: IdTokenVerifierPort = {
  peek: (idToken) => {
    const claims = decodeClaims(idToken);
    const issuer = claims?.['iss'];
    return claims && typeof issuer === 'string' ? { issuer, audiences: audiencesOf(claims) } : null;
  },
  verify: async (idToken, expected) => {
    const claims = decodeClaims(idToken);
    const invalid = new TapKeyPassError('SSO_TOKEN_INVALID', 'Token simulado inválido.');
    if (!claims || idToken.split('.')[2] !== VALID_SIGNATURE) {
      throw invalid;
    }
    const iat = Number(claims['iat']) * 1_000;
    const exp = Number(claims['exp']) * 1_000;
    if (
      claims['iss'] !== expected.issuer ||
      !audiencesOf(claims).includes(expected.clientId) ||
      !(exp > expected.nowMs) ||
      !(expected.nowMs - iat <= expected.maxAgeMs) ||
      typeof claims['sub'] !== 'string'
    ) {
      throw invalid;
    }
    return {
      issuer: expected.issuer,
      subject: claims['sub'],
      email: typeof claims['email'] === 'string' ? claims['email'] : null,
      emailVerified: claims['email_verified'] === true,
      claims,
    };
  },
};

function idTokenFor(claims: Claims, signature = VALID_SIGNATURE): string {
  const header = encodeBase64Url(utf8ToBytes(JSON.stringify({ alg: 'ES256', typ: 'JWT' })));
  const payload = encodeBase64Url(utf8ToBytes(JSON.stringify(claims)));
  return `${header}.${payload}.${signature}`;
}

export function defineConsoleSuite(label: string, makeRepositories: () => ConsoleSuiteRepositories): void {
  describe(label, () => {
    async function startRelay() {
      const clock = { now: NOW };
      const repositories = makeRepositories();
      const relay = await createRelayServer(
        loadRelayConfig({ RELAY_LOG_LEVEL: 'silent', RELAY_ADMIN_TOKEN_SHA256: ADMIN_TOKEN_SHA256 }),
        {
          mailboxRepositories: repositories.mailbox,
          organizationRepositories: repositories.organizations,
          consoleRepositories: repositories.console,
          idTokenVerifier: fakeVerifier,
          now: () => clock.now,
          push: { notifyPending: async () => undefined },
        },
      );
      // Emisor propio de cada relay: con PostgreSQL, las pruebas no ven configuraciones ajenas.
      const issuer = `https://idp-${randomUuid().slice(0, 8)}.example.test`;
      return { relay, clock, issuer };
    }

    function operator(relay: RelayServerHandle, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) {
      return call(relay.app, method, url, { token: ADMIN_TOKEN, ...(body === undefined ? {} : { body }) });
    }

    async function createOrg(relay: RelayServerHandle, name = 'Agencia Norte'): Promise<string> {
      const created = await operator(relay, 'POST', '/v1/admin/orgs', { name, plan: 'teams' });
      expect(created.statusCode).toBe(201);
      return OrganizationSchema.parse((created.body as { organization: unknown }).organization).orgId;
    }

    async function configureSso(relay: RelayServerHandle, orgId: string, issuer: string, grants: unknown[], extra: Claims = {}) {
      const response = await operator(relay, 'PUT', `/v1/admin/orgs/${orgId}/sso`, { issuer, clientId: CLIENT_ID, grants, ...extra });
      expect(response.statusCode).toBe(200);
    }

    function claimsFor(issuer: string, nowMs: number, extra: Claims = {}): Claims {
      return {
        iss: issuer,
        aud: CLIENT_ID,
        sub: 'persona-123',
        iat: Math.floor(nowMs / 1_000),
        exp: Math.floor(nowMs / 1_000) + 600,
        email: 'Ana@Example.com',
        email_verified: true,
        ...extra,
      };
    }

    async function signIn(relay: RelayServerHandle, idToken: string) {
      return call(relay.app, 'POST', '/v1/console/session', { body: { idToken } });
    }

    async function signInOk(relay: RelayServerHandle, idToken: string) {
      const response = await signIn(relay, idToken);
      expect(response.statusCode).toBe(201);
      return ConsoleSessionCreatedSchema.parse(response.body);
    }

    /** Un miembro con teléfono, unido por invitación del operador. */
    async function enrollMember(relay: RelayServerHandle, orgId: string, role: OrgRole, labelText: string) {
      const invite = await operator(relay, 'POST', `/v1/admin/orgs/${orgId}/invites`, { role });
      const { code } = OrgInviteCreatedSchema.parse(invite.body);
      const phone = createTestDevice('mobile', NOW);
      expect((await call(relay.app, 'POST', '/v1/devices', { body: registrationFor(phone, NOW) })).statusCode).toBe(201);
      const enrolled = await call(relay.app, 'POST', '/v1/org/enroll', {
        body: signOrgEnroll({ deviceId: phone.deviceId, code, label: labelText, requestedAt: NOW }, phone.identity),
      });
      expect(enrolled.statusCode).toBe(201);
      const membership = OrgMembershipResponseSchema.parse(enrolled.body).membership;
      if (!membership) {
        throw new Error('Sin membresía');
      }
      return { phone, memberId: membership.member.memberId };
    }

    it('el operador enlaza la organización; la configuración se valida y queda en auditoría', async () => {
      const { relay, issuer } = await startRelay();
      const orgId = await createOrg(relay);
      expect((await call(relay.app, 'PUT', `/v1/admin/orgs/${orgId}/sso`, { body: { issuer, clientId: CLIENT_ID, grants: [] } })).statusCode).toBe(401);
      expect((await operator(relay, 'PUT', `/v1/admin/orgs/${orgId}/sso`, { issuer: 'http://idp.example.test', clientId: CLIENT_ID, grants: [{ kind: 'email', value: 'a@b.co', role: 'admin' }] })).statusCode).toBe(400);
      expect((await operator(relay, 'PUT', `/v1/admin/orgs/${randomUuid()}/sso`, { issuer, clientId: CLIENT_ID, grants: [{ kind: 'email', value: 'a@b.co', role: 'admin' }] })).statusCode).toBe(400);

      await configureSso(relay, orgId, issuer, [{ kind: 'email', value: 'ANA@example.com', role: 'admin' }]);
      const stored = OrgSsoConfigResponseSchema.parse((await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/sso`)).body).sso;
      expect(stored).toMatchObject({ orgId, issuer, clientId: CLIENT_ID, groupsClaim: 'groups', grants: [{ kind: 'email', value: 'ana@example.com', role: 'admin' }] });

      expect((await operator(relay, 'DELETE', `/v1/admin/orgs/${orgId}/sso`)).statusCode).toBe(200);
      expect(OrgSsoConfigResponseSchema.parse((await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/sso`)).body).sso).toBeNull();
      const audit = AuditListResponseSchema.parse((await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/audit`)).body);
      expect(audit.events.map((event) => event.action)).toEqual(['org_created', 'sso_configured', 'sso_removed']);
      expect(audit.events[1]?.detail).toBe(new URL(issuer).host);
      await relay.closeGracefully();
    });

    it('canjea un ID token con correo verificado y deja constancia seudónima en auditoría', async () => {
      const { relay, issuer } = await startRelay();
      const orgId = await createOrg(relay);
      await configureSso(relay, orgId, issuer, [{ kind: 'email', value: 'ana@example.com', role: 'admin' }]);
      const session = await signInOk(relay, idTokenFor(claimsFor(issuer, NOW)));
      expect(session.identity).toMatchObject({ issuer, email: 'ana@example.com' });
      expect(session.identity.ref).toMatch(/^[0-9a-f]{32}$/);
      expect(session.organizations).toEqual([expect.objectContaining({ role: 'admin', organization: expect.objectContaining({ orgId }) })]);
      expect(session.expiresAt).toBe(NOW + 60 * 60_000);

      const audit = (await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/audit`)).body;
      const events = AuditListResponseSchema.parse(audit).events;
      expect(events.at(-1)).toMatchObject({ action: 'console_signed_in', actor: { type: 'sso', ref: session.identity.ref }, detail: 'admin' });
      expect(JSON.stringify(audit)).not.toContain('example.com');
      await relay.closeGracefully();
    });

    it('un correo sin verificar no cuenta; un grupo con claim propia sí, y gana el rol más alto', async () => {
      const { relay, issuer } = await startRelay();
      const orgId = await createOrg(relay);
      await configureSso(
        relay,
        orgId,
        issuer,
        [
          { kind: 'email', value: 'ana@example.com', role: 'admin' },
          { kind: 'group', value: 'Auditoría TI', role: 'auditor' },
        ],
        { groupsClaim: 'roles' },
      );
      const unverified = await signIn(relay, idTokenFor(claimsFor(issuer, NOW, { email_verified: false, sub: 'p-1' })));
      expect(unverified).toMatchObject({ statusCode: 403, body: { error: 'CONSOLE_ACCESS_DENIED' } });

      const auditor = await signInOk(relay, idTokenFor(claimsFor(issuer, NOW, { email_verified: false, sub: 'p-2', roles: ['Auditoría TI', 42] })));
      expect(auditor.organizations[0]?.role).toBe('auditor');
      expect(auditor.identity.email).toBeNull();

      const both = await signInOk(relay, idTokenFor(claimsFor(issuer, NOW, { sub: 'p-3', roles: ['Auditoría TI'] })));
      expect(both.organizations[0]?.role).toBe('admin');
      await relay.closeGracefully();
    });

    it('rechaza emisor o audiencia ajenos, firma falsa, token viejo y el mismo ID token dos veces', async () => {
      const { relay, issuer, clock } = await startRelay();
      const orgId = await createOrg(relay);
      await configureSso(relay, orgId, issuer, [{ kind: 'email', value: 'ana@example.com', role: 'admin' }]);
      const rejected = async (idToken: string, error = 'SSO_TOKEN_INVALID') =>
        expect(await signIn(relay, idToken)).toMatchObject({ statusCode: 401, body: { error } });

      await rejected(idTokenFor(claimsFor('https://otro-idp.example.test', NOW)));
      await rejected(idTokenFor(claimsFor(issuer, NOW, { aud: 'otra-app' })));
      await rejected(idTokenFor(claimsFor(issuer, NOW), 'firmaFalsa'));
      await rejected(idTokenFor(claimsFor(issuer, NOW - 6 * 60_000)));
      expect((await signIn(relay, 'no.es-un.jwt!')).statusCode).toBe(400);

      const idToken = idTokenFor(claimsFor(issuer, NOW));
      const session = await signInOk(relay, idToken);
      await rejected(idToken);
      expect((await call(relay.app, 'DELETE', '/v1/console/session', { token: session.token })).statusCode).toBe(200);
      clock.now += 60_000;
      await rejected(idToken);
      await relay.closeGracefully();
    });

    it('la sesión se consulta, se cierra y caduca a la hora', async () => {
      const { relay, issuer, clock } = await startRelay();
      const orgId = await createOrg(relay);
      await configureSso(relay, orgId, issuer, [{ kind: 'email', value: 'ana@example.com', role: 'auditor' }]);
      const first = await signInOk(relay, idTokenFor(claimsFor(issuer, NOW)));
      const view = ConsoleSessionViewSchema.parse((await call(relay.app, 'GET', '/v1/console/session', { token: first.token })).body);
      expect(view.organizations.map((entry) => entry.role)).toEqual(['auditor']);
      expect('token' in view).toBe(false);

      await call(relay.app, 'DELETE', '/v1/console/session', { token: first.token });
      expect(await call(relay.app, 'GET', '/v1/console/session', { token: first.token })).toMatchObject({ statusCode: 401, body: { error: 'CONSOLE_SESSION_INVALID' } });
      expect((await call(relay.app, 'GET', '/v1/console/session', { token: 'corto' })).statusCode).toBe(401);

      const second = await signInOk(relay, idTokenFor(claimsFor(issuer, NOW, { sub: 'otra' })));
      clock.now += 60 * 60_000;
      expect((await call(relay.app, 'GET', `/v1/console/orgs/${orgId}/members`, { token: second.token })).statusCode).toBe(401);
      expect(await relay.console.purgeExpired()).toBeGreaterThanOrEqual(2);
      await relay.closeGracefully();
    });

    it('el administrador de consola gestiona miembros y lectores, nunca dueños ni administradores', async () => {
      const { relay, issuer } = await startRelay();
      const orgId = await createOrg(relay);
      await configureSso(relay, orgId, issuer, [{ kind: 'email', value: 'ana@example.com', role: 'admin' }]);
      const owner = await enrollMember(relay, orgId, 'owner', 'Dueña');
      const member = await enrollMember(relay, orgId, 'member', 'Beto');
      const { token, identity } = await signInOk(relay, idTokenFor(claimsFor(issuer, NOW)));
      const base = `/v1/console/orgs/${orgId}`;

      const invite = await call(relay.app, 'POST', `${base}/invites`, { token, body: { role: 'member' } });
      expect(invite.statusCode).toBe(201);
      const { invite: created } = OrgInviteCreatedSchema.parse(invite.body);
      expect(await call(relay.app, 'POST', `${base}/invites`, { token, body: { role: 'admin' } })).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });
      expect((await call(relay.app, 'DELETE', `${base}/invites/${created.inviteId}`, { token })).statusCode).toBe(200);

      const members = OrgMemberListResponseSchema.parse((await call(relay.app, 'GET', `${base}/members`, { token })).body).members;
      expect(members.map((entry) => entry.label).sort()).toEqual(['Beto', 'Dueña']);
      expect((await call(relay.app, 'PUT', `${base}/members/${member.memberId}/role`, { token, body: { role: 'viewer' } })).statusCode).toBe(200);
      expect((await call(relay.app, 'PUT', `${base}/members/${owner.memberId}/role`, { token, body: { role: 'member' } })).statusCode).toBe(403);
      expect((await call(relay.app, 'DELETE', `${base}/members/${owner.memberId}`, { token })).statusCode).toBe(403);
      expect((await call(relay.app, 'DELETE', `${base}/members/${member.memberId}`, { token })).statusCode).toBe(200);

      const audit = AuditListResponseSchema.parse((await call(relay.app, 'GET', `${base}/audit`, { token })).body).events;
      const byConsole = audit.filter((event) => event.actor.type === 'sso').map((event) => event.action);
      expect(byConsole).toEqual(['console_signed_in', 'invite_created', 'invite_revoked', 'role_changed', 'member_removed']);
      expect(audit.filter((event) => event.actor.type === 'sso').every((event) => event.actor.type === 'sso' && event.actor.ref === identity.ref)).toBe(true);
      const verified = AuditVerifyResponseSchema.parse((await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/audit/verify`)).body);
      expect(verified).toEqual({ ok: true, checked: audit.length, brokenAtSeq: null });
      await relay.closeGracefully();
    });

    it('el auditor solo lee; nadie toca otra organización; quitar la concesión corta el acceso al momento', async () => {
      const { relay, issuer } = await startRelay();
      const orgA = await createOrg(relay, 'Agencia A');
      const orgB = await createOrg(relay, 'Agencia B');
      const orgC = await createOrg(relay, 'Agencia C');
      await configureSso(relay, orgA, issuer, [{ kind: 'group', value: 'auditores', role: 'auditor' }]);
      await configureSso(relay, orgB, issuer, [{ kind: 'group', value: 'auditores', role: 'admin' }]);
      await configureSso(relay, orgC, issuer, [{ kind: 'email', value: 'otra@example.com', role: 'admin' }]);
      const session = await signInOk(relay, idTokenFor(claimsFor(issuer, NOW, { groups: ['auditores'] })));
      expect(session.organizations.map((entry) => [entry.organization.name, entry.role])).toEqual([
        ['Agencia A', 'auditor'],
        ['Agencia B', 'admin'],
      ]);
      const { token } = session;

      expect((await call(relay.app, 'GET', `/v1/console/orgs/${orgA}/members`, { token })).statusCode).toBe(200);
      expect((await call(relay.app, 'GET', `/v1/console/orgs/${orgA}/audit`, { token })).statusCode).toBe(200);
      expect(await call(relay.app, 'POST', `/v1/console/orgs/${orgA}/invites`, { token, body: { role: 'member' } })).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });
      expect(await call(relay.app, 'GET', `/v1/console/orgs/${orgC}/members`, { token })).toMatchObject({ statusCode: 403, body: { error: 'CONSOLE_ACCESS_DENIED' } });
      expect((await call(relay.app, 'GET', `/v1/console/orgs/${randomUuid()}/members`, { token })).statusCode).toBe(403);

      await configureSso(relay, orgB, issuer, [{ kind: 'group', value: 'otros', role: 'admin' }]);
      expect((await call(relay.app, 'POST', `/v1/console/orgs/${orgB}/invites`, { token, body: { role: 'member' } })).statusCode).toBe(403);
      const view = ConsoleSessionViewSchema.parse((await call(relay.app, 'GET', '/v1/console/session', { token })).body);
      expect(view.organizations.map((entry) => entry.organization.name)).toEqual(['Agencia A']);
      await relay.closeGracefully();
    });
  });
}

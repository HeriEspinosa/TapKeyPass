/**
 * Batería de organizaciones (Fase 7b), compartida por el adaptador en memoria y el de PostgreSQL.
 * Autor: Ing. Heri Espinosa
 *
 * Cubre, contra el servidor real (`app.inject`) con los repositorios que reciba:
 * - Unirse con un código de un solo uso (firmado por el teléfono; los navegadores no pueden).
 * - Sumar un navegador con atestación del teléfono + firma propia, y los intentos de abuso:
 *   atestación de otro dispositivo, de un teléfono ajeno o caducada, y dispositivo ya ocupado.
 * - Con aprobación obligatoria, el código y la atestación aprueban; al salir se vuelve a pendiente.
 * - Límite de 1 navegador + 1 teléfono en el plan Gratis y máximo por persona de la organización.
 * - Roles: quién invita, gestiona y ve qué; nunca sin dueño; sin acceso a otra organización.
 * - Plan por organización y lector sin permiso para invitar a espacios.
 * - Quitar a un miembro da de baja sus dispositivos.
 * - Auditoría: eventos esperados y cadena verificable.
 * - Plan individual (Plus = una persona), caducidad y renovación del plan, y respaldo en línea
 *   con el plan del teléfono que lo sube.
 * - Supresión de un dispositivo: sale de su organización (aunque fuera la única dueña) y el relay
 *   lo olvida por completo.
 */

import {
  encodeBase64Url,
  randomBytes,
  randomUuid,
  sealEnvelope,
  signOrgAttach,
  signOrgAttestation,
  signOrgEnroll,
} from '@tapkeypass/shared-crypto';
import {
  AdminDeviceListResponseSchema,
  AuditListResponseSchema,
  AuditVerifyResponseSchema,
  OrgInviteCreatedSchema,
  OrgMemberListResponseSchema,
  OrgMembershipResponseSchema,
  OrganizationSchema,
  PrekeyLookupResponseSchema,
  RECOVERY_BACKUP_FORMAT,
  type MailboxPayload,
  type OrgAttestation,
  type OrgMembership,
  type OrgRole,
  type PlanId,
  type RecoveryBackup,
} from '@tapkeypass/shared-types';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadRelayConfig } from '../../common/config.js';
import type { MailboxRepositories } from '../../core/mailbox/ports.js';
import type { OrganizationRepositories } from '../../core/organization/ports.js';
import { createRelayServer, type RelayServerHandle } from '../../infrastructure/server.js';
import { call, createTestDevice, login, registrationFor, type TestDevice } from './mailbox-fixtures.js';

const NOW = Date.UTC(2026, 11, 17, 12, 0);
const ADMIN_TOKEN = 'token-de-operador-de-prueba-abcdefghijklmnop';
const ADMIN_TOKEN_SHA256 = createHash('sha256').update(ADMIN_TOKEN).digest('hex');

interface Member {
  readonly phone: TestDevice;
  readonly membership: OrgMembership;
}

export interface OrganizationSuiteRepositories {
  readonly mailbox: MailboxRepositories;
  readonly organizations: OrganizationRepositories;
}

export function defineOrganizationSuite(label: string, makeRepositories: () => OrganizationSuiteRepositories): void {
  describe(label, () => {
  async function startRelay(env: Record<string, string> = {}) {
    const clock = { now: NOW };
    const repositories = makeRepositories();
    const relay = await createRelayServer(
      loadRelayConfig({ RELAY_LOG_LEVEL: 'silent', RELAY_ADMIN_TOKEN_SHA256: ADMIN_TOKEN_SHA256, ...env }),
      {
        mailboxRepositories: repositories.mailbox,
        organizationRepositories: repositories.organizations,
        now: () => clock.now,
        push: { notifyPending: async () => undefined },
      },
    );
    return { relay, clock };
  }

  function operator(relay: RelayServerHandle, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) {
    return call(relay.app, method, url, { token: ADMIN_TOKEN, ...(body === undefined ? {} : { body }) });
  }

  async function createOrg(
    relay: RelayServerHandle,
    plan: PlanId = 'teams',
    maxDevicesPerMember: number | null = null,
    planExpiresAt: number | null = null,
  ): Promise<string> {
    const created = await operator(relay, 'POST', '/v1/admin/orgs', { name: 'Agencia Norte', plan, maxDevicesPerMember, planExpiresAt });
    expect(created.statusCode).toBe(201);
    return OrganizationSchema.parse((created.body as { organization: unknown }).organization).orgId;
  }

  async function operatorInvite(relay: RelayServerHandle, orgId: string, role: OrgRole): Promise<string> {
    const created = await operator(relay, 'POST', `/v1/admin/orgs/${orgId}/invites`, { role });
    expect(created.statusCode).toBe(201);
    return OrgInviteCreatedSchema.parse(created.body).code;
  }

  async function register(relay: RelayServerHandle, device: TestDevice): Promise<void> {
    const response = await call(relay.app, 'POST', '/v1/devices', { body: registrationFor(device, NOW) });
    expect(response.statusCode).toBe(201);
  }

  function enrollRequest(device: TestDevice, code: string, label = 'Ana', signer: TestDevice = device) {
    return signOrgEnroll({ deviceId: device.deviceId, code, label, requestedAt: NOW }, signer.identity);
  }

  async function join(relay: RelayServerHandle, code: string, label = 'Ana'): Promise<Member> {
    const phone = createTestDevice('mobile', NOW);
    await register(relay, phone);
    const response = await call(relay.app, 'POST', '/v1/org/enroll', { body: enrollRequest(phone, code, label) });
    expect(response.statusCode).toBe(201);
    const membership = OrgMembershipResponseSchema.parse(response.body).membership;
    if (!membership) {
      throw new Error('Sin membresía');
    }
    return { phone, membership };
  }

  function attestationFor(member: Member, target: TestDevice, issuedAt = NOW, signer: TestDevice = member.phone): OrgAttestation {
    return signOrgAttestation(
      {
        v: 1,
        orgId: member.membership.organization.orgId,
        memberId: member.membership.member.memberId,
        deviceId: target.deviceId,
        signerDeviceId: signer.deviceId,
        issuedAt,
      },
      signer.identity,
    );
  }

  function attach(relay: RelayServerHandle, target: TestDevice, attestation: OrgAttestation) {
    return call(relay.app, 'POST', '/v1/org/attach', {
      body: signOrgAttach({ deviceId: target.deviceId, attestation, requestedAt: NOW }, target.identity),
    });
  }

  async function newBrowser(relay: RelayServerHandle): Promise<TestDevice> {
    const browser = createTestDevice('browser_extension', NOW);
    await register(relay, browser);
    return browser;
  }

  async function memberToken(relay: RelayServerHandle, member: Member): Promise<string> {
    return login(relay.app, member.phone);
  }

  async function inviteAs(relay: RelayServerHandle, token: string, role: OrgRole) {
    return call(relay.app, 'POST', '/v1/org/invites', { token, body: { role } });
  }

  async function auditActions(relay: RelayServerHandle, orgId: string): Promise<string[]> {
    const response = await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/audit`);
    return AuditListResponseSchema.parse(response.body).events.map((event) => event.action);
  }

  describe('unirse a una organización', () => {
    it('un teléfono se une con un código de un solo uso y queda con el rol de la invitación', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const code = await operatorInvite(relay, orgId, 'owner');
      const owner = await join(relay, code, 'Ana Directora');

      expect(owner.membership.organization).toMatchObject({ orgId, plan: 'teams' });
      expect(owner.membership.member).toMatchObject({ role: 'owner', label: 'Ana Directora', primaryDeviceId: owner.phone.deviceId });
      expect(owner.membership.member.devices.map((device) => device.deviceId)).toEqual([owner.phone.deviceId]);

      // El mismo código no sirve dos veces.
      const other = createTestDevice('mobile', NOW);
      await register(relay, other);
      const reused = await call(relay.app, 'POST', '/v1/org/enroll', { body: enrollRequest(other, code) });
      expect(reused).toMatchObject({ statusCode: 404, body: { error: 'ORG_INVITE_INVALID' } });

      const me = await call(relay.app, 'GET', '/v1/org/me', { token: await memberToken(relay, owner) });
      expect(OrgMembershipResponseSchema.parse(me.body).membership?.member.memberId).toBe(owner.membership.member.memberId);
      await relay.app.close();
    });

    it('rechaza firmas ajenas, códigos inventados, navegadores y dispositivos ya unidos', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const phone = createTestDevice('mobile', NOW);
      const intruder = createTestDevice('mobile', NOW);
      await register(relay, phone);

      const code = await operatorInvite(relay, orgId, 'member');
      const forged = await call(relay.app, 'POST', '/v1/org/enroll', { body: enrollRequest(phone, code, 'Ana', intruder) });
      expect(forged).toMatchObject({ statusCode: 401, body: { error: 'MAILBOX_AUTH_FAILED' } });

      const invented = await call(relay.app, 'POST', '/v1/org/enroll', { body: enrollRequest(phone, 'A'.repeat(22)) });
      expect(invented).toMatchObject({ statusCode: 404, body: { error: 'ORG_INVITE_INVALID' } });

      const browser = await newBrowser(relay);
      const fromBrowser = await call(relay.app, 'POST', '/v1/org/enroll', { body: enrollRequest(browser, code) });
      expect(fromBrowser).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });

      expect((await call(relay.app, 'POST', '/v1/org/enroll', { body: enrollRequest(phone, code) })).statusCode).toBe(201);
      const second = await operatorInvite(relay, orgId, 'member');
      const again = await call(relay.app, 'POST', '/v1/org/enroll', { body: enrollRequest(phone, second) });
      expect(again).toMatchObject({ statusCode: 409, body: { error: 'ORG_ALREADY_MEMBER' } });
      await relay.app.close();
    });

    it('un código caducado o revocado no sirve', async () => {
      const { relay, clock } = await startRelay();
      const orgId = await createOrg(relay);
      const expiring = OrgInviteCreatedSchema.parse(
        (await operator(relay, 'POST', `/v1/admin/orgs/${orgId}/invites`, { role: 'member', ttlHours: 1 })).body,
      );
      const revoked = OrgInviteCreatedSchema.parse((await operator(relay, 'POST', `/v1/admin/orgs/${orgId}/invites`, { role: 'member' })).body);
      expect((await operator(relay, 'DELETE', `/v1/admin/orgs/${orgId}/invites/${revoked.invite.inviteId}`)).statusCode).toBe(200);
      clock.now = NOW + 2 * 3_600_000;

      for (const code of [expiring.code, revoked.code]) {
        const phone = createTestDevice('mobile', NOW);
        await call(relay.app, 'POST', '/v1/devices', { body: registrationFor(phone, clock.now) });
        const response = await call(relay.app, 'POST', '/v1/org/enroll', {
          body: signOrgEnroll({ deviceId: phone.deviceId, code, label: 'Ana', requestedAt: clock.now }, phone.identity),
        });
        expect(response).toMatchObject({ statusCode: 404, body: { error: 'ORG_INVITE_INVALID' } });
      }
      await relay.app.close();
    });
  });

  describe('sumar dispositivos de la misma persona', () => {
    it('suma un navegador con la atestación del teléfono y su propia firma', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const ana = await join(relay, await operatorInvite(relay, orgId, 'member'));
      const browser = await newBrowser(relay);

      const response = await attach(relay, browser, attestationFor(ana, browser));
      expect(response.statusCode).toBe(200);
      const devices = OrgMembershipResponseSchema.parse(response.body).membership?.member.devices ?? [];
      expect(devices.map((device) => device.platform).sort()).toEqual(['browser_extension', 'mobile']);

      // Presentarla otra vez es idempotente.
      expect((await attach(relay, browser, attestationFor(ana, browser))).statusCode).toBe(200);
      expect(await auditActions(relay, orgId)).toEqual(['org_created', 'invite_created', 'member_enrolled', 'device_attached']);
      await relay.app.close();
    });

    it('rechaza atestaciones de otro dispositivo, de un teléfono ajeno, caducadas o sin la firma del navegador', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const ana = await join(relay, await operatorInvite(relay, orgId, 'member'));
      const browser = await newBrowser(relay);
      const otherBrowser = await newBrowser(relay);
      const stranger = createTestDevice('mobile', NOW);
      await register(relay, stranger);

      const forOther = await attach(relay, browser, attestationFor(ana, otherBrowser));
      expect(forOther).toMatchObject({ statusCode: 404, body: { error: 'ORG_INVITE_INVALID' } });

      // Un teléfono sin organización firma diciendo ser Ana.
      const impostor = await attach(relay, browser, attestationFor(ana, browser, NOW, stranger));
      expect(impostor).toMatchObject({ statusCode: 404, body: { error: 'ORG_INVITE_INVALID' } });

      const expired = await attach(relay, browser, attestationFor(ana, browser, NOW - 15 * 86_400_000));
      expect(expired).toMatchObject({ statusCode: 404, body: { error: 'ORG_INVITE_INVALID' } });

      // Quien presenta la atestación debe ser el propio navegador.
      const signedByOther = await call(relay.app, 'POST', '/v1/org/attach', {
        body: signOrgAttach({ deviceId: browser.deviceId, attestation: attestationFor(ana, browser), requestedAt: NOW }, otherBrowser.identity),
      });
      expect(signedByOther).toMatchObject({ statusCode: 401, body: { error: 'MAILBOX_AUTH_FAILED' } });
      await relay.app.close();
    });

    it('un dispositivo de otra persona no se puede apropiar', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const ana = await join(relay, await operatorInvite(relay, orgId, 'member'), 'Ana');
      const luis = await join(relay, await operatorInvite(relay, orgId, 'member'), 'Luis');
      const browser = await newBrowser(relay);
      expect((await attach(relay, browser, attestationFor(ana, browser))).statusCode).toBe(200);

      const stolen = await attach(relay, browser, attestationFor(luis, browser));
      expect(stolen).toMatchObject({ statusCode: 409, body: { error: 'ORG_ALREADY_MEMBER' } });
      await relay.app.close();
    });
  });

  describe('aprobación obligatoria', () => {
    it('el código aprueba el teléfono, la atestación aprueba el navegador y salir devuelve a pendiente', async () => {
      const { relay } = await startRelay({ RELAY_POLICY_DEVICE_APPROVAL: 'true' });
      const orgId = await createOrg(relay);
      const phone = createTestDevice('mobile', NOW);
      await register(relay, phone);
      await expect(login(relay.app, phone)).rejects.toThrow();

      const owner = await join(relay, await operatorInvite(relay, orgId, 'owner'), 'Dueña');
      const enrolled = await call(relay.app, 'POST', '/v1/org/enroll', {
        body: enrollRequest(phone, await operatorInvite(relay, orgId, 'member')),
      });
      expect(enrolled.statusCode).toBe(201);
      const ana: Member = { phone, membership: OrgMembershipResponseSchema.parse(enrolled.body).membership as OrgMembership };
      const token = await login(relay.app, phone);
      expect(token.length).toBeGreaterThan(0);

      const browser = await newBrowser(relay);
      await expect(login(relay.app, browser)).rejects.toThrow();
      expect((await attach(relay, browser, attestationFor(ana, browser))).statusCode).toBe(200);
      expect((await login(relay.app, browser)).length).toBeGreaterThan(0);

      expect((await call(relay.app, 'POST', '/v1/org/leave', { token })).statusCode).toBe(200);
      await expect(login(relay.app, phone)).rejects.toThrow();
      await expect(login(relay.app, browser)).rejects.toThrow();
      expect(owner.membership.member.role).toBe('owner');
      await relay.app.close();
    });
  });

  describe('límites de dispositivos por persona', () => {
    it('plan Gratis: un navegador y un teléfono por persona', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay, 'free');
      const ana = await join(relay, await operatorInvite(relay, orgId, 'owner'));
      const first = await newBrowser(relay);
      const second = await newBrowser(relay);
      expect((await attach(relay, first, attestationFor(ana, first))).statusCode).toBe(200);
      const extra = await attach(relay, second, attestationFor(ana, second));
      expect(extra).toMatchObject({ statusCode: 403, body: { error: 'POLICY_DENIED' } });
      await relay.app.close();
    });

    it('el máximo por persona de la organización se aplica en cualquier plan', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay, 'enterprise', 1);
      const ana = await join(relay, await operatorInvite(relay, orgId, 'owner'));
      const browser = await newBrowser(relay);
      expect((await attach(relay, browser, attestationFor(ana, browser))).statusCode).toBe(403);
      await relay.app.close();
    });
  });

  describe('roles', () => {
    it('el administrador invita y gestiona miembros, pero no administradores ni dueños', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const owner = await join(relay, await operatorInvite(relay, orgId, 'owner'), 'Dueña');
      const ownerToken = await memberToken(relay, owner);

      const adminInvite = OrgInviteCreatedSchema.parse((await inviteAs(relay, ownerToken, 'admin')).body);
      const admin = await join(relay, adminInvite.code, 'Admin');
      const adminToken = await memberToken(relay, admin);

      expect((await inviteAs(relay, adminToken, 'admin')).statusCode).toBe(403);
      const memberInvite = OrgInviteCreatedSchema.parse((await inviteAs(relay, adminToken, 'member')).body);
      const luis = await join(relay, memberInvite.code, 'Luis');
      const luisToken = await memberToken(relay, luis);

      const members = OrgMemberListResponseSchema.parse((await call(relay.app, 'GET', '/v1/org/members', { token: adminToken })).body);
      expect(members.members.map((member) => member.label)).toEqual(['Dueña', 'Admin', 'Luis']);

      // Un miembro no ve a los demás ni invita.
      expect((await call(relay.app, 'GET', '/v1/org/members', { token: luisToken })).statusCode).toBe(403);
      expect((await inviteAs(relay, luisToken, 'viewer')).statusCode).toBe(403);

      const toViewer = await call(relay.app, 'PUT', `/v1/org/members/${luis.membership.member.memberId}/role`, {
        token: adminToken,
        body: { role: 'viewer' },
      });
      expect(toViewer.statusCode).toBe(200);
      const onOwner = await call(relay.app, 'PUT', `/v1/org/members/${owner.membership.member.memberId}/role`, {
        token: adminToken,
        body: { role: 'member' },
      });
      expect(onOwner).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });
      await relay.app.close();
    });

    it('la organización nunca se queda sin dueño', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const owner = await join(relay, await operatorInvite(relay, orgId, 'owner'));
      const ownerToken = await memberToken(relay, owner);
      const ownerId = owner.membership.member.memberId;

      const demote = await call(relay.app, 'PUT', `/v1/org/members/${ownerId}/role`, { token: ownerToken, body: { role: 'admin' } });
      expect(demote).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });
      expect((await call(relay.app, 'POST', '/v1/org/leave', { token: ownerToken })).statusCode).toBe(403);
      expect((await operator(relay, 'DELETE', `/v1/admin/orgs/${orgId}/members/${ownerId}`)).statusCode).toBe(403);

      // Con un segundo dueño, el primero sí puede salir.
      await join(relay, await operatorInvite(relay, orgId, 'owner'), 'Segunda dueña');
      expect((await call(relay.app, 'POST', '/v1/org/leave', { token: ownerToken })).statusCode).toBe(200);
      await relay.app.close();
    });

    it('nadie gestiona miembros de otra organización', async () => {
      const { relay } = await startRelay();
      const orgA = await createOrg(relay);
      const orgB = await createOrg(relay);
      const ownerA = await join(relay, await operatorInvite(relay, orgA, 'owner'));
      const memberB = await join(relay, await operatorInvite(relay, orgB, 'member'));
      const tokenA = await memberToken(relay, ownerA);

      const crossRole = await call(relay.app, 'PUT', `/v1/org/members/${memberB.membership.member.memberId}/role`, {
        token: tokenA,
        body: { role: 'viewer' },
      });
      expect(crossRole).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });
      const crossRemove = await call(relay.app, 'DELETE', `/v1/org/members/${memberB.membership.member.memberId}`, { token: tokenA });
      expect(crossRemove.statusCode).toBe(403);
      await relay.app.close();
    });
  });

  describe('plan por organización y permisos del buzón', () => {
    async function sealFor(relay: RelayServerHandle, token: string, from: TestDevice, to: TestDevice, payload: MailboxPayload) {
      const lookup = PrekeyLookupResponseSchema.parse(
        (await call(relay.app, 'GET', `/v1/devices/${to.deviceId}/prekey`, { token })).body,
      );
      return sealEnvelope({
        kind: payload.kind,
        payload,
        senderDeviceId: from.deviceId,
        sender: from.identity,
        recipientDeviceId: to.deviceId,
        recipientIdentity: to.identity.publicIdentity,
        recipientPrekey: lookup.prekey,
        nowMs: NOW,
      });
    }

    function workspaceInvite(from: TestDevice): MailboxPayload {
      return {
        kind: 'workspace_invite',
        inviteId: randomUuid(),
        label: 'Teléfono',
        identity: from.identity.publicIdentity,
        proofB64: 'A'.repeat(43),
        role: 'viewer',
        workspace: { id: randomUuid(), name: 'Cliente', color: '#1F6F5C', icon: 'briefcase', kind: 'client' },
      };
    }

    it('el lector no puede invitar a un espacio, pero sí revocar; el plan Gratis de la organización limita la sincronía', async () => {
      const { relay } = await startRelay();
      const teamsOrg = await createOrg(relay, 'teams');
      const freeOrg = await createOrg(relay, 'free');
      const viewer = await join(relay, await operatorInvite(relay, teamsOrg, 'viewer'), 'Lectora');
      const member = await join(relay, await operatorInvite(relay, teamsOrg, 'member'), 'Miembro');
      const freeMember = await join(relay, await operatorInvite(relay, freeOrg, 'member'), 'Gratis');
      const viewerToken = await memberToken(relay, viewer);
      const memberToken_ = await memberToken(relay, member);
      const freeToken = await memberToken(relay, freeMember);

      const blocked = await call(relay.app, 'POST', '/v1/mailbox', {
        token: viewerToken,
        body: { envelope: await sealFor(relay, viewerToken, viewer.phone, member.phone, workspaceInvite(viewer.phone)) },
      });
      expect(blocked).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });

      const revocation = await call(relay.app, 'POST', '/v1/mailbox', {
        token: viewerToken,
        body: {
          envelope: await sealFor(relay, viewerToken, viewer.phone, member.phone, {
            kind: 'trust_revocation',
            revokedDeviceId: viewer.phone.deviceId,
            revokedAt: NOW,
          }),
        },
      });
      expect(revocation.statusCode).toBe(202);

      const allowed = await call(relay.app, 'POST', '/v1/mailbox', {
        token: memberToken_,
        body: { envelope: await sealFor(relay, memberToken_, member.phone, viewer.phone, workspaceInvite(member.phone)) },
      });
      expect(allowed.statusCode).toBe(202);

      // El relay es `enterprise` por defecto, pero esta organización es Gratis.
      const freeShare = await call(relay.app, 'POST', '/v1/mailbox', {
        token: freeToken,
        body: { envelope: await sealFor(relay, freeToken, freeMember.phone, member.phone, workspaceInvite(freeMember.phone)) },
      });
      expect(freeShare).toMatchObject({ statusCode: 403, body: { error: 'PLAN_FEATURE_UNAVAILABLE' } });
      await relay.app.close();
    });
  });

  describe('quitar a un miembro', () => {
    it('da de baja sus dispositivos y queda en la auditoría', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const owner = await join(relay, await operatorInvite(relay, orgId, 'owner'), 'Dueña');
      const luis = await join(relay, await operatorInvite(relay, orgId, 'member'), 'Luis');
      const browser = await newBrowser(relay);
      expect((await attach(relay, browser, attestationFor(luis, browser))).statusCode).toBe(200);
      const luisToken = await memberToken(relay, luis);

      const removed = await call(relay.app, 'DELETE', `/v1/org/members/${luis.membership.member.memberId}`, {
        token: await memberToken(relay, owner),
      });
      expect(removed.statusCode).toBe(200);
      expect((await call(relay.app, 'GET', '/v1/org/me', { token: luisToken })).statusCode).toBe(401);
      await expect(login(relay.app, browser)).rejects.toThrow();

      const actions = await auditActions(relay, orgId);
      expect(actions.at(-1)).toBe('member_removed');
      const verify = AuditVerifyResponseSchema.parse((await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/audit/verify`)).body);
      expect(verify).toEqual({ ok: true, checked: actions.length, brokenAtSeq: null });
      await relay.app.close();
    });
  });

  describe('plan individual (Plus) y suscripciones', () => {
    function recoveryUpload(nowMs: number) {
      const backup: RecoveryBackup = {
        format: RECOVERY_BACKUP_FORMAT,
        wordlist: 'es',
        kdf: 'ARGON2ID',
        kdfParams: { memoryKiB: 8_192, iterations: 2, parallelism: 1 },
        saltB64: encodeBase64Url(randomBytes(32)),
        wrappedRootKey: { nonceB64: encodeBase64Url(randomBytes(24)), ciphertextB64: encodeBase64Url(randomBytes(48)) },
        sealedVault: { format: 'opaque', revision: 1 },
        updatedAt: nowMs,
      };
      return { recoveryId: encodeBase64Url(randomBytes(16)), authKeyB64: encodeBase64Url(randomBytes(32)), backup };
    }

    it('Plus admite una sola persona: una invitación pendiente o un miembro agotan el cupo', async () => {
      const { relay } = await startRelay();
      const plusOrg = await createOrg(relay, 'plus');
      const code = await operatorInvite(relay, plusOrg, 'owner');
      const second = await operator(relay, 'POST', `/v1/admin/orgs/${plusOrg}/invites`, { role: 'member' });
      expect(second).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });

      const owner = await join(relay, code, 'Ana');
      const fromOwner = await inviteAs(relay, await memberToken(relay, owner), 'member');
      expect(fromOwner).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });

      // Bajar a Plus una organización con dos personas no se permite.
      const teamsOrg = await createOrg(relay, 'teams');
      await join(relay, await operatorInvite(relay, teamsOrg, 'owner'), 'Dueña');
      await join(relay, await operatorInvite(relay, teamsOrg, 'member'), 'Luis');
      const downgrade = await operator(relay, 'PUT', `/v1/admin/orgs/${teamsOrg}`, { plan: 'plus' });
      expect(downgrade).toMatchObject({ statusCode: 403, body: { error: 'ORG_PERMISSION_DENIED' } });
      await relay.app.close();
    });

    it('al caducar el plan rige el del relay; renovarlo lo devuelve. El respaldo usa el plan del teléfono', async () => {
      const { relay, clock } = await startRelay({ RELAY_DEFAULT_PLAN: 'free' });
      const orgId = await createOrg(relay, 'plus', null, NOW + 60_000);
      const ana = await join(relay, await operatorInvite(relay, orgId, 'owner'), 'Ana');
      const token = await memberToken(relay, ana);

      // Sin token cuenta el plan del relay (Gratis); con el token del teléfono, su Plus.
      const anonymous = await call(relay.app, 'PUT', '/v1/recovery', { body: recoveryUpload(NOW) });
      expect(anonymous).toMatchObject({ statusCode: 403, body: { error: 'PLAN_FEATURE_UNAVAILABLE' } });
      expect((await call(relay.app, 'PUT', '/v1/recovery', { token, body: recoveryUpload(NOW) })).statusCode).toBe(200);
      // Un token inventado no se ignora: se rechaza.
      expect((await call(relay.app, 'PUT', '/v1/recovery', { token: 'inventado', body: recoveryUpload(NOW) })).statusCode).toBe(401);

      clock.now = NOW + 120_000;
      const expired = await call(relay.app, 'PUT', '/v1/recovery', { token, body: recoveryUpload(clock.now) });
      expect(expired).toMatchObject({ statusCode: 403, body: { error: 'PLAN_FEATURE_UNAVAILABLE' } });

      const renewed = await operator(relay, 'PUT', `/v1/admin/orgs/${orgId}`, { planExpiresAt: NOW + 30 * 86_400_000 });
      expect(OrganizationSchema.parse((renewed.body as { organization: unknown }).organization).planExpiresAt).toBe(NOW + 30 * 86_400_000);
      expect((await call(relay.app, 'PUT', '/v1/recovery', { token, body: recoveryUpload(clock.now) })).statusCode).toBe(200);
      await relay.app.close();
    });
  });

  describe('supresión de un dispositivo (DELETE /v1/devices/me)', () => {
    async function listedDeviceIds(relay: RelayServerHandle): Promise<string[]> {
      const response = await operator(relay, 'GET', '/v1/admin/devices?includeRevoked=true');
      return AdminDeviceListResponseSchema.parse(response.body).devices.map((device) => device.deviceId);
    }

    it('el último teléfono de la persona sale de su organización aunque sea la única dueña, y el relay lo olvida', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay, 'plus');
      const ana = await join(relay, await operatorInvite(relay, orgId, 'owner'), 'Ana');
      const browser = await newBrowser(relay);
      expect((await attach(relay, browser, attestationFor(ana, browser))).statusCode).toBe(200);
      const phoneToken = await memberToken(relay, ana);

      expect((await call(relay.app, 'DELETE', '/v1/devices/me', { token: phoneToken })).statusCode).toBe(200);
      expect((await call(relay.app, 'GET', '/v1/org/me', { token: phoneToken })).statusCode).toBe(401);
      expect(await listedDeviceIds(relay)).not.toContain(ana.phone.deviceId);

      const browserToken = await login(relay.app, browser);
      expect(OrgMembershipResponseSchema.parse((await call(relay.app, 'GET', '/v1/org/me', { token: browserToken })).body).membership).toBeNull();
      const members = await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/members`);
      expect(OrgMemberListResponseSchema.parse(members.body).members).toHaveLength(0);

      const actions = await auditActions(relay, orgId);
      expect(actions.at(-1)).toBe('member_left');
      const verify = AuditVerifyResponseSchema.parse((await operator(relay, 'GET', `/v1/admin/orgs/${orgId}/audit/verify`)).body);
      expect(verify).toEqual({ ok: true, checked: actions.length, brokenAtSeq: null });
      // El cupo de Plus queda libre para la misma persona con un teléfono nuevo.
      expect((await operator(relay, 'POST', `/v1/admin/orgs/${orgId}/invites`, { role: 'owner' })).statusCode).toBe(201);
      await relay.app.close();
    });

    it('si la persona tiene otro teléfono, solo se separa el que se borra', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const ana = await join(relay, await operatorInvite(relay, orgId, 'owner'), 'Ana');
      const secondPhone = createTestDevice('mobile', NOW);
      await register(relay, secondPhone);
      expect((await attach(relay, secondPhone, attestationFor(ana, secondPhone))).statusCode).toBe(200);

      const secondToken = await login(relay.app, secondPhone);
      expect((await call(relay.app, 'DELETE', '/v1/devices/me', { token: secondToken })).statusCode).toBe(200);

      const membership = OrgMembershipResponseSchema.parse(
        (await call(relay.app, 'GET', '/v1/org/me', { token: await memberToken(relay, ana) })).body,
      ).membership;
      expect(membership?.member.devices.map((device) => device.deviceId)).toEqual([ana.phone.deviceId]);
      expect((await auditActions(relay, orgId)).at(-1)).toBe('device_revoked');
      await relay.app.close();
    });
  });

  describe('auditoría del operador', () => {
    it('la aprobación del operador sobre un dispositivo de la organización queda registrada', async () => {
      const { relay } = await startRelay();
      const orgId = await createOrg(relay);
      const ana = await join(relay, await operatorInvite(relay, orgId, 'member'));
      expect((await operator(relay, 'POST', `/v1/admin/devices/${ana.phone.deviceId}/revoke`)).statusCode).toBe(200);
      expect((await auditActions(relay, orgId)).at(-1)).toBe('device_revoked');
      await relay.app.close();
    });
  });
  });
}

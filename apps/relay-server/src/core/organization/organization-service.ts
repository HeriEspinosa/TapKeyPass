/**
 * Casos de uso de organizaciones (núcleo del relay, sin Fastify ni Prisma). Fase 7b.
 * Autor: Ing. Heri Espinosa
 *
 * Quién actúa (`OrgActor`):
 * - `operator`: el operador del relay, con el token de administración. Gestiona cualquier
 *   organización y es el único que crea organizaciones o cambia su plan (es comercial).
 * - `device`: un dispositivo autenticado. Actúa con el rol de su miembro en SU organización;
 *   nunca puede tocar otra (sin IDOR: todo se filtra por la organización del actor).
 * - `console` (Fase 7c): una persona que entró a la consola por SSO. Su acceso lo calcula
 *   `ConsoleService` en cada petición. `admin` actúa con los límites de un administrador
 *   (invita y gestiona miembros y lectores; nunca dueños ni administradores); `auditor` solo
 *   lee. En la auditoría queda su referencia seudónima, no su correo.
 *
 * Reglas:
 * - Unirse: el teléfono firma la petición con su identidad y gasta un código de un solo uso.
 *   El código cuenta como aprobación del dispositivo (con `RELAY_POLICY_DEVICE_APPROVAL`).
 * - Sumar un dispositivo: hace falta una atestación firmada por un teléfono del miembro Y la
 *   firma del propio dispositivo. Se aplica el límite de dispositivos por persona del plan y de
 *   la organización.
 * - Roles: `ORG_ASSIGNABLE_ROLES` decide qué roles invita o gestiona cada rol. Nadie puede dejar
 *   a la organización sin dueño (ni el operador): primero hay que nombrar a otro.
 * - Quitar a un miembro da de baja todos sus dispositivos en el relay. Salir voluntariamente
 *   solo los separa; con aprobación obligatoria vuelven a quedar pendientes.
 * - Cada cambio queda en la cadena de auditoría de la organización (solo metadatos).
 * - Plan efectivo: el contratado mientras `planExpiresAt` no haya pasado; después, el plan por
 *   defecto del relay. Plus admite UNA persona (`PLAN_MEMBER_LIMITS`): es el plan individual.
 * - Borrar un dispositivo (`forgetDevice`, derecho de supresión): si era el último teléfono de
 *   su persona, la persona sale de la organización aunque fuera la única dueña (el operador
 *   puede nombrar otra); si no, solo se separa ese dispositivo.
 * - Las respuestas de error no distinguen «no existe» de «no es tuyo» (sin enumeración).
 */

import {
  encodeBase64Url,
  hashSha256,
  orgAttachSigningPayload,
  orgEnrollSigningPayload,
  utf8ToBytes,
  verifyHybridSignature,
  verifyOrgAttestation,
} from '@tapkeypass/shared-crypto';
import {
  ORG_ASSIGNABLE_ROLES,
  ORGANIZATION_LIMITS,
  PLAN_DEVICE_LIMITS,
  PLAN_MEMBER_LIMITS,
  TapKeyPassError,
  isOrgManager,
  isOrgPlanActive,
  type AuditAction,
  type AuditActor,
  type AuditEvent,
  type AuditVerifyResponse,
  type ConsoleRole,
  type DevicePlatform,
  type OrgAttachRequest,
  type OrgEnrollRequest,
  type OrgInvite,
  type OrgInviteCreateRequest,
  type OrgInviteCreated,
  type OrgMember,
  type OrgMembership,
  type OrgRole,
  type Organization,
  type OrganizationCreateRequest,
  type OrganizationUpdateRequest,
  type PlanId,
} from '@tapkeypass/shared-types';
import { revokeDeviceData } from '../mailbox/mailbox-service.js';
import type { DeviceRecord, MailboxRepositories, MailboxRuntimePort } from '../mailbox/ports.js';
import type { DeviceMembershipPort, PlanResolverPort } from '../policy/plan-resolver.js';
import { buildAuditEvent, verifyAuditChain } from './audit-chain.js';
import type { InviteRecord, MemberRecord, OrganizationRecord, OrganizationRepositories } from './ports.js';

export type OrgActor =
  | { readonly type: 'operator'; readonly orgId: string }
  | { readonly type: 'device'; readonly deviceId: string }
  | { readonly type: 'console'; readonly orgId: string; readonly role: ConsoleRole; readonly ref: string };

/** Lectura (ver miembros, invitaciones y auditoría) o escritura (cualquier cambio). */
type Access = 'read' | 'write';

export interface OrganizationServiceOptions {
  /** Plan de los dispositivos que no pertenecen a ninguna organización. */
  readonly defaultPlan: PlanId;
  /** `RELAY_POLICY_DEVICE_APPROVAL`: quien sale de una organización vuelve a quedar pendiente. */
  readonly deviceApproval: boolean;
}

export interface OrganizationServiceDeps {
  readonly organizations: OrganizationRepositories;
  readonly mailbox: MailboxRepositories;
  readonly runtime: MailboxRuntimePort;
  readonly options: OrganizationServiceOptions;
}

/** Contexto resuelto de quien actúa sobre una organización. */
interface ActingContext {
  readonly org: OrganizationRecord;
  readonly actor: AuditActor;
  /** Rol con el que actúa (`admin` para la consola), o `null` si es el operador del relay. */
  readonly role: OrgRole | null;
  readonly memberId: string | null;
  /** Auditor de la consola: puede leer, nunca cambiar nada. */
  readonly readOnly: boolean;
}

/** Miembro activo al que pertenece un dispositivo activo. */
interface DeviceMembership {
  readonly device: DeviceRecord;
  readonly member: MemberRecord;
  readonly org: OrganizationRecord;
}

const ORGANIZATION_LIST_LIMIT = 500;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function codeHashOf(code: string): string {
  return toHex(hashSha256(utf8ToBytes(code)));
}

function denied(message: string, reason?: string): TapKeyPassError {
  return new TapKeyPassError('ORG_PERMISSION_DENIED', message, reason ? { reason } : undefined);
}

function toInviteView(invite: InviteRecord): OrgInvite {
  return { inviteId: invite.inviteId, role: invite.role, createdAt: invite.createdAt, expiresAt: invite.expiresAt };
}

export class OrganizationService implements PlanResolverPort, DeviceMembershipPort {
  private readonly deps: OrganizationServiceDeps;

  public constructor(deps: OrganizationServiceDeps) {
    this.deps = deps;
  }

  private get repos(): OrganizationRepositories {
    return this.deps.organizations;
  }

  private now(): number {
    return this.deps.runtime.now();
  }

  // ───────────────────────────── Plan y rol (Strategy) ─────────────────────────────

  public async planFor(deviceId: string | null): Promise<PlanId> {
    if (deviceId === null) {
      return this.deps.options.defaultPlan;
    }
    const membership = await this.membershipOfDevice(deviceId);
    return membership ? this.effectivePlan(membership.org) : this.deps.options.defaultPlan;
  }

  public async roleFor(deviceId: string): Promise<OrgRole | null> {
    return (await this.membershipOfDevice(deviceId))?.member.role ?? null;
  }

  // ───────────────────────────── Operador del relay ─────────────────────────────

  public async createOrganization(request: OrganizationCreateRequest): Promise<Organization> {
    const organization: OrganizationRecord = {
      orgId: this.deps.runtime.randomUuid(),
      name: request.name,
      plan: request.plan,
      maxDevicesPerMember: request.maxDevicesPerMember,
      createdAt: this.now(),
      planExpiresAt: request.planExpiresAt,
    };
    await this.repos.organizations.create(organization);
    await this.record(organization.orgId, { type: 'operator' }, 'org_created', { detail: organization.plan });
    return organization;
  }

  public listOrganizations(): Promise<Organization[]> {
    return this.repos.organizations.list(ORGANIZATION_LIST_LIMIT);
  }

  public async updateOrganization(orgId: string, patch: OrganizationUpdateRequest): Promise<Organization> {
    const memberLimit = patch.plan === undefined ? null : PLAN_MEMBER_LIMITS[patch.plan];
    if (memberLimit !== null && (await this.repos.members.listActive(orgId)).length > memberLimit) {
      throw denied('La organización tiene más personas de las que admite ese plan.', 'member_limit');
    }
    const updated = await this.repos.organizations.update(orgId, patch);
    if (!updated) {
      throw new TapKeyPassError('VALIDATION_ERROR', 'La organización no existe.');
    }
    await this.record(orgId, { type: 'operator' }, 'org_updated', { detail: patch.plan ?? null });
    return updated;
  }

  /** Organización por identificador (para el enlace SSO de la consola), o `null`. */
  public findOrganization(orgId: string): Promise<Organization | null> {
    return this.repos.organizations.findById(orgId);
  }

  /** Deja constancia en la cadena de una acción de otro caso de uso (SSO y consola, Fase 7c). */
  public async recordEvent(
    orgId: string,
    actor: AuditActor,
    action: Extract<AuditAction, 'sso_configured' | 'sso_removed' | 'console_signed_in'>,
    detail: string | null = null,
  ): Promise<void> {
    await this.record(orgId, actor, action, { detail });
  }

  // ───────────────────────────── Dueños y administradores ─────────────────────────────

  /** Solo el dueño (o el operador) cambia el nombre visible de la organización. */
  public async renameOrganization(actor: OrgActor, name: string): Promise<Organization> {
    const context = await this.resolveActor(actor);
    if (context.readOnly || (context.role !== null && context.role !== 'owner')) {
      throw denied('Solo un dueño puede renombrar la organización.');
    }
    const updated = await this.repos.organizations.update(context.org.orgId, { name });
    if (!updated) {
      throw new TapKeyPassError('VALIDATION_ERROR', 'La organización no existe.');
    }
    await this.record(context.org.orgId, context.actor, 'org_updated');
    return updated;
  }

  public async createInvite(actor: OrgActor, request: OrgInviteCreateRequest): Promise<OrgInviteCreated> {
    const context = await this.resolveManager(actor, 'write');
    if (!this.canAssign(context, request.role)) {
      throw denied('Tu rol no puede invitar con ese rol.', 'role');
    }
    const nowMs = this.now();
    const memberLimit = PLAN_MEMBER_LIMITS[this.effectivePlan(context.org)];
    if (memberLimit !== null) {
      const members = await this.repos.members.listActive(context.org.orgId);
      const pending = await this.repos.invites.listActive(context.org.orgId, nowMs);
      if (members.length + pending.length >= memberLimit) {
        throw denied('El plan de la organización no admite más personas.', 'member_limit');
      }
    }
    const code = encodeBase64Url(this.deps.runtime.randomBytes(ORGANIZATION_LIMITS.INVITE_CODE_BYTES));
    const invite: InviteRecord = {
      inviteId: this.deps.runtime.randomUuid(),
      orgId: context.org.orgId,
      codeHash: codeHashOf(code),
      role: request.role,
      createdAt: nowMs,
      expiresAt: nowMs + request.ttlHours * 3_600_000,
      usedAt: null,
      revokedAt: null,
    };
    await this.repos.invites.create(invite);
    await this.record(context.org.orgId, context.actor, 'invite_created', { detail: request.role });
    return { invite: toInviteView(invite), code };
  }

  public async listInvites(actor: OrgActor): Promise<OrgInvite[]> {
    const context = await this.resolveManager(actor, 'read');
    const invites = await this.repos.invites.listActive(context.org.orgId, this.now());
    return invites.map(toInviteView);
  }

  public async revokeInvite(actor: OrgActor, inviteId: string): Promise<void> {
    const context = await this.resolveManager(actor, 'write');
    const invite = await this.repos.invites.findById(inviteId);
    if (!invite || invite.orgId !== context.org.orgId || !this.canAssign(context, invite.role)) {
      throw denied('No puedes revocar esa invitación.');
    }
    if (invite.usedAt !== null || invite.revokedAt !== null) {
      return;
    }
    await this.repos.invites.revoke(inviteId, this.now());
    await this.record(context.org.orgId, context.actor, 'invite_revoked', { detail: invite.role });
  }

  public async listMembers(actor: OrgActor): Promise<OrgMember[]> {
    const context = await this.resolveManager(actor, 'read');
    const members = await this.repos.members.listActive(context.org.orgId);
    return Promise.all(members.map((member) => this.memberView(member)));
  }

  public async setMemberRole(actor: OrgActor, memberId: string, role: OrgRole): Promise<OrgMember> {
    const context = await this.resolveManager(actor, 'write');
    const target = await this.requireMemberOf(context, memberId);
    if (!this.canAssign(context, target.role) || !this.canAssign(context, role)) {
      throw denied('Tu rol no puede asignar ese rol a esa persona.', 'role');
    }
    if (target.role === role) {
      return this.memberView(target);
    }
    await this.assertNotLastOwner(target, 'No se puede quitar el rol al único dueño.');
    await this.repos.members.setRole(memberId, role);
    await this.record(context.org.orgId, context.actor, 'role_changed', { targetMemberId: memberId, detail: role });
    return this.memberView({ ...target, role });
  }

  /** Quita a un miembro y da de baja todos sus dispositivos en el relay. */
  public async removeMember(actor: OrgActor, memberId: string): Promise<void> {
    const context = await this.resolveManager(actor, 'write');
    const target = await this.requireMemberOf(context, memberId);
    if (context.memberId === memberId) {
      throw denied('Para salir de la organización usa «Salir».', 'self');
    }
    if (!this.canAssign(context, target.role)) {
      throw denied('Tu rol no puede quitar a esa persona.', 'role');
    }
    await this.assertNotLastOwner(target, 'No se puede quitar al único dueño.');
    const nowMs = this.now();
    for (const deviceId of await this.repos.orgDevices.devicesOf(memberId)) {
      await revokeDeviceData(this.deps.mailbox, deviceId, nowMs);
    }
    await this.repos.orgDevices.detachAll(memberId);
    await this.repos.members.markRemoved(memberId, nowMs);
    await this.record(context.org.orgId, context.actor, 'member_removed', { targetMemberId: memberId });
  }

  public async auditLog(actor: OrgActor, afterSeq: number, limit: number): Promise<{ events: AuditEvent[]; nextAfterSeq: number | null }> {
    const context = await this.resolveManager(actor, 'read');
    const events = await this.repos.audit.list(context.org.orgId, afterSeq, limit);
    const last = events.at(-1);
    return { events, nextAfterSeq: events.length === limit && last ? last.seq : null };
  }

  public async verifyAudit(actor: OrgActor): Promise<AuditVerifyResponse> {
    const context = await this.resolveManager(actor, 'read');
    const events: AuditEvent[] = [];
    let afterSeq = 0;
    for (;;) {
      const page = await this.repos.audit.list(context.org.orgId, afterSeq, ORGANIZATION_LIMITS.AUDIT_PAGE_SIZE);
      events.push(...page);
      const last = page.at(-1);
      if (page.length < ORGANIZATION_LIMITS.AUDIT_PAGE_SIZE || !last) {
        break;
      }
      afterSeq = last.seq;
    }
    return verifyAuditChain(context.org.orgId, events);
  }

  // ───────────────────────────── Dispositivos de la persona ─────────────────────────────

  /** Un teléfono se une con un código de invitación (que además lo aprueba). */
  public async enroll(request: OrgEnrollRequest): Promise<OrgMembership> {
    const nowMs = this.now();
    this.assertFresh(request.requestedAt, nowMs);
    const device = await this.requireUsableDevice(request.deviceId);
    const { signature, ...unsigned } = request;
    if (!verifyHybridSignature(device.identity, 'org-enroll', orgEnrollSigningPayload(unsigned), signature)) {
      throw new TapKeyPassError('MAILBOX_AUTH_FAILED', 'La firma de la solicitud no es válida.');
    }
    if (device.platform !== 'mobile') {
      throw denied('Solo un teléfono puede unirse; los navegadores se suman desde él.', 'mobile_only');
    }
    if ((await this.repos.orgDevices.memberOf(device.deviceId)) !== null) {
      throw new TapKeyPassError('ORG_ALREADY_MEMBER', 'Este dispositivo ya pertenece a una organización.');
    }
    const invite = await this.repos.invites.consume(codeHashOf(request.code), nowMs);
    const org = invite ? await this.repos.organizations.findById(invite.orgId) : null;
    if (!invite || !org) {
      throw new TapKeyPassError('ORG_INVITE_INVALID', 'El código no es válido, ya se usó o caducó.');
    }
    // Defensa en profundidad: la invitación ya respetó el límite al crearse, pero el plan pudo
    // cambiar después o dos invitaciones pudieron competir.
    const memberLimit = PLAN_MEMBER_LIMITS[this.effectivePlan(org)];
    if (memberLimit !== null && (await this.repos.members.listActive(org.orgId)).length >= memberLimit) {
      throw denied('El plan de la organización no admite más personas.', 'member_limit');
    }
    const member: MemberRecord = {
      memberId: this.deps.runtime.randomUuid(),
      orgId: org.orgId,
      role: invite.role,
      label: request.label,
      primaryDeviceId: device.deviceId,
      joinedAt: nowMs,
      removedAt: null,
    };
    await this.repos.members.create(member);
    await this.repos.orgDevices.attach(device.deviceId, member.memberId, nowMs);
    if (device.approval !== 'approved') {
      await this.deps.mailbox.devices.setApproval(device.deviceId, 'approved');
    }
    await this.record(org.orgId, { type: 'member', memberId: member.memberId }, 'member_enrolled', {
      targetMemberId: member.memberId,
      targetDeviceId: device.deviceId,
      detail: member.role,
    });
    return { organization: org, member: await this.memberView(member) };
  }

  /** Suma a un miembro otro dispositivo suyo (atestación de su teléfono + firma del dispositivo). */
  public async attach(request: OrgAttachRequest): Promise<OrgMembership> {
    const nowMs = this.now();
    this.assertFresh(request.requestedAt, nowMs);
    const { attestation } = request;
    const device = await this.requireUsableDevice(request.deviceId);
    const { signature, ...unsigned } = request;
    if (!verifyHybridSignature(device.identity, 'org-attach', orgAttachSigningPayload(unsigned), signature)) {
      throw new TapKeyPassError('MAILBOX_AUTH_FAILED', 'La firma de la solicitud no es válida.');
    }
    const invalid = (): TapKeyPassError =>
      new TapKeyPassError('ORG_INVITE_INVALID', 'La atestación no es válida o caducó.');
    if (
      attestation.deviceId !== request.deviceId ||
      attestation.issuedAt > nowMs + ORGANIZATION_LIMITS.CLOCK_SKEW_MS ||
      nowMs - attestation.issuedAt > ORGANIZATION_LIMITS.ATTESTATION_MAX_AGE_MS
    ) {
      throw invalid();
    }
    const signer = await this.membershipOfDevice(attestation.signerDeviceId);
    if (
      !signer ||
      signer.device.platform !== 'mobile' ||
      signer.member.memberId !== attestation.memberId ||
      signer.org.orgId !== attestation.orgId ||
      !verifyOrgAttestation(attestation, signer.device.identity)
    ) {
      throw invalid();
    }
    const currentMemberId = await this.repos.orgDevices.memberOf(device.deviceId);
    if (currentMemberId !== null && currentMemberId !== signer.member.memberId) {
      throw new TapKeyPassError('ORG_ALREADY_MEMBER', 'Este dispositivo ya pertenece a otra persona u organización.');
    }
    if (currentMemberId === null) {
      await this.assertDeviceLimit(signer.org, signer.member, device.platform);
      await this.repos.orgDevices.attach(device.deviceId, signer.member.memberId, nowMs);
      if (device.approval !== 'approved') {
        await this.deps.mailbox.devices.setApproval(device.deviceId, 'approved');
      }
      await this.record(signer.org.orgId, { type: 'member', memberId: signer.member.memberId }, 'device_attached', {
        targetMemberId: signer.member.memberId,
        targetDeviceId: device.deviceId,
        detail: device.platform,
      });
    }
    return { organization: signer.org, member: await this.memberView(signer.member) };
  }

  /** Organización y ficha propia del dispositivo, o `null` si no pertenece a ninguna. */
  public async membership(deviceId: string): Promise<OrgMembership | null> {
    const membership = await this.membershipOfDevice(deviceId);
    return membership ? { organization: membership.org, member: await this.memberView(membership.member) } : null;
  }

  /**
   * La persona sale de la organización (desde uno de sus teléfonos). Sus dispositivos se separan;
   * con aprobación obligatoria vuelven a quedar pendientes, porque la organización era su aval.
   */
  public async leave(deviceId: string): Promise<void> {
    const membership = await this.membershipOfDevice(deviceId);
    if (!membership) {
      throw denied('Este dispositivo no pertenece a ninguna organización.');
    }
    if (membership.device.platform !== 'mobile') {
      throw denied('Solo se sale de la organización desde el teléfono.', 'mobile_only');
    }
    await this.assertNotLastOwner(membership.member, 'Nombra a otro dueño antes de salir.');
    const { member } = membership;
    const deviceIds = await this.repos.orgDevices.devicesOf(member.memberId);
    await this.repos.orgDevices.detachAll(member.memberId);
    if (this.deps.options.deviceApproval) {
      for (const memberDeviceId of deviceIds) {
        await this.deps.mailbox.devices.setApproval(memberDeviceId, 'pending');
        await this.deps.mailbox.tokens.revokeAllForDevice(memberDeviceId);
      }
    }
    await this.repos.members.markRemoved(member.memberId, this.now());
    await this.record(membership.org.orgId, { type: 'member', memberId: member.memberId }, 'member_left', {
      targetMemberId: member.memberId,
    });
  }

  /**
   * Separa de su organización un dispositivo que se va a borrar del relay (`DeviceMembershipPort`).
   * Si era el último teléfono activo de su persona, la persona sale de la organización: sin
   * teléfono no queda nadie que firme atestaciones, y el derecho de supresión no puede depender
   * de que exista otro dueño. Sus demás dispositivos se separan como en «Salir».
   */
  public async forgetDevice(deviceId: string): Promise<void> {
    const membership = await this.membershipOfDevice(deviceId);
    if (!membership) {
      return;
    }
    const { member, org } = membership;
    const memberDeviceIds = await this.repos.orgDevices.devicesOf(member.memberId);
    const otherPhones = (await this.deps.mailbox.devices.findMany(memberDeviceIds)).filter(
      (device) => device.deviceId !== deviceId && device.platform === 'mobile' && device.revokedAt === null,
    );
    const actor: AuditActor = { type: 'member', memberId: member.memberId };
    if (otherPhones.length > 0) {
      await this.repos.orgDevices.detach(deviceId);
      await this.record(org.orgId, actor, 'device_revoked', { targetMemberId: member.memberId, targetDeviceId: deviceId });
      return;
    }
    await this.repos.orgDevices.detachAll(member.memberId);
    if (this.deps.options.deviceApproval) {
      for (const memberDeviceId of memberDeviceIds.filter((id) => id !== deviceId)) {
        await this.deps.mailbox.devices.setApproval(memberDeviceId, 'pending');
        await this.deps.mailbox.tokens.revokeAllForDevice(memberDeviceId);
      }
    }
    await this.repos.members.markRemoved(member.memberId, this.now());
    await this.record(org.orgId, actor, 'member_left', { targetMemberId: member.memberId });
  }

  /** Deja constancia de una aprobación o baja hecha por el operador sobre un dispositivo de una organización. */
  public async recordOperatorDeviceAction(deviceId: string, action: Extract<AuditAction, 'device_approved' | 'device_revoked'>): Promise<void> {
    const memberId = await this.repos.orgDevices.memberOf(deviceId);
    const member = memberId ? await this.repos.members.findById(memberId) : null;
    if (member) {
      await this.record(member.orgId, { type: 'operator' }, action, { targetMemberId: member.memberId, targetDeviceId: deviceId });
    }
  }

  // ───────────────────────────── Internos ─────────────────────────────

  private canAssign(context: ActingContext, role: OrgRole): boolean {
    return context.role === null || ORG_ASSIGNABLE_ROLES[context.role].includes(role);
  }

  private async resolveActor(actor: OrgActor): Promise<ActingContext> {
    if (actor.type === 'operator') {
      const org = await this.repos.organizations.findById(actor.orgId);
      if (!org) {
        throw new TapKeyPassError('VALIDATION_ERROR', 'La organización no existe.');
      }
      return { org, actor: { type: 'operator' }, role: null, memberId: null, readOnly: false };
    }
    if (actor.type === 'console') {
      const org = await this.repos.organizations.findById(actor.orgId);
      if (!org) {
        throw denied('No tienes acceso a esa organización.');
      }
      return { org, actor: { type: 'sso', ref: actor.ref }, role: 'admin', memberId: null, readOnly: actor.role === 'auditor' };
    }
    const membership = await this.membershipOfDevice(actor.deviceId);
    if (!membership) {
      throw denied('Este dispositivo no pertenece a ninguna organización.');
    }
    return {
      org: membership.org,
      actor: { type: 'member', memberId: membership.member.memberId },
      role: membership.member.role,
      memberId: membership.member.memberId,
      readOnly: false,
    };
  }

  private async resolveManager(actor: OrgActor, access: Access): Promise<ActingContext> {
    const context = await this.resolveActor(actor);
    if (context.role !== null && !isOrgManager(context.role)) {
      throw denied('Solo dueños y administradores pueden hacerlo.', 'role');
    }
    if (access === 'write' && context.readOnly) {
      throw denied('Tu acceso a la consola es de solo lectura.', 'read_only');
    }
    return context;
  }

  /** Miembro activo de la organización del actor (el mismo error si no existe o es de otra). */
  private async requireMemberOf(context: ActingContext, memberId: string): Promise<MemberRecord> {
    const member = await this.repos.members.findById(memberId);
    if (!member || member.orgId !== context.org.orgId || member.removedAt !== null) {
      throw denied('Esa persona no es miembro de tu organización.');
    }
    return member;
  }

  /** Plan que se aplica hoy: el contratado mientras siga vigente; si caducó, el del relay. */
  private effectivePlan(org: OrganizationRecord): PlanId {
    return isOrgPlanActive(org, this.now()) ? org.plan : this.deps.options.defaultPlan;
  }

  private async assertNotLastOwner(member: MemberRecord, message: string): Promise<void> {
    if (member.role === 'owner' && (await this.repos.members.countActiveOwners(member.orgId)) <= 1) {
      throw denied(message, 'last_owner');
    }
  }

  private async assertDeviceLimit(org: OrganizationRecord, member: MemberRecord, platform: DevicePlatform): Promise<void> {
    const deviceIds = await this.repos.orgDevices.devicesOf(member.memberId);
    const active = (await this.deps.mailbox.devices.findMany(deviceIds)).filter((device) => device.revokedAt === null);
    const exceeded = (): TapKeyPassError =>
      new TapKeyPassError('POLICY_DENIED', 'Se alcanzó el máximo de dispositivos por persona.', {
        reason: 'member_device_limit',
      });
    if (org.maxDevicesPerMember !== null && active.length >= org.maxDevicesPerMember) {
      throw exceeded();
    }
    const planLimits = PLAN_DEVICE_LIMITS[this.effectivePlan(org)];
    if (planLimits && active.filter((device) => device.platform === platform).length >= planLimits[platform]) {
      throw exceeded();
    }
  }

  private assertFresh(requestedAt: number, nowMs: number): void {
    if (Math.abs(nowMs - requestedAt) > ORGANIZATION_LIMITS.CLOCK_SKEW_MS) {
      throw new TapKeyPassError('VALIDATION_ERROR', 'La solicitud está fuera de plazo.');
    }
  }

  /** Dispositivo registrado y no dado de baja (puede estar pendiente de aprobación). */
  private async requireUsableDevice(deviceId: string): Promise<DeviceRecord> {
    const device = await this.deps.mailbox.devices.findById(deviceId);
    if (!device || device.revokedAt !== null) {
      throw new TapKeyPassError('DEVICE_NOT_TRUSTED', 'Registra el dispositivo en el relay antes de unirlo.');
    }
    return device;
  }

  private async membershipOfDevice(deviceId: string): Promise<DeviceMembership | null> {
    const memberId = await this.repos.orgDevices.memberOf(deviceId);
    if (!memberId) {
      return null;
    }
    const [device, member] = await Promise.all([
      this.deps.mailbox.devices.findById(deviceId),
      this.repos.members.findById(memberId),
    ]);
    if (!device || device.revokedAt !== null || !member || member.removedAt !== null) {
      return null;
    }
    const org = await this.repos.organizations.findById(member.orgId);
    return org ? { device, member, org } : null;
  }

  private async memberView(member: MemberRecord): Promise<OrgMember> {
    const devices = await this.deps.mailbox.devices.findMany(await this.repos.orgDevices.devicesOf(member.memberId));
    return {
      memberId: member.memberId,
      role: member.role,
      label: member.label,
      primaryDeviceId: member.primaryDeviceId,
      joinedAt: member.joinedAt,
      removedAt: member.removedAt,
      devices: devices
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((device) => ({
          deviceId: device.deviceId,
          platform: device.platform,
          approval: device.approval,
          lastSeenAt: device.lastSeenAt,
          revokedAt: device.revokedAt,
        })),
    };
  }

  private async record(
    orgId: string,
    actor: AuditActor,
    action: AuditAction,
    targets: { readonly targetMemberId?: string; readonly targetDeviceId?: string; readonly detail?: string | null } = {},
  ): Promise<void> {
    const eventId = this.deps.runtime.randomUuid();
    const at = this.now();
    await this.repos.audit.append(orgId, (previous) =>
      buildAuditEvent(orgId, previous, { eventId, at, actor, action, ...targets }),
    );
  }
}

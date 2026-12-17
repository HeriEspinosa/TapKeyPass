/**
 * Cliente de organizaciones para el teléfono y la extensión (Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Reúne la API HTTP de organizaciones con la identidad del dispositivo:
 * - `enroll`: el teléfono se une con un código (firma la petición; no necesita token, así funciona
 *   aunque el relay lo tenga pendiente de aprobación).
 * - `issueAttestation`: el teléfono firma «este dispositivo es mío» para un navegador o un teléfono
 *   vinculado. La atestación viaja cifrada (canal en vivo o sobre sellado), nunca en claro.
 * - `attach`: el otro dispositivo presenta la atestación y la firma él mismo (su consentimiento).
 * - El resto (ver, invitar, cambiar roles, quitar, salir) usa el token del buzón del dispositivo.
 *
 * Antes de unirse o sumarse, el dispositivo se registra en el relay si todavía no lo estaba.
 */

import type {
  AuditEvent,
  OrgAttestation,
  OrgInvite,
  OrgInviteCreated,
  OrgMember,
  OrgMembership,
  OrgRole,
  Organization,
} from '@tapkeypass/shared-types';
import type { HandshakeSigner } from './handshake-auth.js';
import type { OrganizationApi } from './mailbox-http-api.js';
import { signOrgAttach, signOrgAttestation, signOrgEnroll } from './organization-auth.js';

/** Lo que este cliente necesita del cliente del buzón: registro y token de acceso. */
export interface OrganizationMailboxAccess {
  ensureRegistered: (origin: string) => Promise<void>;
  accessToken: (origin: string) => Promise<string>;
}

export interface OrganizationClientDeps {
  readonly api: OrganizationApi;
  readonly mailbox: OrganizationMailboxAccess;
  readonly signer: () => Promise<HandshakeSigner>;
  readonly now?: () => number;
}

export class OrganizationClient {
  private readonly deps: OrganizationClientDeps;

  public constructor(deps: OrganizationClientDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** El teléfono se une a la organización del código, con el nombre visible que elija la persona. */
  public async enroll(origin: string, code: string, label: string): Promise<OrgMembership> {
    await this.deps.mailbox.ensureRegistered(origin);
    const signer = await this.deps.signer();
    const request = signOrgEnroll(
      { deviceId: signer.deviceId, code: code.trim(), label, requestedAt: this.now() },
      signer.identity,
    );
    return this.deps.api.enroll(origin, request);
  }

  /** Firma, desde un teléfono del miembro, que `deviceId` pertenece a la misma persona. */
  public async issueAttestation(membership: OrgMembership, deviceId: string): Promise<OrgAttestation> {
    const signer = await this.deps.signer();
    return signOrgAttestation(
      {
        v: 1,
        orgId: membership.organization.orgId,
        memberId: membership.member.memberId,
        deviceId,
        signerDeviceId: signer.deviceId,
        issuedAt: this.now(),
      },
      signer.identity,
    );
  }

  /**
   * Este dispositivo acepta sumarse con la atestación de su teléfono. Quien llama ya comprobó que
   * la atestación es para este dispositivo y que la entregó un teléfono de confianza.
   */
  public async attach(origin: string, attestation: OrgAttestation): Promise<OrgMembership> {
    await this.deps.mailbox.ensureRegistered(origin);
    const signer = await this.deps.signer();
    const request = signOrgAttach({ deviceId: signer.deviceId, attestation, requestedAt: this.now() }, signer.identity);
    return this.deps.api.attach(origin, request);
  }

  public async membership(origin: string): Promise<OrgMembership | null> {
    return this.deps.api.membership(origin, await this.deps.mailbox.accessToken(origin));
  }

  public async leave(origin: string): Promise<void> {
    await this.deps.api.leave(origin, await this.deps.mailbox.accessToken(origin));
  }

  public async rename(origin: string, name: string): Promise<Organization> {
    return this.deps.api.renameOrganization(origin, await this.deps.mailbox.accessToken(origin), name);
  }

  public async createInvite(origin: string, role: OrgRole): Promise<OrgInviteCreated> {
    return this.deps.api.createInvite(origin, await this.deps.mailbox.accessToken(origin), { role });
  }

  public async listInvites(origin: string): Promise<OrgInvite[]> {
    return this.deps.api.listInvites(origin, await this.deps.mailbox.accessToken(origin));
  }

  public async revokeInvite(origin: string, inviteId: string): Promise<void> {
    await this.deps.api.revokeInvite(origin, await this.deps.mailbox.accessToken(origin), inviteId);
  }

  public async listMembers(origin: string): Promise<OrgMember[]> {
    return this.deps.api.listMembers(origin, await this.deps.mailbox.accessToken(origin));
  }

  public async setMemberRole(origin: string, memberId: string, role: OrgRole): Promise<OrgMember> {
    return this.deps.api.setMemberRole(origin, await this.deps.mailbox.accessToken(origin), memberId, role);
  }

  public async removeMember(origin: string, memberId: string): Promise<void> {
    await this.deps.api.removeMember(origin, await this.deps.mailbox.accessToken(origin), memberId);
  }

  /** Una página de la auditoría de la organización (Fase 7c, testigo del teléfono). */
  public async auditPage(origin: string, afterSeq: number): Promise<{ events: AuditEvent[]; nextAfterSeq: number | null }> {
    return this.deps.api.auditLog(origin, await this.deps.mailbox.accessToken(origin), afterSeq);
  }
}

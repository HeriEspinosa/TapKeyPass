/**
 * Sincronía de la bóveda entre teléfonos y espacios compartidos (Fase 4b, Clean Architecture — Core).
 * Autor: Ing. Heri Espinosa
 *
 * Dos usos con la misma maquinaria:
 * 1. **Teléfonos vinculados (la misma persona):** el teléfono nuevo escanea la tarjeta `link` del
 *    que ya tiene la bóveda. Tras confirmar el código de seguridad, recibe cada espacio como dueño:
 *    su registro firmado, su Clave de Espacio y todos sus elementos.
 * 2. **Espacios compartidos (otra persona):** quien recibe muestra su tarjeta `share`; el dueño la
 *    escanea, elige el rol (`editor` o `viewer`) e invita. Solo si la otra persona acepta recibe la
 *    clave y los elementos.
 *
 * Reglas que aplica este servicio (no el relay):
 * - Cada lote de cambios va cifrado con la Clave de Espacio y dentro de un sobre firmado.
 * - Solo se aceptan cambios de dueños y editores del registro vigente; un lector no puede escribir.
 * - Gana la última escritura por elemento (`updatedAt`); las lápidas evitan resurrecciones.
 * - Un elemento que ya existe en OTRO espacio solo lo puede mover un teléfono vinculado.
 * - Sacar a un miembro rota la Clave de Espacio y la reparte solo a los que quedan.
 *
 * Todo el tráfico entre teléfonos usa el relay configurado en la app (`origin`).
 *
 * Fase 7b: el teléfono que pertenece a una organización entrega a sus teléfonos vinculados la
 * atestación para sumarlos (`org_attachment`). Solo se acepta de un teléfono vinculado y si va
 * dirigida a este teléfono; quien la recibe la presenta al relay él mismo.
 */

import {
  cardMatchesIdentity,
  computeContactProof,
  computeSafetyCode,
  createContactCard,
  decodeBase64Url,
  encodeBase64Url,
  evaluateIncomingRoster,
  formatContactUri,
  openWorkspaceChanges,
  parseContactUri,
  randomUuid,
  rosterRole,
  sealWorkspaceChanges,
  signWorkspaceRoster,
  splitChangeSet,
  verifyContactProof,
  zeroize,
  type FetchedInbox,
  type HandshakeSigner,
  type InboxMessage,
  type KnownPeer,
} from '@tapkeypass/shared-crypto';
import {
  SYNC,
  TapKeyPassError,
  ValidationError,
  type ContactCard,
  type ContactPurpose,
  type DeviceIdentityPublic,
  type DeviceLinkRequestPayload,
  type InviteRole,
  type ItemDeletion,
  type LinkedPhonesPayload,
  type MailboxPayload,
  type OrgAttachmentPayload,
  type OrgAttestation,
  type SignedWorkspaceRoster,
  type VaultDocumentV2,
  type VaultItem,
  type Workspace,
  type WorkspaceExitPayload,
  type WorkspaceGrantPayload,
  type WorkspaceInvitePayload,
  type WorkspaceInviteReplyPayload,
  type WorkspaceItemsPayload,
  type WorkspaceRole,
} from '@tapkeypass/shared-types';
import type { SyncPeer, SyncState } from './sync-state.js';
import type { RemoteVaultChanges } from './vault-service.js';

/** Parte del cliente del buzón que usa la sincronía (lo implementa `MailboxDeviceClient`). */
export interface SyncMailboxPort {
  ensureRegistered: (origin: string) => Promise<void>;
  lookupIdentity: (origin: string, deviceId: string) => Promise<DeviceIdentityPublic>;
  sendSealed: (origin: string, peer: KnownPeer, payload: MailboxPayload) => Promise<void>;
  fetchInbox: (origin: string, knownPeers: readonly KnownPeer[]) => Promise<FetchedInbox>;
  acknowledge: (origin: string, ids: readonly string[]) => Promise<void>;
}

/** Parte de la bóveda que usa la sincronía (lo implementa `VaultService`). */
export interface SyncVaultPort {
  getVaultSnapshot: () => VaultDocumentV2;
  exportWorkspaceKey: (workspaceId: string) => Uint8Array;
  rotateWorkspaceKey: (workspaceId: string) => Promise<Uint8Array>;
  applyRemoteChanges: (changes: RemoteVaultChanges) => Promise<VaultDocumentV2>;
}

export interface SyncStatePort {
  load: () => Promise<SyncState>;
  save: (state: SyncState) => Promise<void>;
}

export interface VaultSyncDeps {
  readonly mailbox: SyncMailboxPort;
  readonly vault: SyncVaultPort;
  readonly state: SyncStatePort;
  readonly signer: () => Promise<HandshakeSigner>;
  /** Origen HTTP del relay de la app. */
  readonly origin: () => string;
  /** Nombre de este teléfono que verán los demás. */
  readonly label: () => string;
  /** Nombre del espacio personal si la bóveda se queda sin espacios. */
  readonly fallbackWorkspaceName?: () => string;
  readonly now?: () => number;
  /** Espera entre reintentos cuando el buzón del destinatario está lleno (inyectable en pruebas). */
  readonly sleep?: (ms: number) => Promise<void>;
}

export interface PendingLinkRequest {
  readonly peer: SyncPeer;
  readonly safetyCode: string;
  readonly receivedAt: number;
}

export interface IncomingInvite {
  readonly inviteId: string;
  readonly from: string;
  readonly role: InviteRole;
  readonly workspaceName: string;
  readonly workspaceColor: string;
  readonly safetyCode: string;
  readonly accepted: boolean;
}

export interface WorkspaceMemberView {
  readonly deviceId: string;
  readonly label: string;
  readonly role: WorkspaceRole;
  readonly isSelf: boolean;
  readonly safetyCode: string | null;
}

export interface SyncOverview {
  /** `true` si hay algo que sincronizar (vínculos, espacios compartidos, invitaciones o un QR abierto). */
  readonly active: boolean;
  readonly linkedPhones: readonly { readonly deviceId: string; readonly label: string; readonly safetyCode: string }[];
  readonly linkRequests: readonly PendingLinkRequest[];
  readonly invitesIn: readonly IncomingInvite[];
  readonly joining: { readonly label: string; readonly safetyCode: string } | null;
  /** Rol de este teléfono en cada espacio sincronizado (los demás son solo suyos). */
  readonly roles: Readonly<Record<string, WorkspaceRole>>;
  /** Espacios con miembros que no son teléfonos vinculados (compartidos con otras personas). */
  readonly sharedWorkspaceIds: readonly string[];
}

export type SyncEvent =
  | { readonly type: 'link_request'; readonly label: string }
  | { readonly type: 'link_completed'; readonly label: string }
  | { readonly type: 'phone_unlinked'; readonly label: string }
  | { readonly type: 'invite_received'; readonly label: string; readonly workspace: string }
  | { readonly type: 'invite_accepted'; readonly label: string; readonly workspace: string }
  | { readonly type: 'invite_declined'; readonly label: string; readonly workspace: string }
  | { readonly type: 'workspace_received'; readonly workspace: string }
  | { readonly type: 'workspace_removed'; readonly workspace: string };

export interface SyncInboxResult {
  /** Navegadores de confianza que rompieron el vínculo (los gestiona otro servicio). */
  readonly browserRevocations: readonly string[];
  readonly vaultChanged: boolean;
  readonly events: readonly SyncEvent[];
  /** Atestaciones de organización que un teléfono vinculado entregó a este (Fase 7b). */
  readonly orgAttestations: readonly OrgAttestation[];
}

interface InboxContext {
  readonly signer: HandshakeSigner;
  readonly browserPeers: readonly KnownPeer[];
  browserRevocations: string[];
  vaultChanged: boolean;
  events: SyncEvent[];
  orgAttestations: OrgAttestation[];
}

/** Orden de proceso entre sobres con la misma marca de tiempo. */
const KIND_ORDER: Readonly<Record<MailboxPayload['kind'], number>> = {
  trust_revocation: 0,
  linked_phones: 1,
  device_link_request: 2,
  workspace_invite: 3,
  workspace_invite_reply: 4,
  workspace_grant: 5,
  workspace_items: 6,
  workspace_exit: 7,
  org_attachment: 8,
};

/**
 * Buzón lleno (429): se reintenta cada 3 s hasta 1 minuto. Al vincular una bóveda grande, el
 * teléfono nuevo recoge su buzón cada 3 s y va liberando cupo.
 */
const QUOTA_RETRY_DELAY_MS = 3_000;
const QUOTA_RETRY_ATTEMPTS = 20;

/** Errores que no mejoran reintentando: el sobre se confirma igualmente. */
const PERMANENT_ERRORS = new Set(['VALIDATION_ERROR', 'ENVELOPE_INVALID', 'CRYPTO_ERROR']);

export class VaultSyncService {
  private readonly deps: VaultSyncDeps;
  private state: SyncState | null = null;
  /** Tarjetas mostradas por este teléfono (el código solo vive aquí y en la pantalla). */
  private readonly cards = new Map<string, ContactCard>();
  private readonly linkRequests = new Map<string, PendingLinkRequest>();
  private queue: Promise<unknown> = Promise.resolve();

  public constructor(deps: VaultSyncDeps) {
    this.deps = deps;
  }

  // ───────────────────────────── Ciclo de vida ─────────────────────────────

  /** Al bloquear la bóveda: olvida la caché, las tarjetas y las solicitudes pendientes. */
  public reset(): void {
    this.state = null;
    this.cards.clear();
    this.linkRequests.clear();
  }

  public overview(): Promise<SyncOverview> {
    return this.exclusive(async () => this.buildOverview(await this.loadState()));
  }

  /**
   * Fase 7b: entrega a cada teléfono vinculado, en un sobre sellado, la atestación que lo suma a la
   * organización de este teléfono. Devuelve cuántos teléfonos la recibieron.
   */
  public shareOrgAttestation(issue: (deviceId: string) => Promise<OrgAttestation>): Promise<number> {
    return this.exclusive(async () => {
      const state = await this.loadState();
      let delivered = 0;
      for (const phone of state.linked.phones) {
        await this.deps.mailbox.sendSealed(this.deps.origin(), phone, {
          kind: 'org_attachment',
          attestation: await issue(phone.deviceId),
        });
        delivered += 1;
      }
      return delivered;
    });
  }

  /** Miembros de un espacio (vacío si no está sincronizado con nadie). */
  public members(workspaceId: string): Promise<WorkspaceMemberView[]> {
    return this.exclusive(async () => {
      const state = await this.loadState();
      const signer = await this.deps.signer();
      const roster = state.rosters[workspaceId];
      if (!roster) {
        return [];
      }
      return roster.members.map((member) => ({
        deviceId: member.deviceId,
        label: member.label,
        role: member.role,
        isSelf: member.deviceId === signer.deviceId,
        safetyCode:
          member.deviceId === signer.deviceId
            ? null
            : computeSafetyCode(signer.identity.publicIdentity, member.identity),
      }));
    });
  }

  // ───────────────────────────── Tarjetas de contacto ─────────────────────────────

  /** Crea la tarjeta (QR) de este teléfono y lo registra en el relay para que lo encuentren. */
  public async createCard(purpose: ContactPurpose): Promise<{ readonly uri: string; readonly card: ContactCard }> {
    const signer = await this.deps.signer();
    const origin = this.deps.origin();
    await this.deps.mailbox.ensureRegistered(origin);
    const card = createContactCard({
      purpose,
      relayOrigin: origin,
      deviceId: signer.deviceId,
      identity: signer.identity.publicIdentity,
      label: this.deps.label(),
      nowMs: this.now(),
    });
    this.pruneCards();
    this.cards.set(card.code, card);
    return { uri: formatContactUri(card), card };
  }

  /** Invalida una tarjeta que ya no se muestra. */
  public discardCard(code: string): void {
    this.cards.delete(code);
  }

  // ───────────────────────────── Vincular teléfonos ─────────────────────────────

  /**
   * Teléfono nuevo: escaneó la tarjeta `link` de otro teléfono. Fija su identidad, guarda que se
   * está uniendo y le envía la solicitud. Devuelve el código de seguridad que ambos deben ver.
   */
  public startLink(uri: string, overwrite: boolean): Promise<{ readonly label: string; readonly safetyCode: string }> {
    return this.exclusive(async () => {
      const card = parseContactUri(uri, this.now(), 'link');
      const origin = this.requireSameRelay(card);
      const state = await this.loadState();
      const signer = await this.deps.signer();
      if (card.deviceId === signer.deviceId) {
        throw invalidCard('self');
      }
      if (state.linked.phones.length > 0) {
        throw invalidCard('alreadyLinked');
      }
      if (this.deps.vault.getVaultSnapshot().items.length > 0 && !overwrite) {
        throw new TapKeyPassError('LINK_OVERWRITE_REQUIRED', 'Este teléfono ya tiene elementos en su bóveda.');
      }
      const peer = await this.pinCardOwner(origin, card);
      await this.saveState({ ...state, joining: { peer, startedAt: this.now() } });
      const request: DeviceLinkRequestPayload = {
        kind: 'device_link_request',
        label: this.deps.label(),
        identity: signer.identity.publicIdentity,
        proofB64: computeContactProof(card.code, {
          purpose: 'link',
          cardOwnerDeviceId: card.deviceId,
          senderDeviceId: signer.deviceId,
          senderIdentity: signer.identity.publicIdentity,
        }),
      };
      await this.deps.mailbox.sendSealed(origin, peer, request);
      return { label: card.label, safetyCode: computeSafetyCode(signer.identity.publicIdentity, peer.identity) };
    });
  }

  /**
   * Teléfono con la bóveda: el usuario comparó el código de seguridad y decide. Si aprueba,
   * el nuevo teléfono pasa a ser dueño de cada espacio que este administra y recibe todo.
   */
  public answerLinkRequest(deviceId: string, approve: boolean): Promise<void> {
    return this.exclusive(async () => {
      const request = this.linkRequests.get(deviceId);
      this.linkRequests.delete(deviceId);
      if (!request || !approve) {
        return;
      }
      const state = await this.loadState();
      const signer = await this.deps.signer();
      const others = state.linked.phones.filter((phone) => phone.deviceId !== request.peer.deviceId);
      if (others.length + 2 > SYNC.MAX_LINKED_PHONES) {
        throw new ValidationError('Se alcanzó el máximo de teléfonos vinculados.');
      }
      const vault = this.deps.vault.getVaultSnapshot();
      // Los registros se crean ANTES de sumar el teléfono nuevo: entra con una versión nueva.
      for (const workspace of vault.workspaces) {
        await this.ensureRoster(workspace.id, signer);
      }
      const phones = [...others, request.peer];
      const linked = { version: state.linked.version + 1, phones };
      await this.saveState({ ...(await this.loadState()), linked });
      await this.broadcastLinkedPhones(linked, phones, signer);

      for (const workspace of vault.workspaces) {
        if (rosterRole(this.requireState().rosters[workspace.id] ?? null, signer.deviceId) === 'owner') {
          await this.addMember(workspace.id, request.peer, 'owner', signer);
        }
      }
    });
  }

  /** Desvincula otro teléfono: deja de recibir cambios y las claves de sus espacios rotan. */
  public unlinkPhone(deviceId: string): Promise<void> {
    return this.exclusive(async () => {
      const state = await this.loadState();
      const signer = await this.deps.signer();
      const removed = state.linked.phones.find((phone) => phone.deviceId === deviceId);
      if (!removed) {
        return;
      }
      const phones = state.linked.phones.filter((phone) => phone.deviceId !== deviceId);
      const linked = { version: state.linked.version + 1, phones };
      await this.saveState({ ...state, linked });
      await this.broadcastLinkedPhones(linked, phones, signer);
      await this.send(removed, { kind: 'trust_revocation', revokedDeviceId: signer.deviceId, revokedAt: this.now() });
      for (const [workspaceId, roster] of Object.entries(this.requireState().rosters)) {
        if (rosterRole(roster, deviceId) && rosterRole(roster, signer.deviceId) === 'owner') {
          await this.removeMemberInternal(workspaceId, deviceId, signer);
        }
      }
    });
  }

  // ───────────────────────────── Compartir espacios ─────────────────────────────

  /** Dueño: escaneó la tarjeta `share` de otra persona y la invita con un rol. */
  public inviteToWorkspace(
    uri: string,
    workspaceId: string,
    role: InviteRole,
  ): Promise<{ readonly label: string; readonly safetyCode: string }> {
    return this.exclusive(async () => {
      const card = parseContactUri(uri, this.now(), 'share');
      const origin = this.requireSameRelay(card);
      const state = await this.loadState();
      const signer = await this.deps.signer();
      const workspace = this.deps.vault.getVaultSnapshot().workspaces.find((candidate) => candidate.id === workspaceId);
      if (!workspace || workspace.kind === 'personal') {
        throw new TapKeyPassError('WORKSPACE_SHARE_DENIED', 'Este espacio no se puede compartir.', { reason: 'personal' });
      }
      const roster = state.rosters[workspaceId] ?? null;
      if (roster && rosterRole(roster, signer.deviceId) !== 'owner') {
        throw new TapKeyPassError('WORKSPACE_SHARE_DENIED', 'Solo un dueño puede invitar.', { reason: 'notOwner' });
      }
      if (card.deviceId === signer.deviceId || rosterRole(roster, card.deviceId)) {
        throw new TapKeyPassError('WORKSPACE_SHARE_DENIED', 'Ese teléfono ya es miembro.', { reason: 'member' });
      }
      const peer = await this.pinCardOwner(origin, card);
      const inviteId = randomUuid();
      const invitesOut = [
        ...state.invitesOut.filter((invite) => !(invite.workspaceId === workspaceId && invite.peer.deviceId === peer.deviceId)),
        { inviteId, workspaceId, peer, role, sentAt: this.now() },
      ].slice(-64);
      await this.saveState({ ...state, invitesOut });
      const invite: WorkspaceInvitePayload = {
        kind: 'workspace_invite',
        inviteId,
        label: this.deps.label(),
        identity: signer.identity.publicIdentity,
        proofB64: computeContactProof(card.code, {
          purpose: 'share',
          cardOwnerDeviceId: card.deviceId,
          senderDeviceId: signer.deviceId,
          senderIdentity: signer.identity.publicIdentity,
        }),
        role,
        workspace: {
          id: workspace.id,
          name: workspace.name,
          color: workspace.color,
          icon: workspace.icon,
          kind: workspace.kind,
        },
      };
      await this.deps.mailbox.sendSealed(origin, peer, invite);
      return { label: card.label, safetyCode: computeSafetyCode(signer.identity.publicIdentity, peer.identity) };
    });
  }

  /** Persona invitada: acepta o rechaza. La clave y los elementos llegan después, si acepta. */
  public answerInvite(inviteId: string, accept: boolean): Promise<void> {
    return this.exclusive(async () => {
      const state = await this.loadState();
      const invite = state.invitesIn.find((candidate) => candidate.inviteId === inviteId);
      if (!invite) {
        return;
      }
      const reply: WorkspaceInviteReplyPayload = {
        kind: 'workspace_invite_reply',
        inviteId,
        workspaceId: invite.workspace.id,
        accepted: accept,
        label: this.deps.label(),
      };
      await this.send(invite.peer, reply);
      await this.saveState({
        ...state,
        invitesIn: accept
          ? state.invitesIn.map((candidate) => (candidate.inviteId === inviteId ? { ...candidate, accepted: true } : candidate))
          : state.invitesIn.filter((candidate) => candidate.inviteId !== inviteId),
      });
    });
  }

  /** Dueño: saca a un miembro. Rota la Clave de Espacio y se la da solo a los que quedan. */
  public removeMember(workspaceId: string, deviceId: string): Promise<void> {
    return this.exclusive(async () => {
      const state = await this.loadState();
      const signer = await this.deps.signer();
      const roster = state.rosters[workspaceId];
      const member = roster?.members.find((candidate) => candidate.deviceId === deviceId);
      if (!roster || !member || deviceId === signer.deviceId || rosterRole(roster, signer.deviceId) !== 'owner') {
        throw new TapKeyPassError('WORKSPACE_SHARE_DENIED', 'No puedes sacar a ese miembro.', { reason: 'notOwner' });
      }
      await this.removeMemberInternal(workspaceId, deviceId, signer);
      await this.send(member, { kind: 'workspace_exit', workspaceId, reason: 'removed' });
    });
  }

  /** Editor o lector: sale de un espacio compartido; se borra de este teléfono. */
  public leaveWorkspace(workspaceId: string): Promise<void> {
    return this.exclusive(async () => {
      const state = await this.loadState();
      const signer = await this.deps.signer();
      const roster = state.rosters[workspaceId];
      const role = rosterRole(roster ?? null, signer.deviceId);
      if (!roster || !role || role === 'owner') {
        throw new TapKeyPassError('WORKSPACE_SHARE_DENIED', 'Solo puedes salir de un espacio que otra persona te compartió.', {
          reason: 'owner',
        });
      }
      for (const owner of roster.members.filter((member) => member.role === 'owner')) {
        await this.send(owner, { kind: 'workspace_exit', workspaceId, reason: 'left' });
      }
      await this.forgetWorkspace(workspaceId, true);
    });
  }

  // ───────────────────────────── Buzón ─────────────────────────────

  /**
   * Recoge el buzón del relay de la app y aplica todo lo que llegó. Las revocaciones de
   * navegadores (`browserPeers`) se devuelven para que las gestione su servicio.
   */
  public processInbox(browserPeers: readonly KnownPeer[] = []): Promise<SyncInboxResult> {
    return this.exclusive(async () => {
      const origin = this.deps.origin();
      const state = await this.loadState();
      const signer = await this.deps.signer();
      const peers = new Map<string, KnownPeer>();
      for (const peer of [...this.syncPeers(state, signer.deviceId), ...browserPeers]) {
        peers.set(peer.deviceId, peer);
      }
      const inbox = await this.deps.mailbox.fetchInbox(origin, Array.from(peers.values()));
      const context: InboxContext = {
        signer,
        browserPeers,
        browserRevocations: [],
        vaultChanged: false,
        events: [],
        orgAttestations: [],
      };
      const acknowledged = [...inbox.discardedIds];
      // Mismo instante: primero quién es quién (vinculados, registros) y después los cambios.
      const ordered = [...inbox.messages].sort(
        (a, b) => a.createdAt - b.createdAt || KIND_ORDER[a.payload.kind] - KIND_ORDER[b.payload.kind],
      );
      for (const message of ordered) {
        try {
          await this.handleMessage(message, context);
          acknowledged.push(message.id);
        } catch (error) {
          // Un fallo de forma no se arregla reintentando; uno transitorio (disco, red) sí.
          if (error instanceof TapKeyPassError && PERMANENT_ERRORS.has(error.code)) {
            acknowledged.push(message.id);
          }
        }
      }
      await this.deps.mailbox.acknowledge(origin, acknowledged);
      // Tras unirse a otra bóveda (o en la primera vuelta) la foto base incluye lo recibido,
      // así el siguiente cambio local se calcula contra ella y nada recibido se reenvía.
      const latest = this.requireState();
      if (latest.published === null) {
        await this.saveState({ ...latest, published: baselineOf(this.deps.vault.getVaultSnapshot()) });
      }
      return {
        browserRevocations: context.browserRevocations,
        vaultChanged: context.vaultChanged,
        events: context.events,
        orgAttestations: context.orgAttestations,
      };
    });
  }

  /**
   * Envía lo que cambió en la bóveda desde la última publicación a cada miembro de cada espacio.
   * La primera vez solo toma la foto base. Si un envío falla, ese espacio se reintenta luego.
   */
  public publishLocalChanges(): Promise<void> {
    return this.exclusive(async () => {
      const state = await this.loadState();
      const vault = this.deps.vault.getVaultSnapshot();
      // Primera vuelta, o bóveda que no se sincroniza con nadie: solo se actualiza la foto base.
      const syncsWithSomeone = state.linked.phones.length > 0 || Object.keys(state.rosters).length > 0;
      if (state.published === null || !syncsWithSomeone) {
        await this.saveState({ ...state, published: baselineOf(vault) });
        return;
      }
      const signer = await this.deps.signer();

      for (const workspaceId of Object.keys(state.published.workspaces)) {
        if (!vault.workspaces.some((workspace) => workspace.id === workspaceId)) {
          await this.announceLocalWorkspaceDeletion(workspaceId, signer);
        }
      }
      // Todas las diferencias se calculan contra la foto de ANTES de esta vuelta: así un elemento
      // movido de un espacio a otro genera su borrado en el origen y su alta en el destino.
      const base = state.published;
      for (const workspace of vault.workspaces) {
        await this.publishWorkspace(workspace, vault, base, signer);
      }
    });
  }

  // ───────────────────────────── Manejo de mensajes ─────────────────────────────

  private async handleMessage(message: InboxMessage, context: InboxContext): Promise<void> {
    const payload = message.payload;
    switch (payload.kind) {
      case 'trust_revocation':
        await this.handleRevocation(message, payload.revokedDeviceId, context);
        return;
      case 'device_link_request':
        this.handleLinkRequest(message, payload, context);
        return;
      case 'linked_phones':
        await this.handleLinkedPhones(message, payload, context);
        return;
      case 'workspace_invite':
        await this.handleInvite(message, payload, context);
        return;
      case 'workspace_invite_reply':
        await this.handleInviteReply(message, payload, context);
        return;
      case 'workspace_grant':
        await this.handleGrant(message, payload, context);
        return;
      case 'workspace_items':
        await this.handleItems(message, payload, context);
        return;
      case 'workspace_exit':
        await this.handleExit(message, payload, context);
        return;
      case 'org_attachment':
        this.handleOrgAttachment(message, payload, context);
        return;
    }
  }

  private async handleRevocation(message: InboxMessage, revokedDeviceId: string, context: InboxContext): Promise<void> {
    if (message.introduced || revokedDeviceId !== message.senderDeviceId) {
      return;
    }
    if (context.browserPeers.some((peer) => peer.deviceId === message.senderDeviceId)) {
      context.browserRevocations.push(message.senderDeviceId);
      return;
    }
    const state = this.requireState();
    const phone = state.linked.phones.find((candidate) => candidate.deviceId === message.senderDeviceId);
    if (phone) {
      await this.saveState({
        ...state,
        linked: { ...state.linked, phones: state.linked.phones.filter((candidate) => candidate.deviceId !== phone.deviceId) },
      });
      context.events.push({ type: 'phone_unlinked', label: phone.label });
    }
  }

  private handleLinkRequest(message: InboxMessage, payload: DeviceLinkRequestPayload, context: InboxContext): void {
    const card = this.findCard('link', (candidate) =>
      verifyContactProof(
        candidate.code,
        {
          purpose: 'link',
          cardOwnerDeviceId: context.signer.deviceId,
          senderDeviceId: message.senderDeviceId,
          senderIdentity: message.senderIdentity,
        },
        payload.proofB64,
      ),
    );
    if (!card) {
      return;
    }
    this.cards.delete(card.code);
    this.linkRequests.set(message.senderDeviceId, {
      peer: { deviceId: message.senderDeviceId, label: payload.label, identity: message.senderIdentity },
      safetyCode: computeSafetyCode(context.signer.identity.publicIdentity, message.senderIdentity),
      receivedAt: this.now(),
    });
    context.events.push({ type: 'link_request', label: payload.label });
  }

  /** Fase 7b: solo de un teléfono vinculado, firmada por él y dirigida a este teléfono. */
  private handleOrgAttachment(message: InboxMessage, payload: OrgAttachmentPayload, context: InboxContext): void {
    const state = this.requireState();
    const { attestation } = payload;
    if (
      message.introduced ||
      !state.linked.phones.some((phone) => phone.deviceId === message.senderDeviceId) ||
      attestation.signerDeviceId !== message.senderDeviceId ||
      attestation.deviceId !== context.signer.deviceId
    ) {
      return;
    }
    context.orgAttestations.push(attestation);
  }

  private async handleLinkedPhones(message: InboxMessage, payload: LinkedPhonesPayload, context: InboxContext): Promise<void> {
    const state = this.requireState();
    const fromLinked = state.linked.phones.some((phone) => phone.deviceId === message.senderDeviceId);
    const fromJoining = state.joining?.peer.deviceId === message.senderDeviceId;
    if ((!fromLinked && !fromJoining) || payload.version <= state.linked.version) {
      return;
    }
    const includesSelf = payload.phones.some((phone) => phone.deviceId === context.signer.deviceId);
    const phones = includesSelf ? payload.phones.filter((phone) => phone.deviceId !== context.signer.deviceId) : [];
    await this.saveState({ ...state, linked: { version: payload.version, phones } });
    if (!includesSelf) {
      const sender = state.linked.phones.find((phone) => phone.deviceId === message.senderDeviceId);
      context.events.push({ type: 'phone_unlinked', label: sender?.label ?? '' });
    }
  }

  private async handleInvite(message: InboxMessage, payload: WorkspaceInvitePayload, context: InboxContext): Promise<void> {
    const card = this.findCard('share', (candidate) =>
      verifyContactProof(
        candidate.code,
        {
          purpose: 'share',
          cardOwnerDeviceId: context.signer.deviceId,
          senderDeviceId: message.senderDeviceId,
          senderIdentity: message.senderIdentity,
        },
        payload.proofB64,
      ),
    );
    const state = this.requireState();
    const alreadyMember = this.deps.vault.getVaultSnapshot().workspaces.some((workspace) => workspace.id === payload.workspace.id);
    if (!card || alreadyMember) {
      return;
    }
    this.cards.delete(card.code);
    const invite = {
      inviteId: payload.inviteId,
      peer: { deviceId: message.senderDeviceId, label: payload.label, identity: message.senderIdentity },
      role: payload.role,
      workspace: payload.workspace,
      receivedAt: this.now(),
      accepted: false,
    };
    await this.saveState({
      ...state,
      invitesIn: [...state.invitesIn.filter((candidate) => candidate.inviteId !== payload.inviteId), invite].slice(-64),
    });
    context.events.push({ type: 'invite_received', label: payload.label, workspace: payload.workspace.name });
  }

  private async handleInviteReply(
    message: InboxMessage,
    payload: WorkspaceInviteReplyPayload,
    context: InboxContext,
  ): Promise<void> {
    const state = this.requireState();
    const invite = state.invitesOut.find(
      (candidate) =>
        candidate.inviteId === payload.inviteId &&
        candidate.workspaceId === payload.workspaceId &&
        candidate.peer.deviceId === message.senderDeviceId,
    );
    if (!invite) {
      return;
    }
    await this.saveState({
      ...state,
      invitesOut: state.invitesOut.filter((candidate) => candidate.inviteId !== invite.inviteId),
    });
    const workspace = this.deps.vault.getVaultSnapshot().workspaces.find((candidate) => candidate.id === invite.workspaceId);
    if (!workspace) {
      return;
    }
    if (!payload.accepted) {
      context.events.push({ type: 'invite_declined', label: invite.peer.label, workspace: workspace.name });
      return;
    }
    const roster = await this.ensureRoster(workspace.id, context.signer);
    if (rosterRole(roster, context.signer.deviceId) !== 'owner') {
      return;
    }
    await this.addMember(workspace.id, invite.peer, invite.role, context.signer);
    context.events.push({ type: 'invite_accepted', label: invite.peer.label, workspace: workspace.name });
  }

  private async handleGrant(message: InboxMessage, payload: WorkspaceGrantPayload, context: InboxContext): Promise<void> {
    const state = this.requireState();
    const workspaceId = payload.workspace.id;
    if (payload.roster.signerDeviceId !== message.senderDeviceId) {
      return;
    }
    const current = state.rosters[workspaceId] ?? null;
    const joining = state.joining?.peer.deviceId === message.senderDeviceId;
    const introducer =
      joining ||
      state.linked.phones.some((phone) => phone.deviceId === message.senderDeviceId) ||
      state.invitesIn.some(
        (invite) => invite.accepted && invite.workspace.id === workspaceId && invite.peer.deviceId === message.senderDeviceId,
      );
    const decision = evaluateIncomingRoster({
      current,
      incoming: payload.roster,
      introducer: introducer ? { deviceId: message.senderDeviceId, identity: message.senderIdentity } : null,
    });
    if (decision !== 'accept') {
      return;
    }
    if (!rosterRole(payload.roster, context.signer.deviceId)) {
      // Un registro nuevo sin nosotros: nos sacaron del espacio.
      if (current) {
        await this.forgetWorkspace(workspaceId, true);
        context.vaultChanged = true;
        context.events.push({ type: 'workspace_removed', workspace: payload.workspace.name });
      }
      return;
    }

    const vault = this.deps.vault.getVaultSnapshot();
    const existing = vault.workspaces.find((workspace) => workspace.id === workspaceId);
    const previousKeys = { ...state.previousKeys };
    if (existing && current && payload.roster.keyEpoch > current.keyEpoch) {
      const oldKey = this.deps.vault.exportWorkspaceKey(workspaceId);
      previousKeys[workspaceId] = {
        keyEpoch: current.keyEpoch,
        keyB64: encodeBase64Url(oldKey),
        expiresAt: this.now() + SYNC.PREVIOUS_KEY_TTL_MS,
      };
      zeroize(oldKey);
    }
    const meta = existing && existing.updatedAt >= payload.workspace.updatedAt ? existing : payload.workspace;
    const key = decodeBase64Url(payload.workspaceKeyB64);
    try {
      await this.deps.vault.applyRemoteChanges({
        workspaces: [{ workspace: meta, key }],
        replaceAll: joining,
        fallbackWorkspaceName: this.deps.fallbackWorkspaceName?.(),
      });
    } finally {
      zeroize(key);
    }
    const latest = this.requireState();
    await this.saveState({
      ...latest,
      rosters: { ...latest.rosters, [workspaceId]: payload.roster },
      previousKeys,
      invitesIn: latest.invitesIn.filter((invite) => invite.workspace.id !== workspaceId),
      // Al unirse a otra bóveda la foto base se rehace: lo local anterior ya no existe.
      joining: joining ? null : latest.joining,
      published: joining ? null : markWorkspacePublished(latest.published, meta),
    });
    context.vaultChanged = true;
    if (joining) {
      context.events.push({ type: 'link_completed', label: state.joining?.peer.label ?? '' });
    } else if (!existing) {
      context.events.push({ type: 'workspace_received', workspace: meta.name });
    }
  }

  private async handleItems(message: InboxMessage, payload: WorkspaceItemsPayload, context: InboxContext): Promise<void> {
    const state = this.requireState();
    const roster = state.rosters[payload.workspaceId];
    const senderRole = rosterRole(roster ?? null, message.senderDeviceId);
    if (!roster || (senderRole !== 'owner' && senderRole !== 'editor')) {
      return;
    }
    const key = this.keyForEpoch(state, payload.workspaceId, payload.keyEpoch, roster.keyEpoch);
    if (!key) {
      return;
    }
    let changes;
    try {
      changes = openWorkspaceChanges(key, payload);
    } finally {
      zeroize(key);
    }

    const vault = this.deps.vault.getVaultSnapshot();
    const localById = new Map(vault.items.map((item) => [item.id, item]));
    const tombstones = new Map(state.tombstones.map((tombstone) => [tombstone.itemId, tombstone]));
    const senderIsLinkedPhone = state.linked.phones.some((phone) => phone.deviceId === message.senderDeviceId);
    const upserts: VaultItem[] = [];
    const deletedItemIds: string[] = [];

    for (const item of changes.upserts) {
      const local = localById.get(item.id);
      const tombstone = tombstones.get(item.id);
      if (local && local.updatedAt >= item.updatedAt) {
        continue;
      }
      // Una lápida solo gana si es estrictamente posterior (un movimiento usa la misma marca).
      if (tombstone && tombstone.deletedAt > item.updatedAt) {
        continue;
      }
      // Nadie de otro espacio puede «traerse» un elemento ajeno; solo mis propios teléfonos lo mueven.
      if (local && local.workspaceId !== payload.workspaceId && !senderIsLinkedPhone) {
        continue;
      }
      upserts.push(item);
    }
    for (const deletion of changes.deletions) {
      const local = localById.get(deletion.itemId);
      if (local && local.workspaceId === payload.workspaceId && local.updatedAt <= deletion.deletedAt) {
        deletedItemIds.push(deletion.itemId);
      }
      const known = tombstones.get(deletion.itemId);
      if (!known || known.deletedAt < deletion.deletedAt) {
        tombstones.set(deletion.itemId, { itemId: deletion.itemId, workspaceId: payload.workspaceId, deletedAt: deletion.deletedAt });
      }
    }
    const localWorkspace = vault.workspaces.find((workspace) => workspace.id === payload.workspaceId);
    const newMeta =
      changes.workspace && senderRole === 'owner' && localWorkspace && changes.workspace.updatedAt > localWorkspace.updatedAt
        ? changes.workspace
        : null;

    if (upserts.length > 0 || deletedItemIds.length > 0 || newMeta) {
      await this.deps.vault.applyRemoteChanges({
        workspaces: newMeta ? [{ workspace: newMeta }] : [],
        upserts,
        deletedItemIds,
      });
      context.vaultChanged = true;
    }
    const latest = this.requireState();
    let published = latest.published;
    if (published) {
      const items = { ...published.items };
      for (const item of upserts) {
        items[item.id] = { w: item.workspaceId, u: item.updatedAt };
      }
      const deletedSet = new Set(deletedItemIds);
      published = { items: omitKeys(items, deletedSet), workspaces: published.workspaces };
      if (newMeta) {
        published = markWorkspacePublished(published, newMeta);
      }
    }
    await this.saveState({
      ...latest,
      tombstones: pruneTombstones(Array.from(tombstones.values()), this.now()),
      published,
    });
  }

  private async handleExit(message: InboxMessage, payload: WorkspaceExitPayload, context: InboxContext): Promise<void> {
    const state = this.requireState();
    const roster = state.rosters[payload.workspaceId];
    const senderRole = rosterRole(roster ?? null, message.senderDeviceId);
    if (!roster || !senderRole) {
      return;
    }
    if (payload.reason === 'left') {
      if (rosterRole(roster, context.signer.deviceId) === 'owner' && senderRole !== 'owner') {
        await this.removeMemberInternal(payload.workspaceId, message.senderDeviceId, context.signer);
      }
      return;
    }
    if (senderRole !== 'owner') {
      return;
    }
    const name = this.deps.vault.getVaultSnapshot().workspaces.find((w) => w.id === payload.workspaceId)?.name ?? '';
    await this.forgetWorkspace(payload.workspaceId, true);
    context.vaultChanged = true;
    context.events.push({ type: 'workspace_removed', workspace: name });
  }

  // ───────────────────────────── Publicación ─────────────────────────────

  private async publishWorkspace(
    workspace: Workspace,
    vault: VaultDocumentV2,
    base: NonNullable<SyncState['published']>,
    signer: HandshakeSigner,
  ): Promise<void> {
    const state = this.requireState();
    const published = state.published ?? base;
    let roster = state.rosters[workspace.id] ?? null;

    if (!roster) {
      // Espacio nuevo con teléfonos vinculados: nace compartido con todos ellos.
      if (state.linked.phones.length === 0) {
        await this.saveState({ ...state, published: markWorkspaceSnapshot(published, workspace, vault) });
        return;
      }
      roster = await this.ensureRoster(workspace.id, signer);
      await this.sendGrant(roster, signer);
      for (const phone of state.linked.phones) {
        await this.sendSnapshot(workspace.id, roster, phone);
      }
      const latest = this.requireState();
      await this.saveState({ ...latest, published: markWorkspaceSnapshot(latest.published ?? published, workspace, vault) });
      return;
    }

    const role = rosterRole(roster, signer.deviceId);
    const recipients = roster.members.filter((member) => member.deviceId !== signer.deviceId);
    if (role === 'viewer' || role === null || recipients.length === 0) {
      await this.saveState({ ...state, published: markWorkspaceSnapshot(published, workspace, vault) });
      return;
    }

    const nowIso = new Date(this.now()).toISOString();
    const inWorkspace = vault.items.filter((item) => item.workspaceId === workspace.id);
    const upserts = inWorkspace.filter((item) => {
      const previous = base.items[item.id];
      return !previous || previous.u !== item.updatedAt || previous.w !== workspace.id;
    });
    const currentIds = new Set(inWorkspace.map((item) => item.id));
    const allItems = new Map(vault.items.map((item) => [item.id, item]));
    // Borrado real: ahora. Movido a otro espacio: el momento del movimiento (su alta no queda anulada).
    const deletions: ItemDeletion[] = Object.entries(base.items)
      .filter(([itemId, entry]) => entry.w === workspace.id && !currentIds.has(itemId))
      .map(([itemId]) => ({ itemId, deletedAt: allItems.get(itemId)?.updatedAt ?? nowIso }));
    const metaChanged = role === 'owner' && base.workspaces[workspace.id] !== workspace.updatedAt;

    if (upserts.length > 0 || deletions.length > 0 || metaChanged) {
      await this.sendChanges(
        roster,
        { workspaceId: workspace.id, ...(metaChanged ? { workspace } : {}), upserts, deletions },
        recipients,
      );
    }
    const latest = this.requireState();
    const tombstones = pruneTombstones(
      [
        ...latest.tombstones.filter((tombstone) => !deletions.some((deletion) => deletion.itemId === tombstone.itemId)),
        ...deletions.map((deletion) => ({ ...deletion, workspaceId: workspace.id })),
      ],
      this.now(),
    );
    await this.saveState({
      ...latest,
      tombstones,
      published: markWorkspaceSnapshot(latest.published ?? published, workspace, vault),
    });
  }

  private async announceLocalWorkspaceDeletion(workspaceId: string, signer: HandshakeSigner): Promise<void> {
    const state = this.requireState();
    const roster = state.rosters[workspaceId];
    if (roster) {
      const owner = rosterRole(roster, signer.deviceId) === 'owner';
      const recipients = roster.members.filter(
        (member) => member.deviceId !== signer.deviceId && (owner || member.role === 'owner'),
      );
      for (const member of recipients) {
        await this.send(member, { kind: 'workspace_exit', workspaceId, reason: owner ? 'deleted' : 'left' });
      }
    }
    await this.forgetWorkspace(workspaceId, false);
  }

  // ───────────────────────────── Registros y envíos ─────────────────────────────

  /** Registro vigente de un espacio; si no existe, crea la versión 1 (este teléfono + vinculados). */
  private async ensureRoster(workspaceId: string, signer: HandshakeSigner): Promise<SignedWorkspaceRoster> {
    const state = await this.loadState();
    const existing = state.rosters[workspaceId];
    if (existing) {
      return existing;
    }
    const roster = signWorkspaceRoster(
      {
        v: 1,
        workspaceId,
        version: 1,
        keyEpoch: 1,
        issuedAt: this.now(),
        signerDeviceId: signer.deviceId,
        members: [
          { deviceId: signer.deviceId, label: this.deps.label(), identity: signer.identity.publicIdentity, role: 'owner' },
          ...state.linked.phones.map((phone) => ({ ...phone, role: 'owner' as const })),
        ],
      },
      signer.identity,
    );
    await this.saveState({ ...state, rosters: { ...state.rosters, [workspaceId]: roster } });
    return roster;
  }

  /** Suma un miembro (nueva versión del registro), reparte el registro y le envía todo el espacio. */
  private async addMember(workspaceId: string, peer: SyncPeer, role: WorkspaceRole, signer: HandshakeSigner): Promise<void> {
    const current = await this.ensureRoster(workspaceId, signer);
    const next = signWorkspaceRoster(
      {
        v: 1,
        workspaceId,
        version: current.version + 1,
        keyEpoch: current.keyEpoch,
        issuedAt: this.now(),
        signerDeviceId: signer.deviceId,
        members: [
          ...current.members.filter((member) => member.deviceId !== peer.deviceId),
          { deviceId: peer.deviceId, label: peer.label, identity: peer.identity, role },
        ],
      },
      signer.identity,
    );
    const state = this.requireState();
    await this.saveState({ ...state, rosters: { ...state.rosters, [workspaceId]: next } });
    await this.sendGrant(next, signer);
    await this.sendSnapshot(workspaceId, next, peer);
  }

  /** Saca a un miembro: rota la clave, guarda la anterior un tiempo y reparte el registro nuevo. */
  private async removeMemberInternal(workspaceId: string, deviceId: string, signer: HandshakeSigner): Promise<void> {
    const state = this.requireState();
    const current = state.rosters[workspaceId];
    if (!current || !rosterRole(current, deviceId)) {
      return;
    }
    const oldKey = this.deps.vault.exportWorkspaceKey(workspaceId);
    const newKey = await this.deps.vault.rotateWorkspaceKey(workspaceId);
    zeroize(newKey);
    const next = signWorkspaceRoster(
      {
        v: 1,
        workspaceId,
        version: current.version + 1,
        keyEpoch: current.keyEpoch + 1,
        issuedAt: this.now(),
        signerDeviceId: signer.deviceId,
        members: current.members.filter((member) => member.deviceId !== deviceId),
      },
      signer.identity,
    );
    const latest = this.requireState();
    await this.saveState({
      ...latest,
      rosters: { ...latest.rosters, [workspaceId]: next },
      previousKeys: {
        ...latest.previousKeys,
        [workspaceId]: {
          keyEpoch: current.keyEpoch,
          keyB64: encodeBase64Url(oldKey),
          expiresAt: this.now() + SYNC.PREVIOUS_KEY_TTL_MS,
        },
      },
    });
    zeroize(oldKey);
    await this.sendGrant(next, signer);
  }

  private async sendGrant(roster: SignedWorkspaceRoster, signer: HandshakeSigner): Promise<void> {
    const workspace = this.deps.vault.getVaultSnapshot().workspaces.find((candidate) => candidate.id === roster.workspaceId);
    if (!workspace) {
      return;
    }
    const key = this.deps.vault.exportWorkspaceKey(roster.workspaceId);
    try {
      const grant: WorkspaceGrantPayload = {
        kind: 'workspace_grant',
        roster,
        workspaceKeyB64: encodeBase64Url(key),
        workspace,
      };
      for (const member of roster.members.filter((candidate) => candidate.deviceId !== signer.deviceId)) {
        await this.send(member, grant);
      }
    } finally {
      zeroize(key);
    }
  }

  private async sendSnapshot(workspaceId: string, roster: SignedWorkspaceRoster, peer: KnownPeer): Promise<void> {
    const vault = this.deps.vault.getVaultSnapshot();
    const workspace = vault.workspaces.find((candidate) => candidate.id === workspaceId);
    if (!workspace) {
      return;
    }
    await this.sendChanges(
      roster,
      { workspaceId, workspace, upserts: vault.items.filter((item) => item.workspaceId === workspaceId), deletions: [] },
      [peer],
    );
  }

  private async sendChanges(
    roster: SignedWorkspaceRoster,
    changes: Parameters<typeof splitChangeSet>[0],
    recipients: readonly KnownPeer[],
  ): Promise<void> {
    const key = this.deps.vault.exportWorkspaceKey(roster.workspaceId);
    try {
      for (const batch of splitChangeSet(changes)) {
        const payload = sealWorkspaceChanges(key, roster.keyEpoch, batch);
        for (const recipient of recipients) {
          await this.send(recipient, payload);
        }
      }
    } finally {
      zeroize(key);
    }
  }

  private async broadcastLinkedPhones(
    linked: SyncState['linked'],
    recipients: readonly SyncPeer[],
    signer: HandshakeSigner,
  ): Promise<void> {
    const payload: LinkedPhonesPayload = {
      kind: 'linked_phones',
      version: linked.version,
      phones: [{ deviceId: signer.deviceId, label: this.deps.label(), identity: signer.identity.publicIdentity }, ...linked.phones],
    };
    for (const phone of recipients) {
      await this.send(phone, payload);
    }
  }

  private async send(peer: KnownPeer, payload: MailboxPayload): Promise<void> {
    const recipient = { deviceId: peer.deviceId, identity: peer.identity };
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.deps.mailbox.sendSealed(this.deps.origin(), recipient, payload);
        return;
      } catch (error) {
        const full = error instanceof TapKeyPassError && error.code === 'MAILBOX_QUOTA_EXCEEDED';
        if (!full || attempt >= QUOTA_RETRY_ATTEMPTS) {
          throw error;
        }
        await (this.deps.sleep ?? defaultSleep)(QUOTA_RETRY_DELAY_MS);
      }
    }
  }

  // ───────────────────────────── Utilidades ─────────────────────────────

  /** Quita un espacio de este teléfono y su rastro en el estado de sincronía. */
  private async forgetWorkspace(workspaceId: string, removeLocally: boolean): Promise<void> {
    if (removeLocally && this.deps.vault.getVaultSnapshot().workspaces.some((workspace) => workspace.id === workspaceId)) {
      await this.deps.vault.applyRemoteChanges({
        removedWorkspaceIds: [workspaceId],
        fallbackWorkspaceName: this.deps.fallbackWorkspaceName?.(),
      });
    }
    const state = this.requireState();
    const removed = new Set([workspaceId]);
    const rosters = omitKeys(state.rosters, removed);
    const previousKeys = omitKeys(state.previousKeys, removed);
    let published = state.published;
    if (published) {
      const items = Object.fromEntries(Object.entries(published.items).filter(([, entry]) => entry.w !== workspaceId));
      published = { items, workspaces: omitKeys(published.workspaces, removed) };
    }
    await this.saveState({ ...state, rosters, previousKeys, published });
  }

  private keyForEpoch(state: SyncState, workspaceId: string, epoch: number, currentEpoch: number): Uint8Array | null {
    if (epoch === currentEpoch) {
      return this.deps.vault.exportWorkspaceKey(workspaceId);
    }
    const previous = state.previousKeys[workspaceId];
    if (previous && previous.keyEpoch === epoch && previous.expiresAt > this.now()) {
      return decodeBase64Url(previous.keyB64);
    }
    return null;
  }

  /** Dispositivos de los que aceptamos sobres de sincronía. */
  private syncPeers(state: SyncState, selfId: string): KnownPeer[] {
    const peers = new Map<string, KnownPeer>();
    const add = (peer: KnownPeer): void => {
      if (peer.deviceId !== selfId) {
        peers.set(peer.deviceId, { deviceId: peer.deviceId, identity: peer.identity });
      }
    };
    state.linked.phones.forEach(add);
    Object.values(state.rosters).forEach((roster) => roster.members.forEach(add));
    state.invitesOut.forEach((invite) => add(invite.peer));
    state.invitesIn.forEach((invite) => add(invite.peer));
    if (state.joining) {
      add(state.joining.peer);
    }
    return Array.from(peers.values());
  }

  /** Busca la identidad del dueño de la tarjeta en el relay y comprueba que es la del QR. */
  private async pinCardOwner(origin: string, card: ContactCard): Promise<SyncPeer> {
    await this.deps.mailbox.ensureRegistered(origin);
    const identity = await this.deps.mailbox.lookupIdentity(origin, card.deviceId);
    if (!cardMatchesIdentity(card, identity)) {
      throw invalidCard('identity');
    }
    return { deviceId: card.deviceId, label: card.label, identity };
  }

  private requireSameRelay(card: ContactCard): string {
    const origin = this.deps.origin();
    if (card.relayOrigin !== origin) {
      throw invalidCard('relay');
    }
    return origin;
  }

  private findCard(purpose: ContactPurpose, matches: (card: ContactCard) => boolean): ContactCard | null {
    this.pruneCards();
    for (const card of this.cards.values()) {
      if (card.purpose === purpose && matches(card)) {
        return card;
      }
    }
    return null;
  }

  private pruneCards(): void {
    const nowMs = this.now();
    for (const [code, card] of this.cards) {
      if (card.expiresAt < nowMs) {
        this.cards.delete(code);
      }
    }
  }

  private async buildOverview(state: SyncState): Promise<SyncOverview> {
    const signer = await this.deps.signer();
    const self = signer.identity.publicIdentity;
    const linkedIds = new Set(state.linked.phones.map((phone) => phone.deviceId));
    const roles: Record<string, WorkspaceRole> = {};
    const sharedWorkspaceIds: string[] = [];
    for (const [workspaceId, roster] of Object.entries(state.rosters)) {
      const role = rosterRole(roster, signer.deviceId);
      if (role) {
        roles[workspaceId] = role;
      }
      if (roster.members.some((member) => member.deviceId !== signer.deviceId && !linkedIds.has(member.deviceId))) {
        sharedWorkspaceIds.push(workspaceId);
      }
    }
    this.pruneCards();
    const active =
      state.linked.phones.length > 0 ||
      state.joining !== null ||
      state.invitesIn.length > 0 ||
      state.invitesOut.length > 0 ||
      this.cards.size > 0 ||
      Object.values(state.rosters).some((roster) => roster.members.length > 1);
    return {
      active,
      linkedPhones: state.linked.phones.map((phone) => ({
        deviceId: phone.deviceId,
        label: phone.label,
        safetyCode: computeSafetyCode(self, phone.identity),
      })),
      linkRequests: Array.from(this.linkRequests.values()),
      invitesIn: state.invitesIn.map((invite) => ({
        inviteId: invite.inviteId,
        from: invite.peer.label,
        role: invite.role,
        workspaceName: invite.workspace.name,
        workspaceColor: invite.workspace.color,
        safetyCode: computeSafetyCode(self, invite.peer.identity),
        accepted: invite.accepted,
      })),
      joining: state.joining
        ? { label: state.joining.peer.label, safetyCode: computeSafetyCode(self, state.joining.peer.identity) }
        : null,
      roles,
      sharedWorkspaceIds,
    };
  }

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async loadState(): Promise<SyncState> {
    if (!this.state) {
      this.state = await this.deps.state.load();
    }
    return this.state;
  }

  private requireState(): SyncState {
    if (!this.state) {
      throw new TapKeyPassError('VAULT_LOCKED', 'El estado de sincronía no está cargado.');
    }
    return this.state;
  }

  private async saveState(state: SyncState): Promise<void> {
    await this.deps.state.save(state);
    this.state = state;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function invalidCard(reason: string): TapKeyPassError {
  return new TapKeyPassError('CONTACT_CARD_INVALID', 'La tarjeta de contacto no se puede usar.', { reason });
}

/** Foto base: lo que hay ahora se considera ya publicado. */
function baselineOf(vault: VaultDocumentV2): NonNullable<SyncState['published']> {
  return {
    items: Object.fromEntries(vault.items.map((item) => [item.id, { w: item.workspaceId, u: item.updatedAt }])),
    workspaces: Object.fromEntries(vault.workspaces.map((workspace) => [workspace.id, workspace.updatedAt])),
  };
}

function markWorkspacePublished(
  published: SyncState['published'],
  workspace: Workspace,
): SyncState['published'] {
  return published ? { items: published.items, workspaces: { ...published.workspaces, [workspace.id]: workspace.updatedAt } } : null;
}

/** Marca como publicado el estado actual de un espacio (sus elementos y sus metadatos). */
function markWorkspaceSnapshot(
  published: NonNullable<SyncState['published']>,
  workspace: Workspace,
  vault: VaultDocumentV2,
): NonNullable<SyncState['published']> {
  const items = Object.fromEntries(Object.entries(published.items).filter(([, entry]) => entry.w !== workspace.id));
  for (const item of vault.items) {
    if (item.workspaceId === workspace.id) {
      items[item.id] = { w: workspace.id, u: item.updatedAt };
    }
  }
  return { items, workspaces: { ...published.workspaces, [workspace.id]: workspace.updatedAt } };
}

/** Copia de un registro sin las claves indicadas. */
function omitKeys<T>(record: Readonly<Record<string, T>>, keys: ReadonlySet<string>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.has(key)));
}

function pruneTombstones(tombstones: SyncState['tombstones'], nowMs: number): SyncState['tombstones'] {
  const cutoff = new Date(nowMs - SYNC.TOMBSTONE_TTL_MS).toISOString();
  return tombstones
    .filter((tombstone) => tombstone.deletedAt >= cutoff)
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
    .slice(0, SYNC.MAX_TOMBSTONES);
}

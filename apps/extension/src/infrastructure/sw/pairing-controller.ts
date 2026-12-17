/**
 * Controlador de emparejamiento, confianza y canal de sesión PQ-E2EE del Service Worker MV3.
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades:
 * 1) Primer emparejamiento por QR: par híbrido efímero (ML-KEM-1024 + X25519), oferta y handshake.
 * 2) Confianza persistente: tras el QR, el teléfono anuncia su identidad híbrida; la extensión
 *    responde con la suya, ambos muestran el mismo código de seguridad y el teléfono confirma.
 * 3) Reconexión sin QR: con un teléfono de confianza, la extensión entra al canal estable, publica
 *    una oferta FIRMADA y solo acepta una respuesta firmada por ese teléfono. Cada reconexión
 *    negocia claves efímeras nuevas (secreto hacia adelante por sesión).
 * 4) Revocación: desvincular avisa al teléfono (`device_revoked`) y borra el vínculo en ambos lados.
 * 5) Hidratar el estado tras la hibernación del Service Worker.
 * 6) Fase 7b: sumarse a la organización del teléfono con la atestación que este entrega por el
 *    canal cifrado. Solo se acepta del teléfono de confianza y si va dirigida a este navegador.
 *
 * Las claves de sesión viven solo en memoria y en `chrome.storage.session` (RAM del navegador).
 * El vínculo de confianza (`chrome.storage.local`) contiene solo material público.
 */

import {
  IdentitySignatureAnswerVerifier,
  SessionCryptoEngine,
  completeHandshakeOnExtension,
  computeSafetyCode,
  createHandshakePqOffer,
  createPairingQrData,
  generateExtensionHybridKeyPair,
  randomUuid,
  type ExtensionHybridKeyPair,
  type InboxResult,
  type KnownPeer,
} from '@tapkeypass/shared-crypto';
import {
  KEM_SUITE_DESCRIPTORS,
  TapKeyPassError,
  relayHttpOrigin,
  type DecryptedChannelMessage,
  type DeviceIdentityAnnounce,
  type DeviceRevoked,
  type DeviceTrustConfirm,
  type HandshakePqAnswer,
  type HandshakePqOffer,
  type OrgAttestation,
  type OrgMembership,
  type RelayServerMessage,
  type TrustedDeviceRecord,
} from '@tapkeypass/shared-types';
import type { ExtensionEvent, ExtensionPublicState } from '../../core/internal-messages.js';
import type { ExtensionIdentityStore } from './identity-store.js';
import type { RelayConnection } from './relay-connection.js';
import {
  createDisconnectedState,
  createEvent,
  type ExtensionStateRepository,
} from './state-repository.js';
import type { TrustRepository } from './trust-repository.js';

export interface PairingControllerDeps {
  readonly repository: ExtensionStateRepository;
  readonly connection: RelayConnection;
  readonly identity: ExtensionIdentityStore;
  readonly trust: TrustRepository;
  /** Nombre legible de este navegador que verá el usuario en el teléfono. */
  readonly deviceLabel: string;
  /** Entrega cada mensaje de aplicación descifrado y validado proveniente del móvil. */
  readonly onDecryptedMessage: (message: DecryptedChannelMessage) => Promise<void>;
  /** Se invoca al reiniciar la sesión para que otros controladores borren secretos pendientes. */
  readonly onSessionReset: () => void;
  /** Se invoca cuando el canal cifrado con el teléfono queda listo (Fase 5: ofertas en espera). */
  readonly onSessionReady?: () => void;
  /** Buzón cifrado del relay (Fase 4): revocaciones aunque el otro lado esté desconectado. */
  readonly mailbox?: ExtensionMailboxPort;
  /** Organizaciones del relay (Fase 7b): sumarse con la atestación del teléfono. */
  readonly organization?: ExtensionOrganizationPort;
}

/** Subconjunto del cliente de organizaciones que usa este controlador (`OrganizationClient`). */
export interface ExtensionOrganizationPort {
  attach: (origin: string, attestation: OrgAttestation) => Promise<OrgMembership>;
}

/** Subconjunto del cliente del buzón que usa este controlador (`MailboxDeviceClient`). */
export interface ExtensionMailboxPort {
  ensureRegistered: (origin: string) => Promise<void>;
  sendRevocation: (origin: string, peer: KnownPeer) => Promise<void>;
  processInbox: (origin: string, knownPeers: readonly KnownPeer[]) => Promise<InboxResult>;
}

function phonePeer(record: TrustedDeviceRecord): KnownPeer {
  return { deviceId: record.deviceId, identity: record.identity };
}

/** Vínculo en curso: el teléfono anunció su identidad y falta la confirmación del usuario. */
interface PendingTrust {
  readonly announce: DeviceIdentityAnnounce;
  readonly safetyCode: string;
}

type HandshakeMode = 'qr' | 'reconnect';

export class PairingController {
  private readonly deps: PairingControllerDeps;
  private pendingKeyPair: ExtensionHybridKeyPair | null = null;
  private pendingOffer: HandshakePqOffer | null = null;
  private mode: HandshakeMode = 'qr';
  private sessionEngine: SessionCryptoEngine | null = null;
  private trustedPhone: TrustedDeviceRecord | null = null;
  private pendingTrust: PendingTrust | null = null;
  private storageHydrated = false;

  public constructor(deps: PairingControllerDeps) {
    this.deps = deps;
  }

  /** `true` si existe un canal PQ-E2EE establecido con el móvil. */
  public hasActiveSession(): boolean {
    return this.sessionEngine !== null;
  }

  /**
   * Restaura el estado UNA sola vez por ciclo de vida del Service Worker (tras arrancar o
   * despertar) y garantiza la conexión: reanuda la sesión viva o reconecta al teléfono de
   * confianza sin QR. Las alertas anti-phishing nunca se restauran.
   */
  public async hydrate(): Promise<void> {
    const { repository, trust } = this.deps;

    if (!this.storageHydrated) {
      this.storageHydrated = true;

      const storedRelayUrl = await repository.loadRelayUrl();
      if (storedRelayUrl) {
        repository.update({ relayUrl: storedRelayUrl });
      }
      this.trustedPhone = await trust.load();
      // Antes de reconectar, mira si el teléfono revocó el vínculo mientras el navegador estaba cerrado.
      if (this.trustedPhone && (await this.phoneRevokedThroughMailbox(this.trustedPhone))) {
        await this.forgetTrustedPhone();
        await this.closeSession(createEvent('trust.revoked'));
        return;
      }

      const snapshot = await repository.loadSessionSnapshot();
      if (snapshot.publicState) {
        repository.replace({ ...snapshot.publicState, pendingPhishingAlert: null });
      } else if (this.trustedPhone) {
        repository.update(this.trustedDisconnectedPatch(this.trustedPhone));
      }
      if (snapshot.sessionCrypto && !this.sessionEngine) {
        this.sessionEngine = SessionCryptoEngine.fromSerializedState(snapshot.sessionCrypto);
      }
    }

    await this.ensureRelayConnected();
  }

  /**
   * Inicia un emparejamiento nuevo por QR. Reemplaza cualquier vínculo anterior (avisándole al
   * teléfono anterior si está conectado).
   */
  public async startPairing(relayUrlOverride?: string): Promise<ExtensionPublicState> {
    await this.unpair();
    const { repository, connection } = this.deps;

    const relayUrl = relayUrlOverride ?? repository.current.relayUrl;
    await repository.saveRelayUrl(relayUrl);

    const sessionId = randomUuid();
    const keyPair = generateExtensionHybridKeyPair();
    const { uri, payload } = createPairingQrData({ sessionId, relayUrl, keyPair });

    this.mode = 'qr';
    this.pendingKeyPair = keyPair;
    repository.replace({
      ...createDisconnectedState(relayUrl, createEvent('relay.preparingQr')),
      status: 'connecting',
      sessionId,
      qrUri: uri,
      qrExpiresAt: payload.exp,
    });
    await repository.publish();
    connection.connect(relayUrl, sessionId);

    return repository.current;
  }

  /**
   * Desvincula por decisión del usuario: si hay canal, avisa al teléfono de confianza
   * (`device_revoked`), borra el vínculo persistente y cierra la sesión.
   */
  public async unpair(): Promise<ExtensionPublicState> {
    if (this.trustedPhone && this.sessionEngine) {
      const signer = await this.deps.identity.loadSigner();
      this.sendEncrypted({ kind: 'device_revoked', deviceId: signer.deviceId, revokedAt: Date.now() });
    }
    if (this.trustedPhone) {
      // Aviso sellado en el buzón del teléfono por si no está conectado ahora mismo.
      await this.sendMailboxRevocation(this.trustedPhone);
    }
    await this.forgetTrustedPhone();
    return this.closeSession(createEvent('session.closed'));
  }

  /** Cifra y envía un mensaje al móvil (no hace nada si no hay sesión). */
  public sendEncrypted(message: DecryptedChannelMessage): void {
    if (!this.sessionEngine) {
      return;
    }
    this.deps.connection.send(this.sessionEngine.encryptMessage(message));
  }

  /**
   * El socket se abrió. En el emparejamiento por QR se deposita la oferta para cuando el teléfono
   * escanee. En la reconexión NO se publica nada todavía: la oferta firmada sale una sola vez
   * cuando el teléfono está presente (`session_joined` / `peer_status`), para que nunca haya
   * dos ofertas en vuelo y el teléfono no pueda responder a una que ya no es la vigente.
   */
  public async handleRelayOpen(): Promise<void> {
    const { repository, connection } = this.deps;
    const sessionId = repository.current.sessionId;
    if (!this.pendingKeyPair || !sessionId || this.mode === 'reconnect') {
      return;
    }
    connection.send(createHandshakePqOffer(sessionId, this.pendingKeyPair));
    repository.update({ status: 'awaiting_scan', lastEvent: createEvent('relay.awaitingScan') });
    await repository.publish();
  }

  /** Corte de red no intencional: se informa y la conexión reintenta sola. */
  public async handleRelayInterrupted(): Promise<void> {
    if (!this.deps.repository.current.sessionId) {
      return;
    }
    this.deps.repository.update({ peerOnline: false, lastEvent: createEvent('relay.interrupted') });
    await this.deps.repository.publish();
  }

  public async handleRelayError(): Promise<void> {
    const { repository } = this.deps;
    repository.update({
      status: repository.current.status === 'paired' ? 'paired' : 'error',
      lastEvent: createEvent('relay.unreachable'),
    });
    await repository.publish();
  }

  /** Enrutador de mensajes del relay ya validados por esquema. */
  public async handleRelayMessage(message: RelayServerMessage): Promise<void> {
    const { repository } = this.deps;

    switch (message.type) {
      case 'session_joined':
        repository.update({ peerOnline: message.peerConnected });
        await repository.publish();
        if (message.peerConnected) {
          await this.rekeyWithReturningPhone();
        }
        return;

      case 'peer_status':
        repository.update({
          peerOnline: message.connected,
          lastEvent: createEvent(message.connected ? 'peer.connected' : 'peer.disconnected'),
        });
        await repository.publish();
        if (message.connected && message.peerRole === 'mobile') {
          await this.rekeyWithReturningPhone();
        }
        return;

      case 'handshake_pq_answer':
        await this.completeHandshake(message);
        return;

      case 'encrypted_frame':
        await this.handleEncryptedFrame(message);
        return;

      case 'relay_error':
        repository.update({ lastEvent: createEvent('relay.serverError', { code: message.code }) });
        await repository.publish();
        return;

      case 'heartbeat_ack':
      case 'handshake_pq_offer':
      case 'handshake_confirm':
        return;
    }
  }

  private trustedDisconnectedPatch(record: TrustedDeviceRecord): Partial<ExtensionPublicState> {
    return {
      status: 'disconnected',
      sessionId: null,
      pairedDeviceLabel: record.label,
      trustStatus: 'trusted',
      safetyCode: record.safetyCode,
      peerOnline: false,
    };
  }

  private async ensureRelayConnected(): Promise<void> {
    const { repository, connection } = this.deps;
    if (connection.isActive()) {
      return;
    }
    const { sessionId, relayUrl } = repository.current;
    const trusted = this.trustedPhone;
    // Con un teléfono de confianza solo se reanuda una sesión del canal estable; una sesión QR
    // antigua se descarta porque el teléfono ya no volverá a esa sala.
    if (this.sessionEngine && sessionId && (!trusted || sessionId === trusted.channelId)) {
      connection.connect(relayUrl, sessionId);
      return;
    }
    if (trusted && !this.pendingKeyPair) {
      this.sessionEngine?.destroy();
      this.sessionEngine = null;
      await repository.saveSessionCrypto(null);
      await this.startReconnect(trusted);
    }
  }

  /** Entra al canal estable del teléfono de confianza y espera su respuesta firmada. */
  private async startReconnect(
    record: TrustedDeviceRecord,
    event: ExtensionEvent = createEvent('reconnect.waiting'),
  ): Promise<void> {
    const { repository, connection } = this.deps;
    this.mode = 'reconnect';
    this.pendingKeyPair = generateExtensionHybridKeyPair(record.suite);
    repository.update({
      ...this.trustedDisconnectedPatch(record),
      status: 'connecting',
      relayUrl: record.relayUrl,
      sessionId: record.channelId,
      lastEvent: event,
    });
    await repository.publish();
    connection.connect(record.relayUrl, record.channelId);
  }

  /**
   * El teléfono de confianza está (o volvió a estar) en el canal: para él es una sesión nueva,
   * así que se negocia un handshake firmado con un par efímero fresco. Cualquier respuesta a una
   * oferta anterior dejará de verificar. Solo aplica al canal estable.
   */
  private async rekeyWithReturningPhone(): Promise<void> {
    const record = this.trustedPhone;
    if (!record || this.deps.repository.current.sessionId !== record.channelId) {
      return;
    }
    this.mode = 'reconnect';
    this.pendingKeyPair?.zeroizeSecrets();
    this.pendingKeyPair = generateExtensionHybridKeyPair(record.suite);
    await this.publishSignedOffer();
  }

  private async publishSignedOffer(): Promise<void> {
    const sessionId = this.deps.repository.current.sessionId;
    if (!this.pendingKeyPair || !sessionId) {
      return;
    }
    const signer = await this.deps.identity.loadSigner();
    this.pendingOffer = createHandshakePqOffer(sessionId, this.pendingKeyPair, Date.now(), signer);
    this.deps.connection.send(this.pendingOffer);
  }

  private async completeHandshake(answer: HandshakePqAnswer): Promise<void> {
    const { repository, connection } = this.deps;
    const sessionId = repository.current.sessionId;
    const keyPair = this.pendingKeyPair;
    if (!keyPair || !sessionId) {
      return;
    }
    const reconnecting = this.mode === 'reconnect';
    const record = this.trustedPhone;
    const offer = this.pendingOffer;
    if (reconnecting && (!record || !offer)) {
      return;
    }

    try {
      repository.update({ status: 'handshaking' });
      await repository.publish();

      const completed = completeHandshakeOnExtension({
        sessionId,
        keyPair,
        answer,
        answerAuthentication:
          reconnecting && record && offer
            ? {
                verifier: new IdentitySignatureAnswerVerifier({
                  deviceId: record.deviceId,
                  identity: record.identity,
                }),
                offer,
              }
            : undefined,
      });

      // El par efímero se destruye tras el acuerdo; el motor anterior (si lo había) se reemplaza.
      this.pendingKeyPair = null;
      this.pendingOffer = null;
      this.sessionEngine?.destroy();
      this.sessionEngine = completed.engine;
      await repository.saveSessionCrypto(completed.engine.exportSerializedState());
      connection.send(completed.confirm);

      const suite = KEM_SUITE_DESCRIPTORS[completed.engine.suite].displayName;
      if (reconnecting && record) {
        const refreshed: TrustedDeviceRecord = { ...record, lastSeenAt: Date.now() };
        this.trustedPhone = refreshed;
        await this.deps.trust.save(refreshed);
      }
      repository.update({
        status: 'paired',
        qrUri: null,
        qrExpiresAt: null,
        pairedDeviceLabel: reconnecting && record ? record.label : answer.deviceLabel,
        pairedSuite: completed.engine.suite,
        peerOnline: true,
        lastEvent: reconnecting
          ? createEvent('reconnect.restored', { device: record?.label ?? answer.deviceLabel, suite })
          : createEvent('pairing.paired', { device: answer.deviceLabel, suite }),
      });
      await repository.publish();
      this.deps.onSessionReady?.();
    } catch (err: unknown) {
      const reason = err instanceof TapKeyPassError ? err.code : 'CRYPTO_ERROR';
      if (reconnecting && reason === 'IDENTITY_SIGNATURE_INVALID') {
        // Respuesta no auténtica (o a una oferta vieja): se descarta y se sigue esperando la del
        // teléfono de confianza con el mismo par efímero, que aún no se usó.
        repository.update({ status: 'connecting', lastEvent: createEvent('reconnect.failed', { reason }) });
        await repository.publish();
        return;
      }
      this.pendingKeyPair?.zeroizeSecrets();
      this.pendingKeyPair = null;
      this.pendingOffer = null;
      repository.update({
        status: 'error',
        lastEvent: createEvent(reconnecting ? 'reconnect.failed' : 'pairing.failed', { reason }),
      });
      await repository.publish();
    }
  }

  private async handleEncryptedFrame(frame: unknown): Promise<void> {
    const { repository } = this.deps;
    if (!this.sessionEngine) {
      await this.hydrate();
    }
    const engine = this.sessionEngine;
    if (!engine) {
      return;
    }

    let decrypted: DecryptedChannelMessage;
    try {
      decrypted = engine.decryptFrame(frame);
      // Persiste la caché anti-replay actualizada para sobrevivir a la hibernación.
      await repository.saveSessionCrypto(engine.exportSerializedState());
    } catch {
      repository.update({ lastEvent: createEvent('frame.rejected') });
      await repository.publish();
      return;
    }

    try {
      switch (decrypted.kind) {
        case 'device_identity_announce':
          await this.handlePhoneAnnounce(decrypted);
          return;
        case 'device_trust_confirm':
          await this.handleTrustDecision(decrypted);
          return;
        case 'device_revoked':
          await this.handlePhoneRevoked(decrypted);
          return;
        case 'org_attestation':
          await this.handleOrgAttestation(decrypted.attestation);
          return;
        default:
          await this.deps.onDecryptedMessage(decrypted);
      }
    } catch {
      repository.update({ lastEvent: createEvent('injection.error') });
      await repository.publish();
    }
  }

  /**
   * Fase 7b: el teléfono de confianza pide sumar este navegador a su organización. Solo vale si la
   * firma su teléfono de confianza y nombra a este navegador; el relay comprueba además la firma
   * de la atestación y el límite de dispositivos. Este navegador firma su propio consentimiento.
   */
  private async handleOrgAttestation(attestation: OrgAttestation): Promise<void> {
    const phone = this.trustedPhone;
    const { organization, repository } = this.deps;
    if (!phone || !organization || attestation.signerDeviceId !== phone.deviceId) {
      return;
    }
    const signer = await this.deps.identity.loadSigner();
    if (attestation.deviceId !== signer.deviceId) {
      return;
    }
    try {
      const membership = await organization.attach(relayHttpOrigin(phone.relayUrl), attestation);
      repository.update({ lastEvent: createEvent('org.joined', { organization: membership.organization.name }) });
    } catch {
      repository.update({ lastEvent: createEvent('org.joinFailed') });
    }
    await repository.publish();
  }

  /**
   * El teléfono anunció su identidad tras el QR: se responde con la identidad de la extensión
   * en el mismo canal propuesto y se muestra el código de seguridad hasta que el usuario decida.
   */
  private async handlePhoneAnnounce(announce: DeviceIdentityAnnounce): Promise<void> {
    if (this.mode !== 'qr' || announce.platform !== 'mobile') {
      return;
    }
    const signer = await this.deps.identity.loadSigner();
    const safetyCode = computeSafetyCode(signer.identity.publicIdentity, announce.identity);
    this.pendingTrust = { announce, safetyCode };

    this.sendEncrypted({
      kind: 'device_identity_announce',
      deviceId: signer.deviceId,
      label: this.deps.deviceLabel,
      platform: 'browser_extension',
      identity: signer.identity.publicIdentity,
      channelId: announce.channelId,
      announcedAt: Date.now(),
    });

    this.deps.repository.update({
      trustStatus: 'pending',
      safetyCode,
      lastEvent: createEvent('trust.pending', { device: announce.label }),
    });
    await this.deps.repository.publish();
  }

  /** Decisión del usuario en el teléfono tras comparar el código de seguridad. */
  private async handleTrustDecision(decision: DeviceTrustConfirm): Promise<void> {
    const pending = this.pendingTrust;
    const engine = this.sessionEngine;
    if (!pending || !engine || decision.channelId !== pending.announce.channelId) {
      return;
    }
    this.pendingTrust = null;

    if (!decision.approved) {
      // Códigos distintos = posible intermediario: se corta la sesión de inmediato.
      await this.closeSession(createEvent('trust.rejected'));
      return;
    }

    const now = Date.now();
    const record: TrustedDeviceRecord = {
      deviceId: pending.announce.deviceId,
      label: pending.announce.label,
      platform: 'mobile',
      identity: pending.announce.identity,
      channelId: pending.announce.channelId,
      relayUrl: this.deps.repository.current.relayUrl,
      suite: engine.suite,
      safetyCode: pending.safetyCode,
      trustedAt: now,
      lastSeenAt: now,
    };
    await this.deps.trust.save(record);
    this.trustedPhone = record;
    // Publica la prekey de la extensión para que el teléfono pueda dejarle avisos sellados.
    void this.deps.mailbox?.ensureRegistered(relayHttpOrigin(record.relayUrl)).catch(() => undefined);
    await this.migrateToTrustedChannel(record);
  }

  /**
   * Tras confirmar la confianza, ambos dispositivos abandonan la sala efímera del QR y se
   * encuentran en el canal estable con un handshake firmado. Así la sala del QR solo sirve
   * para la ceremonia de confianza y todas las sesiones siguientes se autentican por identidad.
   */
  private async migrateToTrustedChannel(record: TrustedDeviceRecord): Promise<void> {
    this.deps.connection.close();
    this.deps.onSessionReset();
    this.sessionEngine?.destroy();
    this.sessionEngine = null;
    await this.deps.repository.saveSessionCrypto(null);
    await this.startReconnect(record, createEvent('trust.confirmed', { device: record.label }));
  }

  /** El teléfono revocó el vínculo: se olvida y se cierra la sesión. */
  private async handlePhoneRevoked(revoked: DeviceRevoked): Promise<void> {
    const knownPhone = this.trustedPhone?.deviceId ?? this.pendingTrust?.announce.deviceId;
    if (knownPhone !== revoked.deviceId) {
      return;
    }
    await this.forgetTrustedPhone();
    await this.closeSession(createEvent('trust.revoked'));
  }

  /** Recoge el buzón y devuelve `true` si el teléfono de confianza revocó el vínculo. */
  private async phoneRevokedThroughMailbox(phone: TrustedDeviceRecord): Promise<boolean> {
    if (!this.deps.mailbox) {
      return false;
    }
    try {
      const result = await this.deps.mailbox.processInbox(relayHttpOrigin(phone.relayUrl), [phonePeer(phone)]);
      return result.revokedBy.includes(phone.deviceId);
    } catch {
      // Relay inalcanzable: se reintentará en el próximo arranque del Service Worker.
      return false;
    }
  }

  private async sendMailboxRevocation(phone: TrustedDeviceRecord): Promise<void> {
    try {
      await this.deps.mailbox?.sendRevocation(relayHttpOrigin(phone.relayUrl), phonePeer(phone));
    } catch {
      // Sin relay no hay aviso diferido; el teléfono verá el vínculo roto al intentar reconectar.
    }
  }

  private async forgetTrustedPhone(): Promise<void> {
    this.trustedPhone = null;
    this.pendingTrust = null;
    await this.deps.trust.clear();
  }

  /** Cierra el socket, destruye claves efímeras y limpia la memoria de sesión. */
  private async closeSession(event: ExtensionEvent): Promise<ExtensionPublicState> {
    const { repository, connection } = this.deps;

    connection.close();
    this.deps.onSessionReset();

    this.pendingKeyPair?.zeroizeSecrets();
    this.pendingKeyPair = null;
    this.pendingOffer = null;
    this.pendingTrust = null;
    this.mode = 'qr';
    this.sessionEngine?.destroy();
    this.sessionEngine = null;

    await repository.clearSession();
    repository.replace(createDisconnectedState(repository.current.relayUrl, event));
    if (this.trustedPhone) {
      repository.update(this.trustedDisconnectedPatch(this.trustedPhone));
    }
    return repository.publish();
  }
}

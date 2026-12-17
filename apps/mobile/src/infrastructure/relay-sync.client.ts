/**
 * Cliente WebSocket de sincronización PQ-E2EE en tiempo real (Móvil ↔ Extensión MV3).
 * Autor: Ing. Heri Espinosa
 *
 * Dos modos de conexión:
 *
 * A) Primer emparejamiento por QR (`pairFromQrUri`):
 *    1. Valida el QR efímero y entra a su sala del relay.
 *    2. Autentica la oferta con el QR (pqHash, X25519, nonce y suite fijada: anti-MITM y
 *       anti-downgrade), responde ML-KEM + X25519 y verifica la confirmación HMAC.
 *    3. Anuncia su identidad híbrida (ML-DSA-87 + Ed25519) y propone un canal estable.
 *    4. Al recibir la identidad del navegador calcula el código de seguridad y lo entrega a la
 *       interfaz; el usuario lo compara con la pantalla del navegador y decide (`confirmTrust`).
 *    5. Si confirma, ambos pasan al canal estable y se reautentican con firmas.
 *
 * B) Reconexión sin QR (`connectTrusted`): entra al canal estable de un navegador de confianza,
 *    exige una oferta FIRMADA por ese navegador y responde firmando con la identidad del teléfono.
 *    Cada reconexión negocia claves efímeras nuevas.
 *
 * Fase 5: el navegador puede ofrecer guardar un inicio de sesión que el usuario escribió
 * (`save_credential_offer`); el teléfono responde solo con el resultado, nunca con datos. El
 * teléfono también puede enviar el código 2FA vigente (`totp_inject`) para el campo de código.
 *
 * Fase 5b: el navegador puede pedir crear o usar una llave de acceso (`passkey_request`); el
 * teléfono responde con la atestación o la firma (`passkey_response`), nunca con la clave privada.
 *
 * Siempre: la bóveda completa nunca viaja hacia la extensión; solo la credencial autorizada.
 * Esta capa no produce textos visibles: emite `AppNotice` tipados que la interfaz traduce.
 */

import {
  IdentitySignatureOfferVerifier,
  acceptHandshakeOfferOnMobile,
  computeSafetyCode,
  constantTimeEqual,
  decodeBase64Url,
  parsePairingQrUri,
  randomUuid,
  type HandshakeSigner,
  type SessionCryptoEngine,
} from '@tapkeypass/shared-crypto';
import {
  KEM_SUITE_DESCRIPTORS,
  RelayServerMessageSchema,
  TapKeyPassError,
  type CredentialEntry,
  type DecryptedChannelMessage,
  type DetectedFieldsSummary,
  type DeviceIdentityAnnounce,
  type DeviceIdentityPublic,
  type HandshakePqOffer,
  type KemSuiteId,
  type OrgAttestation,
  type PairingQrPayload,
  type PasskeyRequest,
  type PasskeyResult,
  type RelayClientMessage,
  type TrustedDeviceRecord,
} from '@tapkeypass/shared-types';
import {
  createNotice,
  noticeFromError,
  type AppNotice,
  type InjectionStatus,
} from '../core/notices.js';

export type MobileSyncState =
  | 'disconnected'
  | 'connecting'
  | 'handshaking'
  | 'paired'
  | 'error';

export interface ReadyBrowserTabContext {
  readonly requestId: string;
  readonly tabOrigin: string;
  readonly tabHostname: string;
  readonly tabTitle: string;
  readonly fields: DetectedFieldsSummary;
  readonly requestedAt: number;
}

export interface InjectionResultNotice {
  readonly credentialId: string;
  readonly status: InjectionStatus;
  readonly activeHostname?: string;
  readonly message?: string;
  readonly completedAt: number;
}

/**
 * Oferta de guardado recibida del navegador. Contiene la contraseña escrita en la página: vive
 * solo en memoria hasta que el usuario decide o caduca.
 */
export interface BrowserSaveOffer {
  readonly offerId: string;
  readonly tabOrigin: string;
  readonly tabHostname: string;
  readonly tabTitle: string;
  readonly username: string;
  readonly password: string;
  readonly formKind: 'login' | 'signup';
  readonly capturedAt: number;
}

export type SaveOfferOutcome = 'saved' | 'updated' | 'dismissed';

/** Datos de la credencial que identifican el código 2FA enviado (sin el secreto TOTP). */
export interface TotpTarget {
  readonly id: string;
  readonly serviceName: string;
  readonly domain: string;
}

/** Datos que la interfaz muestra para que el usuario compare el código de seguridad. */
export interface PendingTrustRequest {
  readonly deviceId: string;
  readonly label: string;
  readonly identity: DeviceIdentityPublic;
  readonly channelId: string;
  readonly safetyCode: string;
}

export interface MobileRelayClientCallbacks {
  readonly onStateChange: (state: MobileSyncState, notice?: AppNotice) => void;
  readonly onPeerOnlineChange: (online: boolean) => void;
  readonly onReadyForCredential: (context: ReadyBrowserTabContext) => void;
  readonly onInjectionAck: (ack: InjectionResultNotice) => void;
  /** El navegador envió su identidad: hay que mostrar el código de seguridad al usuario. */
  readonly onTrustRequest: (request: PendingTrustRequest) => void;
  /** El usuario confirmó el código: la interfaz debe persistir el registro. */
  readonly onDeviceTrusted: (record: TrustedDeviceRecord) => Promise<void>;
  /** El navegador revocó el vínculo: la interfaz debe borrarlo. */
  readonly onDeviceRevoked: (deviceId: string) => void;
  /** Sesión restablecida sin QR con un navegador de confianza. */
  readonly onTrustedSessionRestored: (deviceId: string) => void;
  /** El navegador ofrece guardar un inicio de sesión escrito por el usuario. */
  readonly onSaveOffer: (offer: BrowserSaveOffer) => void;
  /** Un sitio pidió crear o usar una llave de acceso. */
  readonly onPasskeyRequest: (request: PasskeyRequest) => void;
}

type ConnectionMode =
  | { readonly kind: 'qr'; readonly qr: PairingQrPayload }
  | { readonly kind: 'trusted'; readonly device: TrustedDeviceRecord };

interface PendingTrust {
  readonly request: PendingTrustRequest;
  readonly suite: KemSuiteId;
  readonly relayUrl: string;
}

export class MobileRelaySyncClient {
  private readonly callbacks: MobileRelayClientCallbacks;
  private readonly deviceLabel: string;
  private socket: WebSocket | null = null;
  private engine: SessionCryptoEngine | null = null;
  private mode: ConnectionMode | null = null;
  private signer: HandshakeSigner | null = null;
  private proposedChannelId: string | null = null;
  private pendingTrust: PendingTrust | null = null;
  private expectedExtensionConfirmMac: Uint8Array | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  public constructor(callbacks: MobileRelayClientCallbacks, deviceLabel = 'TapKeyPass Mobile') {
    this.callbacks = callbacks;
    this.deviceLabel = deviceLabel;
  }

  public isPaired(): boolean {
    return this.engine !== null && this.socket?.readyState === WebSocket.OPEN;
  }

  /** Identificador del navegador de confianza conectado ahora (o `null`). */
  public connectedTrustedDeviceId(): string | null {
    return this.mode?.kind === 'trusted' && this.isPaired() ? this.mode.device.deviceId : null;
  }

  /** Primer emparejamiento a partir del texto escaneado en el código QR. */
  public pairFromQrUri(rawQrUri: string, signer: HandshakeSigner): PairingQrPayload {
    const qrPayload = parsePairingQrUri(rawQrUri);
    this.disconnect();
    this.signer = signer;
    this.mode = { kind: 'qr', qr: qrPayload };
    this.openSocket(qrPayload.relay, qrPayload.sid, qrPayload.alg);
    return qrPayload;
  }

  /** Reconexión sin QR con un navegador de confianza. */
  public connectTrusted(device: TrustedDeviceRecord, signer: HandshakeSigner): void {
    this.disconnect();
    this.signer = signer;
    this.mode = { kind: 'trusted', device };
    this.openSocket(device.relayUrl, device.channelId, device.suite);
  }

  /**
   * Decisión del usuario tras comparar el código de seguridad. Si confirma, se guarda el vínculo
   * y ambos dispositivos pasan al canal estable; si rechaza, se corta la sesión.
   */
  public async confirmTrust(approved: boolean): Promise<void> {
    const pending = this.pendingTrust;
    const signer = this.signer;
    if (!pending || !signer || !this.engine) {
      return;
    }
    this.pendingTrust = null;
    this.sendEncrypted({
      kind: 'device_trust_confirm',
      channelId: pending.request.channelId,
      approved,
      confirmedAt: Date.now(),
    });

    if (!approved) {
      this.disconnect();
      this.callbacks.onStateChange('disconnected', createNotice('trust.rejected'));
      return;
    }

    const now = Date.now();
    const record: TrustedDeviceRecord = {
      deviceId: pending.request.deviceId,
      label: pending.request.label,
      platform: 'browser_extension',
      identity: pending.request.identity,
      channelId: pending.request.channelId,
      relayUrl: pending.relayUrl,
      suite: pending.suite,
      safetyCode: pending.request.safetyCode,
      trustedAt: now,
      lastSeenAt: now,
    };
    await this.callbacks.onDeviceTrusted(record);
    this.connectTrusted(record, signer);
  }

  /** Revoca un navegador: si está conectado se le avisa antes de cerrar. */
  public revokeTrusted(deviceId: string): void {
    if (this.connectedTrustedDeviceId() === deviceId && this.signer) {
      this.sendEncrypted({ kind: 'device_revoked', deviceId: this.signer.deviceId, revokedAt: Date.now() });
      this.disconnect();
    }
  }

  /** Cifra con XChaCha20-Poly1305 y envía una credencial hacia la extensión emparejada. */
  public sendCredential(
    credential: CredentialEntry,
    options: {
      readonly requestId?: string;
      readonly targetOrigin?: string;
      readonly allowDomainOverride?: boolean;
    } = {},
  ): void {
    this.assertPaired();
    this.sendEncrypted({
      kind: 'credential_inject',
      requestId: options.requestId,
      credentialId: credential.id,
      serviceName: credential.serviceName,
      credentialDomain: credential.domain,
      targetOrigin: options.targetOrigin,
      username: credential.username,
      password: credential.password,
      allowDomainOverride: options.allowDomainOverride ?? false,
      sentAt: Date.now(),
    });
  }

  /**
   * Fase 7b: entrega al navegador de confianza conectado la atestación que lo suma a la
   * organización de este teléfono. Va cifrada por el canal en vivo (funciona aunque el relay tenga
   * al navegador pendiente de aprobación).
   */
  public sendOrgAttestation(attestation: OrgAttestation): void {
    this.assertPaired();
    this.sendEncrypted({ kind: 'org_attestation', attestation });
  }

  /** Informa al navegador qué se hizo con su oferta de guardado (sin datos de la credencial). */
  public sendSaveResult(offerId: string, status: SaveOfferOutcome): void {
    this.assertPaired();
    this.sendEncrypted({ kind: 'save_credential_result', offerId, status, completedAt: Date.now() });
  }

  /**
   * Envía el código 2FA vigente. Viaja el dominio de la credencial para que la extensión lo
   * compare con la pestaña activa: si no coincide, el código nunca se escribe.
   */
  public sendTotp(target: TotpTarget, code: string, requestId?: string): void {
    this.assertPaired();
    this.sendEncrypted({
      kind: 'totp_inject',
      requestId,
      credentialId: target.id,
      serviceName: target.serviceName,
      credentialDomain: target.domain,
      code,
      sentAt: Date.now(),
    });
  }

  /** Responde a una petición de llave de acceso (atestación, firma o la decisión del usuario). */
  public sendPasskeyResponse(requestId: string, result: PasskeyResult): void {
    this.assertPaired();
    this.sendEncrypted({ kind: 'passkey_response', requestId, result, respondedAt: Date.now() });
  }

  private assertPaired(): void {
    if (!this.isPaired()) {
      throw new TapKeyPassError(
        'SESSION_NOT_READY',
        'Debes vincular primero el teléfono con la extensión escaneando el código QR.',
      );
    }
  }

  /** Cierra la conexión, notifica salida de la sala y borra claves efímeras de RAM. */
  public disconnect(): void {
    this.stopHeartbeat();
    const sessionId = this.currentSessionId();
    if (this.socket?.readyState === WebSocket.OPEN && sessionId) {
      this.sendRelay({ type: 'leave_session', sessionId });
    }
    const closing = this.socket;
    this.socket = null;
    closing?.close(1000, 'Desconectado por el usuario');

    this.engine?.destroy();
    this.engine = null;
    this.mode = null;
    this.proposedChannelId = null;
    this.pendingTrust = null;
    this.clearExpectedMac();
    this.callbacks.onPeerOnlineChange(false);
    this.callbacks.onStateChange('disconnected');
  }

  private currentSessionId(): string | null {
    if (!this.mode) {
      return null;
    }
    return this.mode.kind === 'qr' ? this.mode.qr.sid : this.mode.device.channelId;
  }

  private openSocket(relayUrl: string, sessionId: string, suite: KemSuiteId): void {
    this.callbacks.onStateChange('connecting', createNotice('relay.connecting'));
    const ws = new WebSocket(relayUrl);
    this.socket = ws;

    ws.onopen = () => {
      if (this.socket !== ws) {
        return;
      }
      this.sendRelay({ type: 'join_session', sessionId, role: 'mobile' });
      this.callbacks.onStateChange(
        'handshaking',
        createNotice('relay.verifyingPq', { suite: KEM_SUITE_DESCRIPTORS[suite].displayName }),
      );
      this.startHeartbeat(sessionId);
    };
    ws.onmessage = (event) => {
      if (this.socket === ws && typeof event.data === 'string') {
        this.handleIncomingRaw(event.data);
      }
    };
    ws.onerror = () => {
      if (this.socket === ws) {
        this.callbacks.onStateChange('error', createNotice('relay.unreachable'));
      }
    };
    ws.onclose = () => {
      if (this.socket !== ws) {
        return;
      }
      this.stopHeartbeat();
      this.callbacks.onPeerOnlineChange(false);
      if (this.engine) {
        this.callbacks.onStateChange('disconnected', createNotice('relay.closed'));
      }
    };
  }

  private handleIncomingRaw(rawText: string): void {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return;
    }
    const validated = RelayServerMessageSchema.safeParse(parsedJson);
    if (!validated.success) {
      return;
    }
    const msg = validated.data;

    switch (msg.type) {
      case 'session_joined':
        this.callbacks.onPeerOnlineChange(msg.peerConnected);
        return;

      case 'peer_status':
        this.callbacks.onPeerOnlineChange(msg.connected);
        return;

      case 'handshake_pq_offer':
        this.handleOffer(msg);
        return;

      case 'handshake_confirm': {
        if (!this.expectedExtensionConfirmMac || !this.engine) {
          return;
        }
        const valid = constantTimeEqual(
          decodeBase64Url(msg.extensionConfirmMacB64),
          this.expectedExtensionConfirmMac,
        );
        this.clearExpectedMac();
        if (!valid) {
          this.disconnect();
          this.callbacks.onStateChange('error', createNotice('error.KEY_CONFIRMATION_FAILED'));
          return;
        }
        this.onChannelReady(this.engine);
        return;
      }

      case 'encrypted_frame': {
        if (!this.engine) {
          return;
        }
        try {
          this.handleDecryptedMessage(this.engine.decryptFrame(msg));
        } catch (err: unknown) {
          this.callbacks.onStateChange('error', noticeFromError(err, 'relay.rejectedFrame'));
        }
        return;
      }

      case 'relay_error':
        this.callbacks.onStateChange('error', createNotice('relay.serverError', { code: msg.code }));
        return;

      case 'heartbeat_ack':
      case 'handshake_pq_answer':
        return;
    }
  }

  /**
   * Acepta una oferta autenticándola según el modo. En el canal de confianza cada oferta nueva
   * (p. ej. tras volver a abrir la app) reemplaza la sesión anterior; en el QR solo vale una.
   */
  private handleOffer(offer: HandshakePqOffer): void {
    const mode = this.mode;
    if (!mode || (mode.kind === 'qr' && this.engine)) {
      return;
    }
    try {
      const accepted =
        mode.kind === 'qr'
          ? acceptHandshakeOfferOnMobile({ qrPayload: mode.qr, offer, deviceLabel: this.deviceLabel })
          : acceptHandshakeOfferOnMobile({
              verifier: new IdentitySignatureOfferVerifier(mode.device),
              offer,
              deviceLabel: this.deviceLabel,
              signer: this.signer ?? undefined,
            });
      this.engine?.destroy();
      this.engine = accepted.engine;
      this.clearExpectedMac();
      this.expectedExtensionConfirmMac = accepted.expectedExtensionConfirmMac;
      this.sendRelay(accepted.answer);
    } catch (err: unknown) {
      if (mode.kind === 'qr') {
        this.disconnect();
      }
      // En el canal de confianza una oferta inválida se ignora: puede venir de un impostor y no
      // debe cortar la espera de la oferta auténtica del navegador.
      this.callbacks.onStateChange('error', noticeFromError(err, 'error.CRYPTO_ERROR'));
    }
  }

  private onChannelReady(engine: SessionCryptoEngine): void {
    const mode = this.mode;
    this.callbacks.onPeerOnlineChange(true);
    this.callbacks.onStateChange(
      'paired',
      createNotice(mode?.kind === 'trusted' ? 'trust.restored' : 'relay.paired', {
        suite: KEM_SUITE_DESCRIPTORS[engine.suite].displayName,
        device: mode?.kind === 'trusted' ? mode.device.label : '',
      }),
    );

    if (mode?.kind === 'trusted') {
      this.callbacks.onTrustedSessionRestored(mode.device.deviceId);
      return;
    }
    void this.announceIdentity();
  }

  /** Tras el QR, el teléfono inicia el intercambio de identidades y propone el canal estable. */
  private async announceIdentity(): Promise<void> {
    if (!this.signer) {
      return;
    }
    this.proposedChannelId = randomUuid();
    this.sendEncrypted({
      kind: 'device_identity_announce',
      deviceId: this.signer.deviceId,
      label: this.deviceLabel,
      platform: 'mobile',
      identity: this.signer.identity.publicIdentity,
      channelId: this.proposedChannelId,
      announcedAt: Date.now(),
    });
  }

  private handleBrowserAnnounce(announce: DeviceIdentityAnnounce): void {
    const mode = this.mode;
    if (
      mode?.kind !== 'qr' ||
      !this.signer ||
      !this.engine ||
      announce.platform !== 'browser_extension' ||
      announce.channelId !== this.proposedChannelId
    ) {
      return;
    }
    const request: PendingTrustRequest = {
      deviceId: announce.deviceId,
      label: announce.label,
      identity: announce.identity,
      channelId: announce.channelId,
      safetyCode: computeSafetyCode(this.signer.identity.publicIdentity, announce.identity),
    };
    this.pendingTrust = { request, suite: this.engine.suite, relayUrl: mode.qr.relay };
    this.callbacks.onTrustRequest(request);
  }

  private handleDecryptedMessage(message: DecryptedChannelMessage): void {
    switch (message.kind) {
      case 'ready_for_credential':
        this.callbacks.onReadyForCredential({
          requestId: message.requestId,
          tabOrigin: message.tabOrigin,
          tabHostname: message.tabHostname,
          tabTitle: message.tabTitle,
          fields: message.fields,
          requestedAt: message.requestedAt,
        });
        return;

      case 'injection_ack':
        this.callbacks.onInjectionAck({
          credentialId: message.credentialId,
          status: message.status,
          activeHostname: message.activeHostname,
          message: message.message,
          completedAt: message.completedAt,
        });
        return;

      case 'ping':
        this.sendEncrypted({ kind: 'pong', echoedSentAt: message.sentAt, respondedAt: Date.now() });
        return;

      case 'device_identity_announce':
        this.handleBrowserAnnounce(message);
        return;

      case 'device_revoked': {
        const known =
          this.mode?.kind === 'trusted' ? this.mode.device.deviceId : this.pendingTrust?.request.deviceId;
        if (known === message.deviceId) {
          this.callbacks.onDeviceRevoked(message.deviceId);
          this.disconnect();
          this.callbacks.onStateChange('disconnected', createNotice('trust.revokedByBrowser'));
        }
        return;
      }

      case 'save_credential_offer':
        this.callbacks.onSaveOffer({
          offerId: message.offerId,
          tabOrigin: message.tabOrigin,
          tabHostname: message.tabHostname,
          tabTitle: message.tabTitle,
          username: message.username,
          password: message.password,
          formKind: message.formKind,
          capturedAt: message.capturedAt,
        });
        return;

      case 'passkey_request':
        this.callbacks.onPasskeyRequest(message);
        return;

      case 'device_trust_confirm':
      case 'passkey_response':
      case 'credential_inject':
      case 'save_credential_result':
      case 'totp_inject':
      case 'session_unlock_request':
      case 'session_unlock_approval':
      case 'pong':
        return;
    }
  }

  private sendEncrypted(message: DecryptedChannelMessage): void {
    if (this.engine) {
      this.sendRelay(this.engine.encryptMessage(message));
    }
  }

  private sendRelay(message: RelayClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  private clearExpectedMac(): void {
    this.expectedExtensionConfirmMac?.fill(0);
    this.expectedExtensionConfirmMac = null;
  }

  private startHeartbeat(sessionId: string): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      this.sendRelay({ type: 'heartbeat', sessionId, timestamp: Date.now() });
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

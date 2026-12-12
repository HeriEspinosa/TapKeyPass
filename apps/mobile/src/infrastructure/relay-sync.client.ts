/**
 * Cliente WebSocket de sincronización PQ-E2EE en tiempo real (Móvil ↔ Extensión MV3).
 * Autor: Ing. Heri Espinosa
 *
 * Implementa el flujo criptográfico completo del lado móvil:
 * 1) Escanea y valida el QR efímero (`parsePairingQrUri`).
 * 2) Conecta al relay WebSocket y recibe la oferta post-cuántica (`handshake_pq_offer`).
 * 3) Verifica SHA-256(mlKemPublicKey) === pqHash del QR (anti-MITM).
 * 4) Encapsula ML-KEM (suite fijada en el QR) + X25519 y envía `handshake_pq_answer` + confirmación HMAC.
 * 5) Verifica `handshake_confirm` de la extensión en tiempo constante.
 * 6) Escucha avisos `ready_for_credential` y envía únicamente la credencial autorizada.
 *    La bóveda completa nunca viaja hacia la extensión (protocolo v2).
 *
 * Esta capa no produce textos visibles: emite `AppNotice` tipados que la interfaz traduce.
 */

import {
  acceptHandshakeOfferOnMobile,
  constantTimeEqual,
  decodeBase64Url,
  parsePairingQrUri,
  type SessionCryptoEngine,
} from '@tapkeypass/shared-crypto';
import {
  KEM_SUITE_DESCRIPTORS,
  RelayServerMessageSchema,
  TapKeyPassError,
  type CredentialEntry,
  type DecryptedChannelMessage,
  type DetectedFieldsSummary,
  type PairingQrPayload,
  type RelayClientMessage,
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

export interface MobileRelayClientCallbacks {
  readonly onStateChange: (state: MobileSyncState, notice?: AppNotice) => void;
  readonly onPeerOnlineChange: (online: boolean) => void;
  readonly onReadyForCredential: (context: ReadyBrowserTabContext) => void;
  readonly onInjectionAck: (ack: InjectionResultNotice) => void;
}

export class MobileRelaySyncClient {
  private readonly callbacks: MobileRelayClientCallbacks;
  private socket: WebSocket | null = null;
  private engine: SessionCryptoEngine | null = null;
  private activeQrPayload: PairingQrPayload | null = null;
  private expectedExtensionConfirmMac: Uint8Array | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private deviceLabel: string;

  public constructor(callbacks: MobileRelayClientCallbacks, deviceLabel = 'TapKeyPass Mobile') {
    this.callbacks = callbacks;
    this.deviceLabel = deviceLabel;
  }

  public isPaired(): boolean {
    return this.engine !== null && this.socket?.readyState === WebSocket.OPEN;
  }

  /**
   * Inicia la vinculación segura a partir del texto escaneado en el código QR.
   */
  public pairFromQrUri(rawQrUri: string): PairingQrPayload {
    const qrPayload = parsePairingQrUri(rawQrUri);
    this.disconnect();

    this.activeQrPayload = qrPayload;
    this.callbacks.onStateChange('connecting', createNotice('relay.connecting'));

    const ws = new WebSocket(qrPayload.relay);
    this.socket = ws;

    ws.onopen = () => {
      this.sendRelay({
        type: 'join_session',
        sessionId: qrPayload.sid,
        role: 'mobile',
      });
      this.callbacks.onStateChange(
        'handshaking',
        createNotice('relay.verifyingPq', {
          suite: KEM_SUITE_DESCRIPTORS[qrPayload.alg].displayName,
        }),
      );
      this.startHeartbeat(qrPayload.sid);
    };

    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        this.handleIncomingRaw(event.data);
      }
    };

    ws.onerror = () => {
      this.callbacks.onStateChange('error', createNotice('relay.unreachable'));
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      this.callbacks.onPeerOnlineChange(false);
      if (this.engine) {
        this.callbacks.onStateChange('disconnected', createNotice('relay.closed'));
      }
    };

    return qrPayload;
  }

  /**
   * Cifra con XChaCha20-Poly1305 y envía una credencial hacia la extensión emparejada.
   */
  public sendCredential(
    credential: CredentialEntry,
    options: {
      readonly requestId?: string;
      readonly targetOrigin?: string;
      readonly allowDomainOverride?: boolean;
    } = {},
  ): void {
    if (!this.engine || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new TapKeyPassError(
        'SESSION_NOT_READY',
        'Debes vincular primero el teléfono con la extensión escaneando el código QR.',
      );
    }

    const frame = this.engine.encryptMessage({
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

    this.sendRelay(frame);
  }

  /**
   * Cierra la conexión, notifica salida de la sala y borra claves efímeras de RAM.
   */
  public disconnect(): void {
    this.stopHeartbeat();

    if (this.socket && this.socket.readyState === WebSocket.OPEN && this.activeQrPayload) {
      this.sendRelay({ type: 'leave_session', sessionId: this.activeQrPayload.sid });
    }
    this.socket?.close(1000, 'Desconectado por el usuario');
    this.socket = null;

    this.engine?.destroy();
    this.engine = null;
    this.activeQrPayload = null;
    if (this.expectedExtensionConfirmMac) {
      this.expectedExtensionConfirmMac.fill(0);
      this.expectedExtensionConfirmMac = null;
    }
    this.callbacks.onPeerOnlineChange(false);
    this.callbacks.onStateChange('disconnected');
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

      case 'handshake_pq_offer': {
        if (!this.activeQrPayload) {
          return;
        }
        try {
          const accepted = acceptHandshakeOfferOnMobile({
            qrPayload: this.activeQrPayload,
            offer: msg,
            deviceLabel: this.deviceLabel,
          });
          this.engine = accepted.engine;
          this.expectedExtensionConfirmMac = accepted.expectedExtensionConfirmMac;
          this.sendRelay(accepted.answer);
        } catch (err: unknown) {
          this.disconnect();
          this.callbacks.onStateChange('error', noticeFromError(err, 'error.CRYPTO_ERROR'));
        }
        return;
      }

      case 'handshake_confirm': {
        if (!this.expectedExtensionConfirmMac || !this.engine) {
          return;
        }
        const providedMac = decodeBase64Url(msg.extensionConfirmMacB64);
        const valid = constantTimeEqual(providedMac, this.expectedExtensionConfirmMac);
        this.expectedExtensionConfirmMac.fill(0);
        this.expectedExtensionConfirmMac = null;

        if (!valid) {
          this.disconnect();
          this.callbacks.onStateChange('error', createNotice('error.KEY_CONFIRMATION_FAILED'));
          return;
        }

        this.callbacks.onPeerOnlineChange(true);
        this.callbacks.onStateChange(
          'paired',
          createNotice('relay.paired', {
            suite: KEM_SUITE_DESCRIPTORS[this.engine.suite].displayName,
          }),
        );
        return;
      }

      case 'encrypted_frame': {
        if (!this.engine) {
          return;
        }
        try {
          const decrypted: DecryptedChannelMessage = this.engine.decryptFrame(msg);
          this.handleDecryptedMessage(decrypted);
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
        if (this.engine) {
          this.sendRelay(
            this.engine.encryptMessage({
              kind: 'pong',
              echoedSentAt: message.sentAt,
              respondedAt: Date.now(),
            }),
          );
        }
        return;

      case 'credential_inject':
      case 'session_unlock_request':
      case 'session_unlock_approval':
      case 'pong':
        return;
    }
  }

  private sendRelay(message: RelayClientMessage): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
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

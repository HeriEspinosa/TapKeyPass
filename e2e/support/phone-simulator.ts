/**
 * Simulador de teléfono TapKeyPass para las pruebas E2E de confianza y reconexión sin QR.
 * Autor: Ing. Heri Espinosa
 *
 * Usa EXACTAMENTE las mismas primitivas que la app móvil (`@tapkeypass/shared-crypto` compilado):
 * handshake por QR, anuncio de identidad híbrida, confirmación del código de seguridad y
 * handshake firmado en el canal estable.
 */

import {
  IdentitySignatureOfferVerifier,
  acceptHandshakeOfferOnMobile,
  constantTimeEqual,
  decodeBase64Url,
  deriveDeviceIdentity,
  generateDeviceIdentitySeed,
  parsePairingQrUri,
  randomUuid,
  type HandshakeOfferVerifier,
  type HandshakeSigner,
  type SessionCryptoEngine,
} from '../../packages/shared-crypto/dist/index.js';
import {
  RelayServerMessageSchema,
  type DecryptedChannelMessage,
  type DeviceIdentityPublic,
  type KemSuiteId,
  type RelayServerMessage,
} from '../../packages/shared-types/dist/index.js';

type MessageOfType<T extends RelayServerMessage['type']> = Extract<RelayServerMessage, { type: T }>;
type DecryptedOfKind<K extends DecryptedChannelMessage['kind']> = Extract<DecryptedChannelMessage, { kind: K }>;

function isMessageOfType<T extends RelayServerMessage['type']>(
  message: RelayServerMessage,
  type: T,
): message is MessageOfType<T> {
  return message.type === type;
}

function isDecryptedOfKind<K extends DecryptedChannelMessage['kind']>(
  message: DecryptedChannelMessage,
  kind: K,
): message is DecryptedOfKind<K> {
  return message.kind === kind;
}

/** Identidad persistente del teléfono simulado (sobrevive a varias conexiones). */
export function createPhoneIdentity(): HandshakeSigner {
  return { deviceId: randomUuid(), identity: deriveDeviceIdentity(generateDeviceIdentitySeed()) };
}

export interface TrustedExtension {
  readonly deviceId: string;
  readonly identity: DeviceIdentityPublic;
  readonly channelId: string;
  readonly suite: KemSuiteId;
}

export class PhoneSimulator {
  private readonly ws: WebSocket;
  private readonly queue: RelayServerMessage[] = [];
  private readonly waiters: ((msg: RelayServerMessage) => void)[] = [];
  public engine: SessionCryptoEngine | null = null;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    this.ws.addEventListener('message', (event) => {
      const text = typeof event.data === 'string' ? event.data : String(event.data);
      const parsed = RelayServerMessageSchema.parse(JSON.parse(text));
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        this.queue.push(parsed);
      }
    });
  }

  private static async open(relayUrl: string, sessionId: string): Promise<PhoneSimulator> {
    const ws = new WebSocket(relayUrl);
    await new Promise<void>((resolveOpen, rejectOpen) => {
      ws.addEventListener('open', () => resolveOpen(), { once: true });
      ws.addEventListener('error', () => rejectOpen(new Error('No se pudo abrir el WebSocket del teléfono')), {
        once: true,
      });
    });
    const phone = new PhoneSimulator(ws);
    ws.send(JSON.stringify({ type: 'join_session', sessionId, role: 'mobile' }));
    await phone.nextOfType('session_joined');
    return phone;
  }

  /** Primer emparejamiento: escanea el QR y completa el handshake autenticado por el QR. */
  public static async pairWithQr(rawQrUri: string, label: string): Promise<PhoneSimulator> {
    const qrPayload = parsePairingQrUri(rawQrUri);
    const phone = await PhoneSimulator.open(qrPayload.relay, qrPayload.sid);
    await phone.handshake({ qrPayload }, label);
    return phone;
  }

  /** Reconexión sin QR: entra al canal estable y exige la oferta firmada por la extensión. */
  public static async joinTrusted(params: {
    readonly relayUrl: string;
    readonly extension: TrustedExtension;
    readonly self: HandshakeSigner;
    readonly label: string;
  }): Promise<PhoneSimulator> {
    const phone = await PhoneSimulator.open(params.relayUrl, params.extension.channelId);
    await phone.handshake(
      { verifier: new IdentitySignatureOfferVerifier(params.extension) },
      params.label,
      params.self,
    );
    return phone;
  }

  /** Entra al canal y no hace nada más (para comprobar que nadie le ofrece un handshake). */
  public static async joinSilently(relayUrl: string, channelId: string): Promise<PhoneSimulator> {
    return PhoneSimulator.open(relayUrl, channelId);
  }

  private async handshake(
    auth: { readonly qrPayload: ReturnType<typeof parsePairingQrUri> } | { readonly verifier: HandshakeOfferVerifier },
    label: string,
    signer?: HandshakeSigner,
  ): Promise<void> {
    const offer = await this.nextOfType('handshake_pq_offer');
    const accepted = acceptHandshakeOfferOnMobile({ ...auth, offer, deviceLabel: label, signer });
    this.engine = accepted.engine;
    this.ws.send(JSON.stringify(accepted.answer));

    const confirm = await this.nextOfType('handshake_confirm');
    const valid = constantTimeEqual(
      decodeBase64Url(confirm.extensionConfirmMacB64),
      accepted.expectedExtensionConfirmMac,
    );
    if (!valid) {
      throw new Error('La confirmación HMAC de la extensión no es válida.');
    }
  }

  /** Espera el siguiente mensaje del tipo indicado, descartando avisos de presencia. */
  public async nextOfType<T extends RelayServerMessage['type']>(
    type: T,
    timeoutMs = 10_000,
  ): Promise<MessageOfType<T>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const message = await this.nextMessage(Math.max(1, deadline - Date.now()));
      if (isMessageOfType(message, type)) {
        return message;
      }
    }
  }

  /** Espera y descifra el siguiente mensaje de aplicación del tipo indicado. */
  public async nextDecrypted<K extends DecryptedChannelMessage['kind']>(
    kind: K,
    timeoutMs = 10_000,
  ): Promise<DecryptedOfKind<K>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const frame = await this.nextOfType('encrypted_frame', Math.max(1, deadline - Date.now()));
      const decrypted = this.requireEngine().decryptFrame(frame);
      if (isDecryptedOfKind(decrypted, kind)) {
        return decrypted;
      }
    }
  }

  public sendEncrypted(payload: DecryptedChannelMessage): void {
    this.ws.send(JSON.stringify(this.requireEngine().encryptMessage(payload)));
  }

  public close(): void {
    this.engine?.destroy();
    this.engine = null;
    this.ws.close();
  }

  private requireEngine(): SessionCryptoEngine {
    if (!this.engine) {
      throw new Error('El teléfono simulado aún no tiene canal cifrado.');
    }
    return this.engine;
  }

  private nextMessage(timeoutMs: number): Promise<RelayServerMessage> {
    const queued = this.queue.shift();
    if (queued) {
      return Promise.resolve(queued);
    }
    return new Promise<RelayServerMessage>((resolveMsg, rejectMsg) => {
      const timer = setTimeout(() => {
        const index = this.waiters.indexOf(onMessage);
        if (index >= 0) {
          this.waiters.splice(index, 1);
        }
        rejectMsg(new Error('Tiempo agotado esperando un mensaje del relay.'));
      }, timeoutMs);
      const onMessage = (msg: RelayServerMessage): void => {
        clearTimeout(timer);
        resolveMsg(msg);
      };
      this.waiters.push(onMessage);
    });
  }
}

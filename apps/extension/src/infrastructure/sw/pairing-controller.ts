/**
 * Controlador de emparejamiento y canal de sesión PQ-E2EE del Service Worker MV3.
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades:
 * 1) Generar el par híbrido efímero (suite por defecto ML-KEM-1024 + X25519) y el código QR.
 * 2) Publicar la oferta post-cuántica al abrir el socket y completar el handshake mutuo.
 * 3) Mantener el motor de sesión, descifrar tramas entrantes y cifrar las salientes.
 * 4) Hidratar el estado tras la hibernación del Service Worker y desemparejar borrando claves.
 *
 * Las claves de sesión viven solo en memoria y en `chrome.storage.session` (RAM del navegador).
 */

import {
  SessionCryptoEngine,
  completeHandshakeOnExtension,
  createHandshakePqOffer,
  createPairingQrData,
  generateExtensionHybridKeyPair,
  randomUuid,
  type ExtensionHybridKeyPair,
} from '@tapkeypass/shared-crypto';
import {
  KEM_SUITE_DESCRIPTORS,
  TapKeyPassError,
  type DecryptedChannelMessage,
  type HandshakePqAnswer,
  type RelayServerMessage,
} from '@tapkeypass/shared-types';
import type { ExtensionPublicState } from '../../core/internal-messages.js';
import type { RelayConnection } from './relay-connection.js';
import {
  createDisconnectedState,
  createEvent,
  type ExtensionStateRepository,
} from './state-repository.js';

export interface PairingControllerDeps {
  readonly repository: ExtensionStateRepository;
  readonly connection: RelayConnection;
  /** Entrega cada mensaje descifrado y validado proveniente del móvil. */
  readonly onDecryptedMessage: (message: DecryptedChannelMessage) => Promise<void>;
  /** Se invoca al reiniciar la sesión para que otros controladores borren secretos pendientes. */
  readonly onSessionReset: () => void;
}

export class PairingController {
  private readonly deps: PairingControllerDeps;
  private pendingKeyPair: ExtensionHybridKeyPair | null = null;
  private sessionEngine: SessionCryptoEngine | null = null;
  private storageHydrated = false;

  public constructor(deps: PairingControllerDeps) {
    this.deps = deps;
  }

  /** `true` si existe un canal PQ-E2EE establecido con el móvil. */
  public hasActiveSession(): boolean {
    return this.sessionEngine !== null;
  }

  /**
   * Restaura el estado desde la memoria de sesión del navegador UNA sola vez por ciclo de vida
   * del Service Worker (tras arrancar o despertar de la hibernación) y garantiza la reconexión.
   * Las alertas anti-phishing nunca se restauran: sus secretos no sobreviven a la hibernación.
   */
  public async hydrate(): Promise<void> {
    const { repository } = this.deps;

    if (!this.storageHydrated) {
      this.storageHydrated = true;

      const storedRelayUrl = await repository.loadRelayUrl();
      if (storedRelayUrl) {
        repository.update({ relayUrl: storedRelayUrl });
      }

      const snapshot = await repository.loadSessionSnapshot();
      if (snapshot.publicState) {
        repository.replace({ ...snapshot.publicState, pendingPhishingAlert: null });
      }
      if (snapshot.sessionCrypto && !this.sessionEngine) {
        this.sessionEngine = SessionCryptoEngine.fromSerializedState(snapshot.sessionCrypto);
      }
    }

    this.ensureRelayConnected();
  }

  /**
   * Inicia un emparejamiento nuevo: cierra la sesión previa, genera el par híbrido efímero,
   * construye el QR compacto con la suite fijada y abre la conexión con el relay.
   */
  public async startPairing(relayUrlOverride?: string): Promise<ExtensionPublicState> {
    await this.unpair();
    const { repository, connection } = this.deps;

    const relayUrl = relayUrlOverride ?? repository.current.relayUrl;
    await repository.saveRelayUrl(relayUrl);

    const sessionId = randomUuid();
    const keyPair = generateExtensionHybridKeyPair();
    const { uri, payload } = createPairingQrData({ sessionId, relayUrl, keyPair });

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
   * Cierra la sesión: avisa al relay, destruye claves efímeras y limpia la memoria de sesión.
   */
  public async unpair(): Promise<ExtensionPublicState> {
    const { repository, connection } = this.deps;

    connection.close();
    this.deps.onSessionReset();

    this.pendingKeyPair?.zeroizeSecrets();
    this.pendingKeyPair = null;
    this.sessionEngine?.destroy();
    this.sessionEngine = null;

    await repository.clearSession();
    repository.replace(
      createDisconnectedState(repository.current.relayUrl, createEvent('session.closed')),
    );
    return repository.publish();
  }

  /** Cifra y envía un mensaje al móvil (no hace nada si no hay sesión). */
  public sendEncrypted(message: DecryptedChannelMessage): void {
    if (!this.sessionEngine) {
      return;
    }
    this.deps.connection.send(this.sessionEngine.encryptMessage(message));
  }

  /** El socket se abrió: si esperamos un escaneo, depositamos la oferta post-cuántica. */
  public async handleRelayOpen(): Promise<void> {
    const { repository, connection } = this.deps;
    const sessionId = repository.current.sessionId;
    if (!this.pendingKeyPair || !sessionId) {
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
        return;

      case 'peer_status':
        repository.update({
          peerOnline: message.connected,
          lastEvent: createEvent(message.connected ? 'peer.connected' : 'peer.disconnected'),
        });
        await repository.publish();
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

  private ensureRelayConnected(): void {
    const { repository, connection } = this.deps;
    const { sessionId, relayUrl } = repository.current;
    if (this.sessionEngine && sessionId && !connection.isActive()) {
      connection.connect(relayUrl, sessionId);
    }
  }

  private async completeHandshake(answer: HandshakePqAnswer): Promise<void> {
    const { repository, connection } = this.deps;
    const sessionId = repository.current.sessionId;
    const keyPair = this.pendingKeyPair;
    if (!keyPair || !sessionId) {
      return;
    }

    try {
      repository.update({ status: 'handshaking' });
      await repository.publish();

      const completed = completeHandshakeOnExtension({ sessionId, keyPair, answer });

      // El par efímero inicial se destruye inmediatamente tras completar el acuerdo PQ.
      this.pendingKeyPair = null;
      this.sessionEngine = completed.engine;
      await repository.saveSessionCrypto(completed.engine.exportSerializedState());

      connection.send(completed.confirm);

      repository.update({
        status: 'paired',
        qrUri: null,
        qrExpiresAt: null,
        pairedDeviceLabel: answer.deviceLabel,
        pairedSuite: completed.engine.suite,
        peerOnline: true,
        lastEvent: createEvent('pairing.paired', {
          device: answer.deviceLabel,
          suite: KEM_SUITE_DESCRIPTORS[completed.engine.suite].displayName,
        }),
      });
      await repository.publish();
    } catch (err: unknown) {
      this.pendingKeyPair?.zeroizeSecrets();
      this.pendingKeyPair = null;
      repository.update({
        status: 'error',
        lastEvent: createEvent('pairing.failed', {
          reason: err instanceof TapKeyPassError ? err.code : 'CRYPTO_ERROR',
        }),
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
      await this.deps.onDecryptedMessage(decrypted);
    } catch {
      repository.update({ lastEvent: createEvent('injection.error') });
      await repository.publish();
    }
  }
}

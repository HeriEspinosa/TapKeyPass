/**
 * Pruebas de integración E2E reales del Servidor Relay Zero-Knowledge con Handshake PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 */

import {
  acceptHandshakeOfferOnMobile,
  completeHandshakeOnExtension,
  createHandshakePqOffer,
  createPairingQrData,
  generateExtensionHybridKeyPair,
  parsePairingQrUri,
  randomUuid,
} from '@tapkeypass/shared-crypto';
import { RelayServerMessageSchema, type RelayServerMessage } from '@tapkeypass/shared-types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { loadRelayConfig } from '../common/config.js';
import { createRelayServer, type RelayServerHandle } from '../infrastructure/server.js';

class TestWsClient {
  private readonly socket: WebSocket;
  private readonly queue: RelayServerMessage[] = [];
  private readonly waiters: ((msg: RelayServerMessage) => void)[] = [];

  private constructor(socket: WebSocket) {
    this.socket = socket;
    this.socket.on('message', (raw) => {
      const parsed = RelayServerMessageSchema.parse(JSON.parse(raw.toString('utf-8')));
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        this.queue.push(parsed);
      }
    });
  }

  public static async connect(url: string, origin?: string): Promise<TestWsClient> {
    const socket = new WebSocket(url, origin ? { headers: { Origin: origin } } : undefined);
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', (err) => reject(err));
    });
    return new TestWsClient(socket);
  }

  public send(payload: unknown): void {
    this.socket.send(JSON.stringify(payload));
  }

  public async nextMessage(timeoutMs = 3_000): Promise<RelayServerMessage> {
    const queued = this.queue.shift();
    if (queued) {
      return queued;
    }

    return new Promise<RelayServerMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Tiempo de espera agotado esperando mensaje del servidor relay.'));
      }, timeoutMs);

      this.waiters.push((msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
    });
  }

  public close(): void {
    this.socket.close();
  }
}

describe('TapKeyPass Relay Server — Enrutamiento E2E Zero-Knowledge', () => {
  let serverHandle: RelayServerHandle;
  let baseUrl: string;
  let wsUrl: string;

  beforeAll(async () => {
    const config = loadRelayConfig({
      RELAY_HOST: '127.0.0.1',
      RELAY_PORT: '0',
      RELAY_LOG_LEVEL: 'silent',
    });
    serverHandle = await createRelayServer(config);
    const address = await serverHandle.app.listen({ host: '127.0.0.1', port: 0 });
    baseUrl = address;
    wsUrl = `${address.replace('http://', 'ws://')}/ws`;
  });

  afterAll(async () => {
    await serverHandle.closeGracefully();
  });

  it('expone /health con estado operativo y métricas no sensibles', async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; zeroKnowledge: boolean };
    expect(body.status).toBe('ok');
    expect(body.zeroKnowledge).toBe(true);
  });

  it('completa handshake PQ-E2EE completo y entrega credencial en menos de 150 ms bloqueando secuestro de rol', async () => {
    const sessionId = randomUuid();
    const extKeyPair = generateExtensionHybridKeyPair();
    const { uri } = createPairingQrData({
      sessionId,
      relayUrl: wsUrl,
      keyPair: extKeyPair,
    });

    const extClient = await TestWsClient.connect(wsUrl, 'chrome-extension://abcdefghijklmnop');
    extClient.send({ type: 'join_session', sessionId, role: 'extension' });
    const extJoined = await extClient.nextMessage();
    expect(extJoined.type).toBe('session_joined');

    // La extensión publica su oferta PQ antes de que llegue el móvil (el relay la entrega al unirse el móvil)
    extClient.send(createHandshakePqOffer(sessionId, extKeyPair));

    const mobileClient = await TestWsClient.connect(wsUrl);
    mobileClient.send({ type: 'join_session', sessionId, role: 'mobile' });

    const mobileJoined = await mobileClient.nextMessage();
    expect(mobileJoined.type).toBe('session_joined');

    const receivedOffer = await mobileClient.nextMessage();
    expect(receivedOffer.type).toBe('handshake_pq_offer');

    // Extensión recibe notificación de que el móvil se conectó
    const peerStatus = await extClient.nextMessage();
    expect(peerStatus.type).toBe('peer_status');

    if (receivedOffer.type !== 'handshake_pq_offer') {
      throw new Error('Se esperaba handshake_pq_offer');
    }

    const qrPayload = parsePairingQrUri(uri);
    const mobileCrypto = acceptHandshakeOfferOnMobile({
      qrPayload,
      offer: receivedOffer,
      deviceLabel: 'Pixel Test',
    });

    mobileClient.send(mobileCrypto.answer);
    const receivedAnswer = await extClient.nextMessage();
    expect(receivedAnswer.type).toBe('handshake_pq_answer');
    if (receivedAnswer.type !== 'handshake_pq_answer') {
      throw new Error('Se esperaba handshake_pq_answer');
    }

    const extCrypto = completeHandshakeOnExtension({
      sessionId,
      keyPair: extKeyPair,
      answer: receivedAnswer,
    });
    extClient.send(extCrypto.confirm);
    const receivedConfirm = await mobileClient.nextMessage();
    expect(receivedConfirm.type).toBe('handshake_confirm');

    // Intento de secuestro por un tercer socket haciéndose pasar por el móvil
    const intruder = await TestWsClient.connect(wsUrl);
    intruder.send({ type: 'join_session', sessionId, role: 'mobile' });
    const intruderError = await intruder.nextMessage();
    expect(intruderError.type).toBe('relay_error');
    if (intruderError.type === 'relay_error') {
      expect(intruderError.code).toBe('ROLE_ALREADY_OCCUPIED');
    }
    intruder.close();

    // Medición de latencia de envío de credencial cifrada
    const startedAt = performance.now();
    const encryptedFrame = mobileCrypto.engine.encryptMessage({
      kind: 'credential_inject',
      credentialId: randomUuid(),
      serviceName: 'Outlook',
      credentialDomain: 'outlook.live.com',
      targetOrigin: 'https://outlook.live.com',
      username: 'heri@outlook.com',
      password: 'UltraFastPassword#2026',
      allowDomainOverride: false,
      sentAt: Date.now(),
    });
    mobileClient.send(encryptedFrame);

    const relayedFrame = await extClient.nextMessage();
    const latencyMs = performance.now() - startedAt;
    expect(latencyMs).toBeLessThan(150);
    expect(relayedFrame.type).toBe('encrypted_frame');

    const decrypted = extCrypto.engine.decryptFrame(relayedFrame);
    expect(decrypted.kind).toBe('credential_inject');
    if (decrypted.kind === 'credential_inject') {
      expect(decrypted.username).toBe('heri@outlook.com');
      expect(decrypted.password).toBe('UltraFastPassword#2026');
    }

    extCrypto.engine.destroy();
    mobileCrypto.engine.destroy();
    extClient.close();
    mobileClient.close();
  });
});

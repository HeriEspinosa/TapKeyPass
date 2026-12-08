/**
 * Adaptador de infraestructura Fastify 5 + WebSocket + Helmet + Rate Limit.
 * Autor: Ing. Heri Espinosa
 *
 * Implementa las defensas OWASP Top 10 de transporte:
 * - Cabeceras de seguridad endurecidas (`@fastify/helmet`).
 * - Limitación de tasa HTTP (`@fastify/rate-limit`) y WS (en `RelaySessionHub`).
 * - Validación de `Origin` contra lista blanca configurable.
 * - Validación estricta con Zod de cada trama entrante y límite duro de bytes.
 * - Redacción automática de campos sensibles en logs Pino (nunca imprime payloads ni cabeceras auth).
 */

import fastifyHelmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyWebsocket from '@fastify/websocket';
import {
  PROTOCOL_VERSION,
  RelayClientMessageSchema,
  type RelayServerMessage,
} from '@tapkeypass/shared-types';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { RawData, WebSocket } from 'ws';
import { isOriginAllowed, type RelayConfig } from '../common/config.js';
import { RelaySessionHub, type PeerSocketPort } from '../core/session-hub.js';

export interface RelayServerHandle {
  readonly app: FastifyInstance;
  readonly hub: RelaySessionHub;
  readonly closeGracefully: () => Promise<void>;
}

function rawDataToString(data: RawData): string {
  if (typeof data === 'string') {
    return data;
  }
  if (Array.isArray(data)) {
    return Buffer.concat(data).toString('utf-8');
  }
  if (data instanceof ArrayBuffer) {
    return Buffer.from(data).toString('utf-8');
  }
  return data.toString('utf-8');
}

function createPeerSocketAdapter(socket: WebSocket): PeerSocketPort {
  const socketId = randomUUID();
  return {
    id: socketId,
    sendMessage: (message: RelayServerMessage) => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify(message));
      }
    },
    closeSocket: (code: number, reason: string) => {
      if (socket.readyState === socket.OPEN || socket.readyState === socket.CONNECTING) {
        socket.close(code, reason);
      }
    },
  };
}

/**
 * Construye e inicializa el servidor Fastify listo para escuchar conexiones HTTPS/WSS o locales.
 */
export async function createRelayServer(config: RelayConfig): Promise<RelayServerHandle> {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          '*.ciphertextB64',
          '*.mlKemPublicKeyB64',
          '*.mlKemCiphertextB64',
          '*.password',
          '*.username',
        ],
        censor: '[REDACTED]',
      },
    },
    trustProxy: true,
    bodyLimit: config.maxFrameBytes,
  });

  await app.register(fastifyHelmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  });

  await app.register(fastifyRateLimit, {
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindowMs,
  });

  await app.register(fastifyWebsocket, {
    options: {
      maxPayload: config.maxFrameBytes,
      perMessageDeflate: false, // Evita amplificación tipo CRIME/BREACH sobre paquetes cifrados
    },
  });

  const hub = new RelaySessionHub({
    sessionTtlMs: config.sessionTtlMs,
    pairingTtlMs: config.pairingTtlMs,
    wsMaxMessagesPerWindow: config.wsMaxMessagesPerWindow,
    rateLimitWindowMs: config.rateLimitWindowMs,
  });

  const sweeperInterval = setInterval(() => {
    const swept = hub.sweepExpiredSessions();
    if (swept > 0) {
      app.log.info({ swept }, 'Sesiones inactivas eliminadas por TTL');
    }
  }, 30_000);
  sweeperInterval.unref();

  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'tapkeypass-relay-server',
      author: 'Ing. Heri Espinosa',
      protocolVersion: PROTOCOL_VERSION,
      zeroKnowledge: true,
      metrics: hub.getMetrics(),
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/ws', { websocket: true }, (socket, req) => {
    const originHeader = req.headers.origin;
    if (!isOriginAllowed(originHeader, config.allowedOrigins)) {
      socket.send(
        JSON.stringify({
          type: 'relay_error',
          code: 'FORBIDDEN_ORIGIN',
          message: 'El origen de la conexión no está autorizado por la política del relay.',
        } satisfies RelayServerMessage),
      );
      socket.close(1008, 'Origen no permitido');
      return;
    }

    const peerAdapter = createPeerSocketAdapter(socket);

    socket.on('message', (rawData: RawData) => {
      const payloadText = rawDataToString(rawData);
      if (Buffer.byteLength(payloadText, 'utf-8') > config.maxFrameBytes) {
        peerAdapter.sendMessage({
          type: 'relay_error',
          code: 'PAYLOAD_TOO_LARGE',
          message: 'La trama supera el tamaño máximo permitido.',
        });
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(payloadText);
      } catch {
        peerAdapter.sendMessage({
          type: 'relay_error',
          code: 'INVALID_JSON',
          message: 'La trama recibida no es un JSON válido.',
        });
        return;
      }

      const validated = RelayClientMessageSchema.safeParse(parsedJson);
      if (!validated.success) {
        peerAdapter.sendMessage({
          type: 'relay_error',
          code: 'INVALID_SCHEMA',
          message: 'El mensaje no cumple el contrato de protocolo TapKeyPass.',
        });
        return;
      }

      hub.handleClientMessage(peerAdapter, validated.data);
    });

    socket.on('close', () => {
      hub.handleDisconnect(peerAdapter.id);
    });

    socket.on('error', (err: Error) => {
      app.log.warn({ err: err.message, peerId: peerAdapter.id }, 'Error en socket de cliente');
      hub.handleDisconnect(peerAdapter.id);
    });
  });

  const closeGracefully = async (): Promise<void> => {
    clearInterval(sweeperInterval);
    await app.close();
  };

  return { app, hub, closeGracefully };
}

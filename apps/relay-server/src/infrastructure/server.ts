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
 *
 * Fase 4: monta además el buzón cifrado (`/v1/...`) con PostgreSQL (Prisma) si hay `DATABASE_URL`,
 * o en memoria para desarrollo, y una limpieza periódica de sobres, retos y tokens caducados.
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
import { randomBytes as nodeRandomBytes, randomUUID } from 'node:crypto';
import type { RawData, WebSocket } from 'ws';
import { isOriginAllowed, type RelayConfig } from '../common/config.js';
import { MailboxService } from '../core/mailbox/mailbox-service.js';
import type { MailboxRepositories, PushNotifierPort } from '../core/mailbox/ports.js';
import { RelaySessionHub, type PeerSocketPort } from '../core/session-hub.js';
import { registerMailboxRoutes } from './mailbox/mailbox-routes.js';
import { createMemoryMailboxRepositories } from './mailbox/memory-repositories.js';
import { createPrismaClient, createPrismaMailboxRepositories } from './mailbox/prisma-repositories.js';
import { DisabledPushNotifier, ExpoPushNotifier } from './mailbox/push-notifiers.js';

export interface RelayServerHandle {
  readonly app: FastifyInstance;
  readonly hub: RelaySessionHub;
  readonly mailbox: MailboxService;
  readonly closeGracefully: () => Promise<void>;
}

/** Sustituciones para pruebas (repositorios y avisos push simulados). */
export interface RelayServerOverrides {
  readonly mailboxRepositories?: MailboxRepositories;
  readonly push?: PushNotifierPort;
  readonly now?: () => number;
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
export async function createRelayServer(
  config: RelayConfig,
  overrides: RelayServerOverrides = {},
): Promise<RelayServerHandle> {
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
          '*.authKeyB64',
          '*.envelope',
          '*.backup',
          '*.token',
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

  // ─────────────────────────── Buzón cifrado (Fase 4) ───────────────────────────
  const prisma = !overrides.mailboxRepositories && config.databaseUrl ? createPrismaClient(config.databaseUrl) : null;
  const repositories =
    overrides.mailboxRepositories ?? (prisma ? createPrismaMailboxRepositories(prisma) : createMemoryMailboxRepositories());
  if (!overrides.mailboxRepositories && !prisma) {
    app.log.warn('Buzón en MEMORIA: define DATABASE_URL para persistirlo en PostgreSQL.');
  }
  const mailbox = new MailboxService({
    repositories,
    runtime: {
      now: overrides.now ?? (() => Date.now()),
      randomBytes: (length) => new Uint8Array(nodeRandomBytes(length)),
      randomUuid: () => randomUUID(),
    },
    push:
      overrides.push ?? (config.pushEnabled ? new ExpoPushNotifier(config.expoAccessToken) : new DisabledPushNotifier()),
    options: { itemTtlMs: config.mailboxItemTtlMs, maxPendingPerDevice: config.mailboxMaxPending },
    onBackgroundError: (error) => {
      app.log.warn({ err: error instanceof Error ? error.message : 'error' }, 'Aviso push no entregado');
    },
  });
  await app.register(async (scope) => {
    await registerMailboxRoutes(scope, { service: mailbox, allowedOrigins: config.allowedOrigins });
  });

  const purgeInterval = setInterval(() => {
    mailbox
      .purgeExpired()
      .then((purged) => {
        if (purged.items + purged.challenges + purged.tokens > 0) {
          app.log.info(purged, 'Buzón: elementos caducados eliminados');
        }
      })
      .catch((error: unknown) => {
        app.log.warn({ err: error instanceof Error ? error.message : 'error' }, 'Fallo al purgar el buzón');
      });
  }, config.mailboxPurgeIntervalMs);
  purgeInterval.unref();

  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'tapkeypass-relay-server',
      author: 'Ing. Heri Espinosa',
      protocolVersion: PROTOCOL_VERSION,
      zeroKnowledge: true,
      mailbox: prisma || overrides.mailboxRepositories ? 'persistent' : 'memory',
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
    clearInterval(purgeInterval);
    await app.close();
    await prisma?.$disconnect();
  };

  return { app, hub, mailbox, closeGracefully };
}

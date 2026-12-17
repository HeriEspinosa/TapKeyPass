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
 *
 * Fase 7a: proxies de confianza configurables, puerta de políticas (red permitida y horario) en
 * HTTP y WebSocket, plan del relay, suite KEM obligatoria y API de administración opcional.
 *
 * Fase 7b: organizaciones (`/v1/org/...` y `/v1/admin/orgs/...`). El plan y el rol de cada
 * dispositivo los resuelve `OrganizationService`; sin organización se aplica `RELAY_DEFAULT_PLAN`.
 *
 * Fase 7c: consola de administración con SSO (`/v1/console/...`) y enlace SSO por organización
 * (`/v1/admin/orgs/:orgId/sso`). Los ID tokens se verifican con `jose`; las sesiones caducadas se
 * purgan junto con el buzón.
 */

import fastifyHelmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyWebsocket from '@fastify/websocket';
import {
  KEM_SUITES,
  PROJECT,
  PROTOCOL_VERSION,
  RelayClientMessageSchema,
  type RelayServerMessage,
} from '@tapkeypass/shared-types';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomBytes as nodeRandomBytes, randomUUID } from 'node:crypto';
import type { RawData, WebSocket } from 'ws';
import { accessHoursFromConfig, isOriginAllowed, type RelayConfig } from '../common/config.js';
import { DeviceAdminService } from '../core/admin/device-admin-service.js';
import { ConsoleService } from '../core/console/console-service.js';
import type { ConsoleRepositories, IdTokenVerifierPort } from '../core/console/ports.js';
import { MailboxService } from '../core/mailbox/mailbox-service.js';
import { OrganizationService } from '../core/organization/organization-service.js';
import type { OrganizationRepositories } from '../core/organization/ports.js';
import { PolicyGate } from '../core/policy/policy-gate.js';
import { registerAdminRoutes } from './admin/admin-routes.js';
import { registerConsoleRoutes } from './console/console-routes.js';
import { JoseIdTokenVerifier } from './console/jose-id-token-verifier.js';
import { createMemoryConsoleRepositories } from './console/memory-repositories.js';
import { createPrismaConsoleRepositories } from './console/prisma-repositories.js';
import type { MailboxRepositories, PushNotifierPort } from '../core/mailbox/ports.js';
import { RelaySessionHub, type PeerSocketPort } from '../core/session-hub.js';
import { registerMailboxRoutes } from './mailbox/mailbox-routes.js';
import { createMemoryMailboxRepositories } from './mailbox/memory-repositories.js';
import { createPrismaClient, createPrismaMailboxRepositories } from './mailbox/prisma-repositories.js';
import { DisabledPushNotifier, ExpoPushNotifier } from './mailbox/push-notifiers.js';
import { createMemoryOrganizationRepositories } from './organization/memory-repositories.js';
import { registerOrganizationRoutes } from './organization/organization-routes.js';
import { createPrismaOrganizationRepositories } from './organization/prisma-repositories.js';
import { NetworkAllowlist } from './policy/network-allowlist.js';

export interface RelayServerHandle {
  readonly app: FastifyInstance;
  readonly hub: RelaySessionHub;
  readonly mailbox: MailboxService;
  readonly organizations: OrganizationService;
  readonly console: ConsoleService;
  readonly gate: PolicyGate;
  readonly closeGracefully: () => Promise<void>;
}

/** Sustituciones para pruebas (repositorios y avisos push simulados). */
export interface RelayServerOverrides {
  readonly mailboxRepositories?: MailboxRepositories;
  readonly push?: PushNotifierPort;
  readonly now?: () => number;
  /** Repositorios de organizaciones (por defecto, PostgreSQL si hay base de datos o memoria). */
  readonly organizationRepositories?: OrganizationRepositories;
  /** Repositorios de la consola con SSO (por defecto, PostgreSQL si hay base de datos o memoria). */
  readonly consoleRepositories?: ConsoleRepositories;
  /** Verificador de ID tokens (por defecto, `jose` contra el proveedor configurado). */
  readonly idTokenVerifier?: IdTokenVerifierPort;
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
          '*.idToken',
        ],
        censor: '[REDACTED]',
      },
    },
    // Solo los proxies configurados pueden fijar la IP del cliente con X-Forwarded-For.
    trustProxy: config.trustedProxies,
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

  const now = overrides.now ?? (() => Date.now());

  // ─────────────────────────── Políticas (Fase 7a) ───────────────────────────
  const gate = new PolicyGate(
    {
      defaultPlan: config.defaultPlan,
      requireKem1024: config.policyRequireKem1024,
      deviceApproval: config.policyDeviceApproval,
      maxDevices: config.policyMaxDevices ?? null,
      maxAutoLockMs: config.policyMaxAutoLockSeconds ? config.policyMaxAutoLockSeconds * 1_000 : null,
      accessHours: accessHoursFromConfig(config),
    },
    new NetworkAllowlist(config.policyAllowedNetworks),
  );

  const hub = new RelaySessionHub({
    sessionTtlMs: config.sessionTtlMs,
    pairingTtlMs: config.pairingTtlMs,
    wsMaxMessagesPerWindow: config.wsMaxMessagesPerWindow,
    rateLimitWindowMs: config.rateLimitWindowMs,
    requiredKemSuite: config.policyRequireKem1024 ? KEM_SUITES.HYBRID_1024 : null,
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
  const runtime = {
    now,
    randomBytes: (length: number) => new Uint8Array(nodeRandomBytes(length)),
    randomUuid: () => randomUUID(),
  };
  // ─────────────────────────── Organizaciones (Fase 7b) ───────────────────────────
  const organizations = new OrganizationService({
    organizations:
      overrides.organizationRepositories ??
      (prisma ? createPrismaOrganizationRepositories(prisma) : createMemoryOrganizationRepositories()),
    mailbox: repositories,
    runtime,
    options: { defaultPlan: config.defaultPlan, deviceApproval: config.policyDeviceApproval },
  });
  // ─────────────────────────── Consola con SSO (Fase 7c) ───────────────────────────
  const consoleService = new ConsoleService({
    repositories:
      overrides.consoleRepositories ?? (prisma ? createPrismaConsoleRepositories(prisma) : createMemoryConsoleRepositories()),
    organizations,
    verifier: overrides.idTokenVerifier ?? new JoseIdTokenVerifier(),
    runtime,
  });
  const mailbox = new MailboxService({
    repositories,
    runtime,
    push:
      overrides.push ?? (config.pushEnabled ? new ExpoPushNotifier(config.expoAccessToken) : new DisabledPushNotifier()),
    plans: organizations,
    membership: organizations,
    options: {
      itemTtlMs: config.mailboxItemTtlMs,
      maxPendingPerDevice: config.mailboxMaxPending,
      deviceApproval: config.policyDeviceApproval,
      maxDevices: config.policyMaxDevices ?? null,
    },
    onBackgroundError: (error) => {
      app.log.warn({ err: error instanceof Error ? error.message : 'error' }, 'Aviso push no entregado');
    },
  });
  const adminTokenSha256 = config.adminTokenSha256;
  await app.register(async (scope) => {
    await registerMailboxRoutes(scope, { service: mailbox, allowedOrigins: config.allowedOrigins, gate, now });
    await registerOrganizationRoutes(scope, { organizations, mailbox, gate, now });
    await registerConsoleRoutes(scope, { console: consoleService, organizations, gate, now });
    if (adminTokenSha256) {
      await registerAdminRoutes(scope, {
        admin: new DeviceAdminService({ repositories, now }),
        organizations,
        console: consoleService,
        gate,
        now,
        adminTokenSha256,
      });
    }
  });

  const purgeInterval = setInterval(() => {
    consoleService.purgeExpired().catch((error: unknown) => {
      app.log.warn({ err: error instanceof Error ? error.message : 'error' }, 'Fallo al purgar sesiones de consola');
    });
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
      // Licencia AGPL (sección 13): quien use este servicio puede obtener su código fuente.
      license: PROJECT.LICENSE_SPDX,
      source: config.sourceUrl,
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

    /** Red permitida y horario: al conectar y en cada mensaje (una sesión no sobrevive al horario). */
    const policyDenied = (): boolean => {
      if (gate.evaluate('live-channel', req.ip, now()) === null) {
        return false;
      }
      socket.send(
        JSON.stringify({
          type: 'relay_error',
          code: 'POLICY_DENIED',
          message: 'La política del relay no permite esta conexión ahora o desde esta red.',
        } satisfies RelayServerMessage),
      );
      socket.close(1008, 'Política del relay');
      return true;
    };
    if (policyDenied()) {
      return;
    }

    const peerAdapter = createPeerSocketAdapter(socket);

    socket.on('message', (rawData: RawData) => {
      if (policyDenied()) {
        return;
      }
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

  return { app, hub, mailbox, organizations, console: consoleService, gate, closeGracefully };
}

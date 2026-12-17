/**
 * Rutas HTTP del buzón cifrado (`/v1/...`) sobre Fastify 5.
 * Autor: Ing. Heri Espinosa
 *
 * - Cada cuerpo se valida con Zod antes de llegar al núcleo (respuesta 400 si no cumple).
 * - Las rutas protegidas exigen `Authorization: Bearer <token>`; el token se resuelve en el núcleo.
 * - Los errores del dominio se traducen a códigos HTTP sin filtrar detalles internos.
 * - CORS solo para los orígenes de la lista blanca (la extensión usa `chrome-extension://...`).
 * - Fase 7a: cada ruta pasa por la puerta de políticas con su tipo de operación (red permitida y
 *   horario); `GET /v1/policy` publica las políticas sin datos de usuarios.
 */

import {
  AckRequestSchema,
  AuthenticateRequestSchema,
  ChallengeRequestSchema,
  DepositRequestSchema,
  DeviceRegistrationRequestSchema,
  MAILBOX,
  PrekeyUpdateRequestSchema,
  PushTokenRequestSchema,
  RecoveryLocatorSchema,
  RecoveryUploadRequestSchema,
  TapKeyPassError,
  type TapKeyPassErrorCode,
} from '@tapkeypass/shared-types';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { isOriginAllowed } from '../../common/config.js';
import type { MailboxService } from '../../core/mailbox/mailbox-service.js';
import type { PolicyGate, RelayOperation } from '../../core/policy/policy-gate.js';

const STATUS_BY_CODE: Partial<Record<TapKeyPassErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  ENVELOPE_INVALID: 400,
  MAILBOX_AUTH_FAILED: 401,
  DEVICE_NOT_TRUSTED: 404,
  RECOVERY_NOT_FOUND: 404,
  MAILBOX_QUOTA_EXCEEDED: 429,
  DEVICE_PENDING_APPROVAL: 403,
  POLICY_DENIED: 403,
  PLAN_FEATURE_UNAVAILABLE: 403,
  ORG_INVITE_INVALID: 404,
  ORG_PERMISSION_DENIED: 403,
  ORG_ALREADY_MEMBER: 409,
  SSO_TOKEN_INVALID: 401,
  SSO_PROVIDER_UNAVAILABLE: 503,
  CONSOLE_SESSION_INVALID: 401,
  CONSOLE_ACCESS_DENIED: 403,
};

const DeviceIdParamsSchema = z.object({ deviceId: z.string().uuid() });
const BEARER_PREFIX = 'Bearer ';

class BadRequest extends Error {}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequest('La solicitud no cumple el contrato del buzón.');
  }
  return parsed.data;
}

export interface MailboxRoutesOptions {
  readonly service: MailboxService;
  readonly allowedOrigins: readonly string[];
  readonly gate: PolicyGate;
  readonly now: () => number;
}

export async function registerMailboxRoutes(app: FastifyInstance, options: MailboxRoutesOptions): Promise<void> {
  const { service, gate } = options;

  /** Aplica la política de red y horario a la operación; lanza `POLICY_DENIED` si no procede. */
  const allow = (request: FastifyRequest, operation: RelayOperation): void => {
    gate.assert(operation, request.ip, options.now());
  };

  const authenticatedDevice = async (request: FastifyRequest): Promise<string> => {
    const header = request.headers.authorization;
    if (!header || !header.startsWith(BEARER_PREFIX)) {
      throw new TapKeyPassError('MAILBOX_AUTH_FAILED', 'Falta el token de acceso.');
    }
    return service.resolveToken(header.slice(BEARER_PREFIX.length).trim());
  };

  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/v1/')) {
      return;
    }
    const origin = request.headers.origin;
    if (origin && !isOriginAllowed(origin, options.allowedOrigins)) {
      await reply.code(403).send({ error: 'FORBIDDEN_ORIGIN' });
      return;
    }
    if (origin) {
      void reply.header('Access-Control-Allow-Origin', origin);
      void reply.header('Vary', 'Origin');
      void reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      void reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
      void reply.header('Access-Control-Max-Age', '600');
    }
    if (request.method === 'OPTIONS') {
      await reply.code(204).send();
    }
  });

  app.setErrorHandler(async (error: unknown, request: FastifyRequest, reply: FastifyReply) => {
    if (error instanceof BadRequest) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    }
    if (error instanceof TapKeyPassError) {
      return reply.code(STATUS_BY_CODE[error.code] ?? 400).send({ error: error.code });
    }
    const statusCode =
      error !== null && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number'
        ? error.statusCode
        : 500;
    if (statusCode >= 500) {
      request.log.error({ err: error instanceof Error ? error.message : 'error' }, 'Error interno del buzón');
      return reply.code(500).send({ error: 'INTERNAL_ERROR' });
    }
    return reply.code(statusCode).send({ error: 'REQUEST_REJECTED' });
  });

  app.options('/v1/*', async (_request, reply) => reply.code(204).send());

  // ─────────────────────────── Dispositivos y acceso ───────────────────────────

  app.get('/v1/policy', async () => gate.document());

  app.post('/v1/devices', async (request, reply) => {
    allow(request, 'register');
    const approval = await service.registerDevice(parseBody(DeviceRegistrationRequestSchema, request.body));
    return reply.code(201).send({ ok: true, approval });
  });

  app.post('/v1/auth/challenge', async (request) => {
    allow(request, 'security');
    const body = parseBody(ChallengeRequestSchema, request.body);
    return service.issueChallenge(body.deviceId);
  });

  app.post('/v1/auth/token', async (request) => {
    allow(request, 'security');
    return service.authenticate(parseBody(AuthenticateRequestSchema, request.body));
  });

  app.put('/v1/devices/me/prekey', async (request) => {
    allow(request, 'sync');
    const deviceId = await authenticatedDevice(request);
    await service.updatePrekey(deviceId, parseBody(PrekeyUpdateRequestSchema, request.body).prekey);
    return { ok: true };
  });

  app.put('/v1/devices/me/push-token', async (request) => {
    allow(request, 'sync');
    const deviceId = await authenticatedDevice(request);
    await service.setPushToken(deviceId, parseBody(PushTokenRequestSchema, request.body).token);
    return { ok: true };
  });

  // Supresión: el relay borra este dispositivo, su cuenta anónima y sus sobres.
  app.delete('/v1/devices/me', async (request) => {
    allow(request, 'security');
    await service.eraseSelf(await authenticatedDevice(request));
    return { ok: true };
  });

  app.get('/v1/devices/:deviceId/prekey', async (request) => {
    allow(request, 'security');
    await authenticatedDevice(request);
    return service.lookupPrekey(parseBody(DeviceIdParamsSchema, request.params).deviceId);
  });

  // ─────────────────────────────── Buzón ───────────────────────────────

  app.post('/v1/mailbox', async (request, reply) => {
    const envelope = parseBody(DepositRequestSchema, request.body).envelope;
    // Revocar un vínculo es una operación de seguridad: no depende del horario.
    allow(request, envelope.kind === 'trust_revocation' ? 'security' : 'sync');
    const deviceId = await authenticatedDevice(request);
    const result = await service.depositItem(deviceId, envelope);
    return reply.code(202).send(result);
  });

  app.get('/v1/mailbox', async (request) => {
    allow(request, 'sync');
    return { items: await service.fetchPending(await authenticatedDevice(request)) };
  });

  app.post('/v1/mailbox/ack', async (request) => {
    allow(request, 'sync');
    const deviceId = await authenticatedDevice(request);
    return { removed: await service.acknowledge(deviceId, parseBody(AckRequestSchema, request.body).ids) };
  });

  // ─────────────────────────── Recuperación ───────────────────────────

  app.put('/v1/recovery', { bodyLimit: MAILBOX.MAX_RECOVERY_BYTES + 4_096 }, async (request) => {
    allow(request, 'recovery');
    const body = parseBody(RecoveryUploadRequestSchema, request.body);
    // El token es opcional: si llega, debe ser válido y el plan es el de ese teléfono.
    const deviceId = request.headers.authorization ? await authenticatedDevice(request) : null;
    await service.putRecovery({ recoveryId: body.recoveryId, authKeyB64: body.authKeyB64 }, body.backup, deviceId);
    return { ok: true };
  });

  app.post('/v1/recovery/fetch', async (request) => {
    allow(request, 'recovery');
    return { backup: await service.getRecovery(parseBody(RecoveryLocatorSchema, request.body)) };
  });

  app.post('/v1/recovery/delete', async (request) => {
    allow(request, 'recovery');
    await service.deleteRecovery(parseBody(RecoveryLocatorSchema, request.body));
    return { ok: true };
  });
}

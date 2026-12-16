/**
 * API de administración del relay (`/v1/admin/...`) para instalaciones propias (Fase 7a).
 * Autor: Ing. Heri Espinosa
 *
 * - Solo se registra si existe `RELAY_ADMIN_TOKEN_SHA256`; sin él, las rutas no existen (404).
 * - El entorno guarda el SHA-256 del token, nunca el token: quien lea la configuración no puede
 *   administrar el relay. La comparación es en tiempo constante.
 * - Pasa por la política de red (operación `admin`): con redes permitidas, la administración
 *   solo se alcanza desde ellas.
 * - Rutas:
 *   - `GET  /v1/admin/devices?approval=pending&includeRevoked=false`
 *   - `POST /v1/admin/devices/:deviceId/approve`
 *   - `POST /v1/admin/devices/:deviceId/revoke`
 *
 * La consola web con SSO de la Fase 7c usará esta misma API.
 */

import { constantTimeEqual, hashSha256, utf8ToBytes } from '@tapkeypass/shared-crypto';
import { AdminDeviceFilterSchema, TapKeyPassError } from '@tapkeypass/shared-types';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DeviceAdminService } from '../../core/admin/device-admin-service.js';
import type { PolicyGate } from '../../core/policy/policy-gate.js';

const BEARER_PREFIX = 'Bearer ';
const DeviceIdParamsSchema = z.object({ deviceId: z.string().uuid() });

export interface AdminRoutesOptions {
  readonly admin: DeviceAdminService;
  readonly gate: PolicyGate;
  readonly now: () => number;
  /** SHA-256 hexadecimal del token de administración. */
  readonly adminTokenSha256: string;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function parseOrReject<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new TapKeyPassError('VALIDATION_ERROR', 'La solicitud de administración no es válida.');
  }
  return parsed.data;
}

export async function registerAdminRoutes(app: FastifyInstance, options: AdminRoutesOptions): Promise<void> {
  const expected = utf8ToBytes(options.adminTokenSha256);

  const requireAdmin = (request: FastifyRequest): void => {
    options.gate.assert('admin', request.ip, options.now());
    const header = request.headers.authorization;
    const token = header?.startsWith(BEARER_PREFIX) ? header.slice(BEARER_PREFIX.length).trim() : '';
    const presented = utf8ToBytes(toHex(hashSha256(utf8ToBytes(token))));
    if (token.length === 0 || !constantTimeEqual(presented, expected)) {
      throw new TapKeyPassError('MAILBOX_AUTH_FAILED', 'Token de administración no válido.');
    }
  };

  app.get('/v1/admin/devices', async (request) => {
    requireAdmin(request);
    return { devices: await options.admin.listDevices(parseOrReject(AdminDeviceFilterSchema, request.query)) };
  });

  app.post('/v1/admin/devices/:deviceId/approve', async (request) => {
    requireAdmin(request);
    const { deviceId } = parseOrReject(DeviceIdParamsSchema, request.params);
    return { device: await options.admin.approveDevice(deviceId) };
  });

  app.post('/v1/admin/devices/:deviceId/revoke', async (request) => {
    requireAdmin(request);
    const { deviceId } = parseOrReject(DeviceIdParamsSchema, request.params);
    return { device: await options.admin.revokeDevice(deviceId) };
  });
}

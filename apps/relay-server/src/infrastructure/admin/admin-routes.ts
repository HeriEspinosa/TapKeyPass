/**
 * API de administración del relay (`/v1/admin/...`) para el operador de la instalación.
 * Autor: Ing. Heri Espinosa
 *
 * - Solo se registra si existe `RELAY_ADMIN_TOKEN_SHA256`; sin él, las rutas no existen (404).
 * - El entorno guarda el SHA-256 del token, nunca el token: quien lea la configuración no puede
 *   administrar el relay. La comparación es en tiempo constante.
 * - Pasa por la política de red (operación `admin`): con redes permitidas, la administración
 *   solo se alcanza desde ellas.
 *
 * Dispositivos (Fase 7a):
 *   - `GET  /v1/admin/devices?approval=pending&includeRevoked=false`
 *   - `POST /v1/admin/devices/:deviceId/approve`
 *   - `POST /v1/admin/devices/:deviceId/revoke`
 *
 * Organizaciones (Fase 7b). El operador es el único que crea organizaciones y cambia su plan:
 *   - `POST /v1/admin/orgs`, `GET /v1/admin/orgs`, `PUT /v1/admin/orgs/:orgId`
 *   - `POST|GET /v1/admin/orgs/:orgId/invites`, `DELETE /v1/admin/orgs/:orgId/invites/:inviteId`
 *   - `GET /v1/admin/orgs/:orgId/members`, `PUT .../members/:memberId/role`, `DELETE .../members/:memberId`
 *   - `GET /v1/admin/orgs/:orgId/audit?afterSeq=&limit=`, `GET /v1/admin/orgs/:orgId/audit/verify`
 *
 * Inicio de sesión único de la consola (Fase 7c):
 *   - `PUT|GET|DELETE /v1/admin/orgs/:orgId/sso`: enlaza la organización con su proveedor de
 *     identidad (emisor, client_id, claim de grupos y concesiones de rol).
 * La consola web (`apps/console`) no usa esta API: tiene la suya (`/v1/console/...`), con el
 * acceso de cada persona calculado a partir de su ID token.
 */

import { constantTimeEqual, hashSha256, utf8ToBytes } from '@tapkeypass/shared-crypto';
import {
  AdminDeviceFilterSchema,
  AuditListQuerySchema,
  OrgInviteCreateRequestSchema,
  OrgRoleUpdateRequestSchema,
  OrgSsoConfigSchema,
  OrganizationCreateRequestSchema,
  OrganizationUpdateRequestSchema,
  TapKeyPassError,
} from '@tapkeypass/shared-types';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DeviceAdminService } from '../../core/admin/device-admin-service.js';
import type { ConsoleService } from '../../core/console/console-service.js';
import type { OrgActor, OrganizationService } from '../../core/organization/organization-service.js';
import type { PolicyGate } from '../../core/policy/policy-gate.js';
import { bearerToken, parseOrReject } from '../http/request-helpers.js';

const DeviceIdParamsSchema = z.object({ deviceId: z.string().uuid() });
const OrgParamsSchema = z.object({ orgId: z.string().uuid() });
const OrgInviteParamsSchema = OrgParamsSchema.extend({ inviteId: z.string().uuid() });
const OrgMemberParamsSchema = OrgParamsSchema.extend({ memberId: z.string().uuid() });

export interface AdminRoutesOptions {
  readonly admin: DeviceAdminService;
  readonly organizations: OrganizationService;
  readonly console: ConsoleService;
  readonly gate: PolicyGate;
  readonly now: () => number;
  /** SHA-256 hexadecimal del token de administración. */
  readonly adminTokenSha256: string;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function registerAdminRoutes(app: FastifyInstance, options: AdminRoutesOptions): Promise<void> {
  const expected = utf8ToBytes(options.adminTokenSha256);
  const { organizations } = options;

  const requireAdmin = (request: FastifyRequest): void => {
    options.gate.assert('admin', request.ip, options.now());
    const token = bearerToken(request);
    const presented = utf8ToBytes(toHex(hashSha256(utf8ToBytes(token))));
    if (token.length === 0 || !constantTimeEqual(presented, expected)) {
      throw new TapKeyPassError('MAILBOX_AUTH_FAILED', 'Token de administración no válido.');
    }
  };

  /** Operador actuando sobre la organización de la ruta. */
  const operatorOn = (request: FastifyRequest): Extract<OrgActor, { type: 'operator' }> => {
    requireAdmin(request);
    return { type: 'operator', orgId: parseOrReject(OrgParamsSchema, request.params).orgId };
  };

  // ───────────────────────────── Dispositivos ─────────────────────────────

  app.get('/v1/admin/devices', async (request) => {
    requireAdmin(request);
    return { devices: await options.admin.listDevices(parseOrReject(AdminDeviceFilterSchema, request.query)) };
  });

  app.post('/v1/admin/devices/:deviceId/approve', async (request) => {
    requireAdmin(request);
    const { deviceId } = parseOrReject(DeviceIdParamsSchema, request.params);
    const device = await options.admin.approveDevice(deviceId);
    await organizations.recordOperatorDeviceAction(deviceId, 'device_approved');
    return { device };
  });

  app.post('/v1/admin/devices/:deviceId/revoke', async (request) => {
    requireAdmin(request);
    const { deviceId } = parseOrReject(DeviceIdParamsSchema, request.params);
    const device = await options.admin.revokeDevice(deviceId);
    await organizations.recordOperatorDeviceAction(deviceId, 'device_revoked');
    return { device };
  });

  // ───────────────────────────── Organizaciones ─────────────────────────────

  app.post('/v1/admin/orgs', async (request, reply) => {
    requireAdmin(request);
    const organization = await organizations.createOrganization(parseOrReject(OrganizationCreateRequestSchema, request.body));
    return reply.code(201).send({ organization });
  });

  app.get('/v1/admin/orgs', async (request) => {
    requireAdmin(request);
    return { organizations: await organizations.listOrganizations() };
  });

  app.put('/v1/admin/orgs/:orgId', async (request) => {
    requireAdmin(request);
    const { orgId } = parseOrReject(OrgParamsSchema, request.params);
    const patch = parseOrReject(OrganizationUpdateRequestSchema, request.body);
    return { organization: await organizations.updateOrganization(orgId, patch) };
  });

  app.post('/v1/admin/orgs/:orgId/invites', async (request, reply) => {
    const actor = operatorOn(request);
    const created = await organizations.createInvite(actor, parseOrReject(OrgInviteCreateRequestSchema, request.body));
    return reply.code(201).send(created);
  });

  app.get('/v1/admin/orgs/:orgId/invites', async (request) => ({ invites: await organizations.listInvites(operatorOn(request)) }));

  app.delete('/v1/admin/orgs/:orgId/invites/:inviteId', async (request) => {
    const actor = operatorOn(request);
    const { inviteId } = parseOrReject(OrgInviteParamsSchema, request.params);
    await organizations.revokeInvite(actor, inviteId);
    return { ok: true };
  });

  app.get('/v1/admin/orgs/:orgId/members', async (request) => ({ members: await organizations.listMembers(operatorOn(request)) }));

  app.put('/v1/admin/orgs/:orgId/members/:memberId/role', async (request) => {
    const actor = operatorOn(request);
    const { memberId } = parseOrReject(OrgMemberParamsSchema, request.params);
    const { role } = parseOrReject(OrgRoleUpdateRequestSchema, request.body);
    return { member: await organizations.setMemberRole(actor, memberId, role) };
  });

  app.delete('/v1/admin/orgs/:orgId/members/:memberId', async (request) => {
    const actor = operatorOn(request);
    const { memberId } = parseOrReject(OrgMemberParamsSchema, request.params);
    await organizations.removeMember(actor, memberId);
    return { ok: true };
  });

  app.get('/v1/admin/orgs/:orgId/audit', async (request) => {
    const actor = operatorOn(request);
    const { afterSeq, limit } = parseOrReject(AuditListQuerySchema, request.query);
    return organizations.auditLog(actor, afterSeq, limit);
  });

  app.get('/v1/admin/orgs/:orgId/audit/verify', async (request) => organizations.verifyAudit(operatorOn(request)));

  // ───────────────────────────── SSO de la consola (Fase 7c) ─────────────────────────────

  app.put('/v1/admin/orgs/:orgId/sso', async (request) => {
    const { orgId } = operatorOn(request);
    return { sso: await options.console.configureSso(orgId, parseOrReject(OrgSsoConfigSchema, request.body)) };
  });

  app.get('/v1/admin/orgs/:orgId/sso', async (request) => ({ sso: await options.console.getSso(operatorOn(request).orgId) }));

  app.delete('/v1/admin/orgs/:orgId/sso', async (request) => {
    await options.console.removeSso(operatorOn(request).orgId);
    return { ok: true };
  });
}

/**
 * Rutas de organización para los dispositivos (`/v1/org/...`). Fase 7b.
 * Autor: Ing. Heri Espinosa
 *
 * Sin token (petición firmada por el dispositivo, válida aunque esté pendiente de aprobación):
 * - `POST /v1/org/enroll`  unirse con un código de invitación (solo teléfonos).
 * - `POST /v1/org/attach`  sumarse con la atestación de un teléfono del miembro.
 *
 * Con token del dispositivo (`Authorization: Bearer <token>`):
 * - `GET    /v1/org/me`                         organización y ficha propia (o `null`).
 * - `POST   /v1/org/leave`                      salir (desde un teléfono).
 * - `PUT    /v1/org/name`                       renombrar (solo dueños).
 * - `POST   /v1/org/invites`, `GET /v1/org/invites`, `DELETE /v1/org/invites/:inviteId`
 * - `GET    /v1/org/members`, `PUT /v1/org/members/:memberId/role`, `DELETE /v1/org/members/:memberId`
 * - `GET    /v1/org/audit?afterSeq=&limit=`, `GET /v1/org/audit/verify`
 *
 * Cada ruta pasa por la puerta de políticas. Quitar a alguien y salir son operaciones de
 * seguridad: se permiten también fuera de horario.
 */

import {
  AuditListQuerySchema,
  OrgAttachRequestSchema,
  OrgEnrollRequestSchema,
  OrgInviteCreateRequestSchema,
  OrgRenameRequestSchema,
  OrgRoleUpdateRequestSchema,
} from '@tapkeypass/shared-types';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { MailboxService } from '../../core/mailbox/mailbox-service.js';
import type { OrgActor, OrganizationService } from '../../core/organization/organization-service.js';
import type { PolicyGate, RelayOperation } from '../../core/policy/policy-gate.js';
import { bearerToken, parseOrReject } from '../http/request-helpers.js';

const InviteParamsSchema = z.object({ inviteId: z.string().uuid() });
const MemberParamsSchema = z.object({ memberId: z.string().uuid() });

export interface OrganizationRoutesOptions {
  readonly organizations: OrganizationService;
  readonly mailbox: MailboxService;
  readonly gate: PolicyGate;
  readonly now: () => number;
}

export async function registerOrganizationRoutes(app: FastifyInstance, options: OrganizationRoutesOptions): Promise<void> {
  const { organizations, gate } = options;

  const allow = (request: FastifyRequest, operation: RelayOperation): void => {
    gate.assert(operation, request.ip, options.now());
  };

  /** Dispositivo autenticado por token, tras aplicar la política de la operación. */
  const device = async (request: FastifyRequest, operation: RelayOperation): Promise<OrgActor & { type: 'device' }> => {
    allow(request, operation);
    return { type: 'device', deviceId: await options.mailbox.resolveToken(bearerToken(request)) };
  };

  app.post('/v1/org/enroll', async (request, reply) => {
    allow(request, 'register');
    const membership = await organizations.enroll(parseOrReject(OrgEnrollRequestSchema, request.body));
    return reply.code(201).send({ membership });
  });

  app.post('/v1/org/attach', async (request) => {
    allow(request, 'register');
    return { membership: await organizations.attach(parseOrReject(OrgAttachRequestSchema, request.body)) };
  });

  app.get('/v1/org/me', async (request) => {
    const actor = await device(request, 'sync');
    return { membership: await organizations.membership(actor.deviceId) };
  });

  app.post('/v1/org/leave', async (request) => {
    const actor = await device(request, 'security');
    await organizations.leave(actor.deviceId);
    return { ok: true };
  });

  app.put('/v1/org/name', async (request) => {
    const actor = await device(request, 'sync');
    const { name } = parseOrReject(OrgRenameRequestSchema, request.body);
    return { organization: await organizations.renameOrganization(actor, name) };
  });

  app.post('/v1/org/invites', async (request, reply) => {
    const actor = await device(request, 'sync');
    const created = await organizations.createInvite(actor, parseOrReject(OrgInviteCreateRequestSchema, request.body));
    return reply.code(201).send(created);
  });

  app.get('/v1/org/invites', async (request) => {
    const actor = await device(request, 'sync');
    return { invites: await organizations.listInvites(actor) };
  });

  app.delete('/v1/org/invites/:inviteId', async (request) => {
    const actor = await device(request, 'security');
    const { inviteId } = parseOrReject(InviteParamsSchema, request.params);
    await organizations.revokeInvite(actor, inviteId);
    return { ok: true };
  });

  app.get('/v1/org/members', async (request) => {
    const actor = await device(request, 'sync');
    return { members: await organizations.listMembers(actor) };
  });

  app.put('/v1/org/members/:memberId/role', async (request) => {
    const actor = await device(request, 'sync');
    const { memberId } = parseOrReject(MemberParamsSchema, request.params);
    const { role } = parseOrReject(OrgRoleUpdateRequestSchema, request.body);
    return { member: await organizations.setMemberRole(actor, memberId, role) };
  });

  app.delete('/v1/org/members/:memberId', async (request) => {
    const actor = await device(request, 'security');
    const { memberId } = parseOrReject(MemberParamsSchema, request.params);
    await organizations.removeMember(actor, memberId);
    return { ok: true };
  });

  app.get('/v1/org/audit', async (request) => {
    const actor = await device(request, 'sync');
    const { afterSeq, limit } = parseOrReject(AuditListQuerySchema, request.query);
    return organizations.auditLog(actor, afterSeq, limit);
  });

  app.get('/v1/org/audit/verify', async (request) => {
    const actor = await device(request, 'sync');
    return organizations.verifyAudit(actor);
  });
}

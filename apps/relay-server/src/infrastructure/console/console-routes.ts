/**
 * Rutas de la consola de administración con SSO (`/v1/console/...`). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * Las llama el SERVIDOR de la consola (patrón «backend para el frontend»), nunca el navegador:
 * por eso no hay CORS y el token de sesión viaja solo entre servidores.
 *
 * Sesión:
 * - `POST   /v1/console/session`  canjea un ID token por una sesión (límite de tasa propio).
 * - `GET    /v1/console/session`  quién soy y a qué organizaciones tengo acceso hoy.
 * - `DELETE /v1/console/session`  cerrar sesión.
 *
 * Organización (`Authorization: Bearer <token de sesión>`; el rol se recalcula en cada llamada):
 * - `GET|POST /v1/console/orgs/:orgId/invites`, `DELETE .../invites/:inviteId`
 * - `GET /v1/console/orgs/:orgId/members`, `PUT .../members/:memberId/role`, `DELETE .../members/:memberId`
 * - `GET /v1/console/orgs/:orgId/audit?afterSeq=&limit=`
 *
 * Todas pasan por la política de red del relay con la operación `admin`: con redes permitidas,
 * la consola solo se alcanza desde ellas.
 */

import {
  AuditListQuerySchema,
  ConsoleSessionRequestSchema,
  OrgInviteCreateRequestSchema,
  OrgRoleUpdateRequestSchema,
} from '@tapkeypass/shared-types';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ConsoleActor, ConsoleService } from '../../core/console/console-service.js';
import type { OrganizationService } from '../../core/organization/organization-service.js';
import type { PolicyGate } from '../../core/policy/policy-gate.js';
import { bearerToken, parseOrReject } from '../http/request-helpers.js';

const OrgParamsSchema = z.object({ orgId: z.string().uuid() });
const OrgInviteParamsSchema = OrgParamsSchema.extend({ inviteId: z.string().uuid() });
const OrgMemberParamsSchema = OrgParamsSchema.extend({ memberId: z.string().uuid() });

/** Canjes de ID token por minuto y por IP (más estricto que el límite general del relay). */
const SIGN_IN_RATE_LIMIT = { max: 20, timeWindow: 60_000 };

export interface ConsoleRoutesOptions {
  readonly console: ConsoleService;
  readonly organizations: OrganizationService;
  readonly gate: PolicyGate;
  readonly now: () => number;
}

export async function registerConsoleRoutes(app: FastifyInstance, options: ConsoleRoutesOptions): Promise<void> {
  const { organizations } = options;

  const allow = (request: FastifyRequest): void => {
    options.gate.assert('admin', request.ip, options.now());
  };

  /** Persona de la consola actuando sobre la organización de la ruta. */
  const actorOn = async (request: FastifyRequest): Promise<ConsoleActor> => {
    allow(request);
    const { orgId } = parseOrReject(OrgParamsSchema, request.params);
    return options.console.actorFor(bearerToken(request), orgId);
  };

  app.post('/v1/console/session', { config: { rateLimit: SIGN_IN_RATE_LIMIT } }, async (request, reply) => {
    allow(request);
    const { idToken } = parseOrReject(ConsoleSessionRequestSchema, request.body);
    return reply.code(201).send(await options.console.signIn(idToken));
  });

  app.get('/v1/console/session', async (request) => {
    allow(request);
    return options.console.session(bearerToken(request));
  });

  app.delete('/v1/console/session', async (request) => {
    allow(request);
    await options.console.signOut(bearerToken(request));
    return { ok: true };
  });

  app.get('/v1/console/orgs/:orgId/invites', async (request) => ({
    invites: await organizations.listInvites(await actorOn(request)),
  }));

  app.post('/v1/console/orgs/:orgId/invites', async (request, reply) => {
    const actor = await actorOn(request);
    const created = await organizations.createInvite(actor, parseOrReject(OrgInviteCreateRequestSchema, request.body));
    return reply.code(201).send(created);
  });

  app.delete('/v1/console/orgs/:orgId/invites/:inviteId', async (request) => {
    const actor = await actorOn(request);
    const { inviteId } = parseOrReject(OrgInviteParamsSchema, request.params);
    await organizations.revokeInvite(actor, inviteId);
    return { ok: true };
  });

  app.get('/v1/console/orgs/:orgId/members', async (request) => ({
    members: await organizations.listMembers(await actorOn(request)),
  }));

  app.put('/v1/console/orgs/:orgId/members/:memberId/role', async (request) => {
    const actor = await actorOn(request);
    const { memberId } = parseOrReject(OrgMemberParamsSchema, request.params);
    const { role } = parseOrReject(OrgRoleUpdateRequestSchema, request.body);
    return { member: await organizations.setMemberRole(actor, memberId, role) };
  });

  app.delete('/v1/console/orgs/:orgId/members/:memberId', async (request) => {
    const actor = await actorOn(request);
    const { memberId } = parseOrReject(OrgMemberParamsSchema, request.params);
    await organizations.removeMember(actor, memberId);
    return { ok: true };
  });

  app.get('/v1/console/orgs/:orgId/audit', async (request) => {
    const actor = await actorOn(request);
    const { afterSeq, limit } = parseOrReject(AuditListQuerySchema, request.query);
    return organizations.auditLog(actor, afterSeq, limit);
  });
}

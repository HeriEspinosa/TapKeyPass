'use server';
/**
 * Acciones de servidor de la consola (mutaciones), con validación estricta de Zod.
 * Autor: Ing. Heri Espinosa
 *
 * Cada acción:
 * 1. Valida su entrada con Zod (dato externo: llega del navegador).
 * 2. Toma el token de sesión de la cookie `HttpOnly` (el navegador nunca lo ve).
 * 3. Llama al relay, que vuelve a comprobar el rol de la persona en esa organización.
 * 4. Devuelve `{ ok: true, ... }` o `{ ok: false, error }` con una clave de texto, nunca la
 *    respuesta cruda del relay.
 * Next.js comprueba que las acciones lleguen desde el propio origen (protección CSRF).
 */
import { ORGANIZATION_LIMITS, OrgRoleSchema } from '@tapkeypass/shared-types';
import { z } from 'zod';
import { buildAuditReport, parseCheckpointFile, CHECKPOINT_MAX_CHARS, type AuditStatus } from '../../../../core/audit-report';
import { errorKeyFor, type ConsoleErrorKey } from '../../../../core/relay-errors';
import { fetchAllAuditEvents, readSessionToken, relayApi } from '../../../../infrastructure/console-server';
import { RelayConsoleError } from '../../../../infrastructure/relay-console-api';

export interface ActionFailure {
  readonly ok: false;
  readonly error: ConsoleErrorKey;
}
export type ActionResult<T extends object = object> = ({ readonly ok: true } & T) | ActionFailure;

const UUID = z.string().uuid();
const InviteInputSchema = z.object({
  orgId: UUID,
  role: OrgRoleSchema,
  ttlHours: z.coerce.number().int().min(1).max(ORGANIZATION_LIMITS.INVITE_MAX_TTL_HOURS),
});
const InviteRefSchema = z.object({ orgId: UUID, inviteId: UUID });
const MemberRoleSchema = z.object({ orgId: UUID, memberId: UUID, role: OrgRoleSchema });
const MemberRefSchema = z.object({ orgId: UUID, memberId: UUID });
const CheckpointInputSchema = z.object({ orgId: UUID, text: z.string().max(CHECKPOINT_MAX_CHARS) });

function failure(error: unknown): ActionFailure {
  return { ok: false, error: error instanceof RelayConsoleError ? errorKeyFor(error.code) : 'unexpected' };
}

/** Ejecuta `run` con el token de sesión y una entrada ya validada. */
async function withSession<I, T extends object>(
  schema: z.ZodType<I>,
  input: unknown,
  run: (token: string, value: I) => Promise<T>,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'invalidRequest' };
  }
  const token = await readSessionToken();
  if (!token) {
    return { ok: false, error: 'sessionExpired' };
  }
  try {
    return { ok: true, ...(await run(token, parsed.data)) };
  } catch (error) {
    return failure(error);
  }
}

export async function createInviteAction(input: unknown): Promise<ActionResult<{ code: string; expiresAt: number }>> {
  return withSession(InviteInputSchema, input, async (token, { orgId, role, ttlHours }) => {
    const created = await relayApi().createInvite(token, orgId, role, ttlHours);
    return { code: created.code, expiresAt: created.invite.expiresAt };
  });
}

export async function revokeInviteAction(input: unknown): Promise<ActionResult> {
  return withSession(InviteRefSchema, input, async (token, { orgId, inviteId }) => {
    await relayApi().revokeInvite(token, orgId, inviteId);
    return {};
  });
}

export async function setMemberRoleAction(input: unknown): Promise<ActionResult> {
  return withSession(MemberRoleSchema, input, async (token, { orgId, memberId, role }) => {
    await relayApi().setMemberRole(token, orgId, memberId, role);
    return {};
  });
}

export async function removeMemberAction(input: unknown): Promise<ActionResult> {
  return withSession(MemberRefSchema, input, async (token, { orgId, memberId }) => {
    await relayApi().removeMember(token, orgId, memberId);
    return {};
  });
}

export type CheckpointCheck =
  | { readonly kind: 'file'; readonly reason: 'invalid' | 'other_org' }
  | { readonly kind: 'chain'; readonly status: AuditStatus; readonly seq: number };

/** Comprueba un punto de control subido por la persona contra la cadena actual (verificada aquí). */
export async function checkCheckpointAction(input: unknown): Promise<ActionResult<{ result: CheckpointCheck }>> {
  return withSession(CheckpointInputSchema, input, async (token, { orgId, text }) => {
    const parsed = parseCheckpointFile(text, orgId);
    if (!parsed.ok) {
      return { result: { kind: 'file', reason: parsed.reason } };
    }
    const events = await fetchAllAuditEvents(relayApi(), token, orgId);
    const report = buildAuditReport(orgId, events, parsed.checkpoint);
    const seq = report.status === 'broken' ? (report.brokenAtSeq ?? 0) : (report.mismatchAtSeq ?? parsed.checkpoint.seq);
    return { result: { kind: 'chain', status: report.status, seq } };
  });
}

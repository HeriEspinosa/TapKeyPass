/**
 * Contratos de organizaciones, miembros, invitaciones y auditoría del relay (Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Modelo:
 * - Una **organización** tiene un plan y, opcionalmente, un máximo de dispositivos por persona.
 * - Un **miembro** es una persona. Su ancla es su teléfono (donde vive la bóveda): el teléfono se
 *   une con un código de invitación de un solo uso, y ese código cuenta como aprobación.
 * - Los demás dispositivos de la persona (navegadores y teléfonos vinculados) se suman con una
 *   **atestación** firmada por un teléfono del miembro. El dispositivo que se suma presenta esa
 *   atestación y firma la petición: hacen falta los dos, así nadie se apropia del dispositivo de
 *   otro.
 * - **Roles**: `owner` (todo), `admin` (invita y gestiona a miembros y lectores), `member` (usa el
 *   plan) y `viewer` (como `member`, pero no puede compartir espacios).
 * - **Auditoría**: solo metadatos (quién, qué, cuándo y sobre qué miembro o dispositivo), sin IPs
 *   ni contenido, encadenados con SHA-256 para detectar borrados o alteraciones.
 *
 * El relay sigue sin ver el contenido de nada: solo agrupa dispositivos por persona y organización.
 */

import { z } from 'zod';
import { MAILBOX, base64UrlLengthOf } from '../common/constants.js';
import { PlanIdSchema, type PlanId } from '../core/plans.js';
import { DevicePlatformSchema, HybridSignatureSchema, type DevicePlatform } from './device-trust.js';
import { DeviceApprovalSchema } from './relay-policy.js';
import type { MailboxItemKind } from './mailbox.js';

export const ORG_ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export const OrgRoleSchema = z.enum(ORG_ROLES);
export type OrgRole = z.infer<typeof OrgRoleSchema>;

export const ORGANIZATION_LIMITS = {
  NAME_MAX_CHARS: 80,
  LABEL_MAX_CHARS: 64,
  /** 128 bits de azar: el código se teclea o se pega una sola vez. */
  INVITE_CODE_BYTES: 16,
  INVITE_DEFAULT_TTL_HOURS: 72,
  INVITE_MAX_TTL_HOURS: 720,
  /** Una atestación viaja por el buzón: vale lo mismo que un sobre (14 días). */
  ATTESTATION_MAX_AGE_MS: MAILBOX.ITEM_TTL_MS,
  /** Margen para relojes adelantados en peticiones firmadas. */
  CLOCK_SKEW_MS: 5 * 60_000,
  MAX_DEVICES_PER_MEMBER: 50,
  AUDIT_PAGE_SIZE: 200,
  /** Hash anterior del primer evento de cada organización. */
  AUDIT_GENESIS_HASH: '0'.repeat(64),
} as const;

/** Límite de dispositivos por persona que impone cada plan (`null`: sin límite propio). */
export const PLAN_DEVICE_LIMITS: Readonly<Record<PlanId, Readonly<Record<DevicePlatform, number>> | null>> = {
  free: { browser_extension: 1, mobile: 1 },
  plus: null,
  teams: null,
  enterprise: null,
};

/**
 * Máximo de personas activas por organización según su plan (`null`: sin límite propio).
 * Plus es individual: una compra de Plus es una organización de UNA persona, con todos sus
 * dispositivos. Así el relay agrupa el teléfono y los navegadores de esa persona con el mismo
 * mecanismo auditado de las organizaciones (invitación de un solo uso + atestaciones).
 */
export const PLAN_MEMBER_LIMITS: Readonly<Record<PlanId, number | null>> = {
  free: null,
  plus: 1,
  teams: null,
  enterprise: null,
};

/**
 * ¿El plan contratado de la organización sigue vigente en `nowMs`? Sin fecha de caducidad
 * (`planExpiresAt = null`) no caduca nunca. Al caducar, el relay aplica su plan por defecto.
 */
export function isOrgPlanActive(organization: Pick<Organization, 'planExpiresAt'>, nowMs: number): boolean {
  return organization.planExpiresAt === null || organization.planExpiresAt > nowMs;
}

/**
 * Tipos de sobre que un rol no puede enviar. El lector no puede invitar a nadie a un espacio
 * ni entregar su clave; sí puede responder a una invitación y salir de un espacio.
 */
export const ORG_ROLE_BLOCKED_KINDS: Readonly<Record<OrgRole, readonly MailboxItemKind[]>> = {
  owner: [],
  admin: [],
  member: [],
  viewer: ['workspace_invite', 'workspace_grant'],
};

/** Roles que cada rol puede asignar (invitar o cambiar). El operador del relay puede todos. */
export const ORG_ASSIGNABLE_ROLES: Readonly<Record<OrgRole, readonly OrgRole[]>> = {
  owner: ['owner', 'admin', 'member', 'viewer'],
  admin: ['member', 'viewer'],
  member: [],
  viewer: [],
};

/** ¿Puede `actor` gestionar (cambiar de rol o quitar) a alguien con rol `target`? */
export function canManageOrgRole(actor: OrgRole, target: OrgRole): boolean {
  return ORG_ASSIGNABLE_ROLES[actor].includes(target);
}

/** ¿El rol tiene funciones de administración (invitar, ver miembros y auditoría)? */
export function isOrgManager(role: OrgRole): boolean {
  return ORG_ASSIGNABLE_ROLES[role].length > 0;
}

// Caracteres de control, separadores de línea Unicode y marcas bidireccionales: un nombre visible
// nunca debe poder romper una interfaz ni disfrazar otro texto.
// eslint-disable-next-line no-control-regex
const UNSAFE_DISPLAY_CHARS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

/** Texto visible (nombre de la organización o de la persona) normalizado y sin caracteres de control. */
export function displayTextSchema(maxChars: number) {
  return z
    .string()
    .transform((value) => value.normalize('NFC').trim())
    .pipe(
      z
        .string()
        .min(1)
        .max(maxChars)
        .refine((value) => !UNSAFE_DISPLAY_CHARS.test(value), 'Contiene caracteres no permitidos'),
    );
}

export const OrgNameSchema = displayTextSchema(ORGANIZATION_LIMITS.NAME_MAX_CHARS);
export const MemberLabelSchema = displayTextSchema(ORGANIZATION_LIMITS.LABEL_MAX_CHARS);
export const OrgInviteCodeSchema = z
  .string()
  .trim()
  .regex(new RegExp(`^[A-Za-z0-9_-]{${base64UrlLengthOf(ORGANIZATION_LIMITS.INVITE_CODE_BYTES)}}$`));

const MaxDevicesPerMemberSchema = z.number().int().min(1).max(ORGANIZATION_LIMITS.MAX_DEVICES_PER_MEMBER);
const HEX_SHA256 = z.string().regex(/^[0-9a-f]{64}$/);
const UUID = z.string().uuid();
const TIMESTAMP = z.number().int().positive();

// ───────────────────────────── Vistas ─────────────────────────────

export const OrganizationSchema = z.object({
  orgId: UUID,
  name: z.string().min(1).max(ORGANIZATION_LIMITS.NAME_MAX_CHARS),
  plan: PlanIdSchema,
  maxDevicesPerMember: MaxDevicesPerMemberSchema.nullable(),
  createdAt: TIMESTAMP,
  /**
   * Fin del periodo pagado del plan (suscripciones), o `null` si no caduca. Un relay anterior a
   * este campo no lo envía: se interpreta como `null`.
   */
  planExpiresAt: TIMESTAMP.nullable().default(null),
});
export type Organization = z.infer<typeof OrganizationSchema>;

export const OrgMemberDeviceSchema = z.object({
  deviceId: UUID,
  platform: DevicePlatformSchema,
  approval: DeviceApprovalSchema,
  lastSeenAt: TIMESTAMP,
  revokedAt: TIMESTAMP.nullable(),
});
export type OrgMemberDevice = z.infer<typeof OrgMemberDeviceSchema>;

export const OrgMemberSchema = z.object({
  memberId: UUID,
  role: OrgRoleSchema,
  label: z.string().min(1).max(ORGANIZATION_LIMITS.LABEL_MAX_CHARS),
  /** Teléfono con el que la persona se unió (firma las atestaciones de sus demás dispositivos). */
  primaryDeviceId: UUID,
  joinedAt: TIMESTAMP,
  removedAt: TIMESTAMP.nullable(),
  devices: z.array(OrgMemberDeviceSchema),
});
export type OrgMember = z.infer<typeof OrgMemberSchema>;

export const OrgMembershipSchema = z.object({
  organization: OrganizationSchema,
  member: OrgMemberSchema,
});
export type OrgMembership = z.infer<typeof OrgMembershipSchema>;

export const OrgMembershipResponseSchema = z.object({ membership: OrgMembershipSchema.nullable() });
export const OrgMemberListResponseSchema = z.object({ members: z.array(OrgMemberSchema) });
export const OrganizationListResponseSchema = z.object({ organizations: z.array(OrganizationSchema) });

export const OrgInviteSchema = z.object({
  inviteId: UUID,
  role: OrgRoleSchema,
  createdAt: TIMESTAMP,
  expiresAt: TIMESTAMP,
});
export type OrgInvite = z.infer<typeof OrgInviteSchema>;

/** Respuesta al crear una invitación: el código se muestra una sola vez (el relay guarda su hash). */
export const OrgInviteCreatedSchema = z.object({ invite: OrgInviteSchema, code: OrgInviteCodeSchema });
export type OrgInviteCreated = z.infer<typeof OrgInviteCreatedSchema>;
export const OrgInviteListResponseSchema = z.object({ invites: z.array(OrgInviteSchema) });

// ───────────────────────────── Peticiones ─────────────────────────────

export const OrganizationCreateRequestSchema = z.object({
  name: OrgNameSchema,
  plan: PlanIdSchema,
  maxDevicesPerMember: MaxDevicesPerMemberSchema.nullable().default(null),
  planExpiresAt: TIMESTAMP.nullable().default(null),
});
export type OrganizationCreateRequest = z.infer<typeof OrganizationCreateRequestSchema>;

/**
 * Cambios del operador del relay (el plan es comercial: solo lo cambia el operador). Renovar una
 * suscripción es mover `planExpiresAt`; `null` la deja sin caducidad.
 */
export const OrganizationUpdateRequestSchema = z
  .object({
    name: OrgNameSchema.optional(),
    plan: PlanIdSchema.optional(),
    maxDevicesPerMember: MaxDevicesPerMemberSchema.nullable().optional(),
    planExpiresAt: TIMESTAMP.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), 'Indica al menos un cambio');
export type OrganizationUpdateRequest = z.infer<typeof OrganizationUpdateRequestSchema>;

export const OrgRenameRequestSchema = z.object({ name: OrgNameSchema });

export const OrgInviteCreateRequestSchema = z.object({
  role: OrgRoleSchema,
  ttlHours: z
    .number()
    .int()
    .min(1)
    .max(ORGANIZATION_LIMITS.INVITE_MAX_TTL_HOURS)
    .default(ORGANIZATION_LIMITS.INVITE_DEFAULT_TTL_HOURS),
});
export type OrgInviteCreateRequest = z.infer<typeof OrgInviteCreateRequestSchema>;

export const OrgRoleUpdateRequestSchema = z.object({ role: OrgRoleSchema });

/** Unirse con un código: la firma prueba que quien lo pide posee la identidad del teléfono. */
export const OrgEnrollRequestSchema = z.object({
  deviceId: UUID,
  code: OrgInviteCodeSchema,
  label: MemberLabelSchema,
  requestedAt: TIMESTAMP,
  signature: HybridSignatureSchema,
});
export type OrgEnrollRequest = z.infer<typeof OrgEnrollRequestSchema>;

/** Declaración firmada por un teléfono del miembro: «este dispositivo es mío». */
export const OrgAttestationSchema = z.object({
  v: z.literal(1),
  orgId: UUID,
  memberId: UUID,
  deviceId: UUID,
  signerDeviceId: UUID,
  issuedAt: TIMESTAMP,
  signature: HybridSignatureSchema,
});
export type OrgAttestation = z.infer<typeof OrgAttestationSchema>;

/** El dispositivo que se suma presenta la atestación y firma la petición (consentimiento propio). */
export const OrgAttachRequestSchema = z.object({
  deviceId: UUID,
  attestation: OrgAttestationSchema,
  requestedAt: TIMESTAMP,
  signature: HybridSignatureSchema,
});
export type OrgAttachRequest = z.infer<typeof OrgAttachRequestSchema>;

// ───────────────────────────── Auditoría ─────────────────────────────

export const AUDIT_ACTIONS = [
  'org_created',
  'org_updated',
  'invite_created',
  'invite_revoked',
  'member_enrolled',
  'device_attached',
  'role_changed',
  'member_removed',
  'member_left',
  'device_approved',
  'device_revoked',
  // Fase 7c: inicio de sesión único (SSO) y consola de administración.
  'sso_configured',
  'sso_removed',
  'console_signed_in',
] as const;
export const AuditActionSchema = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof AuditActionSchema>;

/**
 * Referencia seudónima de una persona que entra por SSO: 128 bits del SHA-256 de su emisor y
 * su identificador en el proveedor. Distingue a una persona de otra sin guardar su correo.
 */
export const SsoRefSchema = z.string().regex(/^[0-9a-f]{32}$/);

/**
 * Quién hizo la acción: el operador del relay (token de administración), un miembro (desde su
 * teléfono) o una persona de la consola que entró por SSO (Fase 7c, con su referencia seudónima).
 */
export const AuditActorSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('operator') }),
  z.object({ type: z.literal('member'), memberId: UUID }),
  z.object({ type: z.literal('sso'), ref: SsoRefSchema }),
]);
export type AuditActor = z.infer<typeof AuditActorSchema>;

export const AuditEventSchema = z.object({
  eventId: UUID,
  seq: z.number().int().min(1),
  at: TIMESTAMP,
  actor: AuditActorSchema,
  action: AuditActionSchema,
  targetMemberId: UUID.nullable(),
  targetDeviceId: UUID.nullable(),
  /** Dato breve sin contenido personal (por ejemplo, el rol asignado o el plan). */
  detail: z.string().max(64).nullable(),
  prevHash: HEX_SHA256,
  hash: HEX_SHA256,
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const AuditListQuerySchema = z.object({
  afterSeq: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(ORGANIZATION_LIMITS.AUDIT_PAGE_SIZE).default(ORGANIZATION_LIMITS.AUDIT_PAGE_SIZE),
});
export const AuditListResponseSchema = z.object({
  events: z.array(AuditEventSchema),
  nextAfterSeq: z.number().int().min(0).nullable(),
});
export const AuditVerifyResponseSchema = z.object({
  ok: z.boolean(),
  checked: z.number().int().min(0),
  brokenAtSeq: z.number().int().min(1).nullable(),
});
export type AuditVerifyResponse = z.infer<typeof AuditVerifyResponseSchema>;

/**
 * Punto de control de la cadena (anclaje externo, Fase 7c): «hasta el evento `seq`, el último
 * hash era `hash`». Se guarda FUERA del relay (archivo descargado desde la consola o testigo en el
 * teléfono). Si el relay reescribe la historia anterior, ese hash deja de coincidir; si borra los
 * últimos eventos, la cadena se queda más corta que el punto de control. `seq = 0` es el génesis.
 */
export const AuditCheckpointSchema = z.object({
  format: z.literal('tapkeypass-audit-checkpoint'),
  v: z.literal(1),
  orgId: UUID,
  seq: z.number().int().min(0),
  hash: HEX_SHA256,
  savedAt: TIMESTAMP,
});
export type AuditCheckpoint = z.infer<typeof AuditCheckpointSchema>;

/** Identificador del actor dentro del texto canónico (vacío para el operador). */
function auditActorId(actor: AuditActor): string {
  switch (actor.type) {
    case 'member':
      return actor.memberId;
    case 'sso':
      return actor.ref;
    case 'operator':
      return '';
  }
}

/**
 * Texto canónico de un evento para su hash. Incluye el hash anterior: cambiar, quitar o
 * reordenar un evento rompe la cadena desde ese punto. El actor `sso` (Fase 7c) ocupa el mismo
 * hueco que el identificador del miembro, así los eventos anteriores conservan su hash.
 */
export function auditEventHashInput(orgId: string, event: Omit<AuditEvent, 'hash'>): string {
  return [
    'TAPKEYPASS-AUDIT-V1',
    orgId,
    event.eventId,
    event.seq,
    event.at,
    event.actor.type,
    auditActorId(event.actor),
    event.action,
    event.targetMemberId ?? '',
    event.targetDeviceId ?? '',
    event.detail ?? '',
    event.prevHash,
  ].join('|');
}

/**
 * Políticas del relay y derechos de plan que el relay hace cumplir (Fase 7a).
 * Autor: Ing. Heri Espinosa
 *
 * Qué puede hacer cumplir el relay sin romper el conocimiento cero:
 * - Solo ve la cabecera de cada sobre (tipo, remitente, destinatario, tamaño). Por eso los
 *   derechos de plan se aplican por **tipo de sobre** y en la subida del respaldo de recuperación.
 * - Las operaciones de seguridad y de propiedad de los datos nunca se limitan por plan:
 *   revocar un vínculo (`trust_revocation`), salir de un espacio (`workspace_exit`),
 *   autenticarse, darse de baja y descargar o borrar el propio respaldo.
 *
 * Las políticas de una instalación propia se publican en `GET /v1/policy` (sin autenticación,
 * sin datos de usuarios) para que las apps las muestren y apliquen las que dependen de ellas
 * (por ejemplo, el bloqueo automático máximo).
 */

import { z } from 'zod';
import { PlanFeatureIdSchema, PlanIdSchema, type PlanFeatureId } from '../core/plans.js';
import { DevicePlatformSchema } from './device-trust.js';
import type { MailboxItemKind } from './mailbox.js';

/** Función de plan necesaria para depositar cada tipo de sobre (`null`: siempre permitido). */
export const MAILBOX_KIND_FEATURE: Readonly<Record<MailboxItemKind, PlanFeatureId | null>> = {
  trust_revocation: null,
  device_link_request: 'phoneSync',
  linked_phones: 'phoneSync',
  // También lo usan los espacios compartidos, pero todo plan con espacios compartidos incluye
  // la sincronización entre teléfonos (los planes son acumulativos).
  workspace_items: 'phoneSync',
  workspace_invite: 'sharedWorkspaces',
  workspace_invite_reply: 'sharedWorkspaces',
  workspace_grant: 'sharedWorkspaces',
  workspace_exit: null,
  // Sumar un dispositivo propio a la organización: el límite lo aplica el relay al presentarla.
  org_attachment: null,
};

/** Función de plan necesaria para subir (crear o reemplazar) el respaldo de recuperación. */
export const RECOVERY_UPLOAD_FEATURE: PlanFeatureId = 'onlineRecovery';

/** Límites de las políticas configurables. */
export const RELAY_POLICY_LIMITS = {
  /** El bloqueo automático exigido no puede ser menor de 15 s ni mayor que el de la app (120 s). */
  MIN_AUTO_LOCK_MS: 15_000,
  MAX_AUTO_LOCK_MS: 120_000,
  /** Página máxima del listado de dispositivos en la API de administración. */
  ADMIN_PAGE_SIZE: 200,
} as const;

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const WeekdaySchema = z.enum(WEEKDAYS);
export type Weekday = z.infer<typeof WeekdaySchema>;

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Franja horaria permitida en una zona horaria IANA. Si `start` es mayor que `end`, la franja
 * cruza la medianoche (por ejemplo `22:00`–`06:00`).
 */
export const AccessHoursSchema = z
  .object({
    start: z.string().regex(TIME_OF_DAY),
    end: z.string().regex(TIME_OF_DAY),
    timeZone: z.string().min(1).max(64),
    days: z.array(WeekdaySchema).min(1).max(7),
  })
  .refine((hours) => hours.start !== hours.end, { message: 'La franja no puede empezar y terminar a la misma hora.' });
export type AccessHours = z.infer<typeof AccessHoursSchema>;

/** Documento público de políticas (`GET /v1/policy`). */
export const RelayPolicyDocumentSchema = z.object({
  plan: PlanIdSchema,
  features: z.array(PlanFeatureIdSchema),
  requireKem1024: z.boolean(),
  deviceApproval: z.boolean(),
  networkRestricted: z.boolean(),
  accessHours: AccessHoursSchema.nullable(),
  maxAutoLockMs: z
    .number()
    .int()
    .min(RELAY_POLICY_LIMITS.MIN_AUTO_LOCK_MS)
    .max(RELAY_POLICY_LIMITS.MAX_AUTO_LOCK_MS)
    .nullable(),
});
export type RelayPolicyDocument = z.infer<typeof RelayPolicyDocumentSchema>;

/** Estado de aprobación de un dispositivo en el buzón. */
export const DeviceApprovalSchema = z.enum(['approved', 'pending']);
export type DeviceApproval = z.infer<typeof DeviceApprovalSchema>;

/** Respuesta de `POST /v1/devices`. */
export const DeviceRegistrationResponseSchema = z.object({
  ok: z.literal(true),
  approval: DeviceApprovalSchema,
});

/** Dispositivo tal como lo ve la API de administración: sin tokens, sin claves, sin sobres. */
export const AdminDeviceSchema = z.object({
  deviceId: z.string().uuid(),
  platform: DevicePlatformSchema,
  /** Huella de la identidad híbrida: SHA-256 en base64url (43 caracteres). */
  fingerprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  approval: DeviceApprovalSchema,
  createdAt: z.number().int().positive(),
  lastSeenAt: z.number().int().positive(),
  revokedAt: z.number().int().positive().nullable(),
});
export type AdminDevice = z.infer<typeof AdminDeviceSchema>;

export const AdminDeviceListResponseSchema = z.object({ devices: z.array(AdminDeviceSchema) });

export const AdminDeviceFilterSchema = z.object({
  approval: DeviceApprovalSchema.optional(),
  includeRevoked: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type AdminDeviceFilter = z.infer<typeof AdminDeviceFilterSchema>;

/**
 * Contratos de mensajería interna (Popup ↔ Service Worker ↔ Content Script) validados con Zod.
 * Autor: Ing. Heri Espinosa
 *
 * Garantiza que ningún mensaje malformado pueda activar la inyección de credenciales ni
 * eludir la validación anti-phishing de dominio.
 */

import { DetectedFieldsSummarySchema, KemSuiteIdSchema } from '@tapkeypass/shared-types';
import { z } from 'zod';

export const PairingStatusSchema = z.enum([
  'disconnected',
  'connecting',
  'awaiting_scan',
  'handshaking',
  'paired',
  'error',
]);

export type PairingStatus = z.infer<typeof PairingStatusSchema>;

/**
 * Confianza persistente con el teléfono:
 * - `none`: sesión QR de un solo uso (aún no se intercambiaron identidades).
 * - `pending`: identidades intercambiadas; el usuario debe confirmar el código en el teléfono.
 * - `trusted`: vínculo confirmado; la extensión se reconecta sola, sin QR.
 */
export const TrustStatusSchema = z.enum(['none', 'pending', 'trusted']);
export type TrustStatus = z.infer<typeof TrustStatusSchema>;

export const PendingPhishingAlertSchema = z.object({
  alertId: z.string().uuid(),
  credentialId: z.string().uuid(),
  serviceName: z.string(),
  credentialDomain: z.string(),
  activeHostname: z.string(),
  activeTabId: z.number().int().nonnegative(),
  expiresAt: z.number().int().positive(),
});

export type PendingPhishingAlert = z.infer<typeof PendingPhishingAlertSchema>;

/**
 * Códigos de eventos visibles del Service Worker. El SW nunca construye textos: publica un
 * código con parámetros y el Popup lo traduce con i18n (`events.<código>`), en español o inglés.
 */
export const ExtensionEventCodeSchema = z.enum([
  'relay.preparingQr',
  'relay.awaitingScan',
  'relay.interrupted',
  'relay.unreachable',
  'relay.serverError',
  'peer.connected',
  'peer.disconnected',
  'pairing.paired',
  'pairing.failed',
  'trust.pending',
  'trust.confirmed',
  'trust.rejected',
  'trust.revoked',
  'reconnect.waiting',
  'reconnect.restored',
  'reconnect.failed',
  'session.closed',
  'frame.rejected',
  'tab.notWeb',
  'tab.prepared',
  'tab.noFields',
  'phishing.blocked',
  'phishing.cancelled',
  'injection.injected',
  'injection.domain_mismatch_blocked',
  'injection.no_fields_found',
  'injection.error',
]);

export type ExtensionEventCode = z.infer<typeof ExtensionEventCodeSchema>;

export const ExtensionEventSchema = z.object({
  code: ExtensionEventCodeSchema,
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

export type ExtensionEvent = z.infer<typeof ExtensionEventSchema>;

export const ExtensionPublicStateSchema = z.object({
  status: PairingStatusSchema,
  relayUrl: z.string().url(),
  sessionId: z.string().uuid().nullable(),
  qrUri: z.string().nullable(),
  qrExpiresAt: z.number().int().positive().nullable(),
  pairedDeviceLabel: z.string().nullable(),
  /** Suite KEM híbrida de la sesión activa (null si no hay sesión emparejada). */
  pairedSuite: KemSuiteIdSchema.nullable(),
  peerOnline: z.boolean(),
  trustStatus: TrustStatusSchema,
  /** Código de seguridad (6 grupos de 5 dígitos) del vínculo pendiente o confirmado. */
  safetyCode: z.string().nullable(),
  lastPreparedTab: z
    .object({
      tabId: z.number().int().nonnegative(),
      origin: z.string(),
      hostname: z.string(),
      title: z.string(),
      fields: DetectedFieldsSummarySchema,
      preparedAt: z.number().int().positive(),
    })
    .nullable(),
  lastEvent: ExtensionEventSchema.nullable(),
  pendingPhishingAlert: PendingPhishingAlertSchema.nullable(),
});

export type ExtensionPublicState = z.infer<typeof ExtensionPublicStateSchema>;

/** Mensajes enviados desde el Popup hacia el Service Worker MV3. */
export const PopupToSwMessageSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('GET_STATE') }),
  z.object({
    action: z.literal('START_PAIRING'),
    relayUrl: z.string().url().optional(),
  }),
  z.object({ action: z.literal('UNPAIR_SESSION') }),
  z.object({
    action: z.literal('UPDATE_RELAY_URL'),
    relayUrl: z.string().url(),
  }),
  z.object({ action: z.literal('DETECT_AND_PREPARE_TAB') }),
  z.object({ action: z.literal('CLEAR_TAB_HIGHLIGHTS') }),
  z.object({
    action: z.literal('RESOLVE_PHISHING_ALERT'),
    alertId: z.string().uuid(),
    decision: z.enum(['cancel', 'override_inject']),
  }),
]);

export type PopupToSwMessage = z.infer<typeof PopupToSwMessageSchema>;

/** Mensajes enviados desde el Service Worker hacia el Content Script en la pestaña activa. */
export const SwToContentMessageSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('HIGHLIGHT_FIELDS') }),
  z.object({ action: z.literal('CLEAR_HIGHLIGHTS') }),
  z.object({
    action: z.literal('INJECT_CREDENTIAL'),
    credentialId: z.string().uuid(),
    serviceName: z.string().min(1),
    credentialDomain: z.string().min(1),
    username: z.string().min(1),
    password: z.string().min(1),
    allowDomainOverride: z.boolean().default(false),
  }),
]);

export type SwToContentMessage = z.infer<typeof SwToContentMessageSchema>;

export interface ContentHighlightResponse {
  readonly ok: boolean;
  readonly origin: string;
  readonly hostname: string;
  readonly title: string;
  readonly fields: z.infer<typeof DetectedFieldsSummarySchema>;
}

export interface ContentInjectResponse {
  readonly ok: boolean;
  readonly status: 'injected' | 'domain_mismatch_blocked' | 'no_fields_found' | 'error';
  readonly activeHostname: string;
  readonly expectedDomain?: string;
  readonly message: string;
}

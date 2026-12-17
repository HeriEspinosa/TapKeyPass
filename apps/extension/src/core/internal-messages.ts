/**
 * Contratos de mensajería interna (Popup ↔ Service Worker ↔ Content Script) validados con Zod.
 * Autor: Ing. Heri Espinosa
 *
 * Garantiza que ningún mensaje malformado pueda activar la inyección de credenciales ni
 * eludir la validación anti-phishing de dominio.
 */

import { DetectedFieldsSummarySchema, KemSuiteIdSchema, PasskeyUserSchema } from '@tapkeypass/shared-types';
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
 * Inicio de sesión escrito a mano que se puede guardar en el teléfono (Fase 5). Solo lleva
 * datos que se pueden mostrar: la contraseña vive en la memoria del Service Worker, nunca aquí.
 * - `awaiting`: falta que el usuario decida.
 * - `queued`: el usuario aceptó pero el teléfono no está conectado; se envía al conectarse.
 * - `sent`: ya viajó cifrado al teléfono, que pide confirmar.
 */
export const PendingSaveOfferSchema = z.object({
  captureId: z.string().uuid(),
  hostname: z.string().min(1).max(255),
  username: z.string().max(255),
  formKind: z.enum(['login', 'signup']),
  status: z.enum(['awaiting', 'queued', 'sent']),
  expiresAt: z.number().int().positive(),
});

export type PendingSaveOffer = z.infer<typeof PendingSaveOfferSchema>;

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
  'org.joined',
  'org.joinFailed',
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
  'save.offered',
  'save.sent',
  'save.queued',
  'save.saved',
  'save.updated',
  'save.dismissed',
  'save.expired',
  'site.enabled',
  'site.disabled',
  'passkey.requested',
  'passkey.created',
  'passkey.asserted',
  'passkey.cancelled',
  'passkey.fallback',
  'passkey.excluded',
  'passkeys.enabled',
  'passkeys.disabled',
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
  pendingSaveOffer: PendingSaveOfferSchema.nullable().default(null),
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
  z.object({
    action: z.literal('RESOLVE_SAVE_OFFER'),
    captureId: z.string().uuid(),
    decision: z.enum(['save', 'dismiss']),
  }),
  /** Tras conceder el permiso del sitio: inyecta ya el Content Script en la pestaña activa. */
  z.object({ action: z.literal('ACTIVATE_SITE_TAB') }),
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
  z.object({
    action: z.literal('INJECT_TOTP'),
    credentialDomain: z.string().min(1),
    code: z.string().regex(/^\d{6,8}$/),
  }),
  z.object({
    action: z.literal('SHOW_SAVE_PROMPT'),
    captureId: z.string().uuid(),
    hostname: z.string().min(1).max(255),
    username: z.string().max(255),
  }),
  /** El usuario decidió en el Popup (o el envío avanzó): actualiza o retira el aviso de la página. */
  z.object({
    action: z.literal('SAVE_PROMPT_STATUS'),
    captureId: z.string().uuid(),
    status: z.enum(['sent', 'queued', 'closed']),
  }),
]);

export type SwToContentMessage = z.infer<typeof SwToContentMessageSchema>;

/**
 * Mensajes del Content Script hacia el Service Worker (Fase 5). El SW toma el origen de la
 * pestaña de `sender.tab`, nunca de estos mensajes.
 */
export const ContentToSwMessageSchema = z.discriminatedUnion('type', [
  /** Clic real en el botón de TapKeyPass dentro de un campo. */
  z.object({ type: z.literal('CONTENT_FILL_REQUEST') }),
  /** Se envió un formulario con una contraseña escrita a mano. */
  z.object({
    type: z.literal('CONTENT_LOGIN_CAPTURED'),
    username: z.string().max(255),
    password: z.string().min(1).max(512),
    formKind: z.enum(['login', 'signup']),
  }),
  /** Decisión real del usuario en el aviso de la página. */
  z.object({
    type: z.literal('CONTENT_SAVE_DECISION'),
    captureId: z.string().uuid(),
    decision: z.enum(['save', 'dismiss']),
  }),
  /**
   * Fase 5b — la página llamó a `navigator.credentials.create/get`. Límites holgados: si la
   * petición excede lo que admite el teléfono, el SW responde `fallback` (método del navegador).
   */
  z.object({
    type: z.literal('CONTENT_PASSKEY_REQUEST'),
    request: z.object({
      id: z.string().min(1).max(64),
      operation: z.enum(['create', 'get']),
      rpId: z.string().max(253).optional(),
      rpName: z.string().max(255).optional(),
      challengeB64: z.string().regex(/^[A-Za-z0-9_-]*$/).max(4_096),
      user: PasskeyUserSchema.optional(),
      credentialIdsB64: z.array(z.string().regex(/^[A-Za-z0-9_-]*$/).max(4_096)).max(256),
      timeoutMs: z.number().nonnegative().optional(),
    }),
  }),
]);

export type ContentToSwMessage = z.infer<typeof ContentToSwMessageSchema>;

/** Respuesta del SW a `CONTENT_LOGIN_CAPTURED`: si hay que mostrar el aviso de guardar. */
export interface ContentCaptureResponse {
  readonly captureId: string | null;
  readonly hostname: string;
}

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

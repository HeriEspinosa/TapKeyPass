/**
 * Contratos de mensajería del canal WebSocket Zero-Knowledge y mensajes internos PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 *
 * Separación estricta en dos planos:
 * 1) Plano de transporte (Relay): solo ve metadatos de enrutamiento y tramas cifradas opacas.
 * 2) Plano de aplicación (E2EE): contenido cifrado con XChaCha20-Poly1305/AES-256-GCM y AAD.
 */

import { z } from 'zod';
import { CRYPTO_ALGORITHMS, PROTOCOL_VERSION, WEBAUTHN, base64UrlLengthOf } from '../common/constants.js';
import {
  HandshakeConfirmSchema,
  HandshakePqAnswerSchema,
  HandshakePqOfferSchema,
} from './pairing.js';
import {
  DeviceIdentityAnnounceSchema,
  DeviceRevokedSchema,
  DeviceTrustConfirmSchema,
} from './device-trust.js';
import { OrgAttestationSchema } from './organization.js';

export const PeerRoleSchema = z.enum(['extension', 'mobile']);
export type PeerRole = z.infer<typeof PeerRoleSchema>;

export const FrameDirectionSchema = z.enum(['ext_to_mobile', 'mobile_to_ext']);
export type FrameDirection = z.infer<typeof FrameDirectionSchema>;

/**
 * Trama cifrada autenticada (AEAD) que atraviesa el servidor relay sin exponer texto plano.
 */
export const EncryptedFrameSchema = z.object({
  type: z.literal('encrypted_frame'),
  version: z.literal(PROTOCOL_VERSION),
  sessionId: z.string().uuid(),
  msgId: z.string().uuid(),
  timestamp: z.number().int().positive(),
  direction: FrameDirectionSchema,
  algorithm: z.enum([CRYPTO_ALGORITHMS.AEAD_PRIMARY, CRYPTO_ALGORITHMS.AEAD_FALLBACK]),
  nonceB64: z.string().min(16).max(64),
  ciphertextB64: z.string().min(24).max(60_000),
});

export type EncryptedFrame = z.infer<typeof EncryptedFrameSchema>;

/**
 * Mensajes que un cliente (extensión o móvil) envía al servidor relay.
 */
export const RelayClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('join_session'),
    sessionId: z.string().uuid(),
    role: PeerRoleSchema,
    pairingNonceHash: z.string().min(40).max(64).optional(),
  }),
  z.object({
    type: z.literal('leave_session'),
    sessionId: z.string().uuid(),
  }),
  z.object({
    type: z.literal('heartbeat'),
    sessionId: z.string().uuid(),
    timestamp: z.number().int().positive(),
  }),
  HandshakePqOfferSchema,
  HandshakePqAnswerSchema,
  HandshakeConfirmSchema,
  EncryptedFrameSchema,
]);

export type RelayClientMessage = z.infer<typeof RelayClientMessageSchema>;

/**
 * Mensajes emitidos por el servidor relay hacia los clientes conectados.
 */
export const RelayServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('session_joined'),
    sessionId: z.string().uuid(),
    role: PeerRoleSchema,
    peerConnected: z.boolean(),
    serverTime: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('peer_status'),
    sessionId: z.string().uuid(),
    peerRole: PeerRoleSchema,
    connected: z.boolean(),
    serverTime: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('heartbeat_ack'),
    sessionId: z.string().uuid(),
    serverTime: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('relay_error'),
    code: z.string().min(1).max(64),
    message: z.string().min(1).max(256),
  }),
  HandshakePqOfferSchema,
  HandshakePqAnswerSchema,
  HandshakeConfirmSchema,
  EncryptedFrameSchema,
]);

export type RelayServerMessage = z.infer<typeof RelayServerMessageSchema>;

/**
 * Metadatos de campos detectados en la pestaña web activa (nunca incluye valores escritos).
 */
export const DetectedFieldsSummarySchema = z.object({
  hasUsernameField: z.boolean(),
  hasPasswordField: z.boolean(),
  isRegistrationForm: z.boolean(),
  shadowDomUsed: z.boolean(),
  fieldCount: z.number().int().nonnegative(),
  /** Hay un campo de código de un solo uso (2FA) en la página (Fase 5). */
  hasOtpField: z.boolean().default(false),
});

export type DetectedFieldsSummary = z.infer<typeof DetectedFieldsSummarySchema>;

/** Cadena base64url (sin relleno) que decodifica a entre `minBytes` y `maxBytes` bytes. */
function base64UrlBytes(minBytes: number, maxBytes: number) {
  return z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .min(base64UrlLengthOf(minBytes))
    .max(base64UrlLengthOf(maxBytes));
}

/** Usuario de la cuenta para la que el sitio pide crear una llave de acceso. */
export const PasskeyUserSchema = z.object({
  idB64: base64UrlBytes(1, WEBAUTHN.MAX_USER_ID_BYTES),
  name: z.string().max(255),
  displayName: z.string().max(255),
});

export type PasskeyUser = z.infer<typeof PasskeyUserSchema>;

/**
 * Fase 5b — un sitio pidió crear (`create`) o usar (`get`) una llave de acceso. El ORIGEN lo
 * pone el Service Worker a partir de la pestaña real (nunca la página). El teléfono comprueba
 * el `rpId` contra ese origen, construye el `clientDataJSON` y solo entonces firma.
 */
export const PasskeyRequestSchema = z.object({
  kind: z.literal('passkey_request'),
  requestId: z.string().uuid(),
  operation: z.enum(['create', 'get']),
  origin: z.string().url().max(2_048),
  rpId: z.string().trim().min(1).max(253),
  rpName: z.string().max(255).optional(),
  tabTitle: z.string().max(255),
  challengeB64: base64UrlBytes(WEBAUTHN.MIN_CHALLENGE_BYTES, WEBAUTHN.MAX_CHALLENGE_BYTES),
  /** Solo en `create`. */
  user: PasskeyUserSchema.optional(),
  /** `create`: llaves que el sitio ya conoce (excluidas). `get`: llaves permitidas (vacía = cualquiera). */
  credentialIdsB64: z
    .array(base64UrlBytes(1, WEBAUTHN.MAX_CREDENTIAL_ID_BYTES))
    .max(WEBAUTHN.MAX_CREDENTIAL_IDS),
  /** Tiempo que el navegador esperará la respuesta (el teléfono cierra la hoja antes). */
  timeoutMs: z.number().int().min(WEBAUTHN.MIN_TIMEOUT_MS).max(WEBAUTHN.MAX_TIMEOUT_MS),
  requestedAt: z.number().int().positive(),
});

export type PasskeyRequest = z.infer<typeof PasskeyRequestSchema>;

/** Resultado de una petición de llave de acceso, sin la clave privada (nunca sale del teléfono). */
export const PasskeyResultSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('created'),
    credentialIdB64: base64UrlBytes(16, WEBAUTHN.MAX_CREDENTIAL_ID_BYTES),
    clientDataJsonB64: base64UrlBytes(32, 4_096),
    attestationObjectB64: base64UrlBytes(64, 2_048),
    authenticatorDataB64: base64UrlBytes(37, 1_024),
    publicKeySpkiB64: base64UrlBytes(91, 91),
  }),
  z.object({
    outcome: z.literal('asserted'),
    credentialIdB64: base64UrlBytes(16, WEBAUTHN.MAX_CREDENTIAL_ID_BYTES),
    clientDataJsonB64: base64UrlBytes(32, 4_096),
    authenticatorDataB64: base64UrlBytes(37, 37),
    signatureB64: base64UrlBytes(8, 72),
    userHandleB64: base64UrlBytes(1, WEBAUTHN.MAX_USER_ID_BYTES),
  }),
  /** El usuario rechazó en el teléfono, o la ventana caducó. */
  z.object({ outcome: z.literal('cancelled') }),
  /** El teléfono no tiene llave para el sitio o el usuario prefirió otro método: usa el del navegador. */
  z.object({ outcome: z.literal('fallback') }),
  /** `create`: el teléfono ya guarda una de las llaves excluidas por el sitio. */
  z.object({ outcome: z.literal('excluded') }),
]);

export type PasskeyResult = z.infer<typeof PasskeyResultSchema>;

export const PasskeyResponseSchema = z.object({
  kind: z.literal('passkey_response'),
  requestId: z.string().uuid(),
  result: PasskeyResultSchema,
  respondedAt: z.number().int().positive(),
});

/**
 * Mensajes de aplicación que viajan exclusivamente DENTRO de una trama cifrada E2EE.
 */
export const DecryptedChannelMessageSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ready_for_credential'),
    requestId: z.string().uuid(),
    tabOrigin: z.string().url(),
    tabHostname: z.string().min(1).max(255),
    tabTitle: z.string().max(255),
    fields: DetectedFieldsSummarySchema,
    requestedAt: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal('credential_inject'),
    requestId: z.string().uuid().optional(),
    credentialId: z.string().uuid(),
    serviceName: z.string().trim().min(1).max(100),
    credentialDomain: z.string().trim().min(1).max(255),
    targetOrigin: z.string().url().optional(),
    username: z.string().min(1).max(255),
    password: z.string().min(1).max(512),
    allowDomainOverride: z.boolean().default(false),
    sentAt: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal('injection_ack'),
    requestId: z.string().uuid().optional(),
    credentialId: z.string().uuid(),
    status: z.enum(['injected', 'domain_mismatch_blocked', 'no_fields_found', 'error']),
    activeHostname: z.string().max(255).optional(),
    message: z.string().max(256).optional(),
    completedAt: z.number().int().positive(),
  }),
  /**
   * Fase 5 — guardar un inicio de sesión: el usuario escribió una contraseña en la página y
   * eligió «Guardar en el teléfono». Solo viaja tras esa decisión explícita.
   */
  z.object({
    kind: z.literal('save_credential_offer'),
    offerId: z.string().uuid(),
    tabOrigin: z.string().url(),
    tabHostname: z.string().min(1).max(255),
    tabTitle: z.string().max(255),
    username: z.string().max(255),
    password: z.string().min(1).max(512),
    formKind: z.enum(['login', 'signup']),
    capturedAt: z.number().int().positive(),
  }),
  /** Respuesta del teléfono a `save_credential_offer` (sin datos de la credencial). */
  z.object({
    kind: z.literal('save_credential_result'),
    offerId: z.string().uuid(),
    status: z.enum(['saved', 'updated', 'dismissed']),
    completedAt: z.number().int().positive(),
  }),
  /** Fase 5 — código 2FA vigente calculado en el teléfono para el campo de código de la página. */
  z.object({
    kind: z.literal('totp_inject'),
    requestId: z.string().uuid().optional(),
    credentialId: z.string().uuid(),
    serviceName: z.string().trim().min(1).max(100),
    credentialDomain: z.string().trim().min(1).max(255),
    code: z.string().regex(/^\d{6,8}$/),
    sentAt: z.number().int().positive(),
  }),
  PasskeyRequestSchema,
  PasskeyResponseSchema,
  z.object({
    kind: z.literal('session_unlock_request'),
    challengeId: z.string().uuid(),
    requesterLabel: z.string().min(1).max(100),
    requestedAt: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal('session_unlock_approval'),
    challengeId: z.string().uuid(),
    approved: z.boolean(),
    approvedAt: z.number().int().positive(),
  }),
  // Nota de seguridad (protocolo v2): la bóveda completa NUNCA viaja hacia la extensión.
  // La replicación entre dispositivos con bóveda se realiza mediante sobres sellados del
  // buzón cifrado (Fase 4); la extensión solo recibe la credencial puntual autorizada.
  DeviceIdentityAnnounceSchema,
  DeviceTrustConfirmSchema,
  DeviceRevokedSchema,
  /**
   * Fase 7b — el teléfono entrega a su navegador de confianza la atestación de organización.
   * Va por el canal cifrado porque funciona aunque el relay tenga al navegador pendiente de
   * aprobación (un dispositivo pendiente no puede leer el buzón).
   */
  z.object({
    kind: z.literal('org_attestation'),
    attestation: OrgAttestationSchema,
  }),
  z.object({
    kind: z.literal('ping'),
    sentAt: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal('pong'),
    echoedSentAt: z.number().int().positive(),
    respondedAt: z.number().int().positive(),
  }),
]);

export type DecryptedChannelMessage = z.infer<typeof DecryptedChannelMessageSchema>;

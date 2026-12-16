/**
 * Contratos de mensajería del canal WebSocket Zero-Knowledge y mensajes internos PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 *
 * Separación estricta en dos planos:
 * 1) Plano de transporte (Relay): solo ve metadatos de enrutamiento y tramas cifradas opacas.
 * 2) Plano de aplicación (E2EE): contenido cifrado con XChaCha20-Poly1305/AES-256-GCM y AAD.
 */

import { z } from 'zod';
import { CRYPTO_ALGORITHMS, PROTOCOL_VERSION } from '../common/constants.js';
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

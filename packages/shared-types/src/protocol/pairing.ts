/**
 * Esquemas del protocolo de emparejamiento QR y Handshake Post-Cuántico Híbrido.
 * Autor: Ing. Heri Espinosa
 *
 * El código QR permanece compacto (~250 bytes) para un escaneo instantáneo, pero
 * fija criptográficamente la clave pública ML-KEM mediante su hash SHA-256 (`pqHash`)
 * y la suite KEM negociada (`alg`), impidiendo ataques de degradación (downgrade).
 */

import { z } from 'zod';
import {
  KEM_SUITE_DESCRIPTORS,
  KEM_SUITE_IDS,
  PROTOCOL_VERSION,
  base64UrlLengthOf,
} from '../common/constants.js';
import { HandshakeIdentityAuthSchema } from './device-trust.js';

/** Identificador validado de una suite KEM híbrida registrada. */
export const KemSuiteIdSchema = z.enum(KEM_SUITE_IDS);

export const PairingQrPayloadSchema = z.object({
  /** Versión del protocolo TapKeyPass. */
  v: z.literal(PROTOCOL_VERSION),
  /** Identificador efímero de sesión WebSocket (UUIDv4). */
  sid: z.string().uuid(),
  /** URL del servidor relay seguro (`wss://` en producción, `ws://` en desarrollo local). */
  relay: z
    .string()
    .url()
    .refine((url) => url.startsWith('wss://') || url.startsWith('ws://'), {
      message: 'La URL del relay debe utilizar protocolo ws:// o wss://.',
    }),
  /** Clave pública efímera X25519 de la extensión en base64url (32 bytes). */
  x25519: z.string().min(40).max(64),
  /** Compromiso SHA-256 de la clave pública ML-KEM en base64url (32 bytes). */
  pqHash: z.string().min(40).max(64),
  /** Nonce de un solo uso del emparejamiento en base64url (16 bytes). */
  nonce: z.string().min(20).max(40),
  /** Marca de tiempo Unix (ms) de expiración del código QR. */
  exp: z.number().int().positive(),
  /** Suite KEM híbrida fijada por la extensión (protección anti-downgrade). */
  alg: KemSuiteIdSchema,
});

export type PairingQrPayload = z.infer<typeof PairingQrPayloadSchema>;

/**
 * Oferta post-cuántica enviada por la extensión tras unirse al relay.
 * El móvil verifica que SHA-256(mlKemPublicKey) coincida exactamente con `pqHash` del QR
 * y que `suite` sea idéntica a la suite `alg` fijada en el QR.
 */
export const HandshakePqOfferSchema = z
  .object({
    type: z.literal('handshake_pq_offer'),
    sessionId: z.string().uuid(),
    suite: KemSuiteIdSchema,
    mlKemPublicKeyB64: z.string().min(1_000).max(3_000),
    extensionX25519PublicKeyB64: z.string().min(40).max(64),
    pairingNonceB64: z.string().min(20).max(40),
    timestamp: z.number().int().positive(),
    /** Solo en reconexión sin QR: firma híbrida de la extensión sobre la oferta. */
    auth: HandshakeIdentityAuthSchema.optional(),
  })
  .refine(
    (offer) =>
      offer.mlKemPublicKeyB64.length ===
      base64UrlLengthOf(KEM_SUITE_DESCRIPTORS[offer.suite].mlKemPublicKeyBytes),
    {
      message: 'La longitud de la clave pública ML-KEM no corresponde a la suite declarada.',
      path: ['mlKemPublicKeyB64'],
    },
  );

export type HandshakePqOffer = z.infer<typeof HandshakePqOfferSchema>;

/**
 * Respuesta post-cuántica del móvil con encapsulación ML-KEM + clave efímera X25519
 * + etiqueta HMAC de confirmación de clave (`keyConfirmMacB64`) que autentica el secreto compartido.
 */
export const HandshakePqAnswerSchema = z
  .object({
    type: z.literal('handshake_pq_answer'),
    sessionId: z.string().uuid(),
    suite: KemSuiteIdSchema,
    mlKemCiphertextB64: z.string().min(1_000).max(3_000),
    mobileX25519PublicKeyB64: z.string().min(40).max(64),
    keyConfirmMacB64: z.string().min(40).max(64),
    deviceLabel: z.string().trim().min(1).max(64),
    timestamp: z.number().int().positive(),
    /** Solo en reconexión sin QR: firma híbrida del móvil sobre la respuesta. */
    auth: HandshakeIdentityAuthSchema.optional(),
  })
  .refine(
    (answer) =>
      answer.mlKemCiphertextB64.length ===
      base64UrlLengthOf(KEM_SUITE_DESCRIPTORS[answer.suite].mlKemCiphertextBytes),
    {
      message: 'La longitud del texto cifrado ML-KEM no corresponde a la suite declarada.',
      path: ['mlKemCiphertextB64'],
    },
  );

export type HandshakePqAnswer = z.infer<typeof HandshakePqAnswerSchema>;

/**
 * Confirmación final de la extensión para cerrar el handshake mutuo PQ-E2EE.
 */
export const HandshakeConfirmSchema = z.object({
  type: z.literal('handshake_confirm'),
  sessionId: z.string().uuid(),
  extensionConfirmMacB64: z.string().min(40).max(64),
  timestamp: z.number().int().positive(),
});

export type HandshakeConfirm = z.infer<typeof HandshakeConfirmSchema>;

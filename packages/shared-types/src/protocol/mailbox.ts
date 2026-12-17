/**
 * Contratos del buzón cifrado zero-knowledge del relay (Fase 4).
 * Autor: Ing. Heri Espinosa
 *
 * Piezas:
 * - **Prekey KEM firmada:** clave pública ML-KEM-1024 + X25519 de largo plazo (30 días) que cada
 *   dispositivo publica firmada con su identidad híbrida. Quien quiere dejarle un mensaje la usa
 *   para sellar el sobre; la firma se verifica con la identidad que el remitente YA conoce
 *   (de la lista de confianza), nunca con la que diga el servidor.
 * - **Sobre sellado:** mensaje cifrado hacia la prekey del destinatario y firmado por el remitente.
 *   El relay solo ve la cabecera (quién, a quién, tipo, tamaño) y bytes opacos.
 * - **Autenticación sin contraseña:** el relay entrega un reto, el dispositivo lo firma y recibe
 *   un token opaco de 15 minutos que el servidor guarda solo como hash.
 * - **Respaldo de recuperación:** blob opcional sin cuenta; se localiza con un identificador y una
 *   clave de autorización derivados del código de 24 palabras.
 */

import { z } from 'zod';
import {
  CRYPTO_ALGORITHMS,
  KEM_SUITE_DESCRIPTORS,
  MAILBOX,
  RECOVERY_BACKUP_FORMAT,
  RECOVERY_WORDLISTS,
  base64UrlLengthOf,
} from '../common/constants.js';
import { Argon2ParamsSchema } from '../core/credential.js';
import {
  DeviceIdentityPublicSchema,
  DevicePlatformSchema,
  HybridSignatureSchema,
} from './device-trust.js';

const ENVELOPE_SUITE_SIZES = KEM_SUITE_DESCRIPTORS[MAILBOX.ENVELOPE_SUITE];

const B64_PREKEY_ID = z.string().length(base64UrlLengthOf(MAILBOX.PREKEY_ID_BYTES));
const B64_X25519 = z.string().length(base64UrlLengthOf(32));

/**
 * Tipos de sobre admitidos.
 * - 4a: `trust_revocation` (romper un vínculo).
 * - 4b: vincular teléfonos (`device_link_request`, `linked_phones`) y espacios compartidos
 *   (`workspace_invite`, `workspace_invite_reply`, `workspace_grant`, `workspace_items`,
 *   `workspace_exit`). Sus contenidos están en `vault-sync.ts`.
 * - 7b: `org_attachment` (un teléfono entrega a otro dispositivo suyo la atestación para sumarlo
 *   a su organización).
 */
export const MailboxItemKindSchema = z.enum([
  'trust_revocation',
  'device_link_request',
  'linked_phones',
  'workspace_invite',
  'workspace_invite_reply',
  'workspace_grant',
  'workspace_items',
  'workspace_exit',
  'org_attachment',
]);
export type MailboxItemKind = z.infer<typeof MailboxItemKindSchema>;

export const SignedKemPrekeySchema = z.object({
  v: z.literal(1),
  suite: z.literal(MAILBOX.ENVELOPE_SUITE),
  prekeyId: B64_PREKEY_ID,
  mlKemPublicB64: z.string().length(base64UrlLengthOf(ENVELOPE_SUITE_SIZES.mlKemPublicKeyBytes)),
  x25519PublicB64: B64_X25519,
  issuedAt: z.number().int().positive(),
  expiresAt: z.number().int().positive(),
  signature: HybridSignatureSchema,
});
export type SignedKemPrekey = z.infer<typeof SignedKemPrekeySchema>;

export const SealedEnvelopeSchema = z.object({
  v: z.literal(1),
  suite: z.literal(MAILBOX.ENVELOPE_SUITE),
  aead: z.literal(CRYPTO_ALGORITHMS.AEAD_PRIMARY),
  envelopeId: z.string().uuid(),
  kind: MailboxItemKindSchema,
  senderDeviceId: z.string().uuid(),
  recipientDeviceId: z.string().uuid(),
  prekeyId: B64_PREKEY_ID,
  createdAt: z.number().int().positive(),
  mlKemCiphertextB64: z.string().length(base64UrlLengthOf(ENVELOPE_SUITE_SIZES.mlKemCiphertextBytes)),
  x25519EphemeralB64: B64_X25519,
  nonceB64: z.string().length(base64UrlLengthOf(24)),
  ciphertextB64: z.string().min(24).max(base64UrlLengthOf(MAILBOX.MAX_ENVELOPE_CIPHERTEXT_BYTES)),
  signature: HybridSignatureSchema,
});
export type SealedEnvelope = z.infer<typeof SealedEnvelopeSchema>;

/** Contenido (ya descifrado) de un sobre `trust_revocation`. */
export const TrustRevocationPayloadSchema = z.object({
  kind: z.literal('trust_revocation'),
  revokedDeviceId: z.string().uuid(),
  revokedAt: z.number().int().positive(),
});
export type TrustRevocationPayload = z.infer<typeof TrustRevocationPayloadSchema>;

// ───────────────────────────── API HTTP del relay ─────────────────────────────

export const DeviceRegistrationRequestSchema = z.object({
  deviceId: z.string().uuid(),
  platform: DevicePlatformSchema,
  identity: DeviceIdentityPublicSchema,
  prekey: SignedKemPrekeySchema,
  /** Momento de la solicitud; limita la reutilización de una registración firmada. */
  requestedAt: z.number().int().positive(),
  /** Firma de `deviceId|platform|identidad|prekeyId|requestedAt` (prueba de posesión). */
  signature: HybridSignatureSchema,
});
export type DeviceRegistrationRequest = z.infer<typeof DeviceRegistrationRequestSchema>;

export const ChallengeRequestSchema = z.object({ deviceId: z.string().uuid() });

export const ChallengeResponseSchema = z.object({
  challengeId: z.string().uuid(),
  nonceB64: z.string().length(base64UrlLengthOf(32)),
  expiresAt: z.number().int().positive(),
});
export type ChallengeResponse = z.infer<typeof ChallengeResponseSchema>;

export const AuthenticateRequestSchema = z.object({
  deviceId: z.string().uuid(),
  challengeId: z.string().uuid(),
  signature: HybridSignatureSchema,
});
export type AuthenticateRequest = z.infer<typeof AuthenticateRequestSchema>;

export const AccessTokenSchema = z.string().length(base64UrlLengthOf(MAILBOX.TOKEN_BYTES));

export const AuthenticateResponseSchema = z.object({
  token: AccessTokenSchema,
  expiresAt: z.number().int().positive(),
});
export type AuthenticateResponse = z.infer<typeof AuthenticateResponseSchema>;

export const PrekeyUpdateRequestSchema = z.object({ prekey: SignedKemPrekeySchema });

export const PrekeyLookupResponseSchema = z.object({
  deviceId: z.string().uuid(),
  identity: DeviceIdentityPublicSchema,
  prekey: SignedKemPrekeySchema,
});
export type PrekeyLookupResponse = z.infer<typeof PrekeyLookupResponseSchema>;

export const DepositRequestSchema = z.object({ envelope: SealedEnvelopeSchema });

export const PendingItemSchema = z.object({
  id: z.string().uuid(),
  envelope: SealedEnvelopeSchema,
  receivedAt: z.number().int().positive(),
});
export type PendingItem = z.infer<typeof PendingItemSchema>;

export const PendingItemsResponseSchema = z.object({ items: z.array(PendingItemSchema).max(MAILBOX.MAX_PENDING_PER_DEVICE) });

export const AckRequestSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) });

/** Token de Expo Push; `null` lo elimina (el usuario desactivó los avisos). */
export const PushTokenRequestSchema = z.object({
  token: z
    .string()
    .regex(/^ExponentPushToken\[[A-Za-z0-9_-]{10,64}\]$/)
    .nullable(),
});

// ───────────────────────────── Recuperación ─────────────────────────────

export const RecoveryWordlistSchema = z.enum(RECOVERY_WORDLISTS);

export const RecoveryLocatorSchema = z.object({
  recoveryId: z.string().length(base64UrlLengthOf(MAILBOX.RECOVERY_ID_BYTES)),
  authKeyB64: z.string().length(base64UrlLengthOf(MAILBOX.RECOVERY_AUTH_KEY_BYTES)),
});
export type RecoveryLocator = z.infer<typeof RecoveryLocatorSchema>;

export const RecoveryBackupSchema = z.object({
  format: z.literal(RECOVERY_BACKUP_FORMAT),
  wordlist: RecoveryWordlistSchema,
  kdf: z.literal(CRYPTO_ALGORITHMS.KDF_VAULT),
  kdfParams: Argon2ParamsSchema,
  saltB64: z.string().length(base64UrlLengthOf(32)),
  /** Clave Raíz envuelta con la clave derivada del código de 24 palabras. */
  wrappedRootKey: z.object({
    nonceB64: z.string().length(base64UrlLengthOf(24)),
    ciphertextB64: z.string().min(24).max(128),
  }),
  /** Sobre de la bóveda v2 tal como está en disco (cifrado con la Clave Raíz; opaco para el relay). */
  sealedVault: z.record(z.string(), z.unknown()),
  updatedAt: z.number().int().positive(),
});
export type RecoveryBackup = z.infer<typeof RecoveryBackupSchema>;

export const RecoveryUploadRequestSchema = RecoveryLocatorSchema.extend({ backup: RecoveryBackupSchema });

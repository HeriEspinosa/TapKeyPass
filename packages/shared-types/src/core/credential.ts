/**
 * Entidades de dominio y esquemas Zod de credenciales y bóveda cifrada.
 * Autor: Ing. Heri Espinosa
 *
 * Modela la estructura inmutable de cada cuenta almacenada en el dispositivo móvil,
 * así como el contenedor portátil `.tkpv` para respaldos y sincronización cifrada.
 */

import { z } from 'zod';
import { CRYPTO_ALGORITHMS, VAULT_BACKUP_FORMATS } from '../common/constants.js';
import { SERVICE_ICON_KEYS } from './service-catalog.js';

export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
const BASE32_SECRET_REGEX = /^[A-Za-z2-7=\s-]{16,128}$/;

export const TotpAlgorithmSchema = z.enum(['SHA1', 'SHA256', 'SHA512']);
export type TotpAlgorithm = z.infer<typeof TotpAlgorithmSchema>;

/**
 * Configuración 2FA TOTP (RFC 6238) opcional asociada a una credencial de la bóveda.
 */
export const TotpConfigSchema = z.object({
  secret: z
    .string()
    .trim()
    .regex(BASE32_SECRET_REGEX, 'El secreto TOTP debe estar codificado en Base32 válido.'),
  algorithm: TotpAlgorithmSchema.default('SHA1'),
  digits: z.union([z.literal(6), z.literal(8)]).default(6),
  period: z.number().int().min(15).max(120).default(30),
  issuer: z.string().trim().max(100).optional(),
});

export type TotpConfig = z.infer<typeof TotpConfigSchema>;

export const CredentialEntrySchema = z.object({
  id: z.string().uuid(),
  serviceName: z.string().trim().min(1).max(100),
  iconKey: z.enum(SERVICE_ICON_KEYS),
  accentColor: z.string().regex(HEX_COLOR_REGEX),
  faviconUrl: z
    .string()
    .url()
    .refine((url) => url.startsWith('https://'), {
      message: 'Solo se permiten favicons servidos sobre HTTPS.',
    })
    .optional(),
  domain: z.string().trim().min(1).max(255),
  username: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(512),
  totp: TotpConfigSchema.optional(),
  notes: z.string().max(2_000).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  favorite: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  lastUsedAt: z.string().datetime().optional(),
});

export type CredentialEntry = z.infer<typeof CredentialEntrySchema>;

export const CreateCredentialInputSchema = z.object({
  serviceName: z.string().trim().min(1).max(100),
  iconKey: z.enum(SERVICE_ICON_KEYS).default('custom'),
  accentColor: z.string().regex(HEX_COLOR_REGEX).default('#0D9488'),
  faviconUrl: z
    .string()
    .url()
    .refine((url) => url.startsWith('https://'), {
      message: 'Solo se permiten favicons servidos sobre HTTPS.',
    })
    .optional(),
  domain: z.string().trim().min(1).max(255),
  username: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(512),
  totp: TotpConfigSchema.optional(),
  notes: z.string().max(2_000).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  favorite: z.boolean().default(false),
});

export type CreateCredentialInput = z.infer<typeof CreateCredentialInputSchema>;

export const UpdateCredentialInputSchema = CreateCredentialInputSchema.partial();

export type UpdateCredentialInput = z.infer<typeof UpdateCredentialInputSchema>;

export const VaultDocumentSchema = z.object({
  version: z.literal(1),
  vaultId: z.string().uuid(),
  revision: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
  entries: z.array(CredentialEntrySchema),
});

export type VaultDocument = z.infer<typeof VaultDocumentSchema>;

export const Argon2ParamsSchema = z.object({
  memoryKiB: z.number().int().min(8_192).max(262_144),
  iterations: z.number().int().min(2).max(10),
  parallelism: z.number().int().min(1).max(4),
});

export type Argon2Params = z.infer<typeof Argon2ParamsSchema>;

/**
 * Formato de respaldo cifrado portátil `.tkpv` (Argon2id + XChaCha20-Poly1305).
 * `format` indica la versión del documento que viaja cifrado: v1 (solo credenciales) o v2
 * (espacios y tipos de elemento). Ambos se aceptan al importar.
 */
export const EncryptedVaultBackupSchema = z.object({
  format: z.enum(VAULT_BACKUP_FORMATS),
  kdf: z.literal(CRYPTO_ALGORITHMS.KDF_VAULT),
  kdfParams: Argon2ParamsSchema,
  saltB64: z.string().min(32),
  aead: z.enum([CRYPTO_ALGORITHMS.AEAD_PRIMARY, CRYPTO_ALGORITHMS.AEAD_FALLBACK]),
  nonceB64: z.string().min(16),
  ciphertextB64: z.string().min(24),
  exportedAt: z.string().datetime(),
});

export type EncryptedVaultBackup = z.infer<typeof EncryptedVaultBackupSchema>;

/**
 * Cifrado en reposo de la bóveda local y respaldos portables `.tkpv` (Argon2id + XChaCha20-Poly1305).
 * Autor: Ing. Heri Espinosa
 *
 * Garantiza que nunca exista un solo byte de credenciales en texto plano sobre disco,
 * tanto en la persistencia del móvil (clave maestra en Keychain/Keystore) como en archivos
 * de respaldo exportados por el usuario.
 */

import {
  CRYPTO_ALGORITHMS,
  EncryptedVaultBackupSchema,
  VAULT_BACKUP_FORMAT,
  VAULT_BACKUP_FORMAT_V2,
  ValidationError,
  VaultDocumentSchema,
  VaultDocumentV2Schema,
  type AeadAlgorithm,
  type AnyVaultDocument,
  type Argon2Params,
  type EncryptedVaultBackup,
  type VaultBackupFormat,
  type VaultDocument,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import { decryptAead, encryptAead } from '../core/aead.js';
import {
  bytesToUtf8,
  decodeBase64Url,
  encodeBase64Url,
  randomBytes,
  utf8ToBytes,
  zeroize,
} from '../core/bytes.js';
import { DEFAULT_ARGON2_PARAMS, deriveVaultKeyArgon2id } from '../core/kdf.js';

export const SealedLocalVaultSchema = z.object({
  version: z.literal(1),
  algorithm: z.enum([CRYPTO_ALGORITHMS.AEAD_PRIMARY, CRYPTO_ALGORITHMS.AEAD_FALLBACK]),
  nonceB64: z.string().min(16),
  ciphertextB64: z.string().min(24),
  updatedAt: z.string().datetime(),
});

export type SealedLocalVault = z.infer<typeof SealedLocalVaultSchema>;

const LOCAL_VAULT_AAD = utf8ToBytes('tapkeypass:local-vault:v1');

/**
 * Cifra el documento completo de la bóveda usando la clave simétrica de 256 bits
 * custodiada por hardware en el Keychain/Keystore del dispositivo móvil.
 */
export function sealLocalVault(
  vault: VaultDocument,
  vaultKey: Uint8Array,
  algorithm: AeadAlgorithm = CRYPTO_ALGORITHMS.AEAD_PRIMARY,
): SealedLocalVault {
  const validated = VaultDocumentSchema.safeParse(vault);
  if (!validated.success) {
    throw new ValidationError('La bóveda no cumple el esquema requerido antes del cifrado.');
  }

  const plaintext = utf8ToBytes(JSON.stringify(validated.data));
  try {
    const sealed = encryptAead(vaultKey, plaintext, LOCAL_VAULT_AAD, algorithm);
    return {
      version: 1,
      algorithm: sealed.algorithm,
      nonceB64: encodeBase64Url(sealed.nonce),
      ciphertextB64: encodeBase64Url(sealed.ciphertext),
      updatedAt: validated.data.updatedAt,
    };
  } finally {
    zeroize(plaintext);
  }
}

/**
 * Descifra la bóveda local cifrada y valida su estructura completa mediante Zod.
 */
export function unsealLocalVault(rawSealed: unknown, vaultKey: Uint8Array): VaultDocument {
  const parsed = SealedLocalVaultSchema.safeParse(rawSealed);
  if (!parsed.success) {
    throw new ValidationError('El sobre cifrado de la bóveda local está corrupto.');
  }

  const sealed = parsed.data;
  const plaintext = decryptAead(
    vaultKey,
    decodeBase64Url(sealed.nonceB64),
    decodeBase64Url(sealed.ciphertextB64),
    LOCAL_VAULT_AAD,
    sealed.algorithm,
  );

  try {
    const json: unknown = JSON.parse(bytesToUtf8(plaintext));
    const validatedVault = VaultDocumentSchema.safeParse(json);
    if (!validatedVault.success) {
      throw new ValidationError('El contenido descifrado de la bóveda no cumple el esquema esperado.');
    }
    return validatedVault.data;
  } finally {
    zeroize(plaintext);
  }
}

function buildBackupAad(
  format: VaultBackupFormat,
  kdfParams: Argon2Params,
  saltB64: string,
  aead: AeadAlgorithm,
): Uint8Array {
  return utf8ToBytes(
    `${format}|${CRYPTO_ALGORITHMS.KDF_VAULT}|m=${kdfParams.memoryKiB}|t=${kdfParams.iterations}|p=${kdfParams.parallelism}|${aead}|${saltB64}`,
  );
}

/**
 * Valida un documento de bóveda según su versión y devuelve el formato `.tkpv` que le corresponde.
 */
function validateBackupDocument(
  vault: AnyVaultDocument,
): { readonly format: VaultBackupFormat; readonly document: AnyVaultDocument } | null {
  if (vault.version === 2) {
    const validated = VaultDocumentV2Schema.safeParse(vault);
    return validated.success ? { format: VAULT_BACKUP_FORMAT_V2, document: validated.data } : null;
  }
  const validated = VaultDocumentSchema.safeParse(vault);
  return validated.success ? { format: VAULT_BACKUP_FORMAT, document: validated.data } : null;
}

/**
 * Exporta la bóveda completa a un paquete cifrado portátil `.tkpv` protegido por
 * contraseña maestra del usuario mediante Argon2id + XChaCha20-Poly1305.
 * El formato (`tapkeypass-vault-v1` o `-v2`) se elige según la versión del documento
 * y queda ligado al AAD, de modo que no se puede cambiar sin invalidar el respaldo.
 */
export function exportEncryptedVaultBackup(
  vault: AnyVaultDocument,
  passphrase: string,
  options: {
    readonly kdfParams?: Argon2Params;
    readonly algorithm?: AeadAlgorithm;
    readonly exportedAt?: string;
  } = {},
): EncryptedVaultBackup {
  const validated = validateBackupDocument(vault);
  if (!validated) {
    throw new ValidationError('La bóveda a exportar contiene datos inválidos.');
  }

  const kdfParams = options.kdfParams ?? DEFAULT_ARGON2_PARAMS;
  const algorithm = options.algorithm ?? CRYPTO_ALGORITHMS.AEAD_PRIMARY;
  const salt = randomBytes(32);
  const saltB64 = encodeBase64Url(salt);
  const derivedKey = deriveVaultKeyArgon2id(passphrase, salt, kdfParams);
  const plaintext = utf8ToBytes(JSON.stringify(validated.document));

  try {
    const aad = buildBackupAad(validated.format, kdfParams, saltB64, algorithm);
    const sealed = encryptAead(derivedKey, plaintext, aad, algorithm);

    return {
      format: validated.format,
      kdf: CRYPTO_ALGORITHMS.KDF_VAULT,
      kdfParams,
      saltB64,
      aead: sealed.algorithm,
      nonceB64: encodeBase64Url(sealed.nonce),
      ciphertextB64: encodeBase64Url(sealed.ciphertext),
      exportedAt: options.exportedAt ?? new Date().toISOString(),
    };
  } finally {
    zeroize(derivedKey, plaintext);
  }
}

/**
 * Importa y autentica un archivo de respaldo cifrado `.tkpv` verificando primero su esquema Zod,
 * derivando la clave vía Argon2id y validando la integridad AEAD + AAD.
 * Devuelve el documento en su versión original (v1 o v2): migrarlo es responsabilidad del llamador.
 */
export function importEncryptedVaultBackup(
  rawBackup: unknown,
  passphrase: string,
): AnyVaultDocument {
  const parsed = EncryptedVaultBackupSchema.safeParse(rawBackup);
  if (!parsed.success) {
    throw new ValidationError('El archivo de respaldo .tkpv no tiene un formato válido.');
  }

  const backup = parsed.data;
  const salt = decodeBase64Url(backup.saltB64);
  const derivedKey = deriveVaultKeyArgon2id(passphrase, salt, backup.kdfParams);
  const aad = buildBackupAad(backup.format, backup.kdfParams, backup.saltB64, backup.aead);

  try {
    const plaintext = decryptAead(
      derivedKey,
      decodeBase64Url(backup.nonceB64),
      decodeBase64Url(backup.ciphertextB64),
      aad,
      backup.aead,
    );

    try {
      const json: unknown = JSON.parse(bytesToUtf8(plaintext));
      const validatedVault =
        backup.format === VAULT_BACKUP_FORMAT_V2
          ? VaultDocumentV2Schema.safeParse(json)
          : VaultDocumentSchema.safeParse(json);
      if (!validatedVault.success) {
        throw new ValidationError('El respaldo descifrado contiene una bóveda corrupta.');
      }
      return validatedVault.data;
    } finally {
      zeroize(plaintext);
    }
  } finally {
    zeroize(derivedKey);
  }
}

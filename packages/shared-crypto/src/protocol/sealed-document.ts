/**
 * Sellado genérico de documentos pequeños en reposo (XChaCha20-Poly1305 / AES-256-GCM).
 * Autor: Ing. Heri Espinosa
 *
 * Generaliza el patrón de la bóveda local para cualquier documento validado con Zod:
 * - El documento se valida ANTES de cifrar y DESPUÉS de descifrar.
 * - La etiqueta `aadLabel` va como dato asociado: un sobre de un tipo (p. ej. la lista de
 *   dispositivos de confianza) no puede hacerse pasar por otro aunque use la misma clave.
 * - El texto plano intermedio se borra de memoria al terminar.
 */

import { CRYPTO_ALGORITHMS, ValidationError, type AeadAlgorithm } from '@tapkeypass/shared-types';
import { z } from 'zod';
import { decryptAead, encryptAead } from '../core/aead.js';
import { bytesToUtf8, decodeBase64Url, encodeBase64Url, utf8ToBytes, zeroize } from '../core/bytes.js';

export const SealedDocumentSchema = z.object({
  version: z.literal(1),
  algorithm: z.enum([CRYPTO_ALGORITHMS.AEAD_PRIMARY, CRYPTO_ALGORITHMS.AEAD_FALLBACK]),
  nonceB64: z.string().min(16).max(64),
  ciphertextB64: z.string().min(24),
});
export type SealedDocument = z.infer<typeof SealedDocumentSchema>;

function aadFor(label: string): Uint8Array {
  return utf8ToBytes(`tapkeypass:sealed-document:v1|${label}`);
}

/** Valida y cifra un documento con la clave indicada. */
export function sealDocument<T>(
  schema: z.ZodType<T>,
  document: T,
  key: Uint8Array,
  aadLabel: string,
  algorithm: AeadAlgorithm = CRYPTO_ALGORITHMS.AEAD_PRIMARY,
): SealedDocument {
  const validated = schema.safeParse(document);
  if (!validated.success) {
    throw new ValidationError(`El documento «${aadLabel}» no cumple su esquema antes de sellarlo.`);
  }
  const plaintext = utf8ToBytes(JSON.stringify(validated.data));
  try {
    const sealed = encryptAead(key, plaintext, aadFor(aadLabel), algorithm);
    return {
      version: 1,
      algorithm: sealed.algorithm,
      nonceB64: encodeBase64Url(sealed.nonce),
      ciphertextB64: encodeBase64Url(sealed.ciphertext),
    };
  } finally {
    zeroize(plaintext);
  }
}

/** Descifra, autentica y valida un documento sellado con `sealDocument`. */
export function unsealDocument<T>(
  schema: z.ZodType<T>,
  rawSealed: unknown,
  key: Uint8Array,
  aadLabel: string,
): T {
  const parsed = SealedDocumentSchema.safeParse(rawSealed);
  if (!parsed.success) {
    throw new ValidationError(`El sobre «${aadLabel}» está corrupto.`);
  }
  const plaintext = decryptAead(
    key,
    decodeBase64Url(parsed.data.nonceB64),
    decodeBase64Url(parsed.data.ciphertextB64),
    aadFor(aadLabel),
    parsed.data.algorithm,
  );
  try {
    const json: unknown = JSON.parse(bytesToUtf8(plaintext));
    const validated = schema.safeParse(json);
    if (!validated.success) {
      throw new ValidationError(`El contenido de «${aadLabel}» no cumple su esquema.`);
    }
    return validated.data;
  } finally {
    zeroize(plaintext);
  }
}

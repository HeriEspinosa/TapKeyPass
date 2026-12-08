/**
 * Primitivas de cifrado autenticado (AEAD) para TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Implementa XChaCha20-Poly1305 (nonce aleatorio de 192 bits — recomendado por defecto)
 * y AES-256-GCM (nonce de 96 bits) usando exclusivamente `@noble/ciphers` auditado.
 */

import { gcm } from '@noble/ciphers/aes.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import {
  CRYPTO_ALGORITHMS,
  CryptoError,
  type AeadAlgorithm,
} from '@tapkeypass/shared-types';
import { randomBytes } from './bytes.js';

export interface AeadSealedPayload {
  readonly algorithm: AeadAlgorithm;
  readonly nonce: Uint8Array;
  readonly ciphertext: Uint8Array;
}

const KEY_LENGTH_BYTES = 32;
const XCHACHA_NONCE_BYTES = 24;
const AES_GCM_NONCE_BYTES = 12;

function assertKeyLength(key: Uint8Array): void {
  if (key.byteLength !== KEY_LENGTH_BYTES) {
    throw new CryptoError(
      'CRYPTO_ERROR',
      `La clave AEAD debe medir exactamente 32 bytes (256 bits), recibido: ${key.byteLength}.`,
    );
  }
}

/**
 * Cifra y autentica `plaintext` ligando datos asociados (`aad`) que no se cifran
 * pero quedan protegidos contra cualquier alteración (sessionId, msgId, timestamp, dirección).
 */
export function encryptAead(
  key: Uint8Array,
  plaintext: Uint8Array,
  aad: Uint8Array,
  algorithm: AeadAlgorithm = CRYPTO_ALGORITHMS.AEAD_PRIMARY,
): AeadSealedPayload {
  assertKeyLength(key);

  if (algorithm === CRYPTO_ALGORITHMS.AEAD_PRIMARY) {
    const nonce = randomBytes(XCHACHA_NONCE_BYTES);
    const cipher = xchacha20poly1305(key, nonce, aad);
    const ciphertext = cipher.encrypt(plaintext);
    return { algorithm, nonce, ciphertext };
  }

  const nonce = randomBytes(AES_GCM_NONCE_BYTES);
  const cipher = gcm(key, nonce, aad);
  const ciphertext = cipher.encrypt(plaintext);
  return { algorithm, nonce, ciphertext };
}

/**
 * Descifra y verifica la etiqueta de autenticación AEAD. Cualquier alteración de un solo bit
 * en el ciphertext, el nonce o el AAD produce `CryptoError('DECRYPTION_FAILED')`.
 */
export function decryptAead(
  key: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
  aad: Uint8Array,
  algorithm: AeadAlgorithm = CRYPTO_ALGORITHMS.AEAD_PRIMARY,
): Uint8Array {
  assertKeyLength(key);

  const expectedNonceLength =
    algorithm === CRYPTO_ALGORITHMS.AEAD_PRIMARY ? XCHACHA_NONCE_BYTES : AES_GCM_NONCE_BYTES;

  if (nonce.byteLength !== expectedNonceLength) {
    throw new CryptoError(
      'DECRYPTION_FAILED',
      `Longitud de nonce inválida para ${algorithm}: esperado ${expectedNonceLength}, recibido ${nonce.byteLength}.`,
    );
  }

  try {
    if (algorithm === CRYPTO_ALGORITHMS.AEAD_PRIMARY) {
      const cipher = xchacha20poly1305(key, nonce, aad);
      return cipher.decrypt(ciphertext);
    }

    const cipher = gcm(key, nonce, aad);
    return cipher.decrypt(ciphertext);
  } catch {
    throw new CryptoError(
      'DECRYPTION_FAILED',
      'Fallo de descifrado o verificación de integridad AEAD (etiqueta inválida o AAD manipulado).',
    );
  }
}

/**
 * Derivación de claves (Argon2id + HKDF-SHA256) y autenticación de transcripción (HMAC-SHA256).
 * Autor: Ing. Heri Espinosa
 *
 * Aplica separación estricta de dominios criptográficos para que cada dirección del canal
 * y cada propósito (confirmación de clave, transporte, sincronización de bóveda) utilice
 * una subclave independiente derivada del secreto híbrido post-cuántico.
 */

import { argon2id } from '@noble/hashes/argon2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { CryptoError, type Argon2Params, type KemSuiteId } from '@tapkeypass/shared-types';
import { concatBytes, constantTimeEqual, utf8ToBytes, zeroize } from './bytes.js';

/**
 * Parámetros endurecidos por defecto de Argon2id (OWASP interactivo para móvil/web):
 * 32 MiB de memoria, 3 iteraciones y paralelismo 1, logrando un equilibrio seguro
 * frente a fuerza bruta con GPU/ASIC manteniendo desbloqueo ágil.
 */
export const DEFAULT_ARGON2_PARAMS: Argon2Params = {
  memoryKiB: 32_768,
  iterations: 3,
  parallelism: 1,
};

export interface DerivedSessionKeys {
  readonly extToMobileKey: Uint8Array;
  readonly mobileToExtKey: Uint8Array;
  readonly mobileConfirmKey: Uint8Array;
  readonly extConfirmKey: Uint8Array;
  readonly vaultSyncKey: Uint8Array;
  /** Sobreescribe todas las subclaves en memoria RAM con ceros. */
  zeroizeAll: () => void;
}

export interface HybridKdfInput {
  /** Suite KEM negociada: se liga al IKM para impedir reutilizar secretos entre suites. */
  readonly suite: KemSuiteId;
  readonly mlKemSharedSecret: Uint8Array;
  readonly x25519SharedSecret: Uint8Array;
  readonly sessionId: string;
  readonly pairingNonce: Uint8Array;
  readonly pqPubKeyHash: Uint8Array;
}

/**
 * Calcula SHA-256 sobre uno o varios buffers concatenados.
 */
export function hashSha256(...chunks: readonly Uint8Array[]): Uint8Array {
  return sha256(concatBytes(...chunks));
}

/**
 * Deriva una clave maestra de 256 bits desde la contraseña maestra del usuario
 * utilizando Argon2id con salt aleatorio único de al menos 16 bytes.
 */
export function deriveVaultKeyArgon2id(
  passphrase: string,
  salt: Uint8Array,
  params: Argon2Params = DEFAULT_ARGON2_PARAMS,
): Uint8Array {
  if (passphrase.length < 8) {
    throw new CryptoError(
      'CRYPTO_ERROR',
      'La contraseña maestra debe tener al menos 8 caracteres para derivación Argon2id.',
    );
  }
  if (salt.byteLength < 16) {
    throw new CryptoError(
      'CRYPTO_ERROR',
      'El salt para Argon2id debe tener al menos 16 bytes de entropía.',
    );
  }

  const passwordBytes = utf8ToBytes(passphrase);
  try {
    return argon2id(passwordBytes, salt, {
      t: params.iterations,
      m: params.memoryKiB,
      p: params.parallelism,
      dkLen: 32,
    });
  } finally {
    zeroize(passwordBytes);
  }
}

/**
 * Combina el secreto post-cuántico ML-KEM y el secreto clásico X25519 mediante
 * HKDF-SHA256 con un salt vinculado al `sessionId`, `pairingNonce` y `pqPubKeyHash`.
 *
 * IKM = "TAPKEYPASS-HYBRID-V2|<suite>|" ‖ SS_ML-KEM (32 B) ‖ SS_X25519 (32 B)
 *
 * El identificador de suite termina en un delimitador y ambos secretos tienen longitud fija,
 * por lo que la codificación es inequívoca. Propiedad híbrida: el canal permanece confidencial
 * mientras al menos uno de los dos esquemas (ML-KEM o X25519) resista al atacante.
 */
export function deriveHybridSessionKeys(input: HybridKdfInput): DerivedSessionKeys {
  const ikm = concatBytes(
    utf8ToBytes(`TAPKEYPASS-HYBRID-V2|${input.suite}|`),
    input.mlKemSharedSecret,
    input.x25519SharedSecret,
  );
  const salt = hashSha256(
    utf8ToBytes(input.sessionId),
    input.pairingNonce,
    input.pqPubKeyHash,
  );

  try {
    const extToMobileKey = hkdf(
      sha256,
      ikm,
      salt,
      utf8ToBytes('tapkeypass:v2:ext-to-mobile'),
      32,
    );
    const mobileToExtKey = hkdf(
      sha256,
      ikm,
      salt,
      utf8ToBytes('tapkeypass:v2:mobile-to-ext'),
      32,
    );
    const mobileConfirmKey = hkdf(
      sha256,
      ikm,
      salt,
      utf8ToBytes('tapkeypass:v2:key-confirm-mobile'),
      32,
    );
    const extConfirmKey = hkdf(
      sha256,
      ikm,
      salt,
      utf8ToBytes('tapkeypass:v2:key-confirm-ext'),
      32,
    );
    const vaultSyncKey = hkdf(
      sha256,
      ikm,
      salt,
      utf8ToBytes('tapkeypass:v2:vault-sync'),
      32,
    );

    return {
      extToMobileKey,
      mobileToExtKey,
      mobileConfirmKey,
      extConfirmKey,
      vaultSyncKey,
      zeroizeAll: () => {
        zeroize(
          extToMobileKey,
          mobileToExtKey,
          mobileConfirmKey,
          extConfirmKey,
          vaultSyncKey,
        );
      },
    };
  } finally {
    zeroize(ikm, salt);
  }
}

/**
 * Genera la etiqueta HMAC-SHA256 de confirmación de clave sobre la transcripción del handshake.
 */
export function computeKeyConfirmationMac(
  confirmKey: Uint8Array,
  transcriptParts: readonly Uint8Array[],
): Uint8Array {
  return hmac(sha256, confirmKey, concatBytes(...transcriptParts));
}

/**
 * Verifica en tiempo constante la etiqueta de confirmación mutua del handshake.
 */
export function verifyKeyConfirmationMac(
  confirmKey: Uint8Array,
  transcriptParts: readonly Uint8Array[],
  providedMac: Uint8Array,
): boolean {
  const expectedMac = computeKeyConfirmationMac(confirmKey, transcriptParts);
  try {
    return constantTimeEqual(expectedMac, providedMac);
  } finally {
    zeroize(expectedMac);
  }
}

/**
 * Intercambio de claves híbrido Post-Cuántico (ML-KEM-768 NIST FIPS 203 + X25519).
 * Autor: Ing. Heri Espinosa
 *
 * Implementa el establecimiento de sesión de cero confianza:
 * - La extensión genera un par efímero ML-KEM-768 + X25519 y publica en el QR el hash
 *   SHA-256 de su clave pública ML-KEM-768 para mantener el código QR compacto y rápido.
 * - El móvil verifica el pin SHA-256 contra el QR antes de encapsular el secreto cuántico,
 *   impidiendo ataques Man-in-the-Middle incluso por parte de un servidor relay comprometido.
 */

import { x25519 } from '@noble/curves/ed25519.js';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { CryptoError } from '@tapkeypass/shared-types';
import { constantTimeEqual, randomBytes, zeroize } from './bytes.js';
import { hashSha256 } from './kdf.js';

export interface ExtensionHybridKeyPair {
  readonly mlKemPublicKey: Uint8Array;
  readonly mlKemSecretKey: Uint8Array;
  readonly x25519PublicKey: Uint8Array;
  readonly x25519SecretKey: Uint8Array;
  readonly pqPubKeyHash: Uint8Array;
  readonly pairingNonce: Uint8Array;
  zeroizeSecrets: () => void;
}

export interface MobileEncapsulationResult {
  readonly mlKemCiphertext: Uint8Array;
  readonly mobileX25519PublicKey: Uint8Array;
  readonly mlKemSharedSecret: Uint8Array;
  readonly x25519SharedSecret: Uint8Array;
  zeroizeSecrets: () => void;
}

export interface ExtensionDecapsulationResult {
  readonly mlKemSharedSecret: Uint8Array;
  readonly x25519SharedSecret: Uint8Array;
  zeroizeSecrets: () => void;
}

/**
 * Genera el par híbrido efímero de la extensión (ML-KEM-768 + X25519) y el compromiso SHA-256
 * que se incrustará dentro del código QR de emparejamiento.
 */
export function generateExtensionHybridKeyPair(): ExtensionHybridKeyPair {
  const mlKemSeed = randomBytes(64);
  const x25519SecretKey = randomBytes(32);
  const pairingNonce = randomBytes(16);

  try {
    const mlKemPair = ml_kem768.keygen(mlKemSeed);
    const x25519PublicKey = x25519.getPublicKey(x25519SecretKey);
    const pqPubKeyHash = hashSha256(mlKemPair.publicKey);

    return {
      mlKemPublicKey: mlKemPair.publicKey,
      mlKemSecretKey: mlKemPair.secretKey,
      x25519PublicKey,
      x25519SecretKey,
      pqPubKeyHash,
      pairingNonce,
      zeroizeSecrets: () => {
        zeroize(mlKemPair.secretKey, x25519SecretKey);
      },
    };
  } finally {
    zeroize(mlKemSeed);
  }
}

/**
 * Ejecuta el lado móvil del intercambio híbrido:
 * 1) Verifica que la clave pública ML-KEM-768 recibida coincida con `expectedPqPubHash` del QR.
 * 2) Encapsula un secreto post-cuántico de 256 bits con ML-KEM-768.
 * 3) Genera un par efímero X25519 y calcula el secreto compartido ECDH.
 */
export function encapsulateHybridSecret(params: {
  readonly mlKemPublicKey: Uint8Array;
  readonly expectedPqPubHash: Uint8Array;
  readonly extensionX25519PublicKey: Uint8Array;
}): MobileEncapsulationResult {
  const computedHash = hashSha256(params.mlKemPublicKey);
  if (!constantTimeEqual(computedHash, params.expectedPqPubHash)) {
    throw new CryptoError(
      'PQ_KEY_PIN_MISMATCH',
      'La clave pública ML-KEM-768 recibida no coincide con el hash comprometido en el código QR. Posible ataque MITM.',
    );
  }

  const mlKemSeed = randomBytes(32);
  const mobileX25519Secret = randomBytes(32);

  try {
    const encapsulated = ml_kem768.encapsulate(params.mlKemPublicKey, mlKemSeed);
    const mobileX25519PublicKey = x25519.getPublicKey(mobileX25519Secret);
    const x25519SharedSecret = x25519.getSharedSecret(
      mobileX25519Secret,
      params.extensionX25519PublicKey,
    );

    return {
      mlKemCiphertext: encapsulated.cipherText,
      mobileX25519PublicKey,
      mlKemSharedSecret: encapsulated.sharedSecret,
      x25519SharedSecret,
      zeroizeSecrets: () => {
        zeroize(encapsulated.sharedSecret, x25519SharedSecret);
      },
    };
  } finally {
    zeroize(mlKemSeed, mobileX25519Secret);
  }
}

/**
 * Ejecuta el lado de la extensión del intercambio híbrido decapsulando el texto cifrado
 * ML-KEM-768 y completando el acuerdo ECDH X25519.
 */
export function decapsulateHybridSecret(params: {
  readonly mlKemSecretKey: Uint8Array;
  readonly extensionX25519SecretKey: Uint8Array;
  readonly mlKemCiphertext: Uint8Array;
  readonly mobileX25519PublicKey: Uint8Array;
}): ExtensionDecapsulationResult {
  try {
    const mlKemSharedSecret = ml_kem768.decapsulate(
      params.mlKemCiphertext,
      params.mlKemSecretKey,
    );
    const x25519SharedSecret = x25519.getSharedSecret(
      params.extensionX25519SecretKey,
      params.mobileX25519PublicKey,
    );

    return {
      mlKemSharedSecret,
      x25519SharedSecret,
      zeroizeSecrets: () => {
        zeroize(mlKemSharedSecret, x25519SharedSecret);
      },
    };
  } catch {
    throw new CryptoError(
      'CRYPTO_ERROR',
      'No fue posible decapsular el secreto híbrido ML-KEM-768 + X25519.',
    );
  }
}

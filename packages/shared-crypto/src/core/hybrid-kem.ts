/**
 * Intercambio de claves híbrido Post-Cuántico con agilidad criptográfica (ML-KEM NIST FIPS 203 + X25519).
 * Autor: Ing. Heri Espinosa
 *
 * Implementa el establecimiento de sesión de cero confianza:
 * - La extensión genera un par efímero ML-KEM (1024 por defecto, 768 por compatibilidad) + X25519
 *   y publica en el QR el hash SHA-256 de su clave pública ML-KEM junto con la suite elegida,
 *   manteniendo el código QR compacto y rápido de escanear.
 * - El móvil verifica el pin SHA-256 contra el QR antes de encapsular el secreto cuántico,
 *   impidiendo ataques Man-in-the-Middle incluso por parte de un servidor relay comprometido.
 *
 * Patrón Strategy: cada suite registrada en `KEM_SUITES` se resuelve a una estrategia
 * `MlKemStrategy` con sus primitivas y tamaños exactos. Agregar una suite nueva solo exige
 * registrarla en las constantes y en el mapa `ML_KEM_STRATEGIES`.
 */

import { x25519 } from '@noble/curves/ed25519.js';
import { ml_kem1024, ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import {
  CryptoError,
  DEFAULT_KEM_SUITE,
  KEM_SUITES,
  KEM_SUITE_DESCRIPTORS,
  type KemSuiteId,
} from '@tapkeypass/shared-types';
import { constantTimeEqual, randomBytes, zeroize } from './bytes.js';
import { hashSha256 } from './kdf.js';

/**
 * Contrato mínimo de una primitiva ML-KEM usada por TapKeyPass.
 */
export interface MlKemStrategy {
  readonly suite: KemSuiteId;
  readonly publicKeyBytes: number;
  readonly ciphertextBytes: number;
  keygen: (seed: Uint8Array) => { publicKey: Uint8Array; secretKey: Uint8Array };
  encapsulate: (
    publicKey: Uint8Array,
    message: Uint8Array,
  ) => { cipherText: Uint8Array; sharedSecret: Uint8Array };
  decapsulate: (cipherText: Uint8Array, secretKey: Uint8Array) => Uint8Array;
}

const ML_KEM_STRATEGIES: Readonly<Record<KemSuiteId, MlKemStrategy>> = {
  [KEM_SUITES.HYBRID_1024]: {
    suite: KEM_SUITES.HYBRID_1024,
    publicKeyBytes: KEM_SUITE_DESCRIPTORS[KEM_SUITES.HYBRID_1024].mlKemPublicKeyBytes,
    ciphertextBytes: KEM_SUITE_DESCRIPTORS[KEM_SUITES.HYBRID_1024].mlKemCiphertextBytes,
    keygen: (seed) => ml_kem1024.keygen(seed),
    encapsulate: (publicKey, message) => ml_kem1024.encapsulate(publicKey, message),
    decapsulate: (cipherText, secretKey) => ml_kem1024.decapsulate(cipherText, secretKey),
  },
  [KEM_SUITES.HYBRID_768]: {
    suite: KEM_SUITES.HYBRID_768,
    publicKeyBytes: KEM_SUITE_DESCRIPTORS[KEM_SUITES.HYBRID_768].mlKemPublicKeyBytes,
    ciphertextBytes: KEM_SUITE_DESCRIPTORS[KEM_SUITES.HYBRID_768].mlKemCiphertextBytes,
    keygen: (seed) => ml_kem768.keygen(seed),
    encapsulate: (publicKey, message) => ml_kem768.encapsulate(publicKey, message),
    decapsulate: (cipherText, secretKey) => ml_kem768.decapsulate(cipherText, secretKey),
  },
};

/**
 * Resuelve la estrategia ML-KEM de una suite registrada.
 */
export function getMlKemStrategy(suite: KemSuiteId): MlKemStrategy {
  return ML_KEM_STRATEGIES[suite];
}

export interface ExtensionHybridKeyPair {
  readonly suite: KemSuiteId;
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
 * Genera el par híbrido efímero de la extensión (ML-KEM de la suite indicada + X25519) y el
 * compromiso SHA-256 que se incrustará dentro del código QR de emparejamiento.
 */
export function generateExtensionHybridKeyPair(
  suite: KemSuiteId = DEFAULT_KEM_SUITE,
): ExtensionHybridKeyPair {
  const strategy = getMlKemStrategy(suite);
  const mlKemSeed = randomBytes(64);
  const x25519SecretKey = randomBytes(32);
  const pairingNonce = randomBytes(16);

  try {
    const mlKemPair = strategy.keygen(mlKemSeed);
    const x25519PublicKey = x25519.getPublicKey(x25519SecretKey);
    const pqPubKeyHash = hashSha256(mlKemPair.publicKey);

    return {
      suite,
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
 * 1) Verifica que la clave pública ML-KEM tenga el tamaño exacto de la suite fijada.
 * 2) Verifica que la clave pública coincida con `expectedPqPubHash` del QR (anti-MITM).
 * 3) Encapsula un secreto post-cuántico de 256 bits con ML-KEM.
 * 4) Genera un par efímero X25519 y calcula el secreto compartido ECDH.
 */
export function encapsulateHybridSecret(params: {
  readonly suite: KemSuiteId;
  readonly mlKemPublicKey: Uint8Array;
  readonly expectedPqPubHash: Uint8Array;
  readonly extensionX25519PublicKey: Uint8Array;
}): MobileEncapsulationResult {
  const strategy = getMlKemStrategy(params.suite);
  if (params.mlKemPublicKey.byteLength !== strategy.publicKeyBytes) {
    throw new CryptoError(
      'PQ_KEY_PIN_MISMATCH',
      'La clave pública ML-KEM recibida no corresponde al tamaño de la suite fijada en el código QR.',
      { suite: params.suite },
    );
  }

  const computedHash = hashSha256(params.mlKemPublicKey);
  if (!constantTimeEqual(computedHash, params.expectedPqPubHash)) {
    throw new CryptoError(
      'PQ_KEY_PIN_MISMATCH',
      'La clave pública ML-KEM recibida no coincide con el hash comprometido en el código QR. Posible ataque MITM.',
    );
  }

  const mlKemMessage = randomBytes(32);
  const mobileX25519Secret = randomBytes(32);

  try {
    const encapsulated = strategy.encapsulate(params.mlKemPublicKey, mlKemMessage);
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
    zeroize(mlKemMessage, mobileX25519Secret);
  }
}

/**
 * Ejecuta el lado de la extensión del intercambio híbrido decapsulando el texto cifrado
 * ML-KEM de su propia suite y completando el acuerdo ECDH X25519.
 */
export function decapsulateHybridSecret(params: {
  readonly suite: KemSuiteId;
  readonly mlKemSecretKey: Uint8Array;
  readonly extensionX25519SecretKey: Uint8Array;
  readonly mlKemCiphertext: Uint8Array;
  readonly mobileX25519PublicKey: Uint8Array;
}): ExtensionDecapsulationResult {
  const strategy = getMlKemStrategy(params.suite);
  if (params.mlKemCiphertext.byteLength !== strategy.ciphertextBytes) {
    throw new CryptoError(
      'CRYPTO_ERROR',
      'El texto cifrado ML-KEM recibido no corresponde al tamaño de la suite negociada.',
      { suite: params.suite },
    );
  }

  try {
    const mlKemSharedSecret = strategy.decapsulate(params.mlKemCiphertext, params.mlKemSecretKey);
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
      `No fue posible decapsular el secreto híbrido ${KEM_SUITE_DESCRIPTORS[params.suite].displayName}.`,
    );
  }
}

/**
 * Prekeys KEM de largo plazo para el buzón cifrado (ML-KEM-1024 + X25519, firmadas).
 * Autor: Ing. Heri Espinosa
 *
 * Cada dispositivo publica en el relay una prekey: el par público ML-KEM-1024 + X25519 que
 * cualquiera puede usar para dejarle un sobre sellado aunque esté desconectado.
 *
 * - Las claves se derivan con HKDF de una **semilla de 32 bytes**, que es lo único que se
 *   custodia (cabe en Keychain/Keystore; la clave secreta ML-KEM-1024 completa ocupa 3 168 B).
 * - La prekey va firmada con la identidad híbrida del dispositivo (dominio `kem-prekey`), con
 *   fecha de emisión y caducidad (30 días). Quien la usa la verifica con la identidad que ya
 *   conoce por la lista de confianza: un relay malicioso no puede sustituirla.
 * - Al rotar se genera una semilla nueva y se conserva solo la anterior (para sobres en vuelo);
 *   al borrar las semillas viejas, los sobres antiguos ya no pueden descifrarse (secreto hacia
 *   adelante por épocas).
 */

import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  MAILBOX,
  SignedKemPrekeySchema,
  ValidationError,
  type DeviceIdentityPublic,
  type SignedKemPrekey,
} from '@tapkeypass/shared-types';
import {
  concatBytes,
  decodeBase64Url,
  encodeBase64Url,
  randomBytes,
  utf8ToBytes,
  zeroize,
} from '../core/bytes.js';
import { getMlKemStrategy } from '../core/hybrid-kem.js';
import { verifyHybridSignature, type DeviceIdentityKeyPair } from '../core/identity.js';

const PREKEY_SALT = utf8ToBytes('TAPKEYPASS-KEM-PREKEY-V1');

export interface KemPrekeySecret {
  readonly prekeyId: string;
  readonly mlKemSecretKey: Uint8Array;
  readonly x25519SecretKey: Uint8Array;
  zeroize: () => void;
}

export interface KemPrekeyMaterial {
  readonly prekeyId: string;
  readonly mlKemPublicKey: Uint8Array;
  readonly x25519PublicKey: Uint8Array;
  readonly secret: KemPrekeySecret;
}

/** Identificador de prekey: SHA-256 truncado a 16 bytes de ambas claves públicas. */
function computePrekeyId(mlKemPublicKey: Uint8Array, x25519PublicKey: Uint8Array): string {
  return encodeBase64Url(sha256(concatBytes(mlKemPublicKey, x25519PublicKey)).slice(0, MAILBOX.PREKEY_ID_BYTES));
}

/** Semilla nueva de prekey (CSPRNG). */
export function generatePrekeySeed(): Uint8Array {
  return randomBytes(32);
}

/**
 * Deriva de forma determinista el par ML-KEM-1024 + X25519 de una semilla de prekey.
 */
export function derivePrekeyMaterial(seed: Uint8Array): KemPrekeyMaterial {
  if (seed.length !== 32) {
    throw new ValidationError('La semilla de prekey debe medir 32 bytes.');
  }
  const mlKemSeed = hkdf(sha256, seed, PREKEY_SALT, utf8ToBytes('tapkeypass:prekey:ml-kem-1024'), 64);
  const x25519SecretKey = hkdf(sha256, seed, PREKEY_SALT, utf8ToBytes('tapkeypass:prekey:x25519'), 32);
  try {
    const mlKem = getMlKemStrategy(MAILBOX.ENVELOPE_SUITE).keygen(mlKemSeed);
    const x25519PublicKey = x25519.getPublicKey(x25519SecretKey);
    const prekeyId = computePrekeyId(mlKem.publicKey, x25519PublicKey);
    return {
      prekeyId,
      mlKemPublicKey: mlKem.publicKey,
      x25519PublicKey,
      secret: {
        prekeyId,
        mlKemSecretKey: mlKem.secretKey,
        x25519SecretKey,
        zeroize: () => zeroize(mlKem.secretKey, x25519SecretKey),
      },
    };
  } finally {
    zeroize(mlKemSeed);
  }
}

/** Carga canónica firmada de una prekey (todos los campos menos la firma). */
export function prekeySigningPayload(prekey: Omit<SignedKemPrekey, 'signature'>): Uint8Array {
  return utf8ToBytes(
    [
      prekey.v,
      prekey.suite,
      prekey.prekeyId,
      prekey.mlKemPublicB64,
      prekey.x25519PublicB64,
      prekey.issuedAt,
      prekey.expiresAt,
    ].join('|'),
  );
}

/**
 * Firma la parte pública de una prekey con la identidad del dispositivo.
 */
export function signKemPrekey(
  material: KemPrekeyMaterial,
  identity: DeviceIdentityKeyPair,
  issuedAt: number,
  ttlMs: number = MAILBOX.PREKEY_TTL_MS,
): SignedKemPrekey {
  const unsigned = {
    v: 1 as const,
    suite: MAILBOX.ENVELOPE_SUITE,
    prekeyId: material.prekeyId,
    mlKemPublicB64: encodeBase64Url(material.mlKemPublicKey),
    x25519PublicB64: encodeBase64Url(material.x25519PublicKey),
    issuedAt,
    expiresAt: issuedAt + ttlMs,
  };
  return { ...unsigned, signature: identity.sign('kem-prekey', prekeySigningPayload(unsigned)) };
}

/**
 * Verifica una prekey: esquema, vigencia, identificador coherente con las claves y firma
 * híbrida de la identidad indicada. Nunca lanza: devuelve `false` ante cualquier problema.
 */
export function verifyKemPrekey(prekey: unknown, identity: DeviceIdentityPublic, nowMs: number): boolean {
  const parsed = SignedKemPrekeySchema.safeParse(prekey);
  if (!parsed.success) {
    return false;
  }
  const candidate = parsed.data;
  if (candidate.expiresAt <= nowMs || candidate.issuedAt > candidate.expiresAt) {
    return false;
  }
  try {
    const expectedId = computePrekeyId(
      decodeBase64Url(candidate.mlKemPublicB64),
      decodeBase64Url(candidate.x25519PublicB64),
    );
    if (expectedId !== candidate.prekeyId) {
      return false;
    }
  } catch {
    return false;
  }
  const { signature, ...unsigned } = candidate;
  return verifyHybridSignature(identity, 'kem-prekey', prekeySigningPayload(unsigned), signature);
}

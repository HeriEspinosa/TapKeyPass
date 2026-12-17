/**
 * Identidad de largo plazo de cada dispositivo: firma híbrida ML-DSA-87 + Ed25519.
 * Autor: Ing. Heri Espinosa
 *
 * Diseño:
 * - Cada dispositivo custodia UNA semilla de 32 bytes. De ella se derivan, con HKDF-SHA256 y
 *   etiquetas distintas, la clave ML-DSA-87 (post-cuántica, NIST FIPS 204 categoría 5) y la
 *   clave Ed25519 (clásica). Custodiar solo la semilla cabe en Keychain/Keystore y en
 *   `chrome.storage` cifrado, y evita guardar los 4 896 bytes de la clave secreta ML-DSA.
 * - Una firma híbrida solo es válida si AMBAS firmas verifican: un atacante tendría que romper
 *   a la vez la criptografía de retículas y la de curvas elípticas.
 * - Cada firma lleva una etiqueta de dominio (`SignatureDomain`) para que una firma emitida en
 *   un contexto (p. ej. oferta de handshake) nunca sea válida en otro.
 * - El código de seguridad es simétrico: ambos dispositivos calculan el mismo valor a partir de
 *   las dos identidades públicas, sin importar quién lo calcula.
 */

import { ed25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import {
  DEVICE_IDENTITY,
  DeviceIdentityPublicSchema,
  HybridSignatureSchema,
  ValidationError,
  type DeviceIdentityPublic,
  type HybridSignature,
} from '@tapkeypass/shared-types';
import {
  concatBytes,
  decodeBase64Url,
  encodeBase64Url,
  randomBytes,
  utf8ToBytes,
  zeroize,
} from './bytes.js';

/** Contextos en los que una identidad puede firmar. Cada uno produce firmas incompatibles. */
export type SignatureDomain =
  | 'handshake-offer'
  | 'handshake-answer'
  | 'kem-prekey'
  | 'mailbox-register'
  | 'mailbox-auth'
  | 'sealed-envelope'
  | 'workspace-roster'
  | 'org-enroll'
  | 'org-attestation'
  | 'org-attach';

export interface DeviceIdentityKeyPair {
  readonly publicIdentity: DeviceIdentityPublic;
  /** Firma un mensaje en un dominio dado con ambas claves. */
  sign: (domain: SignatureDomain, message: Uint8Array) => HybridSignature;
  /** Borra de la memoria RAM las claves secretas derivadas. */
  zeroizeSecrets: () => void;
}

const SEED_SALT = utf8ToBytes('TAPKEYPASS-DEVICE-IDENTITY-V1');

function deriveSubSeed(seed: Uint8Array, label: string): Uint8Array {
  return hkdf(sha256, seed, SEED_SALT, utf8ToBytes(`tapkeypass:v2:identity:${label}`), 32);
}

function domainSeparatedMessage(domain: SignatureDomain, message: Uint8Array): Uint8Array {
  return concatBytes(utf8ToBytes(`TAPKEYPASS-SIG-V1|${domain}|`), message);
}

/** Genera una semilla nueva de identidad (CSPRNG). Es el único secreto que se custodia. */
export function generateDeviceIdentitySeed(): Uint8Array {
  return randomBytes(DEVICE_IDENTITY.SEED_BYTES);
}

/**
 * Deriva el par de identidad híbrido a partir de la semilla custodiada.
 * La derivación es determinista: la misma semilla produce siempre las mismas claves.
 */
export function deriveDeviceIdentity(seed: Uint8Array): DeviceIdentityKeyPair {
  if (seed.length !== DEVICE_IDENTITY.SEED_BYTES) {
    throw new ValidationError('La semilla de identidad debe medir exactamente 32 bytes.');
  }

  const mlDsaSeed = deriveSubSeed(seed, 'ml-dsa-87');
  const edSeed = deriveSubSeed(seed, 'ed25519');
  const mlDsa = ml_dsa87.keygen(mlDsaSeed);
  // `ed25519.keygen(seed)` reutiliza el MISMO buffer de la semilla como clave secreta: no se
  // borra aquí, sino en `zeroizeSecrets()` junto con la clave ML-DSA.
  const ed = ed25519.keygen(edSeed);
  zeroize(mlDsaSeed);

  const publicIdentity: DeviceIdentityPublic = {
    v: 1,
    mlDsa87B64: encodeBase64Url(mlDsa.publicKey),
    ed25519B64: encodeBase64Url(ed.publicKey),
  };

  let destroyed = false;
  return {
    publicIdentity,
    sign: (domain, message) => {
      if (destroyed) {
        throw new ValidationError('La identidad ya fue destruida y no puede firmar.');
      }
      const payload = domainSeparatedMessage(domain, message);
      return {
        mlDsa87B64: encodeBase64Url(ml_dsa87.sign(payload, mlDsa.secretKey)),
        ed25519B64: encodeBase64Url(ed25519.sign(payload, ed.secretKey)),
      };
    },
    zeroizeSecrets: () => {
      zeroize(mlDsa.secretKey, ed.secretKey);
      destroyed = true;
    },
  };
}

/**
 * Verifica una firma híbrida. Devuelve `true` solo si la identidad y la firma son válidas por
 * esquema y AMBAS componentes verifican. Nunca lanza ante datos malformados: devuelve `false`.
 */
export function verifyHybridSignature(
  identity: DeviceIdentityPublic,
  domain: SignatureDomain,
  message: Uint8Array,
  signature: HybridSignature,
): boolean {
  const parsedIdentity = DeviceIdentityPublicSchema.safeParse(identity);
  const parsedSignature = HybridSignatureSchema.safeParse(signature);
  if (!parsedIdentity.success || !parsedSignature.success) {
    return false;
  }

  try {
    const payload = domainSeparatedMessage(domain, message);
    const mlDsaValid = ml_dsa87.verify(
      decodeBase64Url(parsedSignature.data.mlDsa87B64),
      payload,
      decodeBase64Url(parsedIdentity.data.mlDsa87B64),
    );
    const edValid = ed25519.verify(
      decodeBase64Url(parsedSignature.data.ed25519B64),
      payload,
      decodeBase64Url(parsedIdentity.data.ed25519B64),
      { zip215: false },
    );
    return mlDsaValid && edValid;
  } catch {
    return false;
  }
}

function encodeIdentity(identity: DeviceIdentityPublic): string {
  return `${identity.v}|${identity.mlDsa87B64}|${identity.ed25519B64}`;
}

/**
 * Huella corta de una identidad (SHA-256 de sus claves públicas, base64url de 43 caracteres).
 */
export function identityFingerprint(identity: DeviceIdentityPublic): string {
  return encodeBase64Url(sha256(utf8ToBytes(encodeIdentity(identity))));
}

/**
 * Código de seguridad que el usuario compara en las dos pantallas: 6 grupos de 5 dígitos.
 * Es simétrico (no depende del orden de los argumentos) porque ordena las identidades.
 * Cada grupo sale de 5 bytes del hash (40 bits) reducidos módulo 100 000.
 */
export function computeSafetyCode(a: DeviceIdentityPublic, b: DeviceIdentityPublic): string {
  const [first, second] = [encodeIdentity(a), encodeIdentity(b)].sort();
  const digest = sha256(utf8ToBytes(`TAPKEYPASS-SAFETY-CODE-V1|${first}|${second}`));
  const groups: string[] = [];
  const modulus = 10 ** DEVICE_IDENTITY.SAFETY_CODE_GROUP_DIGITS;

  for (let group = 0; group < DEVICE_IDENTITY.SAFETY_CODE_GROUPS; group += 1) {
    let value = 0;
    for (let offset = 0; offset < 5; offset += 1) {
      value = value * 256 + (digest[group * 5 + offset] ?? 0);
    }
    groups.push(String(value % modulus).padStart(DEVICE_IDENTITY.SAFETY_CODE_GROUP_DIGITS, '0'));
  }
  return groups.join(' ');
}

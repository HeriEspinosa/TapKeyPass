/**
 * Autenticador WebAuthn del teléfono: crea llaves de acceso y firma inicios de sesión (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * El teléfono se comporta como un autenticador de llaves de acceso (passkeys):
 *
 * Crear (`navigator.credentials.create`):
 * 1. Comprueba que el `rpId` es válido para el origen real de la pestaña (regla de WebAuthn).
 * 2. Genera una clave P-256 nueva con el CSPRNG y un identificador aleatorio de 32 bytes.
 * 3. Construye `clientDataJSON` (tipo, reto y origen) y los datos del autenticador:
 *    hash del `rpId`, flags UP + UV + BE + BS + AT, contador 0, AAGUID propio, identificador y
 *    clave pública COSE (ES256).
 * 4. Devuelve el objeto de atestación con formato `none`: el sitio no recibe datos del teléfono.
 *
 * Usar (`navigator.credentials.get`):
 * 1. Misma comprobación del `rpId` y mismo `clientDataJSON`.
 * 2. Firma `authenticatorData || SHA-256(clientDataJSON)` con ECDSA P-256 + SHA-256 (DER).
 *
 * Que el teléfono construya `clientDataJSON` es deliberado: firma solo datos cuyo origen
 * comprobó, nunca un hash ciego que le llegue de fuera.
 *
 * Flags BE/BS: la llave vive en la bóveda y se replica a los teléfonos vinculados, así que se
 * declara «elegible para respaldo» y «respaldada». El contador es 0, como en las llaves
 * sincronizadas de cualquier plataforma.
 */

import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ValidationError, WEBAUTHN, isValidWebAuthnRpId } from '@tapkeypass/shared-types';
import { cborMap, encodeCbor } from '../core/cbor.js';
import { concatBytes, encodeBase64Url, randomBytes, utf8ToBytes } from '../core/bytes.js';

const FLAG_USER_PRESENT = 0x01;
const FLAG_USER_VERIFIED = 0x04;
const FLAG_BACKUP_ELIGIBLE = 0x08;
const FLAG_BACKUP_STATE = 0x10;
const FLAG_ATTESTED_DATA = 0x40;

const ASSERTION_FLAGS = FLAG_USER_PRESENT | FLAG_USER_VERIFIED | FLAG_BACKUP_ELIGIBLE | FLAG_BACKUP_STATE;
const REGISTRATION_FLAGS = ASSERTION_FLAGS | FLAG_ATTESTED_DATA;

/** Prefijo DER de `SubjectPublicKeyInfo` para una clave P-256 sin comprimir (RFC 5480). */
const SPKI_P256_PREFIX = Uint8Array.from([
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce,
  0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
]);

/** Parámetros comunes de ambas ceremonias. */
export interface PasskeyCeremonyInput {
  /** Identificador del sitio que pidió la llave. */
  readonly rpId: string;
  /** Origen REAL de la pestaña (lo aporta el navegador, no la página). */
  readonly origin: string;
  /** Reto aleatorio del sitio. */
  readonly challenge: Uint8Array;
}

export interface CreatedPasskey {
  /** Clave privada P-256 (32 bytes): se guarda cifrada en la bóveda y nunca sale del teléfono. */
  readonly secretKey: Uint8Array;
  readonly credentialId: Uint8Array;
  /** Clave pública en formato SPKI DER (lo que devuelve `getPublicKey()` en el navegador). */
  readonly publicKeySpki: Uint8Array;
  readonly authenticatorData: Uint8Array;
  readonly attestationObject: Uint8Array;
  readonly clientDataJson: Uint8Array;
}

export interface PasskeyAssertion {
  readonly authenticatorData: Uint8Array;
  readonly clientDataJson: Uint8Array;
  /** Firma ECDSA P-256 en DER, como exige WebAuthn para ES256. */
  readonly signature: Uint8Array;
}

/** AAGUID de TapKeyPass en bytes (16). */
export function tapKeyPassAaguid(): Uint8Array {
  const hex = WEBAUTHN.AAGUID.replace(/-/g, '');
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function assertCeremony(input: PasskeyCeremonyInput): void {
  if (!isValidWebAuthnRpId(input.rpId, input.origin)) {
    throw new ValidationError('El sitio pidió una llave para un dominio que no le corresponde.', {
      rpId: input.rpId,
    });
  }
  const length = input.challenge.length;
  if (length < WEBAUTHN.MIN_CHALLENGE_BYTES || length > WEBAUTHN.MAX_CHALLENGE_BYTES) {
    throw new ValidationError('El reto de la llave de acceso tiene un tamaño inválido.');
  }
}

/**
 * `clientDataJSON` en el orden de la especificación (tipo, reto, origen, crossOrigin), que es
 * el que esperan los verificadores con el algoritmo de verificación limitada.
 */
export function buildClientDataJson(
  type: 'webauthn.create' | 'webauthn.get',
  challenge: Uint8Array,
  origin: string,
): Uint8Array {
  const normalizedOrigin = new URL(origin).origin;
  return utf8ToBytes(
    JSON.stringify({ type, challenge: encodeBase64Url(challenge), origin: normalizedOrigin, crossOrigin: false }),
  );
}

/** Clave pública P-256 sin comprimir (65 bytes) → SPKI DER (91 bytes). */
export function p256PublicKeySpki(uncompressedPublicKey: Uint8Array): Uint8Array {
  if (uncompressedPublicKey.length !== 65 || uncompressedPublicKey[0] !== 0x04) {
    throw new ValidationError('Clave pública P-256 inválida.');
  }
  return concatBytes(SPKI_P256_PREFIX, uncompressedPublicKey);
}

/** Clave COSE_Key EC2 / ES256 en orden canónico CTAP2: 1, 3, -1, -2, -3. */
function coseEs256PublicKey(uncompressedPublicKey: Uint8Array): Uint8Array {
  return encodeCbor(
    cborMap([
      [1, 2],
      [3, WEBAUTHN.ALG_ES256],
      [-1, 1],
      [-2, uncompressedPublicKey.slice(1, 33)],
      [-3, uncompressedPublicKey.slice(33, 65)],
    ]),
  );
}

function counterBytes(signCount: number): Uint8Array {
  return Uint8Array.of((signCount >>> 24) & 0xff, (signCount >> 16) & 0xff, (signCount >> 8) & 0xff, signCount & 0xff);
}

/** Crea una llave de acceso nueva para el sitio. */
export function createPasskey(input: PasskeyCeremonyInput): CreatedPasskey {
  assertCeremony(input);
  const secretKey = p256.utils.randomSecretKey(randomBytes(48));
  const publicKey = p256.getPublicKey(secretKey, false);
  const credentialId = randomBytes(WEBAUTHN.CREDENTIAL_ID_BYTES);

  const attestedCredentialData = concatBytes(
    tapKeyPassAaguid(),
    Uint8Array.of((credentialId.length >> 8) & 0xff, credentialId.length & 0xff),
    credentialId,
    coseEs256PublicKey(publicKey),
  );
  const authenticatorData = concatBytes(
    sha256(utf8ToBytes(input.rpId)),
    Uint8Array.of(REGISTRATION_FLAGS),
    counterBytes(0),
    attestedCredentialData,
  );
  // Orden canónico CTAP2 de las claves de texto: "fmt" (3), "attStmt" (7), "authData" (8).
  const attestationObject = encodeCbor(
    cborMap([
      ['fmt', 'none'],
      ['attStmt', cborMap([])],
      ['authData', authenticatorData],
    ]),
  );

  return {
    secretKey,
    credentialId,
    publicKeySpki: p256PublicKeySpki(publicKey),
    authenticatorData,
    attestationObject,
    clientDataJson: buildClientDataJson('webauthn.create', input.challenge, input.origin),
  };
}

/** Firma un inicio de sesión con una llave guardada. */
export function signPasskeyAssertion(
  input: PasskeyCeremonyInput & { readonly secretKey: Uint8Array; readonly signCount?: number },
): PasskeyAssertion {
  assertCeremony(input);
  const authenticatorData = concatBytes(
    sha256(utf8ToBytes(input.rpId)),
    Uint8Array.of(ASSERTION_FLAGS),
    counterBytes(input.signCount ?? 0),
  );
  const clientDataJson = buildClientDataJson('webauthn.get', input.challenge, input.origin);
  // `prehash` (por defecto) aplica SHA-256 al mensaje: ES256 = ECDSA P-256 sobre SHA-256.
  const signature = p256.sign(concatBytes(authenticatorData, sha256(clientDataJson)), input.secretKey, {
    format: 'der',
  });
  return { authenticatorData, clientDataJson, signature };
}

/** Clave pública SPKI de una llave guardada (para mostrarla o comprobarla). */
export function passkeyPublicKeySpki(secretKey: Uint8Array): Uint8Array {
  return p256PublicKeySpki(p256.getPublicKey(secretKey, false));
}

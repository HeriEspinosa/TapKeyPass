/**
 * Sobre sellado del buzón: cifrado hacia la prekey del destinatario y firmado por el remitente.
 * Autor: Ing. Heri Espinosa
 *
 * Sellar:
 * 1. Verificar la prekey del destinatario con la identidad que el remitente YA conoce.
 * 2. Encapsular un secreto ML-KEM-1024 y hacer X25519 con un par efímero nuevo.
 * 3. Derivar la clave con HKDF-SHA256 (IKM = secreto ML-KEM ‖ secreto X25519, sal = SHA-256 de la
 *    cabecera) y cifrar con XChaCha20-Poly1305 usando la cabecera como dato asociado (AAD).
 * 4. Firmar con la identidad híbrida (dominio `sealed-envelope`) la cabecera, el nonce y el hash
 *    del texto cifrado.
 *
 * Abrir: se valida el esquema, el destinatario y la antigüedad, se verifica la firma ANTES de
 * decapsular nada y, al final, el contenido descifrado se valida con su esquema Zod.
 * El relay solo ve la cabecera: remitente, destinatario, tipo, fecha y tamaño.
 */

import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  CRYPTO_ALGORITHMS,
  CryptoError,
  MAILBOX,
  SECURITY_LIMITS,
  SealedEnvelopeSchema,
  type DeviceIdentityPublic,
  type MailboxItemKind,
  type SealedEnvelope,
  type SignedKemPrekey,
} from '@tapkeypass/shared-types';
import type { z } from 'zod';
import { decryptAead, encryptAead } from '../core/aead.js';
import {
  bytesToUtf8,
  concatBytes,
  decodeBase64Url,
  encodeBase64Url,
  randomBytes,
  randomUuid,
  utf8ToBytes,
  zeroize,
} from '../core/bytes.js';
import { getMlKemStrategy } from '../core/hybrid-kem.js';
import { verifyHybridSignature, type DeviceIdentityKeyPair } from '../core/identity.js';
import { verifyKemPrekey, type KemPrekeySecret } from './kem-prekey.js';

type EnvelopeHeader = Omit<SealedEnvelope, 'nonceB64' | 'ciphertextB64' | 'signature'>;

/** Cabecera canónica: todo lo que el relay ve y que queda autenticado por el AEAD y la firma. */
function headerBytes(header: EnvelopeHeader): Uint8Array {
  return utf8ToBytes(
    [
      'TAPKEYPASS-ENVELOPE-V1',
      header.v,
      header.suite,
      header.aead,
      header.envelopeId,
      header.kind,
      header.senderDeviceId,
      header.recipientDeviceId,
      header.prekeyId,
      header.createdAt,
      header.mlKemCiphertextB64,
      header.x25519EphemeralB64,
    ].join('|'),
  );
}

function signaturePayload(header: Uint8Array, nonceB64: string, ciphertextB64: string): Uint8Array {
  return concatBytes(header, utf8ToBytes(`|${nonceB64}|`), sha256(utf8ToBytes(ciphertextB64)));
}

function deriveEnvelopeKey(mlKemSecret: Uint8Array, x25519Secret: Uint8Array, header: Uint8Array): Uint8Array {
  const ikm = concatBytes(mlKemSecret, x25519Secret);
  try {
    return hkdf(sha256, ikm, sha256(header), utf8ToBytes('tapkeypass:sealed-envelope:v1'), 32);
  } finally {
    zeroize(ikm);
  }
}

export interface SealEnvelopeParams {
  readonly kind: MailboxItemKind;
  readonly payload: unknown;
  readonly senderDeviceId: string;
  readonly sender: DeviceIdentityKeyPair;
  readonly recipientDeviceId: string;
  /** Identidad del destinatario tal como la conoce el remitente (lista de confianza). */
  readonly recipientIdentity: DeviceIdentityPublic;
  readonly recipientPrekey: SignedKemPrekey;
  readonly nowMs: number;
}

/**
 * Sella un contenido JSON para un destinatario. Lanza `ENVELOPE_INVALID` si la prekey no está
 * firmada por la identidad esperada o ya caducó.
 */
export function sealEnvelope(params: SealEnvelopeParams): SealedEnvelope {
  if (!verifyKemPrekey(params.recipientPrekey, params.recipientIdentity, params.nowMs)) {
    throw new CryptoError('ENVELOPE_INVALID', 'La prekey del destinatario no es válida o no es suya.');
  }
  const prekey = params.recipientPrekey;
  const strategy = getMlKemStrategy(MAILBOX.ENVELOPE_SUITE);
  const kemMessage = randomBytes(32);
  const ephemeralSecret = randomBytes(32);

  const encapsulated = strategy.encapsulate(decodeBase64Url(prekey.mlKemPublicB64), kemMessage);
  const x25519Shared = x25519.getSharedSecret(ephemeralSecret, decodeBase64Url(prekey.x25519PublicB64));
  const header: EnvelopeHeader = {
    v: 1,
    suite: MAILBOX.ENVELOPE_SUITE,
    aead: CRYPTO_ALGORITHMS.AEAD_PRIMARY,
    envelopeId: randomUuid(),
    kind: params.kind,
    senderDeviceId: params.senderDeviceId,
    recipientDeviceId: params.recipientDeviceId,
    prekeyId: prekey.prekeyId,
    createdAt: params.nowMs,
    mlKemCiphertextB64: encodeBase64Url(encapsulated.cipherText),
    x25519EphemeralB64: encodeBase64Url(x25519.getPublicKey(ephemeralSecret)),
  };
  const headerBuf = headerBytes(header);
  const key = deriveEnvelopeKey(encapsulated.sharedSecret, x25519Shared, headerBuf);
  const plaintext = utf8ToBytes(JSON.stringify(params.payload));

  try {
    const sealed = encryptAead(key, plaintext, headerBuf, CRYPTO_ALGORITHMS.AEAD_PRIMARY);
    const nonceB64 = encodeBase64Url(sealed.nonce);
    const ciphertextB64 = encodeBase64Url(sealed.ciphertext);
    const signature = params.sender.sign('sealed-envelope', signaturePayload(headerBuf, nonceB64, ciphertextB64));
    return { ...header, nonceB64, ciphertextB64, signature };
  } finally {
    zeroize(kemMessage, ephemeralSecret, encapsulated.sharedSecret, x25519Shared, key, plaintext);
  }
}

export interface OpenEnvelopeParams<T> {
  readonly envelope: unknown;
  readonly expectedRecipientDeviceId: string;
  /** Identidad conocida del remitente (de la lista de confianza, nunca del relay). */
  readonly senderIdentity: DeviceIdentityPublic;
  /** Devuelve la clave secreta de la prekey indicada, o `null` si ya no existe. */
  readonly findPrekeySecret: (prekeyId: string) => KemPrekeySecret | null;
  readonly payloadSchema: z.ZodType<T>;
  readonly nowMs: number;
  readonly maxAgeMs?: number;
}

export interface OpenedEnvelope<T> {
  readonly envelope: SealedEnvelope;
  readonly payload: T;
}

function invalid(message: string): CryptoError {
  return new CryptoError('ENVELOPE_INVALID', message);
}

/**
 * Abre un sobre sellado. Lanza `ENVELOPE_INVALID` ante cualquier fallo de forma, destinatario,
 * antigüedad, firma, descifrado o esquema del contenido.
 */
export function openEnvelope<T>(params: OpenEnvelopeParams<T>): OpenedEnvelope<T> {
  const parsed = SealedEnvelopeSchema.safeParse(params.envelope);
  if (!parsed.success) {
    throw invalid('El sobre no tiene un formato válido.');
  }
  const envelope = parsed.data;
  if (envelope.recipientDeviceId !== params.expectedRecipientDeviceId) {
    throw invalid('El sobre no está dirigido a este dispositivo.');
  }
  const maxAgeMs = params.maxAgeMs ?? MAILBOX.ITEM_TTL_MS;
  if (envelope.createdAt > params.nowMs + SECURITY_LIMITS.MAX_CLOCK_SKEW_MS || params.nowMs - envelope.createdAt > maxAgeMs) {
    throw invalid('El sobre está fuera de su ventana de validez.');
  }

  const { nonceB64, ciphertextB64, signature, ...header } = envelope;
  const headerBuf = headerBytes(header);
  if (!verifyHybridSignature(params.senderIdentity, 'sealed-envelope', signaturePayload(headerBuf, nonceB64, ciphertextB64), signature)) {
    throw invalid('La firma del remitente no es válida.');
  }

  const secret = params.findPrekeySecret(envelope.prekeyId);
  if (!secret) {
    throw invalid('La prekey usada ya no existe en este dispositivo.');
  }

  let mlKemShared: Uint8Array | null = null;
  let x25519Shared: Uint8Array | null = null;
  let key: Uint8Array | null = null;
  let plaintext: Uint8Array | null = null;
  try {
    mlKemShared = getMlKemStrategy(MAILBOX.ENVELOPE_SUITE).decapsulate(
      decodeBase64Url(envelope.mlKemCiphertextB64),
      secret.mlKemSecretKey,
    );
    x25519Shared = x25519.getSharedSecret(secret.x25519SecretKey, decodeBase64Url(envelope.x25519EphemeralB64));
    key = deriveEnvelopeKey(mlKemShared, x25519Shared, headerBuf);
    plaintext = decryptAead(key, decodeBase64Url(nonceB64), decodeBase64Url(ciphertextB64), headerBuf, envelope.aead);
    const json: unknown = JSON.parse(bytesToUtf8(plaintext));
    const payload = params.payloadSchema.safeParse(json);
    if (!payload.success) {
      throw invalid('El contenido del sobre no cumple su esquema.');
    }
    return { envelope, payload: payload.data };
  } catch (error) {
    if (error instanceof CryptoError && error.code === 'ENVELOPE_INVALID') {
      throw error;
    }
    throw invalid('No fue posible descifrar el sobre.');
  } finally {
    zeroize(mlKemShared, x25519Shared, key, plaintext);
  }
}

/**
 * Verifica solo la firma del remitente (sin descifrar). La usa el relay para rechazar sobres
 * que dicen venir de un dispositivo que no los firmó; el destinatario igualmente vuelve a
 * verificar con la identidad que él conoce.
 */
export function verifyEnvelopeSignature(envelope: SealedEnvelope, senderIdentity: DeviceIdentityPublic): boolean {
  const { nonceB64, ciphertextB64, signature, ...header } = envelope;
  return verifyHybridSignature(
    senderIdentity,
    'sealed-envelope',
    signaturePayload(headerBytes(header), nonceB64, ciphertextB64),
    signature,
  );
}

/**
 * Tarjeta de contacto (QR) para presentar dos teléfonos que todavía no se conocen (Fase 4b).
 * Autor: Ing. Heri Espinosa
 *
 * Flujo:
 * 1. El teléfono A muestra un QR con su `deviceId`, la huella de su identidad y un código de un
 *    solo uso de 16 bytes. El código vive solo en la memoria de A y en la pantalla.
 * 2. El teléfono B escanea, pide al relay la identidad de A y comprueba que su huella coincide con
 *    la del QR: así B fija la identidad correcta aunque el relay mienta.
 * 3. B escribe a A (sobre sellado) e incluye `HMAC-SHA256(código, contexto)`. Como el código nunca
 *    pasó por el relay, solo quien vio el QR puede calcularlo: A sabe que el mensaje viene de B y
 *    que la identidad de B que recibe no fue sustituida (la huella de B entra en el HMAC).
 */

import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  ContactCardSchema,
  SYNC,
  TapKeyPassError,
  type ContactCard,
  type ContactPurpose,
  type DeviceIdentityPublic,
} from '@tapkeypass/shared-types';
import { constantTimeEqual, decodeBase64Url, encodeBase64Url, randomBytes, utf8ToBytes } from '../core/bytes.js';
import { identityFingerprint } from '../core/identity.js';

export const CONTACT_URI_PREFIX = 'tkp://contact?';

/** Tamaño máximo aceptado de la URI escaneada (protege el parser). */
const MAX_CONTACT_URI_LENGTH = 512;

export interface CreateContactCardParams {
  readonly purpose: ContactPurpose;
  readonly relayOrigin: string;
  readonly deviceId: string;
  readonly identity: DeviceIdentityPublic;
  readonly label: string;
  readonly nowMs: number;
}

/** Crea una tarjeta nueva con un código aleatorio de un solo uso. */
export function createContactCard(params: CreateContactCardParams): ContactCard {
  const card = ContactCardSchema.safeParse({
    v: 1,
    purpose: params.purpose,
    relayOrigin: params.relayOrigin,
    deviceId: params.deviceId,
    fingerprint: identityFingerprint(params.identity),
    code: encodeBase64Url(randomBytes(SYNC.CONTACT_CODE_BYTES)),
    expiresAt: params.nowMs + SYNC.CONTACT_CARD_TTL_MS,
    label: params.label,
  });
  if (!card.success) {
    throw new TapKeyPassError('CONTACT_CARD_INVALID', 'No fue posible crear la tarjeta de contacto.');
  }
  return card.data;
}

/** URI compacta para el QR. */
export function formatContactUri(card: ContactCard): string {
  const params = new URLSearchParams({
    v: String(card.v),
    p: card.purpose,
    r: card.relayOrigin,
    d: card.deviceId,
    f: card.fingerprint,
    c: card.code,
    x: String(card.expiresAt),
    n: card.label,
  });
  return `${CONTACT_URI_PREFIX}${params.toString()}`;
}

export function isContactUri(raw: string): boolean {
  return raw.trim().startsWith(CONTACT_URI_PREFIX);
}

/**
 * Lee y valida una tarjeta escaneada. Lanza `CONTACT_CARD_INVALID` si no tiene el formato
 * esperado, si caducó o si es de otro propósito.
 */
export function parseContactUri(raw: string, nowMs: number, expectedPurpose?: ContactPurpose): ContactCard {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(CONTACT_URI_PREFIX) || trimmed.length > MAX_CONTACT_URI_LENGTH) {
    throw new TapKeyPassError('CONTACT_CARD_INVALID', 'El código no es una tarjeta de TapKeyPass.');
  }
  const params = new URLSearchParams(trimmed.slice(CONTACT_URI_PREFIX.length));
  const parsed = ContactCardSchema.safeParse({
    v: Number(params.get('v')),
    purpose: params.get('p'),
    relayOrigin: params.get('r'),
    deviceId: params.get('d'),
    fingerprint: params.get('f'),
    code: params.get('c'),
    expiresAt: Number(params.get('x')),
    label: params.get('n'),
  });
  if (!parsed.success) {
    throw new TapKeyPassError('CONTACT_CARD_INVALID', 'La tarjeta escaneada está incompleta o alterada.');
  }
  if (parsed.data.expiresAt < nowMs) {
    throw new TapKeyPassError('CONTACT_CARD_INVALID', 'La tarjeta caducó: pide que generen una nueva.', {
      reason: 'expired',
    });
  }
  if (expectedPurpose && parsed.data.purpose !== expectedPurpose) {
    throw new TapKeyPassError('CONTACT_CARD_INVALID', 'La tarjeta es para otra acción.', { reason: 'purpose' });
  }
  return parsed.data;
}

/** `true` si la identidad que dio el relay es la del QR. */
export function cardMatchesIdentity(card: ContactCard, identity: DeviceIdentityPublic): boolean {
  return constantTimeEqual(utf8ToBytes(identityFingerprint(identity)), utf8ToBytes(card.fingerprint));
}

export interface ContactProofContext {
  readonly purpose: ContactPurpose;
  /** Dueño de la tarjeta (quien mostró el QR). */
  readonly cardOwnerDeviceId: string;
  /** Quien escaneó y escribe primero. */
  readonly senderDeviceId: string;
  readonly senderIdentity: DeviceIdentityPublic;
}

function proofMessage(context: ContactProofContext): Uint8Array {
  return utf8ToBytes(
    [
      'TAPKEYPASS-CONTACT-PROOF-V1',
      context.purpose,
      context.cardOwnerDeviceId,
      context.senderDeviceId,
      identityFingerprint(context.senderIdentity),
    ].join('|'),
  );
}

/** Prueba de posesión del código del QR, ligada a la identidad de quien escribe. */
export function computeContactProof(codeB64: string, context: ContactProofContext): string {
  return encodeBase64Url(hmac(sha256, decodeBase64Url(codeB64), proofMessage(context)));
}

/** Compara la prueba en tiempo constante. */
export function verifyContactProof(codeB64: string, context: ContactProofContext, proofB64: string): boolean {
  try {
    return constantTimeEqual(
      hmac(sha256, decodeBase64Url(codeB64), proofMessage(context)),
      decodeBase64Url(proofB64),
    );
  } catch {
    return false;
  }
}

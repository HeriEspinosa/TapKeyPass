/**
 * Autenticación del handshake PQ-E2EE (patrón Strategy).
 * Autor: Ing. Heri Espinosa
 *
 * El acuerdo de claves (ML-KEM + X25519 + HKDF + confirmación HMAC) es siempre el mismo; lo que
 * cambia es CÓMO cada lado sabe que habla con el dispositivo correcto:
 *
 * - `QrPinOfferVerifier` (primer emparejamiento): el móvil compara la oferta con lo que fijó
 *   el código QR escaneado (pqHash, X25519, nonce, suite).
 * - `IdentitySignatureOfferVerifier` (reconexión sin QR): el móvil verifica la firma híbrida
 *   de la extensión con la identidad guardada al confirmar el código de seguridad.
 * - `IdentitySignatureAnswerVerifier` (reconexión sin QR): la extensión verifica la firma
 *   híbrida del móvil sobre la respuesta. Sin ella, cualquiera que conociera la sala del relay
 *   (incluido el propio relay) podría responder haciéndose pasar por el teléfono.
 *
 * Las cargas firmadas codifican cada campo con prefijo de longitud (4 bytes big-endian) para
 * que no existan dos mensajes distintos con la misma serialización.
 */

import {
  CryptoError,
  DEVICE_IDENTITY,
  ValidationError,
  type DeviceIdentityPublic,
  type HandshakeIdentityAuth,
  type HandshakePqAnswer,
  type HandshakePqOffer,
  type KemSuiteId,
  type PairingQrPayload,
} from '@tapkeypass/shared-types';
import { concatBytes, decodeBase64Url, utf8ToBytes } from '../core/bytes.js';
import { verifyHybridSignature, type DeviceIdentityKeyPair } from '../core/identity.js';
import { hashSha256 } from '../core/kdf.js';

/** Resultado de verificar una oferta: el material que el móvil acepta como auténtico. */
export interface VerifiedOffer {
  readonly suite: KemSuiteId;
  readonly sessionId: string;
  readonly pairingNonce: Uint8Array;
  /** Compromiso SHA-256 de la clave pública ML-KEM autenticada. */
  readonly pqPubKeyHash: Uint8Array;
}

/** Estrategia del móvil para aceptar o rechazar una oferta del navegador. */
export interface HandshakeOfferVerifier {
  verifyOffer: (offer: HandshakePqOffer, nowMs: number) => VerifiedOffer;
}

/** Estrategia de la extensión para aceptar o rechazar la respuesta del teléfono. */
export interface HandshakeAnswerVerifier {
  verifyAnswer: (answer: HandshakePqAnswer, signedPayload: Uint8Array) => void;
}

/** Firmante de handshakes: identidad local + su identificador de dispositivo. */
export interface HandshakeSigner {
  readonly deviceId: string;
  readonly identity: DeviceIdentityKeyPair;
}

function lengthPrefixed(...fields: readonly Uint8Array[]): Uint8Array {
  return concatBytes(
    ...fields.flatMap((field) => {
      const prefix = new Uint8Array(4);
      new DataView(prefix.buffer).setUint32(0, field.length, false);
      return [prefix, field];
    }),
  );
}

/** Material público de la extensión que ambos lados conocen al construir las firmas. */
export interface OfferSigningMaterial {
  readonly sessionId: string;
  readonly suite: KemSuiteId;
  readonly mlKemPublicKeyB64: string;
  readonly extensionX25519PublicKeyB64: string;
  readonly pairingNonceB64: string;
  readonly timestamp: number;
}

/** Carga que firma la extensión en una oferta de reconexión. */
export function buildOfferSigningPayload(offer: OfferSigningMaterial): Uint8Array {
  return lengthPrefixed(
    utf8ToBytes('TAPKEYPASS-OFFER-V2'),
    utf8ToBytes(offer.sessionId),
    utf8ToBytes(offer.suite),
    decodeBase64Url(offer.mlKemPublicKeyB64),
    decodeBase64Url(offer.extensionX25519PublicKeyB64),
    decodeBase64Url(offer.pairingNonceB64),
    utf8ToBytes(String(offer.timestamp)),
  );
}

/**
 * Carga que firma el móvil en una respuesta de reconexión. Incluye toda la oferta (a través de
 * su carga firmable) para que la respuesta quede atada a ESA oferta y no pueda reutilizarse.
 */
export function buildAnswerSigningPayload(
  offer: OfferSigningMaterial,
  answer: Omit<HandshakePqAnswer, 'auth' | 'type'>,
): Uint8Array {
  return lengthPrefixed(
    utf8ToBytes('TAPKEYPASS-ANSWER-V2'),
    hashSha256(buildOfferSigningPayload(offer)),
    utf8ToBytes(answer.sessionId),
    utf8ToBytes(answer.suite),
    decodeBase64Url(answer.mlKemCiphertextB64),
    decodeBase64Url(answer.mobileX25519PublicKeyB64),
    decodeBase64Url(answer.keyConfirmMacB64),
    utf8ToBytes(answer.deviceLabel),
    utf8ToBytes(String(answer.timestamp)),
  );
}

/** Firma una carga en el dominio indicado y la empaqueta como `auth` del handshake. */
export function signHandshake(
  signer: HandshakeSigner,
  domain: 'handshake-offer' | 'handshake-answer',
  payload: Uint8Array,
): HandshakeIdentityAuth {
  return {
    mode: 'identity',
    deviceId: signer.deviceId,
    signature: signer.identity.sign(domain, payload),
  };
}

/** Primer emparejamiento: la oferta debe coincidir con lo fijado en el código QR. */
export class QrPinOfferVerifier implements HandshakeOfferVerifier {
  private readonly qrPayload: PairingQrPayload;

  public constructor(qrPayload: PairingQrPayload) {
    this.qrPayload = qrPayload;
  }

  public verifyOffer(offer: HandshakePqOffer): VerifiedOffer {
    const qr = this.qrPayload;
    if (offer.sessionId !== qr.sid) {
      throw new ValidationError('El sessionId de la oferta PQ no coincide con el código QR.');
    }
    if (offer.extensionX25519PublicKeyB64 !== qr.x25519) {
      throw new CryptoError(
        'PQ_KEY_PIN_MISMATCH',
        'La clave pública X25519 de la oferta no coincide con el código QR escaneado.',
      );
    }
    if (offer.pairingNonceB64 !== qr.nonce) {
      throw new CryptoError(
        'PQ_KEY_PIN_MISMATCH',
        'El nonce de emparejamiento no coincide con el código QR escaneado.',
      );
    }
    // Anti-downgrade: un relay malicioso no puede forzar una suite distinta a la fijada en el QR.
    if (offer.suite !== qr.alg) {
      throw new CryptoError(
        'PQ_KEY_PIN_MISMATCH',
        'La suite post-cuántica de la oferta no coincide con la fijada en el código QR. Posible ataque de degradación.',
        { expectedSuite: qr.alg, receivedSuite: offer.suite },
      );
    }
    return {
      suite: qr.alg,
      sessionId: qr.sid,
      pairingNonce: decodeBase64Url(qr.nonce),
      // `encapsulateHybridSecret` comprueba después que SHA-256(clave ML-KEM) === pqHash.
      pqPubKeyHash: decodeBase64Url(qr.pqHash),
    };
  }
}

/** Parámetros de confianza que el móvil guardó al confirmar el código de seguridad. */
export interface TrustedPeerExpectation {
  readonly deviceId: string;
  readonly identity: DeviceIdentityPublic;
  readonly channelId: string;
  readonly suite: KemSuiteId;
}

/** Reconexión sin QR: la oferta debe estar firmada por la extensión de confianza. */
export class IdentitySignatureOfferVerifier implements HandshakeOfferVerifier {
  private readonly trusted: TrustedPeerExpectation;

  public constructor(trusted: TrustedPeerExpectation) {
    this.trusted = trusted;
  }

  public verifyOffer(offer: HandshakePqOffer, nowMs: number): VerifiedOffer {
    const { trusted } = this;
    if (offer.sessionId !== trusted.channelId) {
      throw new ValidationError('La oferta no pertenece al canal del dispositivo de confianza.');
    }
    if (offer.suite !== trusted.suite) {
      throw new CryptoError(
        'PQ_KEY_PIN_MISMATCH',
        'La suite de la oferta no coincide con la acordada al confiar en el dispositivo. Posible ataque de degradación.',
        { expectedSuite: trusted.suite, receivedSuite: offer.suite },
      );
    }
    const age = nowMs - offer.timestamp;
    if (age > DEVICE_IDENTITY.RECONNECT_OFFER_MAX_AGE_MS || age < -DEVICE_IDENTITY.RECONNECT_OFFER_MAX_AGE_MS) {
      throw new CryptoError('IDENTITY_SIGNATURE_INVALID', 'La oferta firmada está fuera de su ventana de validez.');
    }
    if (!offer.auth || offer.auth.deviceId !== trusted.deviceId) {
      throw new CryptoError('IDENTITY_SIGNATURE_INVALID', 'La oferta no está firmada por el dispositivo de confianza.');
    }
    const valid = verifyHybridSignature(
      trusted.identity,
      'handshake-offer',
      buildOfferSigningPayload(offer),
      offer.auth.signature,
    );
    if (!valid) {
      throw new CryptoError('IDENTITY_SIGNATURE_INVALID', 'La firma híbrida de la oferta no es válida.');
    }
    return {
      suite: offer.suite,
      sessionId: offer.sessionId,
      pairingNonce: decodeBase64Url(offer.pairingNonceB64),
      // La clave ML-KEM está autenticada por la firma: su hash se calcula localmente.
      pqPubKeyHash: hashSha256(decodeBase64Url(offer.mlKemPublicKeyB64)),
    };
  }
}

/** Reconexión sin QR: la respuesta debe estar firmada por el teléfono de confianza. */
export class IdentitySignatureAnswerVerifier implements HandshakeAnswerVerifier {
  private readonly trusted: Pick<TrustedPeerExpectation, 'deviceId' | 'identity'>;

  public constructor(trusted: Pick<TrustedPeerExpectation, 'deviceId' | 'identity'>) {
    this.trusted = trusted;
  }

  public verifyAnswer(answer: HandshakePqAnswer, signedPayload: Uint8Array): void {
    if (!answer.auth || answer.auth.deviceId !== this.trusted.deviceId) {
      throw new CryptoError('IDENTITY_SIGNATURE_INVALID', 'La respuesta no está firmada por el teléfono de confianza.');
    }
    const valid = verifyHybridSignature(
      this.trusted.identity,
      'handshake-answer',
      signedPayload,
      answer.auth.signature,
    );
    if (!valid) {
      throw new CryptoError('IDENTITY_SIGNATURE_INVALID', 'La firma híbrida de la respuesta no es válida.');
    }
  }
}

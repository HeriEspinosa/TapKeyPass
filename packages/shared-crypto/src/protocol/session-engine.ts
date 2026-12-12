/**
 * Motor de sesión PQ-E2EE bidireccional para la extensión MV3 y la app móvil.
 * Autor: Ing. Heri Espinosa
 *
 * Encapsula:
 * - Handshake completo híbrido ML-KEM (suite negociada) + X25519 con confirmación mutua HMAC.
 * - Protección anti-downgrade: la suite fijada en el QR (o acordada al confiar en el dispositivo)
 *   debe coincidir con la oferta y la respuesta, y además queda ligada al transcript y a HKDF.
 * - Autenticación intercambiable (Strategy, ver `handshake-auth.ts`): compromiso del QR en el
 *   primer emparejamiento o firmas híbridas ML-DSA-87 + Ed25519 en la reconexión sin QR.
 * - Cifrado y descifrado de `DecryptedChannelMessage` con AAD estricto y anti-replay.
 * - Serialización/hidratación controlada para sobrevivir hibernaciones del Service Worker MV3.
 */

import {
  CRYPTO_ALGORITHMS,
  CryptoError,
  DecryptedChannelMessageSchema,
  EncryptedFrameSchema,
  KemSuiteIdSchema,
  PROTOCOL_VERSION,
  PeerRoleSchema,
  ValidationError,
  type AeadAlgorithm,
  type DecryptedChannelMessage,
  type EncryptedFrame,
  type FrameDirection,
  type HandshakeConfirm,
  type HandshakePqAnswer,
  type HandshakePqOffer,
  type KemSuiteId,
  type PairingQrPayload,
  type PeerRole,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import { decryptAead, encryptAead } from '../core/aead.js';
import {
  bytesToUtf8,
  decodeBase64Url,
  encodeBase64Url,
  randomUuid,
  utf8ToBytes,
  zeroize,
} from '../core/bytes.js';
import {
  decapsulateHybridSecret,
  encapsulateHybridSecret,
  type ExtensionHybridKeyPair,
} from '../core/hybrid-kem.js';
import {
  computeKeyConfirmationMac,
  deriveHybridSessionKeys,
  verifyKeyConfirmationMac,
  type DerivedSessionKeys,
} from '../core/kdf.js';
import { AntiReplayGuard } from './anti-replay.js';
import {
  QrPinOfferVerifier,
  buildAnswerSigningPayload,
  buildOfferSigningPayload,
  signHandshake,
  type HandshakeAnswerVerifier,
  type HandshakeOfferVerifier,
  type HandshakeSigner,
  type OfferSigningMaterial,
} from './handshake-auth.js';

export interface SerializedSessionState {
  readonly sessionId: string;
  readonly role: PeerRole;
  readonly suite: KemSuiteId;
  readonly algorithm: AeadAlgorithm;
  readonly extToMobileKeyB64: string;
  readonly mobileToExtKeyB64: string;
  readonly vaultSyncKeyB64: string;
  readonly seenReplayEntries: readonly [string, number][];
}

/**
 * Esquema de validación del estado de sesión serializado. Debe usarse al leer el estado desde
 * almacenamiento externo (p. ej. `chrome.storage.session`) antes de hidratar el motor.
 */
export const SerializedSessionStateSchema = z.object({
  sessionId: z.string().uuid(),
  role: PeerRoleSchema,
  suite: KemSuiteIdSchema,
  algorithm: z.enum([CRYPTO_ALGORITHMS.AEAD_PRIMARY, CRYPTO_ALGORITHMS.AEAD_FALLBACK]),
  extToMobileKeyB64: z.string().min(40).max(64),
  mobileToExtKeyB64: z.string().min(40).max(64),
  vaultSyncKeyB64: z.string().min(40).max(64),
  seenReplayEntries: z.array(z.tuple([z.string(), z.number().int()])),
}) satisfies z.ZodType<SerializedSessionState>;

function buildFrameAad(params: {
  readonly version: number;
  readonly sessionId: string;
  readonly msgId: string;
  readonly timestamp: number;
  readonly direction: FrameDirection;
  readonly algorithm: AeadAlgorithm;
}): Uint8Array {
  return utf8ToBytes(
    `tkp:frame:v${params.version}|${params.sessionId}|${params.msgId}|${params.timestamp}|${params.direction}|${params.algorithm}`,
  );
}

function buildTranscriptParts(params: {
  readonly suite: KemSuiteId;
  readonly sessionId: string;
  readonly pairingNonce: Uint8Array;
  readonly mlKemPublicKey: Uint8Array;
  readonly extensionX25519PublicKey: Uint8Array;
  readonly mlKemCiphertext: Uint8Array;
  readonly mobileX25519PublicKey: Uint8Array;
}): Uint8Array[] {
  return [
    utf8ToBytes(`TAPKEYPASS-TRANSCRIPT-V2|${params.suite}|`),
    utf8ToBytes(params.sessionId),
    params.pairingNonce,
    params.mlKemPublicKey,
    params.extensionX25519PublicKey,
    params.mlKemCiphertext,
    params.mobileX25519PublicKey,
  ];
}

/**
 * Construye el mensaje de oferta PQ que envía la extensión al unirse al relay.
 * Con `signer` (reconexión sin QR) la oferta se firma con la identidad híbrida de la extensión.
 */
export function createHandshakePqOffer(
  sessionId: string,
  keyPair: ExtensionHybridKeyPair,
  nowMs: number = Date.now(),
  signer?: HandshakeSigner,
): HandshakePqOffer {
  const offer: HandshakePqOffer = {
    type: 'handshake_pq_offer',
    sessionId,
    suite: keyPair.suite,
    mlKemPublicKeyB64: encodeBase64Url(keyPair.mlKemPublicKey),
    extensionX25519PublicKeyB64: encodeBase64Url(keyPair.x25519PublicKey),
    pairingNonceB64: encodeBase64Url(keyPair.pairingNonce),
    timestamp: nowMs,
  };
  if (!signer) {
    return offer;
  }
  return {
    ...offer,
    auth: signHandshake(signer, 'handshake-offer', buildOfferSigningPayload(offer)),
  };
}

/**
 * Cómo autentica el móvil la oferta: con el QR escaneado (primer emparejamiento) o con una
 * estrategia explícita (p. ej. `IdentitySignatureOfferVerifier` en la reconexión sin QR).
 */
export type MobileOfferAuthentication =
  | { readonly qrPayload: PairingQrPayload; readonly verifier?: undefined }
  | { readonly verifier: HandshakeOfferVerifier; readonly qrPayload?: undefined };

function resolveOfferVerifier(auth: MobileOfferAuthentication): HandshakeOfferVerifier {
  if (auth.verifier) {
    return auth.verifier;
  }
  if (auth.qrPayload) {
    return new QrPinOfferVerifier(auth.qrPayload);
  }
  throw new ValidationError('Falta la estrategia de autenticación de la oferta post-cuántica.');
}

/**
 * Procesa la oferta PQ en el dispositivo móvil: la autentica con la estrategia indicada (QR o
 * identidad), genera la respuesta ML-KEM + X25519 y retorna el motor de sesión ya derivado.
 * Con `signer` (reconexión sin QR) la respuesta se firma con la identidad híbrida del móvil.
 */
export function acceptHandshakeOfferOnMobile(
  params: MobileOfferAuthentication & {
    readonly offer: HandshakePqOffer;
    readonly deviceLabel: string;
    readonly signer?: HandshakeSigner;
    readonly algorithm?: AeadAlgorithm;
    readonly nowMs?: number;
  },
): {
  readonly answer: HandshakePqAnswer;
  readonly engine: SessionCryptoEngine;
  readonly expectedExtensionConfirmMac: Uint8Array;
} {
  const { offer } = params;
  const nowMs = params.nowMs ?? Date.now();
  const verified = resolveOfferVerifier(params).verifyOffer(offer, nowMs);

  const { suite, sessionId, pairingNonce } = verified;
  const mlKemPublicKey = decodeBase64Url(offer.mlKemPublicKeyB64);
  const extensionX25519PublicKey = decodeBase64Url(offer.extensionX25519PublicKeyB64);

  const encapsulated = encapsulateHybridSecret({
    suite,
    mlKemPublicKey,
    expectedPqPubHash: verified.pqPubKeyHash,
    extensionX25519PublicKey,
  });

  try {
    const keys = deriveHybridSessionKeys({
      suite,
      mlKemSharedSecret: encapsulated.mlKemSharedSecret,
      x25519SharedSecret: encapsulated.x25519SharedSecret,
      sessionId,
      pairingNonce,
      pqPubKeyHash: verified.pqPubKeyHash,
    });

    const transcript = buildTranscriptParts({
      suite,
      sessionId,
      pairingNonce,
      mlKemPublicKey,
      extensionX25519PublicKey,
      mlKemCiphertext: encapsulated.mlKemCiphertext,
      mobileX25519PublicKey: encapsulated.mobileX25519PublicKey,
    });

    const mobileConfirmMac = computeKeyConfirmationMac(keys.mobileConfirmKey, transcript);
    const expectedExtensionConfirmMac = computeKeyConfirmationMac(keys.extConfirmKey, transcript);

    const unsignedAnswer: HandshakePqAnswer = {
      type: 'handshake_pq_answer',
      sessionId,
      suite,
      mlKemCiphertextB64: encodeBase64Url(encapsulated.mlKemCiphertext),
      mobileX25519PublicKeyB64: encodeBase64Url(encapsulated.mobileX25519PublicKey),
      keyConfirmMacB64: encodeBase64Url(mobileConfirmMac),
      deviceLabel: params.deviceLabel,
      timestamp: nowMs,
    };
    const answer: HandshakePqAnswer = params.signer
      ? {
          ...unsignedAnswer,
          auth: signHandshake(
            params.signer,
            'handshake-answer',
            buildAnswerSigningPayload(offer, unsignedAnswer),
          ),
        }
      : unsignedAnswer;

    const engine = new SessionCryptoEngine({
      sessionId,
      role: 'mobile',
      suite,
      keys,
      algorithm: params.algorithm ?? CRYPTO_ALGORITHMS.AEAD_PRIMARY,
    });

    return { answer, engine, expectedExtensionConfirmMac };
  } finally {
    encapsulated.zeroizeSecrets();
  }
}

/**
 * Procesa la respuesta PQ en la extensión, verifica la suite, decapsula ML-KEM + X25519, valida la
 * confirmación HMAC del móvil y emite el mensaje final de confirmación mutua.
 */
export function completeHandshakeOnExtension(params: {
  readonly sessionId: string;
  readonly keyPair: ExtensionHybridKeyPair;
  readonly answer: HandshakePqAnswer;
  /**
   * Reconexión sin QR: verifica la firma del teléfono de confianza sobre la respuesta, atada a
   * la oferta (`offer`) que publicó esta extensión. Se comprueba ANTES de decapsular.
   */
  readonly answerAuthentication?: {
    readonly verifier: HandshakeAnswerVerifier;
    readonly offer: OfferSigningMaterial;
  };
  readonly algorithm?: AeadAlgorithm;
  readonly nowMs?: number;
}): {
  readonly confirm: HandshakeConfirm;
  readonly engine: SessionCryptoEngine;
} {
  const { sessionId, keyPair, answer } = params;
  if (answer.sessionId !== sessionId) {
    throw new ValidationError('El sessionId de la respuesta PQ no coincide con la sesión activa.');
  }
  if (answer.suite !== keyPair.suite) {
    throw new CryptoError(
      'PQ_KEY_PIN_MISMATCH',
      'La suite post-cuántica de la respuesta no coincide con la suite de la extensión. Sesión abortada.',
      { expectedSuite: keyPair.suite, receivedSuite: answer.suite },
    );
  }

  if (params.answerAuthentication) {
    const { verifier, offer } = params.answerAuthentication;
    if (offer.sessionId !== sessionId || offer.suite !== keyPair.suite) {
      throw new ValidationError('La oferta de referencia no corresponde a la sesión activa.');
    }
    // Si la firma no es válida se lanza SIN tocar el par efímero: aún no se usó para decapsular,
    // así que el llamador puede seguir esperando la respuesta auténtica del teléfono.
    verifier.verifyAnswer(answer, buildAnswerSigningPayload(offer, answer));
  }

  const suite = keyPair.suite;
  const mlKemCiphertext = decodeBase64Url(answer.mlKemCiphertextB64);
  const mobileX25519PublicKey = decodeBase64Url(answer.mobileX25519PublicKeyB64);
  const providedMobileMac = decodeBase64Url(answer.keyConfirmMacB64);

  const decapsulated = decapsulateHybridSecret({
    suite,
    mlKemSecretKey: keyPair.mlKemSecretKey,
    extensionX25519SecretKey: keyPair.x25519SecretKey,
    mlKemCiphertext,
    mobileX25519PublicKey,
  });

  try {
    const keys = deriveHybridSessionKeys({
      suite,
      mlKemSharedSecret: decapsulated.mlKemSharedSecret,
      x25519SharedSecret: decapsulated.x25519SharedSecret,
      sessionId,
      pairingNonce: keyPair.pairingNonce,
      pqPubKeyHash: keyPair.pqPubKeyHash,
    });

    const transcript = buildTranscriptParts({
      suite,
      sessionId,
      pairingNonce: keyPair.pairingNonce,
      mlKemPublicKey: keyPair.mlKemPublicKey,
      extensionX25519PublicKey: keyPair.x25519PublicKey,
      mlKemCiphertext,
      mobileX25519PublicKey,
    });

    const isMobileValid = verifyKeyConfirmationMac(
      keys.mobileConfirmKey,
      transcript,
      providedMobileMac,
    );

    if (!isMobileValid) {
      keys.zeroizeAll();
      throw new CryptoError(
        'KEY_CONFIRMATION_FAILED',
        'La etiqueta de confirmación HMAC del móvil es inválida. Sesión abortada.',
      );
    }

    const extensionConfirmMac = computeKeyConfirmationMac(keys.extConfirmKey, transcript);
    const confirm: HandshakeConfirm = {
      type: 'handshake_confirm',
      sessionId,
      extensionConfirmMacB64: encodeBase64Url(extensionConfirmMac),
      timestamp: params.nowMs ?? Date.now(),
    };

    const engine = new SessionCryptoEngine({
      sessionId,
      role: 'extension',
      suite,
      keys,
      algorithm: params.algorithm ?? CRYPTO_ALGORITHMS.AEAD_PRIMARY,
    });

    return { confirm, engine };
  } finally {
    decapsulated.zeroizeSecrets();
    keyPair.zeroizeSecrets();
  }
}

/**
 * Motor principal de cifrado/descifrado de mensajes sobre una sesión autenticada PQ-E2EE.
 */
export class SessionCryptoEngine {
  public readonly sessionId: string;
  public readonly role: PeerRole;
  /** Suite KEM híbrida con la que se estableció la sesión (para auditoría y la interfaz). */
  public readonly suite: KemSuiteId;
  private readonly algorithm: AeadAlgorithm;
  private readonly extToMobileKey: Uint8Array;
  private readonly mobileToExtKey: Uint8Array;
  private readonly vaultSyncKey: Uint8Array;
  private readonly antiReplay: AntiReplayGuard;
  private destroyed = false;

  public constructor(params: {
    readonly sessionId: string;
    readonly role: PeerRole;
    readonly suite: KemSuiteId;
    readonly keys: Pick<DerivedSessionKeys, 'extToMobileKey' | 'mobileToExtKey' | 'vaultSyncKey'>;
    readonly algorithm?: AeadAlgorithm;
    readonly antiReplay?: AntiReplayGuard;
  }) {
    this.sessionId = params.sessionId;
    this.role = params.role;
    this.suite = params.suite;
    this.algorithm = params.algorithm ?? CRYPTO_ALGORITHMS.AEAD_PRIMARY;
    this.extToMobileKey = new Uint8Array(params.keys.extToMobileKey);
    this.mobileToExtKey = new Uint8Array(params.keys.mobileToExtKey);
    this.vaultSyncKey = new Uint8Array(params.keys.vaultSyncKey);
    this.antiReplay = params.antiReplay ?? new AntiReplayGuard();
  }

  /**
   * Cifra un mensaje de aplicación con la subclave direccional correspondiente y AAD completo.
   */
  public encryptMessage(
    message: DecryptedChannelMessage,
    nowMs: number = Date.now(),
  ): EncryptedFrame {
    this.assertActive();

    const validated = DecryptedChannelMessageSchema.safeParse(message);
    if (!validated.success) {
      throw new ValidationError('El mensaje saliente no cumple el esquema de protocolo E2EE.');
    }

    const direction: FrameDirection =
      this.role === 'extension' ? 'ext_to_mobile' : 'mobile_to_ext';
    const key = direction === 'ext_to_mobile' ? this.extToMobileKey : this.mobileToExtKey;
    const msgId = randomUuid();
    const aad = buildFrameAad({
      version: PROTOCOL_VERSION,
      sessionId: this.sessionId,
      msgId,
      timestamp: nowMs,
      direction,
      algorithm: this.algorithm,
    });

    const plaintextBytes = utf8ToBytes(JSON.stringify(validated.data));
    try {
      const sealed = encryptAead(key, plaintextBytes, aad, this.algorithm);
      return {
        type: 'encrypted_frame',
        version: PROTOCOL_VERSION,
        sessionId: this.sessionId,
        msgId,
        timestamp: nowMs,
        direction,
        algorithm: sealed.algorithm,
        nonceB64: encodeBase64Url(sealed.nonce),
        ciphertextB64: encodeBase64Url(sealed.ciphertext),
      };
    } finally {
      zeroize(plaintextBytes);
    }
  }

  /**
   * Verifica esquema, dirección esperada, anti-replay, descifra AEAD y valida el mensaje interno.
   */
  public decryptFrame(rawFrame: unknown, nowMs: number = Date.now()): DecryptedChannelMessage {
    this.assertActive();

    const parsedFrame = EncryptedFrameSchema.safeParse(rawFrame);
    if (!parsedFrame.success) {
      throw new ValidationError('La trama cifrada recibida no cumple el esquema EncryptedFrame.');
    }

    const frame = parsedFrame.data;
    if (frame.sessionId !== this.sessionId) {
      throw new CryptoError(
        'DECRYPTION_FAILED',
        'La trama pertenece a un sessionId distinto al de la sesión actual.',
      );
    }

    const expectedDirection: FrameDirection =
      this.role === 'extension' ? 'mobile_to_ext' : 'ext_to_mobile';

    if (frame.direction !== expectedDirection) {
      throw new CryptoError(
        'DECRYPTION_FAILED',
        `Dirección de trama inválida: se esperaba ${expectedDirection} pero llegó ${frame.direction}.`,
      );
    }

    const key = expectedDirection === 'mobile_to_ext' ? this.mobileToExtKey : this.extToMobileKey;
    const aad = buildFrameAad({
      version: frame.version,
      sessionId: frame.sessionId,
      msgId: frame.msgId,
      timestamp: frame.timestamp,
      direction: frame.direction,
      algorithm: frame.algorithm,
    });

    const nonce = decodeBase64Url(frame.nonceB64);
    const ciphertext = decodeBase64Url(frame.ciphertextB64);

    // 1) Autenticamos primero el paquete criptográfico antes de consumir el msgId anti-replay
    //    para impedir que un atacante envene la caché con tramas falsificadas.
    const plaintextBytes = decryptAead(key, nonce, ciphertext, aad, frame.algorithm);
    try {
      // 2) Verificamos frescura temporal y unicidad anti-replay.
      this.antiReplay.verifyAndConsume(frame.msgId, frame.timestamp, nowMs);

      const jsonText = bytesToUtf8(plaintextBytes);
      const parsedJson: unknown = JSON.parse(jsonText);
      const validatedMessage = DecryptedChannelMessageSchema.safeParse(parsedJson);
      if (!validatedMessage.success) {
        throw new ValidationError('El contenido descifrado no corresponde a un mensaje válido.');
      }

      return validatedMessage.data;
    } finally {
      zeroize(plaintextBytes);
    }
  }

  /**
   * Exporta el estado de sesión para almacenarlo en `chrome.storage.session` (solo memoria del navegador)
   * durante la hibernación del Service Worker MV3.
   */
  public exportSerializedState(): SerializedSessionState {
    this.assertActive();
    return {
      sessionId: this.sessionId,
      role: this.role,
      suite: this.suite,
      algorithm: this.algorithm,
      extToMobileKeyB64: encodeBase64Url(this.extToMobileKey),
      mobileToExtKeyB64: encodeBase64Url(this.mobileToExtKey),
      vaultSyncKeyB64: encodeBase64Url(this.vaultSyncKey),
      seenReplayEntries: this.antiReplay.exportState(),
    };
  }

  /**
   * Hidrata un motor de sesión previamente exportado en memoria de sesión MV3.
   */
  public static fromSerializedState(
    state: SerializedSessionState,
    nowMs: number = Date.now(),
  ): SessionCryptoEngine {
    const antiReplay = new AntiReplayGuard();
    antiReplay.restoreState(state.seenReplayEntries, nowMs);

    return new SessionCryptoEngine({
      sessionId: state.sessionId,
      role: state.role,
      suite: state.suite,
      algorithm: state.algorithm,
      keys: {
        extToMobileKey: decodeBase64Url(state.extToMobileKeyB64),
        mobileToExtKey: decodeBase64Url(state.mobileToExtKeyB64),
        vaultSyncKey: decodeBase64Url(state.vaultSyncKeyB64),
      },
      antiReplay,
    });
  }

  /**
   * Destruye la sesión borrando todas las subclaves de memoria RAM.
   */
  public destroy(): void {
    if (!this.destroyed) {
      zeroize(this.extToMobileKey, this.mobileToExtKey, this.vaultSyncKey);
      this.destroyed = true;
    }
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new CryptoError(
        'CRYPTO_ERROR',
        'La sesión criptográfica ya fue destruida y sus claves fueron borradas de memoria.',
      );
    }
  }
}

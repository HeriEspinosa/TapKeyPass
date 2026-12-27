/**
 * Pruebas de identidad de dispositivo y reconexión sin QR (Fase 2).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Derivación determinista de la identidad híbrida ML-DSA-87 + Ed25519 desde una semilla.
 * - Que una firma híbrida falle si CUALQUIERA de sus dos componentes es inválida.
 * - Separación de dominios de firma y código de seguridad simétrico.
 * - Reconexión mutua autenticada por firmas, con rechazo de suplantación, downgrade y ofertas viejas.
 */

import {
  DEVICE_IDENTITY,
  DeviceIdentityAnnounceSchema,
  HandshakePqAnswerSchema,
  HandshakePqOfferSchema,
  KEM_SUITES,
  TrustedDeviceListSchema,
  type DeviceIdentityPublic,
  type KemSuiteId,
} from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  IdentitySignatureAnswerVerifier,
  IdentitySignatureOfferVerifier,
  acceptHandshakeOfferOnMobile,
  completeHandshakeOnExtension,
  computeSafetyCode,
  createHandshakePqOffer,
  deriveDeviceIdentity,
  generateDeviceIdentitySeed,
  generateExtensionHybridKeyPair,
  identityFingerprint,
  randomBytes,
  randomUuid,
  sealDocument,
  unsealDocument,
  utf8ToBytes,
  verifyHybridSignature,
  type HandshakeSigner,
} from '../index.js';

function createDevice(): HandshakeSigner {
  return { deviceId: randomUuid(), identity: deriveDeviceIdentity(generateDeviceIdentitySeed()) };
}

/** Escenario de dos dispositivos que ya confirmaron el código de seguridad. */
function createTrustedPair(suite: KemSuiteId = KEM_SUITES.HYBRID_1024) {
  const extension = createDevice();
  const mobile = createDevice();
  const channelId = randomUuid();
  return {
    extension,
    mobile,
    channelId,
    suite,
    mobileTrustsExtension: new IdentitySignatureOfferVerifier({
      deviceId: extension.deviceId,
      identity: extension.identity.publicIdentity,
      channelId,
      suite,
    }),
    extensionTrustsMobile: new IdentitySignatureAnswerVerifier({
      deviceId: mobile.deviceId,
      identity: mobile.identity.publicIdentity,
    }),
  };
}

describe('Identidad híbrida ML-DSA-87 + Ed25519', () => {
  it('deriva siempre la misma identidad desde la misma semilla', () => {
    const seed = generateDeviceIdentitySeed();
    const a = deriveDeviceIdentity(seed);
    const b = deriveDeviceIdentity(new Uint8Array(seed));
    const other = deriveDeviceIdentity(generateDeviceIdentitySeed());

    expect(a.publicIdentity).toEqual(b.publicIdentity);
    expect(a.publicIdentity).not.toEqual(other.publicIdentity);
    expect(a.publicIdentity.mlDsa87B64.length).toBe(Math.ceil((DEVICE_IDENTITY.ML_DSA_PUBLIC_KEY_BYTES * 4) / 3));
    expect(() => deriveDeviceIdentity(new Uint8Array(16))).toThrow();
  });

  it('verifica una firma válida y la rechaza si cambia el mensaje o el dominio', () => {
    const device = deriveDeviceIdentity(generateDeviceIdentitySeed());
    const message = utf8ToBytes('oferta de prueba');
    const signature = device.sign('handshake-offer', message);

    expect(verifyHybridSignature(device.publicIdentity, 'handshake-offer', message, signature)).toBe(true);
    expect(
      verifyHybridSignature(device.publicIdentity, 'handshake-offer', utf8ToBytes('oferta alterada'), signature),
    ).toBe(false);
    expect(verifyHybridSignature(device.publicIdentity, 'handshake-answer', message, signature)).toBe(false);
  });

  it('exige AMBAS firmas: falla si solo una componente es inválida', () => {
    const device = deriveDeviceIdentity(generateDeviceIdentitySeed());
    const impostor = deriveDeviceIdentity(generateDeviceIdentitySeed());
    const message = utf8ToBytes('mensaje crítico');
    const good = device.sign('handshake-answer', message);
    const forged = impostor.sign('handshake-answer', message);

    // ML-DSA válida + Ed25519 de otra identidad
    expect(
      verifyHybridSignature(device.publicIdentity, 'handshake-answer', message, {
        mlDsa87B64: good.mlDsa87B64,
        ed25519B64: forged.ed25519B64,
      }),
    ).toBe(false);
    // Ed25519 válida + ML-DSA de otra identidad
    expect(
      verifyHybridSignature(device.publicIdentity, 'handshake-answer', message, {
        mlDsa87B64: forged.mlDsa87B64,
        ed25519B64: good.ed25519B64,
      }),
    ).toBe(false);
    // Una identidad mixta tampoco valida la firma original
    const mixedIdentity: DeviceIdentityPublic = {
      ...device.publicIdentity,
      ed25519B64: impostor.publicIdentity.ed25519B64,
    };
    expect(verifyHybridSignature(mixedIdentity, 'handshake-answer', message, good)).toBe(false);
  });

  it('no firma después de borrar los secretos y tolera datos malformados al verificar', () => {
    const device = deriveDeviceIdentity(generateDeviceIdentitySeed());
    device.zeroizeSecrets();
    expect(() => device.sign('handshake-offer', utf8ToBytes('x'))).toThrow();
    expect(
      verifyHybridSignature(device.publicIdentity, 'handshake-offer', utf8ToBytes('x'), {
        mlDsa87B64: 'corto',
        ed25519B64: 'corto',
      }),
    ).toBe(false);
  });

  it('calcula un código de seguridad simétrico de 6 grupos de 5 dígitos', () => {
    const a = deriveDeviceIdentity(generateDeviceIdentitySeed()).publicIdentity;
    const b = deriveDeviceIdentity(generateDeviceIdentitySeed()).publicIdentity;
    const c = deriveDeviceIdentity(generateDeviceIdentitySeed()).publicIdentity;

    const code = computeSafetyCode(a, b);
    expect(code).toMatch(/^\d{5}( \d{5}){5}$/);
    expect(computeSafetyCode(b, a)).toBe(code);
    expect(computeSafetyCode(a, c)).not.toBe(code);
    expect(identityFingerprint(a)).toHaveLength(43);
  });

  it('el anuncio de identidad cabe en el esquema del protocolo', () => {
    const device = createDevice();
    const announce = {
      kind: 'device_identity_announce',
      deviceId: device.deviceId,
      label: 'Chrome · Windows',
      platform: 'browser_extension',
      identity: device.identity.publicIdentity,
      channelId: randomUuid(),
      announcedAt: Date.now(),
    };
    expect(DeviceIdentityAnnounceSchema.safeParse(announce).success).toBe(true);
  });
});

describe('Reconexión sin QR con autenticación mutua por identidad', () => {
  it('completa el handshake firmado y abre un canal cifrado nuevo', () => {
    const pair = createTrustedPair();
    const keyPair = generateExtensionHybridKeyPair(pair.suite);
    const offer = createHandshakePqOffer(pair.channelId, keyPair, Date.now(), pair.extension);
    expect(HandshakePqOfferSchema.safeParse(offer).success).toBe(true);

    const mobile = acceptHandshakeOfferOnMobile({
      verifier: pair.mobileTrustsExtension,
      offer,
      deviceLabel: 'Pixel 10',
      signer: pair.mobile,
    });
    expect(HandshakePqAnswerSchema.safeParse(mobile.answer).success).toBe(true);
    expect(mobile.answer.auth?.deviceId).toBe(pair.mobile.deviceId);

    const ext = completeHandshakeOnExtension({
      sessionId: pair.channelId,
      keyPair,
      answer: mobile.answer,
      answerAuthentication: { verifier: pair.extensionTrustsMobile, offer },
    });

    const frame = mobile.engine.encryptMessage({ kind: 'ping', sentAt: Date.now() });
    expect(ext.engine.decryptFrame(frame)).toMatchObject({ kind: 'ping' });
  });

  it('rechaza una oferta sin firma o firmada por otra extensión', () => {
    const pair = createTrustedPair();
    const unsigned = createHandshakePqOffer(pair.channelId, generateExtensionHybridKeyPair());
    expect(() =>
      acceptHandshakeOfferOnMobile({ verifier: pair.mobileTrustsExtension, offer: unsigned, deviceLabel: 'P' }),
    ).toThrow(expect.objectContaining({ code: 'IDENTITY_SIGNATURE_INVALID' }));

    const impostor = { ...createDevice(), deviceId: pair.extension.deviceId };
    const forged = createHandshakePqOffer(pair.channelId, generateExtensionHybridKeyPair(), Date.now(), impostor);
    expect(() =>
      acceptHandshakeOfferOnMobile({ verifier: pair.mobileTrustsExtension, offer: forged, deviceLabel: 'P' }),
    ).toThrow(expect.objectContaining({ code: 'IDENTITY_SIGNATURE_INVALID' }));
  });

  it('rechaza una oferta alterada después de firmarla', () => {
    const pair = createTrustedPair();
    const signed = createHandshakePqOffer(pair.channelId, generateExtensionHybridKeyPair(), Date.now(), pair.extension);
    const swappedKey = generateExtensionHybridKeyPair();
    const tampered = {
      ...signed,
      extensionX25519PublicKeyB64: createHandshakePqOffer(pair.channelId, swappedKey).extensionX25519PublicKeyB64,
    };
    expect(() =>
      acceptHandshakeOfferOnMobile({ verifier: pair.mobileTrustsExtension, offer: tampered, deviceLabel: 'P' }),
    ).toThrow(expect.objectContaining({ code: 'IDENTITY_SIGNATURE_INVALID' }));
  });

  it('impide el downgrade de suite y las ofertas viejas o de otro canal', () => {
    const pair = createTrustedPair(KEM_SUITES.HYBRID_1024);
    const downgraded = createHandshakePqOffer(
      pair.channelId,
      generateExtensionHybridKeyPair(KEM_SUITES.HYBRID_768),
      Date.now(),
      pair.extension,
    );
    expect(() =>
      acceptHandshakeOfferOnMobile({ verifier: pair.mobileTrustsExtension, offer: downgraded, deviceLabel: 'P' }),
    ).toThrow(expect.objectContaining({ code: 'PQ_KEY_PIN_MISMATCH' }));

    const stale = createHandshakePqOffer(
      pair.channelId,
      generateExtensionHybridKeyPair(),
      Date.now() - DEVICE_IDENTITY.RECONNECT_OFFER_MAX_AGE_MS - 1_000,
      pair.extension,
    );
    expect(() =>
      acceptHandshakeOfferOnMobile({ verifier: pair.mobileTrustsExtension, offer: stale, deviceLabel: 'P' }),
    ).toThrow(expect.objectContaining({ code: 'IDENTITY_SIGNATURE_INVALID' }));

    const otherChannel = createHandshakePqOffer(randomUuid(), generateExtensionHybridKeyPair(), Date.now(), pair.extension);
    expect(() =>
      acceptHandshakeOfferOnMobile({ verifier: pair.mobileTrustsExtension, offer: otherChannel, deviceLabel: 'P' }),
    ).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('la extensión rechaza una respuesta de un teléfono que no es el de confianza', () => {
    const pair = createTrustedPair();
    const keyPair = generateExtensionHybridKeyPair();
    const offer = createHandshakePqOffer(pair.channelId, keyPair, Date.now(), pair.extension);

    // Un tercero (p. ej. el propio relay) acepta la oferta y responde con otra identidad.
    const impostorPhone = { ...createDevice(), deviceId: pair.mobile.deviceId };
    const forged = acceptHandshakeOfferOnMobile({
      verifier: pair.mobileTrustsExtension,
      offer,
      deviceLabel: 'Pixel 10',
      signer: impostorPhone,
    });
    expect(() =>
      completeHandshakeOnExtension({
        sessionId: pair.channelId,
        keyPair,
        answer: forged.answer,
        answerAuthentication: { verifier: pair.extensionTrustsMobile, offer },
      }),
    ).toThrow(expect.objectContaining({ code: 'IDENTITY_SIGNATURE_INVALID' }));
  });

  it('la extensión rechaza una respuesta sin firma en modo identidad', () => {
    const pair = createTrustedPair();
    const keyPair = generateExtensionHybridKeyPair();
    const offer = createHandshakePqOffer(pair.channelId, keyPair, Date.now(), pair.extension);
    const unsignedAnswer = acceptHandshakeOfferOnMobile({
      verifier: pair.mobileTrustsExtension,
      offer,
      deviceLabel: 'Pixel 10',
    });
    expect(unsignedAnswer.answer.auth).toBeUndefined();
    expect(() =>
      completeHandshakeOnExtension({
        sessionId: pair.channelId,
        keyPair,
        answer: unsignedAnswer.answer,
        answerAuthentication: { verifier: pair.extensionTrustsMobile, offer },
      }),
    ).toThrow(expect.objectContaining({ code: 'IDENTITY_SIGNATURE_INVALID' }));
  });
});

describe('Sellado genérico de documentos', () => {
  const ListSchema = TrustedDeviceListSchema;
  const sample = { version: 1 as const, devices: [] };

  it('sella y abre un documento validado', () => {
    const key = randomBytes(32);
    const sealed = sealDocument(ListSchema, sample, key, 'trusted-devices');
    expect(sealed.ciphertextB64).not.toContain('devices');
    expect(unsealDocument(ListSchema, sealed, key, 'trusted-devices')).toEqual(sample);
  });

  it('rechaza otra clave, otra etiqueta o un sobre alterado', () => {
    const key = randomBytes(32);
    const sealed = sealDocument(ListSchema, sample, key, 'trusted-devices');
    expect(() => unsealDocument(ListSchema, sealed, randomBytes(32), 'trusted-devices')).toThrow();
    expect(() => unsealDocument(ListSchema, sealed, key, 'local-vault')).toThrow();
    // El primer carácter se cambia siempre por otro distinto: si ya era «A», poner «A» no alteraría nada.
    const firstChar = sealed.ciphertextB64.startsWith('A') ? 'B' : 'A';
    const tampered = { ...sealed, ciphertextB64: `${firstChar}${sealed.ciphertextB64.slice(1)}` };
    expect(() => unsealDocument(ListSchema, tampered, key, 'trusted-devices')).toThrow();
  });
});

/**
 * Suite de pruebas criptográficas y de resistencia a ataques de `@tapkeypass/shared-crypto`.
 * Autor: Ing. Heri Espinosa
 *
 * Verifica: handshake post-cuántico ML-KEM (suites 1024 y 768) + X25519, agilidad criptográfica
 * con protección anti-downgrade, bloqueo MITM de clave PQ,
 * confidencialidad e integridad XChaCha20-Poly1305 / AES-256-GCM, anti-replay,
 * expiración de códigos QR, cifrado local, respaldos `.tkpv` con Argon2id y zeroización RAM.
 */

import {
  CRYPTO_ALGORITHMS,
  CryptoError,
  DEFAULT_KEM_SUITE,
  HandshakePqAnswerSchema,
  HandshakePqOfferSchema,
  KEM_SUITES,
  KEM_SUITE_IDS,
  PairingExpiredError,
  ReplayAttackError,
  type KemSuiteId,
  type VaultDocument,
} from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  SessionCryptoEngine,
  acceptHandshakeOfferOnMobile,
  completeHandshakeOnExtension,
  constantTimeEqual,
  createHandshakePqOffer,
  createPairingQrData,
  decodeBase64Url,
  encodeBase64Url,
  exportEncryptedVaultBackup,
  generateExtensionHybridKeyPair,
  importEncryptedVaultBackup,
  parsePairingQrUri,
  randomBytes,
  randomUuid,
  sealLocalVault,
  unsealLocalVault,
  zeroize,
} from '../index.js';

describe('Handshake Híbrido Post-Cuántico (ML-KEM + X25519) y Sesión E2EE', () => {
  it('establece una sesión PQ-E2EE autenticada bidireccional y transmite credenciales cifradas', () => {
    const sessionId = randomUuid();
    const extKeyPair = generateExtensionHybridKeyPair();

    // 1. La extensión construye el código QR compacto con compromiso SHA-256 de ML-KEM-768
    const { uri } = createPairingQrData({
      sessionId,
      relayUrl: 'wss://relay.tapkeypass.dev/ws',
      keyPair: extKeyPair,
      ttlMs: 90_000,
    });
    expect(uri.length).toBeLessThan(350);

    // 2. El móvil escanea y valida el QR
    const qrPayload = parsePairingQrUri(uri);
    expect(qrPayload.sid).toBe(sessionId);

    // 3. La extensión envía su oferta con clave pública completa ML-KEM-768
    const offer = createHandshakePqOffer(sessionId, extKeyPair);

    // 4. El móvil valida el hash PQ contra el QR, encapsula y deriva claves de sesión
    const mobileResult = acceptHandshakeOfferOnMobile({
      qrPayload,
      offer,
      deviceLabel: 'Pixel 10 Pro',
    });

    // 5. La extensión decapsula ML-KEM-768 + X25519 y valida HMAC del móvil
    const extResult = completeHandshakeOnExtension({
      sessionId,
      keyPair: extKeyPair,
      answer: mobileResult.answer,
    });

    // 6. El móvil valida el HMAC de confirmación final de la extensión
    const receivedExtMac = decodeBase64Url(extResult.confirm.extensionConfirmMacB64);
    expect(constantTimeEqual(receivedExtMac, mobileResult.expectedExtensionConfirmMac)).toBe(true);

    // 7. Extensión -> Móvil: notifica formulario detectado
    const readyFrame = extResult.engine.encryptMessage({
      kind: 'ready_for_credential',
      requestId: randomUuid(),
      tabOrigin: 'https://github.com',
      tabHostname: 'github.com',
      tabTitle: 'Sign in to GitHub',
      fields: {
        hasUsernameField: true,
        hasPasswordField: true,
        isRegistrationForm: false,
        shadowDomUsed: false,
        fieldCount: 2,
        hasOtpField: false,
      },
      requestedAt: Date.now(),
    });
    const decryptedReady = mobileResult.engine.decryptFrame(readyFrame);
    expect(decryptedReady.kind).toBe('ready_for_credential');

    // 8. Móvil -> Extensión: envía credencial cifrada
    const injectFrame = mobileResult.engine.encryptMessage({
      kind: 'credential_inject',
      credentialId: randomUuid(),
      serviceName: 'GitHub',
      credentialDomain: 'github.com',
      targetOrigin: 'https://github.com',
      username: 'heri@tapkeypass.dev',
      password: 'QuantumSafePassword!2026',
      allowDomainOverride: false,
      sentAt: Date.now(),
    });

    // El ciphertext nunca contiene el texto plano
    expect(JSON.stringify(injectFrame)).not.toContain('QuantumSafePassword!2026');
    expect(JSON.stringify(injectFrame)).not.toContain('heri@tapkeypass.dev');

    const decryptedInject = extResult.engine.decryptFrame(injectFrame);
    expect(decryptedInject.kind).toBe('credential_inject');
    if (decryptedInject.kind === 'credential_inject') {
      expect(decryptedInject.username).toBe('heri@tapkeypass.dev');
      expect(decryptedInject.password).toBe('QuantumSafePassword!2026');
    }

    extResult.engine.destroy();
    mobileResult.engine.destroy();
  });

  it('bloquea ataques MITM si el servidor relay altera 1 byte de la clave pública ML-KEM', () => {
    const sessionId = randomUuid();
    const extKeyPair = generateExtensionHybridKeyPair();
    const { uri } = createPairingQrData({
      sessionId,
      relayUrl: 'wss://relay.tapkeypass.dev/ws',
      keyPair: extKeyPair,
    });
    const qrPayload = parsePairingQrUri(uri);
    const offer = createHandshakePqOffer(sessionId, extKeyPair);

    // Un atacante reemplaza 1 byte de la clave pública ML-KEM en tránsito
    const tamperedPub = decodeBase64Url(offer.mlKemPublicKeyB64);
    tamperedPub[0] = (tamperedPub[0] ?? 0) ^ 0xff;
    const tamperedOffer = {
      ...offer,
      mlKemPublicKeyB64: encodeBase64Url(tamperedPub),
    };

    expect(() =>
      acceptHandshakeOfferOnMobile({
        qrPayload,
        offer: tamperedOffer,
        deviceLabel: 'iPhone 17',
      }),
    ).toThrow(CryptoError);
  });

  it('rechaza manipulación de ciphertext, manipulación de AAD, ataques de replay y mensajes expirados', () => {
    const sessionId = randomUuid();
    const extKeyPair = generateExtensionHybridKeyPair();
    const { uri } = createPairingQrData({
      sessionId,
      relayUrl: 'wss://relay.tapkeypass.dev/ws',
      keyPair: extKeyPair,
    });
    const qrPayload = parsePairingQrUri(uri);
    const offer = createHandshakePqOffer(sessionId, extKeyPair);
    const mobile = acceptHandshakeOfferOnMobile({
      qrPayload,
      offer,
      deviceLabel: 'TestPhone',
      algorithm: CRYPTO_ALGORITHMS.AEAD_FALLBACK, // Verifica también AES-256-GCM
    });
    const ext = completeHandshakeOnExtension({
      sessionId,
      keyPair: extKeyPair,
      answer: mobile.answer,
      algorithm: CRYPTO_ALGORITHMS.AEAD_FALLBACK,
    });

    const now = Date.now();
    const frame = mobile.engine.encryptMessage({ kind: 'ping', sentAt: now }, now);

    // 1. Manipulación de 1 bit del ciphertext
    const badCipher = decodeBase64Url(frame.ciphertextB64);
    badCipher[0] = (badCipher[0] ?? 0) ^ 0x01;
    expect(() =>
      ext.engine.decryptFrame({ ...frame, ciphertextB64: encodeBase64Url(badCipher) }, now),
    ).toThrow(CryptoError);

    // 2. Manipulación de metadatos AAD (timestamp alterado)
    expect(() => ext.engine.decryptFrame({ ...frame, timestamp: now + 1 }, now)).toThrow(
      CryptoError,
    );

    // 3. Descifrado legítimo
    const ok = ext.engine.decryptFrame(frame, now);
    expect(ok.kind).toBe('ping');

    // 4. Ataque de replay reenviando el mismo paquete válido
    expect(() => ext.engine.decryptFrame(frame, now + 500)).toThrow(ReplayAttackError);

    // 5. Mensaje expirado (> 30 segundos)
    const oldFrame = mobile.engine.encryptMessage({ kind: 'ping', sentAt: now - 35_000 }, now - 35_000);
    expect(() => ext.engine.decryptFrame(oldFrame, now)).toThrow(ReplayAttackError);

    // 6. Persistencia e hidratación para hibernación de Service Worker MV3
    const snapshot = ext.engine.exportSerializedState();
    const hydratedExt = SessionCryptoEngine.fromSerializedState(snapshot, now + 500);
    // El replay sigue bloqueado incluso después de rehidratar el Service Worker
    expect(() => hydratedExt.decryptFrame(frame, now + 600)).toThrow(ReplayAttackError);

    ext.engine.destroy();
    hydratedExt.destroy();
    mobile.engine.destroy();
  });

  it('rechaza códigos QR expirados', () => {
    const extKeyPair = generateExtensionHybridKeyPair();
    const now = 1_700_000_000_000;
    const { uri } = createPairingQrData({
      sessionId: randomUuid(),
      relayUrl: 'wss://relay.tapkeypass.dev/ws',
      keyPair: extKeyPair,
      ttlMs: 60_000,
      nowMs: now,
    });

    expect(() => parsePairingQrUri(uri, now + 61_000)).toThrow(PairingExpiredError);
  });
});

/**
 * Ejecuta un handshake completo QR → oferta → respuesta → confirmación para la suite indicada.
 */
function runFullHandshake(suite: KemSuiteId) {
  const sessionId = randomUuid();
  const extKeyPair = generateExtensionHybridKeyPair(suite);
  const { uri } = createPairingQrData({
    sessionId,
    relayUrl: 'wss://relay.tapkeypass.dev/ws',
    keyPair: extKeyPair,
  });
  const qrPayload = parsePairingQrUri(uri);
  const offer = createHandshakePqOffer(sessionId, extKeyPair);
  const mobile = acceptHandshakeOfferOnMobile({ qrPayload, offer, deviceLabel: 'Pixel 10' });
  const ext = completeHandshakeOnExtension({
    sessionId,
    keyPair: extKeyPair,
    answer: mobile.answer,
  });
  return { sessionId, uri, qrPayload, offer, mobile, ext };
}

describe('Agilidad criptográfica: suites KEM híbridas y protección anti-downgrade', () => {
  it('usa ML-KEM-1024 + X25519 como suite por defecto', () => {
    expect(DEFAULT_KEM_SUITE).toBe(KEM_SUITES.HYBRID_1024);
    const keyPair = generateExtensionHybridKeyPair();
    expect(keyPair.suite).toBe(KEM_SUITES.HYBRID_1024);
    expect(keyPair.mlKemPublicKey.byteLength).toBe(1_568);
    keyPair.zeroizeSecrets();
  });

  it.each(KEM_SUITE_IDS)('completa el handshake y cifra mensajes con la suite %s', (suite) => {
    const { uri, qrPayload, offer, mobile, ext } = runFullHandshake(suite);

    // El QR sigue siendo compacto y fija la suite elegida
    expect(uri.length).toBeLessThan(350);
    expect(qrPayload.alg).toBe(suite);

    // Los mensajes de handshake cumplen los esquemas con longitudes exactas por suite
    expect(HandshakePqOfferSchema.safeParse(offer).success).toBe(true);
    expect(HandshakePqAnswerSchema.safeParse(mobile.answer).success).toBe(true);
    expect(mobile.answer.suite).toBe(suite);

    // Ambos motores registran la suite y la conservan al serializar (hibernación MV3)
    expect(mobile.engine.suite).toBe(suite);
    expect(ext.engine.suite).toBe(suite);
    const hydrated = SessionCryptoEngine.fromSerializedState(ext.engine.exportSerializedState());
    expect(hydrated.suite).toBe(suite);

    const now = Date.now();
    const frame = mobile.engine.encryptMessage({ kind: 'ping', sentAt: now }, now);
    expect(hydrated.decryptFrame(frame, now).kind).toBe('ping');

    hydrated.destroy();
    ext.engine.destroy();
    mobile.engine.destroy();
  });

  it('rechaza una oferta degradada a ML-KEM-768 cuando el QR fijó ML-KEM-1024', () => {
    const sessionId = randomUuid();
    const legitKeyPair = generateExtensionHybridKeyPair(KEM_SUITES.HYBRID_1024);
    const { uri } = createPairingQrData({
      sessionId,
      relayUrl: 'wss://relay.tapkeypass.dev/ws',
      keyPair: legitKeyPair,
    });
    const qrPayload = parsePairingQrUri(uri);

    // Un relay malicioso sustituye la oferta por una de 768 bits copiando los campos públicos del QR
    const attackerKeyPair = generateExtensionHybridKeyPair(KEM_SUITES.HYBRID_768);
    const downgradedOffer = {
      ...createHandshakePqOffer(sessionId, attackerKeyPair),
      extensionX25519PublicKeyB64: qrPayload.x25519,
      pairingNonceB64: qrPayload.nonce,
    };

    expect(() =>
      acceptHandshakeOfferOnMobile({ qrPayload, offer: downgradedOffer, deviceLabel: 'Pixel 10' }),
    ).toThrow(CryptoError);

    legitKeyPair.zeroizeSecrets();
    attackerKeyPair.zeroizeSecrets();
  });

  it('rechaza en la extensión una respuesta cuya suite no coincide con la propia', () => {
    const sessionId = randomUuid();
    const extKeyPair = generateExtensionHybridKeyPair(KEM_SUITES.HYBRID_1024);
    const { uri } = createPairingQrData({
      sessionId,
      relayUrl: 'wss://relay.tapkeypass.dev/ws',
      keyPair: extKeyPair,
    });
    const mobile = acceptHandshakeOfferOnMobile({
      qrPayload: parsePairingQrUri(uri),
      offer: createHandshakePqOffer(sessionId, extKeyPair),
      deviceLabel: 'Pixel 10',
    });

    expect(() =>
      completeHandshakeOnExtension({
        sessionId,
        keyPair: extKeyPair,
        answer: { ...mobile.answer, suite: KEM_SUITES.HYBRID_768 },
      }),
    ).toThrow(CryptoError);

    mobile.engine.destroy();
  });

  it('rechaza por esquema una oferta cuya clave pública no corresponde a la suite declarada', () => {
    const sessionId = randomUuid();
    const keyPair768 = generateExtensionHybridKeyPair(KEM_SUITES.HYBRID_768);
    const mislabeledOffer = {
      ...createHandshakePqOffer(sessionId, keyPair768),
      suite: KEM_SUITES.HYBRID_1024,
    };

    expect(HandshakePqOfferSchema.safeParse(mislabeledOffer).success).toBe(false);
    keyPair768.zeroizeSecrets();
  });

  it('deriva claves de sesión independientes por suite aunque se repitan los demás parámetros', () => {
    const a = runFullHandshake(KEM_SUITES.HYBRID_1024);
    const b = runFullHandshake(KEM_SUITES.HYBRID_768);
    const stateA = a.ext.engine.exportSerializedState();
    const stateB = b.ext.engine.exportSerializedState();
    expect(stateA.extToMobileKeyB64).not.toBe(stateB.extToMobileKeyB64);

    for (const run of [a, b]) {
      run.ext.engine.destroy();
      run.mobile.engine.destroy();
    }
  });
});

describe('Cifrado de Bóveda Local, Respaldos .tkpv (Argon2id) e Higiene de Memoria', () => {
  const sampleVault: VaultDocument = {
    version: 1,
    vaultId: '550e8400-e29b-41d4-a716-446655440010',
    revision: 3,
    updatedAt: '2026-12-08T19:00:00.000Z',
    entries: [
      {
        id: '550e8400-e29b-41d4-a716-446655440011',
        serviceName: 'AWS Production',
        iconKey: 'aws',
        accentColor: '#FF9900',
        domain: 'signin.aws.amazon.com',
        username: 'ops@tapkeypass.dev',
        password: 'SuperSecretAwsKey#2026',
        tags: ['cloud', 'work'],
        favorite: true,
        createdAt: '2026-12-08T18:00:00.000Z',
        updatedAt: '2026-12-08T19:00:00.000Z',
      },
    ],
  };

  it('cifra y descifra la bóveda local y falla con clave incorrecta', () => {
    const key = randomBytes(32);
    const wrongKey = randomBytes(32);
    const sealed = sealLocalVault(sampleVault, key);

    expect(JSON.stringify(sealed)).not.toContain('SuperSecretAwsKey#2026');
    const restored = unsealLocalVault(sealed, key);
    expect(restored).toEqual(sampleVault);

    expect(() => unsealLocalVault(sealed, wrongKey)).toThrow(CryptoError);
    zeroize(key, wrongKey);
    expect(key.every((b) => b === 0)).toBe(true);
  });

  it('exporta e importa respaldos .tkpv con Argon2id y rechaza contraseñas incorrectas', () => {
    const backup = exportEncryptedVaultBackup(sampleVault, 'MasterPassphrase!2026', {
      kdfParams: { memoryKiB: 8_192, iterations: 2, parallelism: 1 },
    });

    expect(JSON.stringify(backup)).not.toContain('SuperSecretAwsKey#2026');
    const imported = importEncryptedVaultBackup(backup, 'MasterPassphrase!2026');
    expect(imported).toEqual(sampleVault);

    expect(() => importEncryptedVaultBackup(backup, 'WrongPassphrase!2026')).toThrow(CryptoError);
  });
});

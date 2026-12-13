/**
 * Pruebas de la criptografía del buzón (Fase 4): prekeys firmadas, sobres sellados y kit de recuperación.
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Prekeys deterministas por semilla, firmadas por la identidad y rechazadas si caducan,
 *   si las firma otra identidad o si su identificador no corresponde a sus claves.
 * - Sobres: ida y vuelta, nada legible en el sobre, y rechazo por firma ajena, cabecera
 *   alterada, texto cifrado alterado, destinatario equivocado, antigüedad o prekey borrada.
 * - Código de 24 palabras en español e inglés, tolerante a mayúsculas y acentos, con suma de
 *   verificación, y respaldo que solo abre con el código correcto.
 */

import { TapKeyPassError, TrustRevocationPayloadSchema, type SealedEnvelope } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  createRecoveryBackup,
  deriveDeviceIdentity,
  derivePrekeyMaterial,
  deriveRecoveryLocator,
  generateDeviceIdentitySeed,
  generatePrekeySeed,
  generateRecoveryPhrase,
  openEnvelope,
  openRecoveryBackup,
  randomBytes,
  randomUuid,
  refreshRecoveryBackup,
  resolveRecoveryPhrase,
  sealEnvelope,
  signKemPrekey,
  verifyKemPrekey,
  type ResolvedRecoveryPhrase,
} from '../index.js';

const NOW = 1_800_000_000_000;
const FAST_KDF = { memoryKiB: 8_192, iterations: 2, parallelism: 1 } as const;

function device() {
  const identity = deriveDeviceIdentity(generateDeviceIdentitySeed());
  const prekeySeed = generatePrekeySeed();
  const material = derivePrekeyMaterial(prekeySeed);
  return {
    deviceId: randomUuid(),
    identity,
    prekeySeed,
    material,
    prekey: signKemPrekey(material, identity, NOW),
  };
}

describe('Prekeys KEM firmadas', () => {
  it('se derivan de forma determinista y verifican solo con su identidad y dentro de su vigencia', () => {
    const phone = device();
    const other = device();
    expect(derivePrekeyMaterial(phone.prekeySeed).prekeyId).toBe(phone.material.prekeyId);

    expect(verifyKemPrekey(phone.prekey, phone.identity.publicIdentity, NOW + 1)).toBe(true);
    expect(verifyKemPrekey(phone.prekey, other.identity.publicIdentity, NOW + 1)).toBe(false);
    expect(verifyKemPrekey(phone.prekey, phone.identity.publicIdentity, phone.prekey.expiresAt)).toBe(false);
    // Un relay que mezcla claves de otra prekey con la firma original queda en evidencia
    expect(
      verifyKemPrekey({ ...phone.prekey, x25519PublicB64: other.prekey.x25519PublicB64 }, phone.identity.publicIdentity, NOW + 1),
    ).toBe(false);
  });
});

describe('Sobres sellados', () => {
  const payload = { kind: 'trust_revocation' as const, revokedDeviceId: randomUuid(), revokedAt: NOW };

  function sealSample() {
    const browser = device();
    const phone = device();
    const envelope = sealEnvelope({
      kind: 'trust_revocation',
      payload,
      senderDeviceId: browser.deviceId,
      sender: browser.identity,
      recipientDeviceId: phone.deviceId,
      recipientIdentity: phone.identity.publicIdentity,
      recipientPrekey: phone.prekey,
      nowMs: NOW,
    });
    const open = (candidate: unknown, overrides: { nowMs?: number; recipient?: string; sender?: typeof browser } = {}) =>
      openEnvelope({
        envelope: candidate,
        expectedRecipientDeviceId: overrides.recipient ?? phone.deviceId,
        senderIdentity: (overrides.sender ?? browser).identity.publicIdentity,
        findPrekeySecret: (id) => (id === phone.material.prekeyId ? phone.material.secret : null),
        payloadSchema: TrustRevocationPayloadSchema,
        nowMs: overrides.nowMs ?? NOW + 1_000,
      });
    return { browser, phone, envelope, open };
  }

  it('ida y vuelta sin dejar el contenido legible', () => {
    const { envelope, open } = sealSample();
    expect(JSON.stringify(envelope)).not.toContain(payload.revokedDeviceId);
    expect(open(envelope).payload).toEqual(payload);
  });

  it('rechaza firma ajena, cabecera o texto alterados, destinatario equivocado y sobres viejos', () => {
    const { envelope, open, phone, browser } = sealSample();
    const impostor = device();
    const expectInvalid = (fn: () => unknown) => expect(fn).toThrow(expect.objectContaining({ code: 'ENVELOPE_INVALID' }));

    expectInvalid(() => open(envelope, { sender: impostor }));
    const tamperedHeader: SealedEnvelope = { ...envelope, createdAt: envelope.createdAt + 1 };
    expectInvalid(() => open(tamperedHeader));
    const last = envelope.ciphertextB64.at(-2) === 'A' ? 'B' : 'A';
    const tamperedBody: SealedEnvelope = {
      ...envelope,
      ciphertextB64: `${envelope.ciphertextB64.slice(0, -2)}${last}${envelope.ciphertextB64.slice(-1)}`,
    };
    expectInvalid(() => open(tamperedBody));
    expectInvalid(() => open(envelope, { recipient: randomUuid() }));
    expectInvalid(() => open(envelope, { nowMs: NOW + 15 * 86_400_000 }));
    expectInvalid(() =>
      openEnvelope({
        envelope,
        expectedRecipientDeviceId: phone.deviceId,
        senderIdentity: browser.identity.publicIdentity,
        findPrekeySecret: () => null,
        payloadSchema: TrustRevocationPayloadSchema,
        nowMs: NOW,
      }),
    );
  });

  it('no sella hacia una prekey firmada por otra identidad', () => {
    const browser = device();
    const phone = device();
    const attacker = device();
    expect(() =>
      sealEnvelope({
        kind: 'trust_revocation',
        payload,
        senderDeviceId: browser.deviceId,
        sender: browser.identity,
        recipientDeviceId: phone.deviceId,
        recipientIdentity: phone.identity.publicIdentity,
        recipientPrekey: attacker.prekey,
        nowMs: NOW,
      }),
    ).toThrow(expect.objectContaining({ code: 'ENVELOPE_INVALID' }));
  });
});

describe('Kit de recuperación de 24 palabras', () => {
  it('genera códigos válidos en español e inglés y tolera mayúsculas y acentos omitidos', () => {
    for (const wordlist of ['es', 'en'] as const) {
      const words = generateRecoveryPhrase(wordlist);
      expect(words).toHaveLength(24);
      const typed = words
        .map((word) => word.normalize('NFKD').replace(/[̀-ͯ]/g, ''))
        .join('  ')
        .toUpperCase();
      const resolved = resolveRecoveryPhrase(typed);
      expect(resolved?.wordlist).toBe(wordlist);
      expect(resolved?.words).toEqual(words);
    }
    const words = generateRecoveryPhrase('en');
    const swapped = [...words.slice(0, 23), words[0] === 'zoo' ? 'abandon' : 'zoo'].join(' ');
    expect(resolveRecoveryPhrase(swapped)).toBeNull();
    expect(resolveRecoveryPhrase('demasiado corto')).toBeNull();
  });

  it('abre el respaldo solo con el código correcto y permite actualizar la bóveda sin el código', () => {
    const phrase = resolveRecoveryPhrase(generateRecoveryPhrase('es').join(' ')) as ResolvedRecoveryPhrase;
    const rootKey = randomBytes(32);
    const { locator, backup } = createRecoveryBackup({
      phrase,
      rootKey,
      sealedVault: { format: 'demo', revision: 1 },
      nowMs: NOW,
      kdfParams: FAST_KDF,
    });
    expect(deriveRecoveryLocator(phrase)).toEqual(locator);
    expect(JSON.stringify(backup)).not.toContain(phrase.words[0]);

    const opened = openRecoveryBackup(phrase, backup);
    expect(opened.rootKey).toEqual(rootKey);

    const refreshed = refreshRecoveryBackup(backup, { format: 'demo', revision: 2 }, NOW + 1);
    expect(openRecoveryBackup(phrase, refreshed).sealedVault).toEqual({ format: 'demo', revision: 2 });

    const otherPhrase = resolveRecoveryPhrase(generateRecoveryPhrase('es').join(' ')) as ResolvedRecoveryPhrase;
    expect(() => openRecoveryBackup(otherPhrase, backup)).toThrow(TapKeyPassError);
    expect(() => openRecoveryBackup(otherPhrase, backup)).toThrow(
      expect.objectContaining({ code: 'RECOVERY_PHRASE_INVALID' }),
    );
  });
});

/**
 * Pruebas del autenticador WebAuthn del teléfono (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * - Codificador CBOR contra los vectores del RFC 8949.
 * - Estructura de los datos del autenticador y del objeto de atestación `none`.
 * - La firma se verifica con WebCrypto de Node (OpenSSL), una implementación independiente de
 *   la que firma (`@noble/curves`), usando la clave pública SPKI que recibe el sitio.
 * - Rechazos: dominio que no corresponde al origen, HTTP sin cifrar y retos cortos.
 */

import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { WEBAUTHN } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { concatBytes, encodeBase64Url, randomBytes, utf8ToBytes } from '../core/bytes.js';
import { cborMap, encodeCbor, type CborValue } from '../core/cbor.js';
import {
  createPasskey,
  passkeyPublicKeySpki,
  signPasskeyAssertion,
  tapKeyPassAaguid,
} from '../protocol/webauthn-authenticator.js';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Verifica una firma ES256 (DER) con WebCrypto a partir de la clave SPKI. */
async function verifyWithWebCrypto(spki: Uint8Array, derSignature: Uint8Array, message: Uint8Array): Promise<boolean> {
  const key = await globalThis.crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'verify',
  ]);
  // WebCrypto espera r||s (IEEE P1363); WebAuthn entrega DER.
  const rawSignature = p256.Signature.fromBytes(derSignature, 'der').toBytes('compact');
  return globalThis.crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, rawSignature, message);
}

describe('CBOR (RFC 8949, apéndice A)', () => {
  const vectors: [CborValue, string][] = [
    [0, '00'],
    [23, '17'],
    [24, '1818'],
    [100, '1864'],
    [1000, '1903e8'],
    [1_000_000, '1a000f4240'],
    [-1, '20'],
    [-100, '3863'],
    [-1000, '3903e7'],
    ['', '60'],
    ['a', '6161'],
    ['IETF', '6449455446'],
    ['ü', '62c3bc'],
    [Uint8Array.of(1, 2, 3, 4), '4401020304'],
    [cborMap([]), 'a0'],
    [
      cborMap([
        [1, 2],
        [3, 4],
      ]),
      'a201020304',
    ],
  ];
  it.each(vectors)('codifica %o', (value, expected) => {
    expect(hex(encodeCbor(value))).toBe(expected);
  });

  it('rechaza números no enteros', () => {
    expect(() => encodeCbor(1.5)).toThrow(RangeError);
  });
});

describe('Autenticador WebAuthn del teléfono', () => {
  const rpId = 'example.com';
  const origin = 'https://login.example.com';

  it('crea una llave con datos del autenticador y atestación «none» bien formados', () => {
    const challenge = randomBytes(32);
    const created = createPasskey({ rpId, origin, challenge });
    const authData = created.authenticatorData;

    expect(hex(authData.slice(0, 32))).toBe(hex(sha256(utf8ToBytes(rpId))));
    // UP | UV | BE | BS | AT
    expect(authData[32]).toBe(0x5d);
    expect(hex(authData.slice(33, 37))).toBe('00000000');
    expect(hex(authData.slice(37, 53))).toBe(hex(tapKeyPassAaguid()));
    expect(hex(tapKeyPassAaguid())).toBe(WEBAUTHN.AAGUID.replace(/-/g, ''));
    expect((authData[53] ?? 0) * 256 + (authData[54] ?? 0)).toBe(WEBAUTHN.CREDENTIAL_ID_BYTES);
    expect(hex(authData.slice(55, 87))).toBe(hex(created.credentialId));

    // COSE_Key: a5 01 02 03 26 20 01 21 58 20 <x> 22 58 20 <y>
    const cose = authData.slice(87);
    expect(hex(cose.slice(0, 10))).toBe('a5010203262001215820');
    const publicKey = p256.getPublicKey(created.secretKey, false);
    expect(hex(cose.slice(10, 42))).toBe(hex(publicKey.slice(1, 33)));
    expect(hex(cose.slice(42, 45))).toBe('225820');
    expect(hex(cose.slice(45))).toBe(hex(publicKey.slice(33)));

    const expectedAttestation = concatBytes(
      Uint8Array.of(0xa3, 0x63),
      utf8ToBytes('fmt'),
      Uint8Array.of(0x64),
      utf8ToBytes('none'),
      Uint8Array.of(0x67),
      utf8ToBytes('attStmt'),
      Uint8Array.of(0xa0, 0x68),
      utf8ToBytes('authData'),
      Uint8Array.of(0x58, authData.length),
      authData,
    );
    expect(hex(created.attestationObject)).toBe(hex(expectedAttestation));

    const clientData = new TextDecoder().decode(created.clientDataJson);
    expect(clientData).toBe(
      JSON.stringify({
        type: 'webauthn.create',
        challenge: encodeBase64Url(challenge),
        origin,
        crossOrigin: false,
      }),
    );
    expect(created.publicKeySpki).toHaveLength(91);
    expect(hex(passkeyPublicKeySpki(created.secretKey))).toBe(hex(created.publicKeySpki));
  });

  it('firma inicios de sesión que WebCrypto verifica con la clave pública que recibe el sitio', async () => {
    const created = createPasskey({ rpId, origin, challenge: randomBytes(32) });
    const challenge = randomBytes(32);
    const assertion = signPasskeyAssertion({ rpId, origin, challenge, secretKey: created.secretKey });

    expect(assertion.authenticatorData).toHaveLength(37);
    expect(assertion.authenticatorData[32]).toBe(0x1d);
    expect(JSON.parse(new TextDecoder().decode(assertion.clientDataJson))).toEqual({
      type: 'webauthn.get',
      challenge: encodeBase64Url(challenge),
      origin,
      crossOrigin: false,
    });

    const signed = concatBytes(assertion.authenticatorData, sha256(assertion.clientDataJson));
    await expect(verifyWithWebCrypto(created.publicKeySpki, assertion.signature, signed)).resolves.toBe(true);

    // Cualquier cambio en los datos firmados invalida la firma.
    const tampered = signed.slice();
    tampered[0] = (tampered[0] ?? 0) ^ 0x01;
    await expect(verifyWithWebCrypto(created.publicKeySpki, assertion.signature, tampered)).resolves.toBe(false);
  });

  it('se niega a firmar para un dominio que no corresponde al origen', () => {
    const created = createPasskey({ rpId, origin, challenge: randomBytes(32) });
    expect(() =>
      signPasskeyAssertion({
        rpId,
        origin: 'https://example.com.phish.site',
        challenge: randomBytes(32),
        secretKey: created.secretKey,
      }),
    ).toThrow();
    expect(() => createPasskey({ rpId: 'login.example.com', origin: 'https://www.example.com', challenge: randomBytes(32) })).toThrow();
    expect(() => createPasskey({ rpId, origin: 'http://example.com', challenge: randomBytes(32) })).toThrow();
  });

  it('rechaza retos demasiado cortos', () => {
    expect(() => createPasskey({ rpId, origin, challenge: randomBytes(8) })).toThrow();
  });

  it('acepta http://localhost para desarrollo', () => {
    expect(() => createPasskey({ rpId: 'localhost', origin: 'http://localhost:4177', challenge: randomBytes(16) })).not.toThrow();
  });
});

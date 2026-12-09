/**
 * Pruebas unitarias 2FA TOTP contra los vectores oficiales del RFC 6238 (Apéndice B).
 * Autor: Ing. Heri Espinosa
 */

import { describe, expect, it } from 'vitest';
import { computeHotpFromKey, generateTotpToken, parseOtpAuthUri, utf8ToBytes } from '../index.js';

describe('TOTP 2FA (RFC 6238) — Vectores oficiales y parser otpauth://', () => {
  // Claves de prueba oficiales definidas en RFC 6238 Appendix B
  const seedSha1 = utf8ToBytes('12345678901234567890');
  const seedSha256 = utf8ToBytes('12345678901234567890123456789012');
  const seedSha512 = utf8ToBytes(
    '1234567890123456789012345678901234567890123456789012345678901234',
  );

  it('reproduce exactamente los vectores RFC 6238 para SHA1, SHA256 y SHA512 en T=59s y T=1111111109s', () => {
    // T = 59 => counter = floor(59 / 30) = 1
    expect(computeHotpFromKey(seedSha1, 1n, 8, 'SHA1')).toBe('94287082');
    expect(computeHotpFromKey(seedSha256, 1n, 8, 'SHA256')).toBe('46119246');
    expect(computeHotpFromKey(seedSha512, 1n, 8, 'SHA512')).toBe('90693936');

    // T = 1111111109 => counter = floor(1111111109 / 30) = 37037036
    expect(computeHotpFromKey(seedSha1, 37037036n, 8, 'SHA1')).toBe('07081804');
    expect(computeHotpFromKey(seedSha256, 37037036n, 8, 'SHA256')).toBe('68084774');
    expect(computeHotpFromKey(seedSha512, 37037036n, 8, 'SHA512')).toBe('25091201');
  });

  it('analiza una URI otpauth:// estándar y genera código de 6 dígitos con temporizador válido', () => {
    const uri =
      'otpauth://totp/GitHub:heri@tapkeypass.dev?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=GitHub&algorithm=SHA1&digits=6&period=30';
    const parsed = parseOtpAuthUri(uri);

    expect(parsed.issuer).toBe('GitHub');
    expect(parsed.accountName).toBe('heri@tapkeypass.dev');
    expect(parsed.config.digits).toBe(6);

    const token = generateTotpToken(parsed.config, 59_000);
    expect(token.code).toBe('287082');
    expect(token.remainingSeconds).toBe(1);
    expect(token.periodSeconds).toBe(30);
  });
});

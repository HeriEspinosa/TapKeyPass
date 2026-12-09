/**
 * Generador 2FA TOTP (RFC 6238 / RFC 4226) y analizador de URI `otpauth://totp/...`.
 * Autor: Ing. Heri Espinosa
 *
 * Implementado directamente sobre `@noble/hashes` (HMAC-SHA1/SHA256/SHA512) sin añadir
 * dependencias externas. Incluye limpieza de memoria (`zeroize`) sobre la clave secreta
 * decodificada inmediatamente tras calcular el código temporal.
 */

import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import {
  CryptoError,
  TotpConfigSchema,
  ValidationError,
  type TotpAlgorithm,
  type TotpConfig,
} from '@tapkeypass/shared-types';
import { zeroize } from './bytes.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface TotpTokenSnapshot {
  readonly code: string;
  readonly remainingSeconds: number;
  readonly periodSeconds: number;
  readonly progressRatio: number;
}

export interface ParsedOtpAuthUri {
  readonly label: string;
  readonly accountName: string;
  readonly issuer: string;
  readonly config: TotpConfig;
}

/**
 * Decodifica una cadena Base32 (RFC 4648) tolerando espacios, guiones y relleno `=`.
 */
export function decodeBase32(rawSecret: string): Uint8Array {
  const cleaned = rawSecret.toUpperCase().replace(/[\s=-]/g, '');
  if (cleaned.length === 0) {
    throw new CryptoError('CRYPTO_ERROR', 'El secreto Base32 TOTP está vacío.');
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx < 0) {
      throw new CryptoError('CRYPTO_ERROR', `Carácter Base32 inválido en secreto TOTP: "${char}".`);
    }
    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return new Uint8Array(output);
}

function selectHashFunction(algorithm: TotpAlgorithm) {
  switch (algorithm) {
    case 'SHA256':
      return sha256;
    case 'SHA512':
      return sha512;
    case 'SHA1':
      return sha1;
  }
}

/**
 * Calcula un código HOTP/TOTP (RFC 4226 / RFC 6238) a partir de una clave binaria y un contador.
 */
export function computeHotpFromKey(
  keyBytes: Uint8Array,
  counter: bigint,
  digits: 6 | 8 = 6,
  algorithm: TotpAlgorithm = 'SHA1',
): string {
  const counterBytes = new Uint8Array(8);
  const view = new DataView(counterBytes.buffer);
  view.setBigUint64(0, counter, false);

  const hashFn = selectHashFunction(algorithm);
  const digest = hmac(hashFn, keyBytes, counterBytes);

  try {
    const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
    const binary =
      (((digest[offset] ?? 0) & 0x7f) << 24) |
      (((digest[offset + 1] ?? 0) & 0xff) << 16) |
      (((digest[offset + 2] ?? 0) & 0xff) << 8) |
      ((digest[offset + 3] ?? 0) & 0xff);

    const modulo = 10 ** digits;
    return String(binary % modulo).padStart(digits, '0');
  } finally {
    zeroize(digest);
  }
}

/**
 * Genera el código TOTP vigente para la marca temporal `nowMs` y el tiempo restante de la ventana.
 */
export function generateTotpToken(
  config: TotpConfig,
  nowMs: number = Date.now(),
): TotpTokenSnapshot {
  const validated = TotpConfigSchema.safeParse(config);
  if (!validated.success) {
    throw new ValidationError('Configuración TOTP inválida.');
  }

  const { secret, algorithm, digits, period } = validated.data;
  const keyBytes = decodeBase32(secret);

  try {
    const epochSeconds = Math.floor(nowMs / 1000);
    const counter = BigInt(Math.floor(epochSeconds / period));
    const code = computeHotpFromKey(keyBytes, counter, digits, algorithm);
    const elapsedInPeriod = epochSeconds % period;
    const remainingSeconds = period - elapsedInPeriod;
    const progressRatio = remainingSeconds / period;

    return {
      code,
      remainingSeconds,
      periodSeconds: period,
      progressRatio,
    };
  } finally {
    zeroize(keyBytes);
  }
}

/**
 * Analiza una URI estándar `otpauth://totp/Issuer:account?secret=...&issuer=...&digits=6&period=30`
 * escaneada desde cualquier proveedor (AWS, GitHub, Google, Microsoft, Cloudflare, etc.).
 */
export function parseOtpAuthUri(rawUri: string): ParsedOtpAuthUri {
  const trimmed = rawUri.trim();
  if (!trimmed.toLowerCase().startsWith('otpauth://totp/')) {
    throw new ValidationError('La URI proporcionada no es un código 2FA otpauth://totp/ válido.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new ValidationError('No fue posible analizar la URI otpauth://.');
  }

  const rawLabel = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ''));
  const [prefix, rest] = rawLabel.includes(':') ? rawLabel.split(':', 2) : ['', rawLabel];
  const secret = parsedUrl.searchParams.get('secret') ?? '';
  const issuer = (parsedUrl.searchParams.get('issuer') ?? prefix ?? '').trim();
  const accountName = (rest ?? rawLabel).trim();

  const rawAlgo = (parsedUrl.searchParams.get('algorithm') ?? 'SHA1').toUpperCase();
  const algorithm: TotpAlgorithm =
    rawAlgo === 'SHA256' || rawAlgo === 'SHA512' ? rawAlgo : 'SHA1';

  const digitsNum = Number(parsedUrl.searchParams.get('digits') ?? '6');
  const digits: 6 | 8 = digitsNum === 8 ? 8 : 6;

  const periodNum = Number(parsedUrl.searchParams.get('period') ?? '30');
  const period = Number.isInteger(periodNum) && periodNum >= 15 && periodNum <= 120 ? periodNum : 30;

  const validated = TotpConfigSchema.safeParse({
    secret,
    algorithm,
    digits,
    period,
    issuer: issuer.length > 0 ? issuer : undefined,
  });

  if (!validated.success) {
    throw new ValidationError('Los parámetros de la URI otpauth:// son inválidos.');
  }

  return {
    label: rawLabel,
    accountName,
    issuer: issuer || accountName,
    config: validated.data,
  };
}

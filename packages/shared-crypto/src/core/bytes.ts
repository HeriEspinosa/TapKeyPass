/**
 * Utilidades binarias seguras y portables para Node.js, Chrome MV3 y React Native Hermes.
 * Autor: Ing. Heri Espinosa
 *
 * Evita cualquier dependencia de `Buffer` de Node.js para que el mismo código criptográfico
 * se ejecute de forma idéntica en Service Workers, navegadores y motores móviles Hermes.
 */

import { CryptoError } from '@tapkeypass/shared-types';

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder('utf-8', { fatal: true });

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const BASE64URL_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64URL_ALPHABET.length; i += 1) {
  BASE64URL_LOOKUP[BASE64URL_ALPHABET.charCodeAt(i)] = i;
}

export type SecureRandomProvider = (byteLength: number) => Uint8Array;

let customRandomProvider: SecureRandomProvider | null = null;

/**
 * Permite inyectar un generador CSPRNG nativo (por ejemplo `expo-crypto` en React Native)
 * cuando el entorno no expone `globalThis.crypto.getRandomValues` de forma directa.
 */
export function registerSecureRandomProvider(provider: SecureRandomProvider): void {
  customRandomProvider = provider;
}

/**
 * Genera bytes criptográficamente aleatorios usando el CSPRNG del sistema operativo.
 */
export function randomBytes(length: number): Uint8Array {
  if (!Number.isInteger(length) || length <= 0 || length > 65_536) {
    throw new CryptoError('CRYPTO_ERROR', `Longitud inválida para randomBytes: ${length}.`);
  }

  if (customRandomProvider) {
    const out = customRandomProvider(length);
    if (out.byteLength !== length) {
      throw new CryptoError('CRYPTO_ERROR', 'El proveedor CSPRNG devolvió una longitud inesperada.');
    }
    return out;
  }

  const webCrypto = globalThis.crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== 'function') {
    throw new CryptoError(
      'CRYPTO_ERROR',
      'No se encontró un proveedor CSPRNG disponible (globalThis.crypto.getRandomValues).',
    );
  }

  const output = new Uint8Array(length);
  webCrypto.getRandomValues(output);
  return output;
}

/**
 * Genera un UUID v4 compatible con RFC 4122 a partir de bytes CSPRNG.
 */
export function randomUuid(): string {
  const bytes = randomBytes(16);
  // Versión 4 y variante RFC 4122 (bits fijos según especificación)
  const b6 = bytes[6] ?? 0;
  const b8 = bytes[8] ?? 0;
  bytes[6] = (b6 & 0x0f) | 0x40;
  bytes[8] = (b8 & 0x3f) | 0x80;

  const hex: string[] = [];
  for (const byte of bytes) {
    hex.push(byte.toString(16).padStart(2, '0'));
  }

  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

export function utf8ToBytes(text: string): Uint8Array {
  return TEXT_ENCODER.encode(text);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  try {
    return TEXT_DECODER.decode(bytes);
  } catch {
    throw new CryptoError('CRYPTO_ERROR', 'Los bytes proporcionados no contienen UTF-8 válido.');
  }
}

export function concatBytes(...chunks: readonly Uint8Array[]): Uint8Array {
  const totalLength = chunks.reduce((acc, item) => acc + item.byteLength, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

/**
 * Codifica bytes binarios a Base64URL sin relleno `=` (RFC 4648 sección 5).
 */
export function encodeBase64Url(bytes: Uint8Array): string {
  let output = '';
  const len = bytes.length;

  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = i + 1 < len ? (bytes[i + 1] ?? 0) : 0;
    const b2 = i + 2 < len ? (bytes[i + 2] ?? 0) : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += BASE64URL_ALPHABET[(triplet >> 18) & 0x3f] ?? '';
    output += BASE64URL_ALPHABET[(triplet >> 12) & 0x3f] ?? '';
    if (i + 1 < len) {
      output += BASE64URL_ALPHABET[(triplet >> 6) & 0x3f] ?? '';
    }
    if (i + 2 < len) {
      output += BASE64URL_ALPHABET[triplet & 0x3f] ?? '';
    }
  }

  return output;
}

/**
 * Decodifica una cadena Base64URL (también tolera Base64 estándar con `+`/`/`/`=`)
 * validando estrictamente todos los caracteres para evitar corrupción silenciosa.
 */
export function decodeBase64Url(input: string): Uint8Array {
  const normalized = input.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (normalized.length === 0) {
    return new Uint8Array(0);
  }

  const remainder = normalized.length % 4;
  if (remainder === 1) {
    throw new CryptoError('CRYPTO_ERROR', 'Cadena Base64URL malformada (longitud inválida).');
  }

  const outputLength = Math.floor((normalized.length * 3) / 4);
  const output = new Uint8Array(outputLength);

  let outIdx = 0;
  for (let i = 0; i < normalized.length; i += 4) {
    const c0 = lookupBase64Char(normalized, i);
    const c1 = lookupBase64Char(normalized, i + 1);
    const hasC2 = i + 2 < normalized.length;
    const hasC3 = i + 3 < normalized.length;
    const c2 = hasC2 ? lookupBase64Char(normalized, i + 2) : 0;
    const c3 = hasC3 ? lookupBase64Char(normalized, i + 3) : 0;

    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    output[outIdx] = (triplet >> 16) & 0xff;
    outIdx += 1;
    if (hasC2 && outIdx < outputLength) {
      output[outIdx] = (triplet >> 8) & 0xff;
      outIdx += 1;
    }
    if (hasC3 && outIdx < outputLength) {
      output[outIdx] = triplet & 0xff;
      outIdx += 1;
    }
  }

  return output;
}

function lookupBase64Char(text: string, index: number): number {
  const code = text.charCodeAt(index);
  const val = code < 128 ? (BASE64URL_LOOKUP[code] ?? -1) : -1;
  if (val < 0) {
    throw new CryptoError('CRYPTO_ERROR', 'Carácter inválido en cadena Base64URL.');
  }
  return val;
}

/**
 * Comparación en tiempo constante para mitigar ataques por canal lateral de tiempo
 * al verificar etiquetas HMAC y compromisos SHA-256 de claves post-cuánticas.
 */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) {
    return false;
  }

  let diff = 0;
  for (let i = 0; i < a.byteLength; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Sobreescribe en sitio un buffer sensible con ceros para reducir la ventana
 * de exposición de claves o secretos descifrados en memoria RAM.
 */
export function zeroize(...buffers: (Uint8Array | null | undefined)[]): void {
  for (const buf of buffers) {
    if (buf) {
      buf.fill(0);
    }
  }
}

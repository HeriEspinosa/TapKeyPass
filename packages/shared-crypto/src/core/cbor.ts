/**
 * Codificador CBOR mínimo (RFC 8949) para las estructuras de WebAuthn (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Solo cubre lo que necesita un autenticador: enteros (positivos y negativos), cadenas de bytes,
 * cadenas de texto UTF-8 y mapas. No decodifica: el teléfono solo PRODUCE CBOR (objeto de
 * atestación y clave pública COSE), así que un decodificador sería superficie sin uso.
 *
 * Los mapas se reciben como lista de pares para que el llamador fije el orden canónico de CTAP2
 * (claves ordenadas por longitud de su codificación y luego byte a byte).
 */

import { concatBytes, utf8ToBytes } from './bytes.js';

export type CborValue = number | string | Uint8Array | CborMap;

/** Mapa CBOR con orden explícito de sus entradas. */
export interface CborMap {
  readonly entries: readonly (readonly [number | string, CborValue])[];
}

/** Crea un mapa CBOR conservando el orden dado. */
export function cborMap(entries: readonly (readonly [number | string, CborValue])[]): CborMap {
  return { entries };
}

const MAJOR_UNSIGNED = 0;
const MAJOR_NEGATIVE = 1;
const MAJOR_BYTES = 2;
const MAJOR_TEXT = 3;
const MAJOR_MAP = 5;

/** Cabecera: tipo mayor (3 bits) + longitud o valor en la forma más corta posible. */
function header(major: number, length: number): Uint8Array {
  if (!Number.isSafeInteger(length) || length < 0 || length > 0xffffffff) {
    throw new RangeError('Longitud CBOR fuera de rango.');
  }
  const prefix = major << 5;
  if (length < 24) {
    return Uint8Array.of(prefix | length);
  }
  if (length <= 0xff) {
    return Uint8Array.of(prefix | 24, length);
  }
  if (length <= 0xffff) {
    return Uint8Array.of(prefix | 25, length >> 8, length & 0xff);
  }
  return Uint8Array.of(prefix | 26, (length >>> 24) & 0xff, (length >> 16) & 0xff, (length >> 8) & 0xff, length & 0xff);
}

function encodeInteger(value: number): Uint8Array {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError('Solo se codifican enteros seguros.');
  }
  return value >= 0 ? header(MAJOR_UNSIGNED, value) : header(MAJOR_NEGATIVE, -1 - value);
}

/** Codifica un valor CBOR. */
export function encodeCbor(value: CborValue): Uint8Array {
  if (typeof value === 'number') {
    return encodeInteger(value);
  }
  if (typeof value === 'string') {
    const bytes = utf8ToBytes(value);
    return concatBytes(header(MAJOR_TEXT, bytes.length), bytes);
  }
  if (value instanceof Uint8Array) {
    return concatBytes(header(MAJOR_BYTES, value.length), value);
  }
  const parts: Uint8Array[] = [header(MAJOR_MAP, value.entries.length)];
  for (const [key, entry] of value.entries) {
    parts.push(encodeCbor(key), encodeCbor(entry));
  }
  return concatBytes(...parts);
}

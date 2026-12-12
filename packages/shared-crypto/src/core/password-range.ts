/**
 * Consulta de filtraciones por rango con anonimato k (k-anonymity) estilo "Pwned Passwords".
 * Autor: Ing. Heri Espinosa
 *
 * El servicio público de contraseñas filtradas indexa sus datos por SHA-1. Aquí SHA-1 NO se usa
 * como protección criptográfica: es solo el identificador que exige ese protocolo.
 * La privacidad la aporta el diseño por rango:
 * 1. Se calcula el SHA-1 de la contraseña en el teléfono.
 * 2. Solo salen del dispositivo los 5 primeros caracteres hexadecimales (el prefijo).
 * 3. El servicio devuelve cientos de sufijos con ese prefijo, más relleno aleatorio
 *    (cabecera `Add-Padding: true`), y la comparación del sufijo se hace en local.
 * Así el servicio no puede saber qué contraseña se consultó, ni siquiera por el tamaño de la respuesta.
 */

import { sha1 } from '@noble/hashes/legacy.js';
import { utf8ToBytes, zeroize } from './bytes.js';

export const PASSWORD_RANGE_PREFIX_LENGTH = 5;

export interface PasswordRangeQuery {
  /** Lo único que viaja por la red: 5 caracteres hexadecimales en mayúsculas. */
  readonly prefix: string;
  /** Resto del hash (35 caracteres); nunca sale del dispositivo. */
  readonly suffix: string;
}

function toUpperHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex.toUpperCase();
}

/**
 * Divide el SHA-1 de la contraseña en prefijo (público) y sufijo (privado).
 */
export function buildPasswordRangeQuery(password: string): PasswordRangeQuery {
  const passwordBytes = utf8ToBytes(password);
  const digest = sha1(passwordBytes);
  try {
    const hex = toUpperHex(digest);
    return {
      prefix: hex.slice(0, PASSWORD_RANGE_PREFIX_LENGTH),
      suffix: hex.slice(PASSWORD_RANGE_PREFIX_LENGTH),
    };
  } finally {
    zeroize(passwordBytes, digest);
  }
}

const RANGE_LINE_REGEX = /^([0-9A-F]{35}):(\d+)$/;

/**
 * Busca el sufijo en la respuesta de rango (`SUFIJO:CONTEO` por línea) y devuelve cuántas
 * veces apareció en filtraciones. Las líneas de relleno llegan con conteo 0 y se ignoran
 * de forma natural. Las líneas mal formadas se descartan.
 */
export function countBreachesInRange(responseBody: string, suffix: string): number {
  const wanted = suffix.toUpperCase();
  for (const rawLine of responseBody.split('\n')) {
    const match = RANGE_LINE_REGEX.exec(rawLine.trim().toUpperCase());
    if (match && match[1] === wanted) {
      return Number.parseInt(match[2] ?? '0', 10);
    }
  }
  return 0;
}

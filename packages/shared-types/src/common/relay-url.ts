/**
 * Conversión de la URL WebSocket del relay a su origen HTTP (para la API del buzón).
 * Autor: Ing. Heri Espinosa
 *
 * `wss://relay.ejemplo.com/ws` → `https://relay.ejemplo.com`
 * `ws://192.168.1.25:8787/ws`  → `http://192.168.1.25:8787`
 * Solo acepta `ws:` y `wss:`; cualquier otro esquema se rechaza (evita SSRF hacia destinos
 * arbitrarios a partir de datos de un QR o de la lista de confianza).
 *
 * `releaseRelayUrlProblem` valida el relay que se fija al compilar una versión de tienda.
 */

import { ValidationError } from './errors.js';

export function relayHttpOrigin(relayWsUrl: string): string {
  let url: URL;
  try {
    url = new URL(relayWsUrl);
  } catch {
    throw new ValidationError('La URL del relay no es válida.');
  }
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
    throw new ValidationError('La URL del relay debe usar ws:// o wss://.');
  }
  const protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
  return `${protocol}//${url.host}`;
}

/** Motivo por el que una URL no sirve como relay de una versión publicada en tiendas. */
export type ReleaseRelayUrlProblem = 'invalid' | 'insecure' | 'credentials' | 'local';

const PRIVATE_IPV4 = [/^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./];

/**
 * Comprueba la URL del relay que se fija al compilar una versión para tiendas (extensión y app).
 * Debe ser `wss://` (TLS), sin usuario ni contraseña, sin consulta ni fragmento, y apuntar a un
 * dominio público: nunca `localhost`, `*.local`, `*.localhost`, loopback ni redes privadas.
 * Devuelve `null` si la URL es válida.
 */
export function releaseRelayUrlProblem(raw: string): ReleaseRelayUrlProblem | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'invalid';
  }
  if (url.search || url.hash) {
    return 'invalid';
  }
  if (url.protocol !== 'wss:') {
    return 'insecure';
  }
  if (url.username || url.password) {
    return 'credentials';
  }
  const host = url.hostname.toLowerCase();
  const isLocalName = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local');
  const isLocalIpv6 = host.startsWith('[') && (host === '[::1]' || /^\[f[cd]/.test(host) || host.startsWith('[fe80'));
  if (isLocalName || isLocalIpv6 || PRIVATE_IPV4.some((pattern) => pattern.test(host))) {
    return 'local';
  }
  return null;
}

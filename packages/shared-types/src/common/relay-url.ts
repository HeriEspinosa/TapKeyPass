/**
 * Conversión de la URL WebSocket del relay a su origen HTTP (para la API del buzón).
 * Autor: Ing. Heri Espinosa
 *
 * `wss://relay.ejemplo.com/ws` → `https://relay.ejemplo.com`
 * `ws://192.168.1.25:8787/ws`  → `http://192.168.1.25:8787`
 * Solo acepta `ws:` y `wss:`; cualquier otro esquema se rechaza (evita SSRF hacia destinos
 * arbitrarios a partir de datos de un QR o de la lista de confianza).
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

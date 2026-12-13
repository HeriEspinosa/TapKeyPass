/**
 * URL del relay por defecto del teléfono (para el respaldo de recuperación y para restaurar
 * en un teléfono nuevo, cuando todavía no hay navegadores de confianza).
 * Autor: Ing. Heri Espinosa
 *
 * Sale de `EXPO_PUBLIC_RELAY_URL` (ver `.env.example`) y solo admite `ws://` o `wss://`.
 */

import { relayHttpOrigin } from '@tapkeypass/shared-types';

const FALLBACK_RELAY_URL = 'ws://127.0.0.1:8787/ws';

export function defaultRelayWsUrl(): string {
  const configured = process.env['EXPO_PUBLIC_RELAY_URL'];
  return configured && /^wss?:\/\//.test(configured) ? configured : FALLBACK_RELAY_URL;
}

export function defaultRelayOrigin(): string {
  return relayHttpOrigin(defaultRelayWsUrl());
}

/**
 * Pruebas de la configuración de Expo para la versión de tienda.
 * Autor: Ing. Heri Espinosa
 *
 * Verifica que:
 * - La copia de la regla del relay en `app.config.ts` responde igual que la de
 *   `@tapkeypass/shared-types` para cada URL (el cargador de Expo no puede importar el paquete).
 * - En producción, sin relay o con uno local o inseguro, la compilación se detiene.
 * - En desarrollo se conserva el relay local por defecto.
 */

import { releaseRelayUrlProblem as sharedRule } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { releaseRelayUrlProblem as appConfigRule, resolveAppRelayUrl } from '../../app.config.js';

const SAMPLES = [
  'wss://relay.tapkeypass.dev/ws',
  'wss://relay.ejemplo.com:8443/ws',
  'wss://203.0.113.10/ws',
  'ws://relay.ejemplo.com/ws',
  'https://relay.ejemplo.com/ws',
  'wss://localhost:8787/ws',
  'wss://relay.localhost/ws',
  'wss://tapkeypass.local/ws',
  'wss://127.0.0.1:8787/ws',
  'wss://10.0.0.5/ws',
  'wss://172.20.1.1/ws',
  'wss://172.32.0.1/ws',
  'wss://192.168.1.25:8787/ws',
  'wss://169.254.10.1/ws',
  'wss://[::1]:8787/ws',
  'wss://[fd00::1]/ws',
  'wss://[fe80::1]/ws',
  'wss://usuario:clave@relay.ejemplo.com/ws',
  'wss://relay.ejemplo.com/ws?token=1',
  'no es una url',
];

describe('app.config.ts', () => {
  it.each(SAMPLES)('la regla del relay coincide con la de shared-types para %s', (url) => {
    expect(appConfigRule(url)).toBe(sharedRule(url));
  });

  it('en producción exige un relay público con TLS', () => {
    expect(resolveAppRelayUrl('production', 'wss://relay.tapkeypass.dev/ws')).toBe('wss://relay.tapkeypass.dev/ws');
    expect(() => resolveAppRelayUrl('production', undefined)).toThrow('EXPO_PUBLIC_RELAY_URL');
    expect(() => resolveAppRelayUrl('production', 'ws://127.0.0.1:8787/ws')).toThrow('EXPO_PUBLIC_RELAY_URL');
  });

  it('en desarrollo usa el relay local si no hay otro', () => {
    expect(resolveAppRelayUrl('development', undefined)).toBe('ws://127.0.0.1:8787/ws');
    expect(resolveAppRelayUrl('staging', 'wss://relay-staging.ejemplo.com/ws')).toBe('wss://relay-staging.ejemplo.com/ws');
  });
});

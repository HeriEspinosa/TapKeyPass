/**
 * Pruebas de la URL del relay para versiones publicadas en tiendas.
 * Autor: Ing. Heri Espinosa
 *
 * Una versión de tienda debe hablar con un relay público por TLS. Se rechazan las URL locales
 * (localhost, *.local, loopback, redes privadas), las que no usan `wss://`, las que llevan
 * credenciales y las que no son URL.
 */

import { describe, expect, it } from 'vitest';
import { releaseRelayUrlProblem } from '../index.js';

describe('releaseRelayUrlProblem', () => {
  it.each(['wss://relay.tapkeypass.dev/ws', 'wss://relay.ejemplo.com:8443/ws', 'wss://203.0.113.10/ws'])('acepta %s', (url) => {
    expect(releaseRelayUrlProblem(url)).toBeNull();
  });

  it.each([
    ['ws://relay.ejemplo.com/ws', 'insecure'],
    ['https://relay.ejemplo.com/ws', 'insecure'],
    ['wss://localhost:8787/ws', 'local'],
    ['wss://relay.localhost/ws', 'local'],
    ['wss://tapkeypass.local/ws', 'local'],
    ['wss://127.0.0.1:8787/ws', 'local'],
    ['wss://10.0.0.5/ws', 'local'],
    ['wss://172.20.1.1/ws', 'local'],
    ['wss://192.168.1.25:8787/ws', 'local'],
    ['wss://[::1]:8787/ws', 'local'],
    ['wss://[fd00::1]/ws', 'local'],
    ['wss://usuario:clave@relay.ejemplo.com/ws', 'credentials'],
    ['wss://relay.ejemplo.com/ws?token=1', 'invalid'],
    ['no es una url', 'invalid'],
  ] as const)('rechaza %s (%s)', (url, problem) => {
    expect(releaseRelayUrlProblem(url)).toBe(problem);
  });
});

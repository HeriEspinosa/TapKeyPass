/**
 * Configuración de la consola validada con Zod.
 * Autor: Ing. Heri Espinosa
 *
 * - Construye la URL de retorno OIDC a partir de la dirección pública.
 * - El relay en http solo hacia esta máquina, salvo que se declare explícitamente.
 * - El emisor OIDC sigue la misma regla que el relay (https o esta máquina).
 * - Los alcances deben incluir `openid`.
 */
import { PROJECT } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { parseConsoleConfig } from '../common/config/console-config';

const BASE = {
  CONSOLE_PUBLIC_URL: 'https://consola.example.com/cualquier/ruta',
  CONSOLE_RELAY_URL: 'https://relay.example.com',
  CONSOLE_OIDC_ISSUER: 'https://login.example.com/realms/acme',
  CONSOLE_OIDC_CLIENT_ID: 'tapkeypass-console',
};

describe('configuración de la consola', () => {
  it('deriva la URL de retorno y deja el secreto opcional', () => {
    const config = parseConsoleConfig(BASE);
    expect(config.redirectUri).toBe('https://consola.example.com/api/auth/callback');
    expect(config.relayUrl).toBe('https://relay.example.com');
    expect(config.oidc).toEqual({
      issuer: BASE.CONSOLE_OIDC_ISSUER,
      clientId: 'tapkeypass-console',
      clientSecret: null,
      scopes: 'openid email profile',
    });
  });

  it('solo admite relay en http hacia esta máquina o si se declara a propósito', () => {
    expect(() => parseConsoleConfig({ ...BASE, CONSOLE_RELAY_URL: 'http://relay.interno:8787' })).toThrow();
    expect(parseConsoleConfig({ ...BASE, CONSOLE_RELAY_URL: 'http://127.0.0.1:8787' }).relayUrl).toBe('http://127.0.0.1:8787');
    expect(
      parseConsoleConfig({ ...BASE, CONSOLE_RELAY_URL: 'http://relay.interno:8787', CONSOLE_RELAY_ALLOW_HTTP: 'true' }).relayUrl,
    ).toBe('http://relay.interno:8787');
  });

  it('rechaza emisores en http remoto, alcances sin openid y variables que faltan', () => {
    expect(() => parseConsoleConfig({ ...BASE, CONSOLE_OIDC_ISSUER: 'http://login.example.com' })).toThrow();
    expect(() => parseConsoleConfig({ ...BASE, CONSOLE_OIDC_SCOPES: 'email profile' })).toThrow();
    expect(() => parseConsoleConfig({ ...BASE, CONSOLE_OIDC_CLIENT_ID: undefined })).toThrow();
    expect(parseConsoleConfig({ ...BASE, CONSOLE_OIDC_SCOPES: 'openid email groups' }).oidc.scopes).toBe('openid email groups');
  });

  it('enlaza al código fuente oficial salvo que la instalación indique el suyo (AGPL)', () => {
    expect(parseConsoleConfig(BASE).sourceUrl).toBe(PROJECT.SOURCE_URL);
    expect(parseConsoleConfig({ ...BASE, CONSOLE_SOURCE_URL: '' }).sourceUrl).toBe(PROJECT.SOURCE_URL);
    expect(parseConsoleConfig({ ...BASE, CONSOLE_SOURCE_URL: 'https://git.example.com/fork' }).sourceUrl).toBe('https://git.example.com/fork');
    expect(() => parseConsoleConfig({ ...BASE, CONSOLE_SOURCE_URL: 'http://git.example.com/fork' })).toThrow();
  });
});

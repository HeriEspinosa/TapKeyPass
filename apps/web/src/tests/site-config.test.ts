/**
 * Configuración pública del sitio validada con Zod.
 * Autor: Ing. Heri Espinosa
 *
 * Fase 8 (licencia AGPL): el enlace al código fuente ya no es opcional. Sin variable apunta al
 * repositorio oficial; con `NEXT_PUBLIC_SOURCE_URL`, al código de quien publica el sitio.
 */
import { PROJECT } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SITE_URL, parseSiteConfig } from '../common/config/site';

describe('parseSiteConfig', () => {
  it('usa localhost, oculta el contacto y enlaza al código fuente oficial si no hay variables', () => {
    expect(parseSiteConfig({})).toEqual({ url: DEFAULT_SITE_URL, contactEmail: undefined, sourceUrl: PROJECT.SOURCE_URL });
  });

  it('enlaza al código fuente de quien publica una versión modificada', () => {
    expect(parseSiteConfig({ NEXT_PUBLIC_SOURCE_URL: 'https://git.example.com/fork' }).sourceUrl).toBe('https://git.example.com/fork');
  });

  it('trata las cadenas vacías como ausentes', () => {
    const config = parseSiteConfig({
      NEXT_PUBLIC_SITE_URL: '  ',
      NEXT_PUBLIC_CONTACT_EMAIL: '',
      NEXT_PUBLIC_SOURCE_URL: '',
    });
    expect(config.contactEmail).toBeUndefined();
    expect(config.sourceUrl).toBe(PROJECT.SOURCE_URL);
    expect(config.url).toBe(DEFAULT_SITE_URL);
  });

  it('normaliza la URL pública a su origen, sin ruta ni barra final', () => {
    expect(parseSiteConfig({ NEXT_PUBLIC_SITE_URL: 'https://tapkeypass.example/es/' }).url).toBe(
      'https://tapkeypass.example',
    );
  });

  it('rechaza protocolos peligrosos o no seguros', () => {
    expect(() => parseSiteConfig({ NEXT_PUBLIC_SITE_URL: 'javascript:alert(1)' })).toThrow();
    expect(() => parseSiteConfig({ NEXT_PUBLIC_SOURCE_URL: 'http://example.com/repo' })).toThrow();
  });

  it('rechaza un correo de contacto mal formado', () => {
    expect(() => parseSiteConfig({ NEXT_PUBLIC_CONTACT_EMAIL: 'no-es-un-correo' })).toThrow();
    expect(parseSiteConfig({ NEXT_PUBLIC_CONTACT_EMAIL: 'hola@example.com' }).contactEmail).toBe('hola@example.com');
  });
});

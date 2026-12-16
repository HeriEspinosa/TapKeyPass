/**
 * Utilidades de SEO: rutas por idioma, hreflang, sitemap y escape de JSON-LD.
 * Autor: Ing. Heri Espinosa
 */
import { describe, expect, it } from 'vitest';
import { routing } from '../common/i18n/routing';
import { faqPageJsonLd, serializeJsonLd } from '../common/seo/json-ld';
import { languageAlternates, localizedPath } from '../common/seo/paths';
import { buildSitemapEntries } from '../common/seo/sitemap';
import { SITE_PAGES } from '../core/site-pages';

describe('rutas por idioma', () => {
  it('antepone el idioma y deja la portada sin barra final', () => {
    expect(localizedPath('es', '/')).toBe('/es');
    expect(localizedPath('en', '/faq')).toBe('/en/faq');
  });

  it('declara cada idioma más x-default en español', () => {
    expect(languageAlternates('/pricing', 'https://tkp.example')).toEqual({
      es: 'https://tkp.example/es/pricing',
      en: 'https://tkp.example/en/pricing',
      'x-default': 'https://tkp.example/es/pricing',
    });
  });
});

describe('sitemap', () => {
  it('incluye cada página en cada idioma con URL absoluta y alternativas', () => {
    const entries = buildSitemapEntries('https://tkp.example', new Date('2026-12-16T00:00:00Z'));
    expect(entries).toHaveLength(SITE_PAGES.length * routing.locales.length);
    expect(new Set(entries.map((entry) => entry.url)).size).toBe(entries.length);
    for (const entry of entries) {
      expect(entry.url.startsWith('https://tkp.example/')).toBe(true);
      expect(Object.keys(entry.alternates?.languages ?? {})).toEqual(['es', 'en', 'x-default']);
    }
  });
});

describe('JSON-LD', () => {
  it('no permite cerrar la etiqueta <script> ni romper el JavaScript', () => {
    const serialized = serializeJsonLd({ text: '</script><script>alert(1)</script> & \u2028\u2029' });
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');
    expect(serialized).not.toContain('\u2028');
    expect(serialized).not.toContain('\u2029');
    expect(JSON.parse(serialized)).toEqual({ text: '</script><script>alert(1)</script> & \u2028\u2029' });
  });

  it('genera FAQPage con una pregunta por entrada', () => {
    const data = faqPageJsonLd([{ question: '¿Qué?', answer: 'Esto.' }], 'es');
    expect(JSON.parse(serializeJsonLd(data))).toMatchObject({
      '@type': 'FAQPage',
      inLanguage: 'es',
      mainEntity: [{ '@type': 'Question', name: '¿Qué?', acceptedAnswer: { text: 'Esto.' } }],
    });
  });
});

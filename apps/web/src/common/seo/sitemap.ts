/**
 * Entradas del sitemap: cada página en cada idioma, con sus alternativas hreflang.
 * Autor: Ing. Heri Espinosa
 */
import type { MetadataRoute } from 'next';
import { SITE_PAGES } from '../../core/site-pages';
import { routing } from '../i18n/routing';
import { languageAlternates, localizedPath } from './paths';

export function buildSitemapEntries(baseUrl: string, lastModified: Date): MetadataRoute.Sitemap {
  return SITE_PAGES.flatMap((page) =>
    routing.locales.map((locale) => ({
      url: `${baseUrl}${localizedPath(locale, page.path)}`,
      lastModified,
      changeFrequency: page.changeFrequency,
      priority: page.priority,
      alternates: { languages: languageAlternates(page.path, baseUrl) },
    })),
  );
}

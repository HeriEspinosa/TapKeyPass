/**
 * Metadatos SEO de cada página: título, descripción, canonical, hreflang, Open Graph y Twitter.
 * Autor: Ing. Heri Espinosa
 *
 * Todas las páginas llaman a `buildPageMetadata` con su id del mapa de páginas
 * (`src/core/site-pages.ts`), así ninguna olvida el canonical ni las alternativas de idioma.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getSitePage, type SitePageId } from '../../core/site-pages';
import { type AppLocale, OPEN_GRAPH_LOCALE, routing } from '../i18n/routing';
import { languageAlternates, localizedPath, openGraphImagePath } from './paths';

export async function buildPageMetadata(locale: AppLocale, pageId: SitePageId): Promise<Metadata> {
  const page = getSitePage(pageId);
  const tPages = await getTranslations({ locale, namespace: 'Pages' });
  const tMeta = await getTranslations({ locale, namespace: 'Meta' });

  const title = tPages(`${pageId}.title`);
  const description = tPages(`${pageId}.description`);
  const siteName = tMeta('siteName');
  const url = localizedPath(locale, page.path);
  const image = { url: openGraphImagePath(locale), width: 1200, height: 630, alt: tMeta('ogAlt') };

  return {
    // La portada lleva el nombre delante; el resto usa la plantilla «Página · TapKeyPass».
    title: pageId === 'home' ? { absolute: `${siteName} · ${title}` } : title,
    description,
    alternates: {
      canonical: url,
      languages: languageAlternates(page.path),
    },
    openGraph: {
      type: 'website',
      siteName,
      title,
      description,
      url,
      locale: OPEN_GRAPH_LOCALE[locale],
      alternateLocale: routing.locales.filter((other) => other !== locale).map((other) => OPEN_GRAPH_LOCALE[other]),
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image.url],
    },
  };
}

/**
 * `/sitemap.xml`: todas las páginas en los dos idiomas con sus alternativas hreflang.
 * Autor: Ing. Heri Espinosa
 */
import type { MetadataRoute } from 'next';
import { siteConfig } from '../common/config/site';
import { buildSitemapEntries } from '../common/seo/sitemap';

export default function sitemap(): MetadataRoute.Sitemap {
  return buildSitemapEntries(siteConfig.url, new Date());
}

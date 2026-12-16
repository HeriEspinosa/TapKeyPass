/**
 * `/robots.txt`: todo el sitio es indexable salvo las páginas sin conexión y la ruta interna
 * del service worker.
 * Autor: Ing. Heri Espinosa
 */
import type { MetadataRoute } from 'next';
import { siteConfig } from '../common/config/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/serwist/', '/es/offline', '/en/offline'] }],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}

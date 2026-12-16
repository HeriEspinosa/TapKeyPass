/**
 * Rutas por idioma y alternativas hreflang (funciones puras, sin dependencias de Next).
 * Autor: Ing. Heri Espinosa
 */
import { type AppLocale, routing } from '../i18n/routing';

/** `/` + idioma + ruta: `localizedPath('en', '/faq')` → `/en/faq`; la portada → `/en`. */
export function localizedPath(locale: AppLocale, path: string): string {
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

/** Alternativas por idioma más `x-default` (español) para una misma página. */
export function languageAlternates(path: string, baseUrl = ''): Record<string, string> {
  const alternates: Record<string, string> = {};
  for (const locale of routing.locales) {
    alternates[locale] = `${baseUrl}${localizedPath(locale, path)}`;
  }
  alternates['x-default'] = `${baseUrl}${localizedPath(routing.defaultLocale, path)}`;
  return alternates;
}

/** Ruta de la imagen Open Graph de cada idioma (generada en el build). */
export function openGraphImagePath(locale: AppLocale): string {
  return `/${locale}/og-image.png`;
}

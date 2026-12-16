/**
 * Resolución del idioma en layouts y páginas (solo servidor).
 * Autor: Ing. Heri Espinosa
 *
 * Cada página recibe `params.locale` como texto libre. Esta función:
 * 1. Comprueba que sea un idioma soportado; si no, responde 404.
 * 2. Registra el idioma para el render estático (`setRequestLocale`).
 * 3. Devuelve el idioma ya tipado.
 */
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { type AppLocale, routing } from './routing';

export async function resolveLocale(params: Promise<{ locale: string }>): Promise<AppLocale> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  return locale;
}

/** Parámetros estáticos de idioma, compartidos por todas las rutas bajo `[locale]`. */
export function localeStaticParams(): { locale: AppLocale }[] {
  return routing.locales.map((locale) => ({ locale }));
}

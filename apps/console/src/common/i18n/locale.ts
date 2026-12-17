/**
 * Resolución del idioma en layouts y páginas (solo servidor).
 * Autor: Ing. Heri Espinosa
 *
 * Comprueba que el idioma de la URL sea uno soportado (si no, 404), lo registra para el render
 * y lo devuelve ya tipado.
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

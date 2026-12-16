/**
 * Enrutado por idioma del sitio público (next-intl).
 * Autor: Ing. Heri Espinosa
 *
 * - Toda URL lleva el idioma delante: `/es/...` o `/en/...`.
 * - La raíz `/` elige idioma con la cabecera `Accept-Language` del navegador.
 * - `localeCookie: false`: el sitio NO guarda cookies, ni siquiera la del idioma. Quien cambia
 *   de idioma lo hace con un enlace a la otra versión de la misma página.
 */
import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['es', 'en'],
  defaultLocale: 'es',
  localePrefix: 'always',
  localeCookie: false,
});

export type AppLocale = (typeof routing.locales)[number];

/** Etiquetas Open Graph de cada idioma. */
export const OPEN_GRAPH_LOCALE: Record<AppLocale, string> = {
  es: 'es_ES',
  en: 'en_US',
};

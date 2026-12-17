/**
 * Enrutado por idioma de la consola (next-intl).
 * Autor: Ing. Heri Espinosa
 *
 * - Toda página lleva el idioma delante: `/es/...` o `/en/...`.
 * - La raíz `/` elige idioma con la cabecera `Accept-Language` del navegador.
 * - `localeCookie: false`: el idioma vive en la URL; la única cookie de la consola es la de sesión.
 */
import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['es', 'en'],
  defaultLocale: 'es',
  localePrefix: 'always',
  localeCookie: false,
});

export type AppLocale = (typeof routing.locales)[number];

/** ¿Es un idioma de la consola? (para valores que llegan de fuera, como la cookie OIDC). */
export function isAppLocale(value: unknown): value is AppLocale {
  return routing.locales.some((locale) => locale === value);
}

/**
 * Tipado estricto de next-intl: los idiomas válidos y las claves de texto se comprueban en
 * compilación. El español es la fuente de las claves; el inglés debe tener las mismas.
 * Autor: Ing. Heri Espinosa
 */
import type messages from './messages/es.json';
import type { routing } from './routing';

declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}

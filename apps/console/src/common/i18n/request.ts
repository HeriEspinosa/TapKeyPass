/**
 * Carga de textos por petición para next-intl.
 * Autor: Ing. Heri Espinosa
 *
 * Cada idioma vive en un JSON (`messages/es.json`, `messages/en.json`). Si llega un idioma
 * desconocido se usa el predeterminado (español). La prueba `messages.test.ts` garantiza que
 * ambos archivos tienen exactamente las mismas claves.
 *
 * Las fechas se muestran en UTC (con la zona indicada): el servidor no conoce la zona de cada
 * persona y en una auditoría importa que todos vean la misma hora.
 */
import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

const MESSAGE_LOADERS = {
  es: () => import('./messages/es.json'),
  en: () => import('./messages/en.json'),
} as const;

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messages = (await MESSAGE_LOADERS[locale]()).default;
  return { locale, messages, timeZone: 'UTC' };
});

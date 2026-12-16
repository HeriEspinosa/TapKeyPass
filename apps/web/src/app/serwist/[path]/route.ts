/**
 * Ruta que compila y sirve el service worker (`/serwist/sw.js`) en el build, con la cabecera
 * `Service-Worker-Allowed: /` para que controle todo el sitio.
 * Autor: Ing. Heri Espinosa
 *
 * `useNativeEsbuild: true`: usa el paquete `esbuild` (dependencia de desarrollo fijada) en lugar
 * de `esbuild-wasm`, en Windows y en Linux por igual.
 */
import { createSerwistRoute } from '@serwist/turbopack';
import { routing } from '../../../common/i18n/routing';

/** Cambia en cada build para que las páginas sin conexión se vuelvan a precargar. */
const revision = crypto.randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: 'src/app/sw.ts',
  useNativeEsbuild: true,
  additionalPrecacheEntries: routing.locales.map((locale) => ({ url: `/${locale}/offline`, revision })),
});

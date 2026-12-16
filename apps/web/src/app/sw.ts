/// <reference lib="webworker" />
/**
 * Service worker de la PWA (Serwist). Lo compila `app/serwist/[path]/route.ts` con esbuild.
 * Autor: Ing. Heri Espinosa
 *
 * Qué hace:
 * 1. Precarga los archivos del build (`__SW_MANIFEST`) y las páginas «sin conexión» de cada idioma.
 * 2. Usa las estrategias de caché recomendadas para Next.js (`defaultCache`): red primero para
 *    las páginas y caché para los recursos estáticos con huella.
 * 3. Si una página no está disponible sin conexión, muestra `/es/offline` o `/en/offline`
 *    según el idioma de la dirección pedida.
 * No guarda datos personales: el sitio no tiene formularios ni sesiones.
 */
import { defaultCache } from '@serwist/turbopack/worker';
import { type PrecacheEntry, Serwist, type SerwistGlobalConfig } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

function isEnglishDocument(request: Request): boolean {
  return request.destination === 'document' && new URL(request.url).pathname.startsWith('/en');
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: {
    entries: [
      { url: '/en/offline', matcher: ({ request }) => isEnglishDocument(request) },
      { url: '/es/offline', matcher: ({ request }) => request.destination === 'document' },
    ],
  },
});

serwist.addEventListeners();

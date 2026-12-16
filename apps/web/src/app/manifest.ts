/**
 * Manifiesto de la aplicación web instalable (PWA).
 * Autor: Ing. Heri Espinosa
 *
 * Colores tomados de los tokens (fondo Pino, la marca es nocturna por diseño). Los iconos PNG se
 * generan desde `design-app/logo/` con `pnpm brand:assets`.
 */
import { THEME } from '@tapkeypass/design-tokens';
import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TapKeyPass',
    short_name: 'TapKeyPass',
    description: 'Tu teléfono es la llave. Your phone is the key.',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    lang: 'es',
    background_color: THEME.color.dark.surface,
    theme_color: THEME.color.dark.surface,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

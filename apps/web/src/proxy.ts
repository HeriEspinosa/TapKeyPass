/**
 * Proxy de Next.js 16 (antes «middleware»): añade el idioma a las URL que no lo tienen.
 * Autor: Ing. Heri Espinosa
 *
 * Excluye las rutas internas (`/_next`), el service worker (`/serwist`) y cualquier archivo
 * con extensión (`/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`, iconos…).
 */
import createMiddleware from 'next-intl/middleware';
import { routing } from './common/i18n/routing';

export default createMiddleware(routing);

export const config = {
  matcher: ['/((?!api|serwist|_next|_vercel|.*\\..*).*)'],
};

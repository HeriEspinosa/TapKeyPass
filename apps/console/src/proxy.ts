/**
 * Proxy de Next.js 16 (antes «middleware») de la consola.
 * Autor: Ing. Heri Espinosa
 *
 * En cada petición de página:
 * 1. Genera un `nonce` nuevo y la CSP estricta que lo usa (`common/security/csp.ts`).
 * 2. Entrega ambos al render como cabeceras de la PETICIÓN (Next.js aplica el nonce a sus scripts
 *    y el layout se lo pasa a Emotion/MUI).
 * 3. Deja que next-intl añada el idioma a la URL si falta.
 * 4. Devuelve la CSP en la RESPUESTA, que es la que aplica el navegador.
 *
 * Excluye `/api` (rutas de inicio de sesión y descargas, sin HTML), `/_next` y archivos con extensión.
 */
import createMiddleware from 'next-intl/middleware';
import { NextRequest } from 'next/server';
import { routing } from './common/i18n/routing';
import { NONCE_HEADER, contentSecurityPolicy, createNonce } from './common/security/csp';

const handleLocale = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const nonce = createNonce();
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === 'development');
  const headers = new Headers(request.headers);
  headers.set(NONCE_HEADER, nonce);
  headers.set('Content-Security-Policy', policy);
  const response = handleLocale(new NextRequest(request, { headers }));
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};

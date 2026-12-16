/**
 * Configuración de Next.js del sitio público TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Qué hace este archivo, en orden:
 * 1. Define las cabeceras de seguridad que acompañan a cada respuesta (CSP, anti-clickjacking,
 *    HSTS, política de permisos y aislamiento de ventana).
 * 2. Conecta next-intl, que carga los textos en español e inglés desde `src/common/i18n`.
 * 3. Conecta Serwist (modo Turbopack), que compila el service worker de la PWA.
 *
 * Sobre la CSP: el sitio se genera de forma estática, así que no puede usar un `nonce` por
 * petición (eso obligaría a renderizar cada página en el servidor). Next.js inserta pequeños
 * scripts en línea para hidratar la página, por eso `script-src` admite `'unsafe-inline'`.
 * El riesgo queda acotado: el sitio no tiene formularios, ni contenido de usuarios, ni scripts
 * de terceros, y cualquier recurso externo queda bloqueado por `default-src 'self'`.
 */
import { withSerwist } from '@serwist/turbopack';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const isDevelopment = process.env.NODE_ENV === 'development';

/** Política de seguridad de contenido: solo recursos del propio sitio. */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${isDevelopment ? ' ws:' : ''}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  },
  // Los navegadores ignoran HSTS en HTTP (desarrollo local); en producción fuerza HTTPS.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

const withNextIntl = createNextIntlPlugin('./src/common/i18n/request.ts');

export default withSerwist(withNextIntl(nextConfig));

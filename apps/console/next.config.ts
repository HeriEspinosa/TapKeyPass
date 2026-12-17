/**
 * Configuración de Next.js de la consola de administración TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * - Cabeceras de seguridad comunes a toda respuesta (la CSP con nonce la pone `src/proxy.ts`).
 * - `Cache-Control: no-store` en páginas y API: ninguna respuesta de administración debe quedar en
 *   cachés intermedias ni en el historial al cerrar sesión. Los recursos con hash de
 *   `/_next/static` conservan su caché inmutable (no contienen datos).
 * - Sin service worker: la consola NO es una PWA a propósito (datos de administración siempre
 *   frescos y nada guardado en el dispositivo). Es una excepción consciente a la regla PWA del
 *   proyecto, documentada en `docs/TECHNICAL.md` (ADR-025).
 */
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // `same-origin`: nada de la URL sale hacia otros sitios (ni al proveedor de identidad), pero los
  // formularios propios conservan su cabecera `Origin` (con `no-referrer` llegaría `null` y el
  // cierre de sesión, que exige el origen de la consola, se rechazaría).
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  // Los navegadores ignoran HSTS en HTTP (desarrollo local); en producción fuerza HTTPS.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/((?!_next/static).*)', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
    ];
  },
};

const withNextIntl = createNextIntlPlugin('./src/common/i18n/request.ts');

export default withNextIntl(nextConfig);

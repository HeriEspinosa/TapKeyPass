/**
 * `/.well-known/security.txt` (RFC 9116): dónde reportar una vulnerabilidad.
 * Autor: Ing. Heri Espinosa
 *
 * Se genera en el build (sitio estático). `Expires` es obligatorio y debe ser futuro: se fija a
 * 180 días desde el build, así que el sitio debe recompilarse al menos dos veces al año (cada
 * despliegue lo renueva). El contacto sale de `PROJECT` (fuente única, igual que `SECURITY.md`).
 */
import { PROJECT } from '@tapkeypass/shared-types';
import { siteConfig } from '../../../common/config/site';

export const dynamic = 'force-static';

const VALIDITY_DAYS = 180;

export function GET() {
  const expires = new Date(Date.now() + VALIDITY_DAYS * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const body = [
    `Contact: mailto:${PROJECT.SECURITY_CONTACT_EMAIL}`,
    `Expires: ${expires}`,
    `Policy: ${siteConfig.sourceUrl}/blob/main/SECURITY.md`,
    `Acknowledgments: ${siteConfig.sourceUrl}/blob/main/SECURITY.md#agradecimientos`,
    'Preferred-Languages: es, en',
    `Canonical: ${siteConfig.url}/.well-known/security.txt`,
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

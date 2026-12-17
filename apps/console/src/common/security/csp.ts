/**
 * Política de seguridad de contenido (CSP) de la consola, con un `nonce` distinto por petición.
 * Autor: Ing. Heri Espinosa
 *
 * A diferencia del sitio público (estático, con `'unsafe-inline'`), la consola se renderiza en el
 * servidor en cada petición, así que puede usar la política estricta:
 * - Scripts: solo los que llevan el `nonce` de esta respuesta (Next.js lo añade a los suyos) y lo
 *   que ellos carguen (`'strict-dynamic'`). Un script inyectado no tiene el nonce: no se ejecuta.
 * - Hojas de estilo: las del propio origen y las de Emotion/MUI con el mismo `nonce`.
 * - Atributos `style`: se permiten porque MUI posiciona menús y diálogos con ellos; un atributo
 *   de estilo no puede ejecutar código.
 * - Sin marcos (`frame-ancestors 'none'`), sin plugins y formularios solo hacia la propia consola.
 * En desarrollo se añade `'unsafe-eval'` y `ws:` para la recarga en caliente de Next.js.
 */

/** Cabecera interna con la que el proxy entrega el nonce al render. */
export const NONCE_HEADER = 'x-tkp-nonce';

/** 128 bits de azar en base64 (valor del `nonce`). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

export function contentSecurityPolicy(nonce: string, development: boolean): string {
  const nonceSource = `'nonce-${nonce}'`;
  return [
    "default-src 'self'",
    `script-src 'self' ${nonceSource} 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${nonceSource}`,
    `style-src-elem 'self' ${nonceSource}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${development ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

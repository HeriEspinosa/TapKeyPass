/**
 * CSP con nonce y cookies de la consola.
 * Autor: Ing. Heri Espinosa
 *
 * - La CSP de producción no permite scripts en línea ni `eval`: solo los que llevan el nonce.
 * - Cada nonce es distinto y tiene 128 bits.
 * - Con HTTPS, la cookie de sesión lleva `Secure` y el prefijo `__Host-`; nunca dura más que la
 *   sesión del relay. La de la transacción OIDC queda limitada a `/api/auth` y a 10 minutos.
 */
import { CONSOLE_LIMITS } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, createNonce } from '../common/security/csp';
import { consoleCookies, TRANSACTION_TTL_SECONDS } from '../infrastructure/session-cookies';

describe('política de seguridad de contenido', () => {
  it('solo ejecuta scripts con el nonce de la respuesta', () => {
    const policy = contentSecurityPolicy('abc123', false);
    expect(policy).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).not.toContain('unsafe-eval');
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(policy).not.toMatch(/style-src-elem[^;]*'unsafe-inline'/);
  });

  it('en desarrollo añade lo que necesita la recarga en caliente', () => {
    expect(contentSecurityPolicy('n', true)).toContain("'unsafe-eval'");
  });

  it('genera nonces distintos de 128 bits', () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) {
      expect(atob(nonce)).toHaveLength(16);
    }
  });
});

describe('cookies de la consola', () => {
  it('con HTTPS: __Host-, Secure, HttpOnly y SameSite=Lax', () => {
    const cookies = consoleCookies(new URL('https://consola.example.com'));
    expect(cookies.session.name).toBe('__Host-tkp-console');
    expect(cookies.session.options(600)).toEqual({ httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 600 });
    expect(cookies.transaction.name).toBe('__Secure-tkp-oidc');
    expect(cookies.transaction.options).toMatchObject({ secure: true, path: '/api/auth', maxAge: TRANSACTION_TTL_SECONDS });
  });

  it('la sesión nunca dura más que en el relay ni tiene duración negativa', () => {
    const cookies = consoleCookies(new URL('https://consola.example.com'));
    expect(cookies.session.options(999_999).maxAge).toBe(CONSOLE_LIMITS.SESSION_TTL_MS / 1_000);
    expect(cookies.session.options(-5).maxAge).toBe(0);
  });

  it('en http://localhost (desarrollo) no usa Secure ni prefijos', () => {
    const cookies = consoleCookies(new URL('http://localhost:3200'));
    expect(cookies.session.name).toBe('tkp-console');
    expect(cookies.session.options(60).secure).toBe(false);
    expect(cookies.transaction.name).toBe('tkp-oidc');
  });
});

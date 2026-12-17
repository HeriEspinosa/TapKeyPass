/**
 * Cookies de la consola (núcleo puro de nombres y opciones; sin Next.js).
 * Autor: Ing. Heri Espinosa
 *
 * - Sesión: guarda SOLO el token opaco que entregó el relay (el relay guarda su SHA-256 y puede
 *   cerrarlo cuando quiera). `HttpOnly` (JavaScript no la lee), `SameSite=Lax` (no viaja en
 *   peticiones de otros sitios salvo navegación) y, con HTTPS, `Secure` + prefijo `__Host-`
 *   (solo este host, ruta `/`, imposible de fijar desde un subdominio).
 * - Transacción OIDC: `state`, `nonce` y verificador PKCE durante 10 minutos, solo en `/api/auth`.
 * En desarrollo sobre `http://localhost` no hay `Secure` ni prefijo (el navegador lo rechazaría).
 */
import { CONSOLE_LIMITS } from '@tapkeypass/shared-types';

export interface CookieOptions {
  readonly httpOnly: true;
  readonly secure: boolean;
  readonly sameSite: 'lax';
  readonly path: string;
  readonly maxAge: number;
}

export interface ConsoleCookies {
  readonly session: { readonly name: string; readonly options: (maxAgeSeconds: number) => CookieOptions };
  readonly transaction: { readonly name: string; readonly options: CookieOptions };
}

export const TRANSACTION_TTL_SECONDS = 10 * 60;

export function consoleCookies(publicUrl: URL): ConsoleCookies {
  const secure = publicUrl.protocol === 'https:';
  const prefix = secure ? '__Host-' : '';
  return {
    session: {
      name: `${prefix}tkp-console`,
      options: (maxAgeSeconds) => ({
        httpOnly: true,
        secure,
        sameSite: 'lax',
        path: '/',
        maxAge: Math.max(0, Math.min(Math.floor(maxAgeSeconds), CONSOLE_LIMITS.SESSION_TTL_MS / 1_000)),
      }),
    },
    transaction: {
      // `__Host-` exige ruta `/`; con HTTPS se usa `__Secure-` para poder limitarla a `/api/auth`.
      name: `${secure ? '__Secure-' : ''}tkp-oidc`,
      options: { httpOnly: true, secure, sameSite: 'lax', path: '/api/auth', maxAge: TRANSACTION_TTL_SECONDS },
    },
  };
}

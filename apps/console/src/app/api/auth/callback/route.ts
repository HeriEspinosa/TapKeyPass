/**
 * `GET /api/auth/callback`: vuelta del proveedor de identidad.
 * Autor: Ing. Heri Espinosa
 *
 * Proceso:
 * 1. Lee y borra la cookie de transacción (un solo uso). Sin ella → «Entrar» con error.
 * 2. `completeLogin` comprueba `state`, canjea el código con PKCE y valida el ID token y su `nonce`.
 * 3. Entrega el ID token al relay, que lo verifica de nuevo y devuelve una sesión propia.
 * 4. Guarda SOLO el token de sesión del relay en una cookie `HttpOnly` y lleva a la consola.
 * Ningún error muestra detalles técnicos: solo «sin acceso», «falló» o «no disponible».
 */
import { NextResponse, type NextRequest } from 'next/server';
import { consoleConfig } from '../../../../common/config/console-config';
import { routing, type AppLocale } from '../../../../common/i18n/routing';
import { cookieNames, relayApi } from '../../../../infrastructure/console-server';
import { completeLogin, OidcTransactionSchema } from '../../../../infrastructure/oidc-client';
import { RelayConsoleError } from '../../../../infrastructure/relay-console-api';

export const dynamic = 'force-dynamic';

type LoginError = 'denied' | 'failed' | 'unavailable';

function errorFor(error: unknown): LoginError {
  if (error instanceof RelayConsoleError) {
    if (error.code === 'CONSOLE_ACCESS_DENIED') {
      return 'denied';
    }
    if (error.code === 'RELAY_UNAVAILABLE' || error.code === 'SSO_PROVIDER_UNAVAILABLE') {
      return 'unavailable';
    }
  }
  return 'failed';
}

function parseTransaction(raw: string | undefined) {
  if (!raw) {
    return null;
  }
  try {
    const parsed = OidcTransactionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const config = consoleConfig();
  const names = cookieNames();
  const transaction = parseTransaction(request.cookies.get(names.transaction.name)?.value);
  const locale: AppLocale = transaction?.locale ?? routing.defaultLocale;
  const toLogin = (error: LoginError) => NextResponse.redirect(new URL(`/${locale}/login?error=${error}`, config.publicUrl.origin), 303);

  let response: NextResponse;
  if (!transaction) {
    response = toLogin('failed');
  } else {
    try {
      const idToken = await completeLogin(config, new URL(request.url), transaction);
      const session = await relayApi().signIn(idToken);
      response = NextResponse.redirect(new URL(`/${locale}`, config.publicUrl.origin), 303);
      response.cookies.set(names.session.name, session.token, names.session.options((session.expiresAt - Date.now()) / 1_000));
    } catch (error) {
      response = toLogin(errorFor(error));
    }
  }
  response.cookies.set(names.transaction.name, '', { ...names.transaction.options, maxAge: 0 });
  return response;
}

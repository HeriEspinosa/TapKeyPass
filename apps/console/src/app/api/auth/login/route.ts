/**
 * `GET /api/auth/login?locale=es`: empieza el inicio de sesión OIDC.
 * Autor: Ing. Heri Espinosa
 *
 * Guarda la transacción (`state`, `nonce`, verificador PKCE e idioma) en una cookie `HttpOnly` de
 * 10 minutos y redirige al proveedor de identidad. Si el proveedor no responde, vuelve a «Entrar»
 * con un aviso.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { consoleConfig } from '../../../../common/config/console-config';
import { isAppLocale, routing } from '../../../../common/i18n/routing';
import { cookieNames } from '../../../../infrastructure/console-server';
import { beginLogin } from '../../../../infrastructure/oidc-client';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const config = consoleConfig();
  const requested = request.nextUrl.searchParams.get('locale');
  const locale = isAppLocale(requested) ? requested : routing.defaultLocale;
  try {
    const { url, transaction } = await beginLogin(config, locale);
    const response = NextResponse.redirect(url, 302);
    const { transaction: cookie } = cookieNames();
    response.cookies.set(cookie.name, JSON.stringify(transaction), cookie.options);
    return response;
  } catch {
    return NextResponse.redirect(new URL(`/${locale}/login?error=unavailable`, config.publicUrl.origin), 303);
  }
}

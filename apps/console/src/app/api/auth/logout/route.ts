/**
 * `POST /api/auth/logout`: cierra la sesión en el relay y borra la cookie.
 * Autor: Ing. Heri Espinosa
 *
 * Solo acepta formularios enviados desde la propia consola (cabecera `Origin` igual a
 * `CONSOLE_PUBLIC_URL`): otra web no puede cerrar tu sesión (CSRF). Aunque el relay no responda,
 * la cookie se borra igualmente.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { consoleConfig } from '../../../../common/config/console-config';
import { isAppLocale, routing } from '../../../../common/i18n/routing';
import { cookieNames, relayApi } from '../../../../infrastructure/console-server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const config = consoleConfig();
  if (request.headers.get('origin') !== config.publicUrl.origin) {
    return NextResponse.json({ error: 'FORBIDDEN_ORIGIN' }, { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const requested = form?.get('locale');
  const locale = isAppLocale(requested) ? requested : routing.defaultLocale;
  const names = cookieNames();
  const token = request.cookies.get(names.session.name)?.value;
  if (token) {
    await relayApi()
      .signOut(token)
      .catch(() => undefined);
  }
  const response = NextResponse.redirect(new URL(`/${locale}/login?signedOut=1`, config.publicUrl.origin), 303);
  response.cookies.set(names.session.name, '', names.session.options(0));
  return response;
}

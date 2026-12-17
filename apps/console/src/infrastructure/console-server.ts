/**
 * Utilidades de servidor de la consola: cliente del relay, cookie de sesión y control de acceso.
 * Autor: Ing. Heri Espinosa
 *
 * - `requireSession`: sin cookie o con la sesión caducada/cerrada en el relay → a «Entrar».
 * - `requireOrgAccess`: la organización debe estar entre las que el relay concede HOY a esta
 *   persona; si no, 404 (no se revela si existe). El relay lo vuelve a comprobar en cada llamada.
 * - `fetchAllAuditEvents`: descarga la cadena completa para verificarla aquí, no en el relay.
 */
import { collectAuditEvents } from '@tapkeypass/shared-crypto';
import type { AuditEvent, ConsoleOrgAccess, ConsoleSessionView } from '@tapkeypass/shared-types';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { consoleConfig } from '../common/config/console-config';
import type { AppLocale } from '../common/i18n/routing';
import { capabilitiesFor, type ConsoleCapabilities } from '../core/capabilities';
import { RelayConsoleApi, RelayConsoleError } from './relay-console-api';
import { consoleCookies } from './session-cookies';

export function relayApi(): RelayConsoleApi {
  return new RelayConsoleApi(consoleConfig().relayUrl);
}

export function cookieNames() {
  return consoleCookies(consoleConfig().publicUrl);
}

export async function readSessionToken(): Promise<string | null> {
  return (await cookies()).get(cookieNames().session.name)?.value ?? null;
}

export interface ConsoleSessionContext {
  readonly token: string;
  readonly view: ConsoleSessionView;
}

export interface OrgAccessContext extends ConsoleSessionContext {
  readonly access: ConsoleOrgAccess;
  readonly capabilities: ConsoleCapabilities;
}

/** Lanza la redirección a «Entrar» si la sesión ya no sirve; otros errores siguen su curso. */
export function redirectIfSessionLost(error: unknown, locale: AppLocale): void {
  if (error instanceof RelayConsoleError && error.code === 'CONSOLE_SESSION_INVALID') {
    redirect(`/${locale}/login?error=expired`);
  }
  if (error instanceof RelayConsoleError && error.code === 'CONSOLE_ACCESS_DENIED') {
    notFound();
  }
}

/** Una sola consulta al relay por petición aunque la pidan el layout y la página (`cache`). */
export const requireSession = cache(async (locale: AppLocale): Promise<ConsoleSessionContext> => {
  const token = await readSessionToken();
  if (!token) {
    redirect(`/${locale}/login`);
  }
  try {
    return { token, view: await relayApi().session(token) };
  } catch (error) {
    redirectIfSessionLost(error, locale);
    throw error;
  }
});

export async function requireOrgAccess(locale: AppLocale, orgId: string): Promise<OrgAccessContext> {
  const context = await requireSession(locale);
  const access = context.view.organizations.find((entry) => entry.organization.orgId === orgId);
  if (!access) {
    notFound();
  }
  return { ...context, access, capabilities: capabilitiesFor(access.role) };
}

export function fetchAllAuditEvents(api: RelayConsoleApi, token: string, orgId: string): Promise<AuditEvent[]> {
  return collectAuditEvents((afterSeq) => api.auditPage(token, orgId, afterSeq));
}

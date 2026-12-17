/**
 * Configuración de la consola (solo servidor), validada con Zod al primer uso.
 * Autor: Ing. Heri Espinosa
 *
 * Variables de entorno (ver `apps/console/.env.example`):
 * - `CONSOLE_PUBLIC_URL`: dirección pública de la consola (de ahí sale la URL de retorno OIDC
 *   `<url>/api/auth/callback` y el origen que se exige al cerrar sesión).
 * - `CONSOLE_RELAY_URL`: relay con el que habla el servidor de la consola. `https`, o `http` solo
 *   hacia esta máquina; para una red interna sin TLS hay que declararlo con
 *   `CONSOLE_RELAY_ALLOW_HTTP=true` (decisión explícita, nunca por defecto).
 * - `CONSOLE_OIDC_ISSUER`, `CONSOLE_OIDC_CLIENT_ID`: proveedor de identidad y cliente registrado.
 * - `CONSOLE_OIDC_CLIENT_SECRET` (opcional): sin él, la consola es un cliente público con PKCE.
 * - `CONSOLE_OIDC_SCOPES` (opcional): por defecto `openid email profile`.
 * - `CONSOLE_SOURCE_URL` (opcional): código fuente de ESTA instalación (licencia AGPL, sección 13).
 *   Por defecto, el repositorio oficial; una versión modificada debe apuntar a su propio código.
 *
 * Nada de esto llega al navegador: la consola es un «backend para el frontend».
 */
import { isAllowedIdentityProviderUrl, PROJECT, SsoClientIdSchema } from '@tapkeypass/shared-types';
import { z } from 'zod';

const BooleanFlagSchema = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const HttpUrlSchema = z.url({ protocol: /^https?$/ });

export const ConsoleEnvSchema = z
  .object({
    CONSOLE_PUBLIC_URL: HttpUrlSchema,
    CONSOLE_RELAY_URL: HttpUrlSchema,
    CONSOLE_RELAY_ALLOW_HTTP: BooleanFlagSchema,
    CONSOLE_OIDC_ISSUER: z.string().refine(isAllowedIdentityProviderUrl, 'Emisor OIDC no permitido'),
    CONSOLE_OIDC_CLIENT_ID: SsoClientIdSchema,
    CONSOLE_OIDC_CLIENT_SECRET: z.string().min(1).optional(),
    CONSOLE_OIDC_SCOPES: z
      .string()
      .regex(/^[A-Za-z0-9_:./-]+( [A-Za-z0-9_:./-]+)*$/)
      .refine((scopes) => scopes.split(' ').includes('openid'), 'Falta el alcance openid')
      .default('openid email profile'),
    CONSOLE_SOURCE_URL: z.url({ protocol: /^https$/ }).default(PROJECT.SOURCE_URL),
  })
  .refine(
    (env) => env.CONSOLE_RELAY_ALLOW_HTTP || isAllowedIdentityProviderUrl(env.CONSOLE_RELAY_URL),
    'El relay debe estar en https (o declarar CONSOLE_RELAY_ALLOW_HTTP=true)',
  );

export interface ConsoleConfig {
  readonly publicUrl: URL;
  readonly redirectUri: string;
  readonly relayUrl: string;
  /** Código fuente de esta instalación (se enlaza en el pie de cada página). */
  readonly sourceUrl: string;
  readonly oidc: {
    readonly issuer: string;
    readonly clientId: string;
    readonly clientSecret: string | null;
    readonly scopes: string;
  };
}

/** Convierte las variables de entorno en la configuración tipada (lanza si algo no es válido). */
export function parseConsoleConfig(env: Readonly<Record<string, string | undefined>>): ConsoleConfig {
  // Una variable opcional vacía cuenta como ausente (usa su valor por defecto).
  const parsed = ConsoleEnvSchema.parse(Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')));
  const publicUrl = new URL(parsed.CONSOLE_PUBLIC_URL);
  return {
    publicUrl,
    redirectUri: new URL('/api/auth/callback', publicUrl.origin).toString(),
    relayUrl: new URL(parsed.CONSOLE_RELAY_URL).origin,
    sourceUrl: parsed.CONSOLE_SOURCE_URL,
    oidc: {
      issuer: parsed.CONSOLE_OIDC_ISSUER,
      clientId: parsed.CONSOLE_OIDC_CLIENT_ID,
      clientSecret: parsed.CONSOLE_OIDC_CLIENT_SECRET ?? null,
      scopes: parsed.CONSOLE_OIDC_SCOPES,
    },
  };
}

let cached: ConsoleConfig | null = null;

/** Configuración del proceso (se valida una vez, en la primera petición que la necesita). */
export function consoleConfig(): ConsoleConfig {
  cached ??= parseConsoleConfig(process.env);
  return cached;
}

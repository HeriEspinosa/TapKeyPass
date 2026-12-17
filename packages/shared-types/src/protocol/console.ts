/**
 * Contratos de la consola de administración con inicio de sesión único (SSO OIDC). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * Modelo:
 * - El operador del relay **enlaza** cada organización con su proveedor de identidad (IdP):
 *   emisor OIDC (`issuer`), `client_id` de la consola y una lista de **concesiones**: correos
 *   verificados o grupos del IdP, cada uno con un rol de consola.
 * - Roles de consola: `admin` (gestiona invitaciones y miembros con los mismos límites que un
 *   administrador del teléfono) y `auditor` (solo lee miembros, invitaciones y auditoría).
 * - La consola hace el flujo OIDC (código + PKCE) y entrega el ID token al relay UNA sola vez.
 *   El relay verifica la firma con las claves públicas del IdP, comprueba que el token es reciente
 *   y no reutilizado, y lo canjea por una **sesión propia** corta (token opaco; el relay guarda
 *   solo su SHA-256). La consola nunca guarda el token del operador.
 * - El acceso se recalcula en cada petición con la configuración vigente: quitar una concesión
 *   corta el acceso al momento, sin esperar a que caduque la sesión.
 */

import { z } from 'zod';
import { base64UrlLengthOf } from '../common/constants.js';
import { displayTextSchema, OrganizationSchema, SsoRefSchema } from './organization.js';

export const CONSOLE_ROLES = ['admin', 'auditor'] as const;
export const ConsoleRoleSchema = z.enum(CONSOLE_ROLES);
export type ConsoleRole = z.infer<typeof ConsoleRoleSchema>;

export const CONSOLE_LIMITS = {
  /** Vida máxima de una sesión de consola (después hay que volver a entrar por SSO). */
  SESSION_TTL_MS: 60 * 60_000,
  /** Un ID token solo se canjea si se emitió hace menos de esto. */
  ID_TOKEN_MAX_AGE_MS: 5 * 60_000,
  ID_TOKEN_MAX_CHARS: 16_384,
  /** 256 bits de azar para el token de sesión. */
  SESSION_TOKEN_BYTES: 32,
  MAX_GRANTS: 50,
  ISSUER_MAX_CHARS: 512,
  CLIENT_ID_MAX_CHARS: 255,
  GROUP_MAX_CHARS: 256,
  EMAIL_MAX_CHARS: 254,
  /** Grupos de una persona que el relay tiene en cuenta (el resto se ignora). */
  MAX_GROUPS_PER_IDENTITY: 200,
} as const;

/** Nombres de host que cuentan como «esta misma máquina» (se admite `http` solo para ellos). */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * ¿Es una URL aceptable para un emisor OIDC o sus claves? Solo `https`, o `http` hacia la propia
 * máquina (pruebas y desarrollo). Sin usuario, contraseña, consulta ni fragmento.
 */
export function isAllowedIdentityProviderUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    return false;
  }
  return url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
}

export const SsoIssuerSchema = z
  .string()
  .max(CONSOLE_LIMITS.ISSUER_MAX_CHARS)
  .refine(isAllowedIdentityProviderUrl, 'El emisor debe ser una URL https (o http solo en esta máquina)');

export const SsoClientIdSchema = z.string().min(1).max(CONSOLE_LIMITS.CLIENT_ID_MAX_CHARS).regex(/^[\x21-\x7e]+$/);

/** Nombre de la claim del ID token que trae los grupos (por defecto, `groups`). */
export const SsoGroupsClaimSchema = z.string().regex(/^[A-Za-z0-9_:./-]{1,64}$/);

const SsoEmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(CONSOLE_LIMITS.EMAIL_MAX_CHARS));
const SsoGroupSchema = displayTextSchema(CONSOLE_LIMITS.GROUP_MAX_CHARS);

/** Concesión: este correo verificado o este grupo del IdP entra a la consola con este rol. */
export const SsoGrantSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('email'), value: SsoEmailSchema, role: ConsoleRoleSchema }),
  z.object({ kind: z.literal('group'), value: SsoGroupSchema, role: ConsoleRoleSchema }),
]);
export type SsoGrant = z.infer<typeof SsoGrantSchema>;

/** Configuración SSO de una organización (la fija el operador del relay). */
export const OrgSsoConfigSchema = z
  .object({
    issuer: SsoIssuerSchema,
    clientId: SsoClientIdSchema,
    groupsClaim: SsoGroupsClaimSchema.default('groups'),
    grants: z.array(SsoGrantSchema).min(1).max(CONSOLE_LIMITS.MAX_GRANTS),
  })
  .refine(
    (config) => new Set(config.grants.map((grant) => `${grant.kind}:${grant.value}`)).size === config.grants.length,
    'Hay concesiones repetidas',
  );
export type OrgSsoConfig = z.infer<typeof OrgSsoConfigSchema>;

export const OrgSsoConfigViewSchema = z.object({
  orgId: z.string().uuid(),
  issuer: SsoIssuerSchema,
  clientId: SsoClientIdSchema,
  groupsClaim: SsoGroupsClaimSchema,
  grants: z.array(SsoGrantSchema),
  updatedAt: z.number().int().positive(),
});
export type OrgSsoConfigView = z.infer<typeof OrgSsoConfigViewSchema>;
export const OrgSsoConfigResponseSchema = z.object({ sso: OrgSsoConfigViewSchema.nullable() });

// ───────────────────────────── Sesión de consola ─────────────────────────────

/** JWT compacto (tres partes base64url); la firma la verifica el relay. */
export const ConsoleSessionRequestSchema = z.object({
  idToken: z
    .string()
    .max(CONSOLE_LIMITS.ID_TOKEN_MAX_CHARS)
    .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/),
});
export type ConsoleSessionRequest = z.infer<typeof ConsoleSessionRequestSchema>;

export const ConsoleSessionTokenSchema = z
  .string()
  .regex(new RegExp(`^[A-Za-z0-9_-]{${base64UrlLengthOf(CONSOLE_LIMITS.SESSION_TOKEN_BYTES)}}$`));

/** Quién está en la consola. El correo solo aparece si el IdP lo marcó como verificado. */
export const ConsoleIdentitySchema = z.object({
  ref: SsoRefSchema,
  issuer: SsoIssuerSchema,
  email: z.string().max(CONSOLE_LIMITS.EMAIL_MAX_CHARS).nullable(),
});
export type ConsoleIdentity = z.infer<typeof ConsoleIdentitySchema>;

export const ConsoleOrgAccessSchema = z.object({
  organization: OrganizationSchema,
  role: ConsoleRoleSchema,
});
export type ConsoleOrgAccess = z.infer<typeof ConsoleOrgAccessSchema>;

export const ConsoleSessionViewSchema = z.object({
  identity: ConsoleIdentitySchema,
  expiresAt: z.number().int().positive(),
  organizations: z.array(ConsoleOrgAccessSchema),
});
export type ConsoleSessionView = z.infer<typeof ConsoleSessionViewSchema>;

/** Respuesta al canjear el ID token: el token de sesión se entrega una sola vez. */
export const ConsoleSessionCreatedSchema = ConsoleSessionViewSchema.extend({ token: ConsoleSessionTokenSchema });
export type ConsoleSessionCreated = z.infer<typeof ConsoleSessionCreatedSchema>;

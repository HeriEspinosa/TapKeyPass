/**
 * Configuración pública del sitio, validada con Zod al arrancar el build.
 * Autor: Ing. Heri Espinosa
 *
 * Las variables `NEXT_PUBLIC_*` llegan desde el entorno (ver `.env.example`). Si una variable
 * opcional viene vacía se trata como ausente: así el sitio oculta el enlace correspondiente en
 * lugar de publicar un `mailto:` o un enlace roto. Una URL mal formada detiene el build con un
 * mensaje claro, en vez de generar metadatos SEO incorrectos.
 *
 * Fase 8 (licencia AGPL): el enlace al código fuente se muestra SIEMPRE. Por defecto apunta al
 * repositorio oficial (`PROJECT.SOURCE_URL`); quien publique una versión modificada debe poner
 * en `NEXT_PUBLIC_SOURCE_URL` la dirección de su propio código.
 */
import { PROJECT } from '@tapkeypass/shared-types';
import { z } from 'zod';

/** Convierte cadenas vacías o solo espacios en `undefined` antes de validar. */
const optionalText = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), schema.optional());

const SiteEnvSchema = z.object({
  NEXT_PUBLIC_SITE_URL: optionalText(z.url({ protocol: /^https?$/ })),
  NEXT_PUBLIC_CONTACT_EMAIL: optionalText(z.email()),
  NEXT_PUBLIC_SOURCE_URL: optionalText(z.url({ protocol: /^https$/ })),
});

export type SiteEnv = z.input<typeof SiteEnvSchema>;

export interface SiteConfig {
  /** Origen público sin barra final, por ejemplo `https://tapkeypass.example`. */
  readonly url: string;
  readonly contactEmail: string | undefined;
  /** Código fuente de esta versión del sitio (AGPL): siempre presente. */
  readonly sourceUrl: string;
}

/** URL usada cuando no se define `NEXT_PUBLIC_SITE_URL` (desarrollo local). */
export const DEFAULT_SITE_URL = 'http://localhost:3000';

/** Valida el entorno y devuelve la configuración normalizada. Lanza si algo es inválido. */
export function parseSiteConfig(env: SiteEnv): SiteConfig {
  const parsed = SiteEnvSchema.parse(env);
  const url = new URL(parsed.NEXT_PUBLIC_SITE_URL ?? DEFAULT_SITE_URL);
  return {
    url: url.origin,
    contactEmail: parsed.NEXT_PUBLIC_CONTACT_EMAIL,
    sourceUrl: parsed.NEXT_PUBLIC_SOURCE_URL ?? PROJECT.SOURCE_URL,
  };
}

/**
 * Configuración única del sitio (Singleton de módulo). Las variables se leen con su nombre
 * literal para que Next.js pueda incrustarlas durante el build.
 */
export const siteConfig: SiteConfig = parseSiteConfig({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL,
  NEXT_PUBLIC_SOURCE_URL: process.env.NEXT_PUBLIC_SOURCE_URL,
});

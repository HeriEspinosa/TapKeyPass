/**
 * Utilidades de normalización de dominios y evaluación anti-phishing.
 * Autor: Ing. Heri Espinosa
 *
 * Antes de inyectar una credencial en una página web, tanto la app móvil como la extensión
 * comparan el dominio asociado a la credencial con el origen activo del navegador para
 * bloquear intentos de autofill sobre sitios clonados o subdominios fraudulentos.
 */

export type DomainMatchLevel = 'exact' | 'same_site' | 'mismatch' | 'unknown';

export interface DomainMatchResult {
  readonly level: DomainMatchLevel;
  readonly credentialHost: string | null;
  readonly activeHost: string | null;
  readonly credentialSite: string | null;
  readonly activeSite: string | null;
  readonly isSafeForAutoInject: boolean;
}

/**
 * Sufijos públicos compuestos frecuentes para aproximar eTLD+1 sin depender de red
 * ni de listas pesadas que inflen el bundle del Service Worker o la app móvil.
 */
const MULTI_PART_PUBLIC_SUFFIXES = new Set<string>([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'com.mx',
  'org.mx',
  'gob.mx',
  'edu.mx',
  'com.br',
  'org.br',
  'gov.br',
  'com.ar',
  'com.co',
  'com.pe',
  'com.es',
  'com.au',
  'net.au',
  'org.au',
  'co.jp',
  'ne.jp',
  'or.jp',
  'co.nz',
  'co.za',
  'co.in',
  'com.sg',
  'com.hk',
  'com.tw',
]);

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/**
 * Extrae y normaliza el hostname en minúsculas a partir de una URL completa o dominio suelto.
 * Rechaza esquemas peligrosos como `javascript:` o `data:`.
 */
export function extractHostname(rawInput: string | undefined | null): string | null {
  if (!rawInput) {
    return null;
  }

  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('about:') ||
    lower.startsWith('chrome:') ||
    lower.startsWith('edge:')
  ) {
    return null;
  }

  const candidateUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '');
    if (hostname.length === 0 || hostname.includes('..')) {
      return null;
    }

    return hostname;
  } catch {
    return null;
  }
}

/**
 * Calcula el dominio registrable (eTLD+1) para distinguir subdominios legítimos
 * (por ejemplo `signin.aws.amazon.com` y `console.aws.amazon.com`) de ataques
 * de suplantación (por ejemplo `amazon.com.phish.site`).
 */
export function extractRegistrableDomain(hostname: string | null): string | null {
  if (!hostname) {
    return null;
  }

  if (hostname === 'localhost' || IPV4_REGEX.test(hostname) || hostname.includes(':')) {
    return hostname;
  }

  const labels = hostname.split('.').filter((part) => part.length > 0);
  if (labels.length <= 2) {
    return hostname;
  }

  const lastTwo = `${labels[labels.length - 2] ?? ''}.${labels[labels.length - 1] ?? ''}`;
  if (MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo) && labels.length >= 3) {
    return `${labels[labels.length - 3] ?? ''}.${lastTwo}`;
  }

  return lastTwo;
}

/**
 * Regla de WebAuthn para el identificador del sitio (`rpId`) frente al origen de la página:
 * - El origen debe ser HTTPS, o `http://localhost` (contexto seguro de desarrollo).
 * - El `rpId` debe ser el host del origen o un dominio padre suyo (`login.ejemplo.com` puede
 *   usar `ejemplo.com`, pero `www.ejemplo.com` NO puede usar `login.ejemplo.com`).
 * - El `rpId` no puede ser un sufijo público (`com`, `co.uk`) ni una dirección IP.
 *
 * Es más estricta que `evaluateDomainMatch`, que acepta cualquier subdominio del mismo sitio.
 */
export function isValidWebAuthnRpId(rpId: string, origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const secure = url.protocol === 'https:' || (url.protocol === 'http:' && host === 'localhost');
  if (!secure || IPV4_REGEX.test(host) || host.includes(':') || host.startsWith('[')) {
    return false;
  }
  const candidate = rpId.trim().toLowerCase();
  if (candidate.length === 0 || extractHostname(candidate) !== candidate) {
    return false;
  }
  if (host !== candidate && !host.endsWith(`.${candidate}`)) {
    return false;
  }
  const site = extractRegistrableDomain(host);
  return site !== null && (candidate === site || candidate.endsWith(`.${site}`));
}

/**
 * Evalúa si el dominio de la credencial almacenada corresponde de forma segura
 * al origen/URL actualmente abierto en la pestaña del navegador.
 */
export function evaluateDomainMatch(
  credentialDomain: string | undefined | null,
  activeUrlOrHost: string | undefined | null,
): DomainMatchResult {
  const credentialHost = extractHostname(credentialDomain);
  const activeHost = extractHostname(activeUrlOrHost);
  const credentialSite = extractRegistrableDomain(credentialHost);
  const activeSite = extractRegistrableDomain(activeHost);

  if (!credentialHost || !activeHost || !credentialSite || !activeSite) {
    return {
      level: 'unknown',
      credentialHost,
      activeHost,
      credentialSite,
      activeSite,
      isSafeForAutoInject: false,
    };
  }

  // Coincidencia exacta de host (incluyendo eliminación simétrica de prefijo `www.`)
  const stripWww = (host: string): string => (host.startsWith('www.') ? host.slice(4) : host);
  if (stripWww(credentialHost) === stripWww(activeHost)) {
    return {
      level: 'exact',
      credentialHost,
      activeHost,
      credentialSite,
      activeSite,
      isSafeForAutoInject: true,
    };
  }

  // Mismo dominio registrable (ejemplo: `accounts.google.com` para `google.com`)
  if (credentialSite === activeSite) {
    return {
      level: 'same_site',
      credentialHost,
      activeHost,
      credentialSite,
      activeSite,
      isSafeForAutoInject: true,
    };
  }

  return {
    level: 'mismatch',
    credentialHost,
    activeHost,
    credentialSite,
    activeSite,
    isSafeForAutoInject: false,
  };
}

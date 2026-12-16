/**
 * Planificador de inicios de sesión capturados en el navegador (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Cuando la extensión detecta que el usuario escribió (no inyectó) un usuario y una contraseña,
 * envía una oferta de guardado por el canal cifrado. Este módulo puro decide qué hacer con ella:
 *
 * 1. Busca en la bóveda un inicio de sesión del mismo sitio y con el mismo usuario.
 *    Solo cuentan coincidencias exactas o del mismo dominio registrable: jamás se actualiza una
 *    credencial de otro sitio, aunque el usuario coincida.
 * 2. Si existe y la contraseña es igual, no hay nada que guardar (`unchanged`).
 * 3. Si existe y la contraseña cambió, se propone actualizarla (`update`).
 * 4. Si no existe, se propone crear un elemento nuevo con el nombre del servicio deducido del
 *    catálogo o, si no está en el catálogo, del propio dominio (`create`).
 *
 * No toca almacenamiento ni red: la store aplica el plan después de la confirmación biométrica.
 */

import {
  CreateCredentialInputSchema,
  evaluateDomainMatch,
  extractHostname,
  isLoginItem,
  matchServiceByDomain,
  type CreateCredentialInput,
  type LoginItem,
  type VaultItem,
} from '@tapkeypass/shared-types';

/** Datos mínimos de un inicio de sesión capturado que el usuario aceptó guardar. */
export interface CapturedLogin {
  readonly hostname: string;
  readonly username: string;
  readonly password: string;
}

export type CapturedLoginPlan =
  | { readonly action: 'create'; readonly input: CreateCredentialInput }
  | { readonly action: 'update'; readonly itemId: string; readonly serviceName: string }
  | { readonly action: 'unchanged'; readonly itemId: string; readonly serviceName: string };

function sameUsername(left: string, right: string): boolean {
  return left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();
}

/**
 * Devuelve el inicio de sesión guardado que corresponde al sitio y usuario capturados.
 * Prefiere la coincidencia exacta de host sobre la de dominio registrable.
 */
export function findMatchingLogin(
  items: readonly VaultItem[],
  hostname: string,
  username: string,
): LoginItem | null {
  let sameSite: LoginItem | null = null;
  for (const item of items) {
    if (!isLoginItem(item) || !sameUsername(item.username, username)) {
      continue;
    }
    const match = evaluateDomainMatch(item.domain, hostname);
    if (match.level === 'exact') {
      return item;
    }
    if (match.level === 'same_site' && !sameSite) {
      sameSite = item;
    }
  }
  return sameSite;
}

/** Nombre legible del servicio: el del catálogo si lo reconoce; si no, el host sin `www.`. */
export function suggestServiceName(hostname: string): string {
  const preset = matchServiceByDomain(hostname);
  if (preset.key !== 'custom') {
    return preset.displayName;
  }
  const host = extractHostname(hostname) ?? hostname;
  const bare = host.startsWith('www.') ? host.slice(4) : host;
  return bare.slice(0, 100);
}

/**
 * Construye la entrada validada de un inicio de sesión nuevo para un sitio. El esquema completa
 * los valores por defecto (icono y color) y la bóveda los ajusta al catálogo de servicios.
 */
export function buildLoginInput(captured: CapturedLogin): CreateCredentialInput {
  return CreateCredentialInputSchema.parse({
    serviceName: suggestServiceName(captured.hostname),
    domain: extractHostname(captured.hostname) ?? captured.hostname,
    username: captured.username.trim(),
    password: captured.password,
  });
}

/** Calcula la acción a aplicar para un inicio de sesión capturado. */
export function planCapturedLogin(
  items: readonly VaultItem[],
  captured: CapturedLogin,
): CapturedLoginPlan {
  const existing = findMatchingLogin(items, captured.hostname, captured.username);
  if (existing) {
    return existing.password === captured.password
      ? { action: 'unchanged', itemId: existing.id, serviceName: existing.serviceName }
      : { action: 'update', itemId: existing.id, serviceName: existing.serviceName };
  }
  return { action: 'create', input: buildLoginInput(captured) };
}

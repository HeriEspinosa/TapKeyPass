/**
 * Reglas puras de acceso a la consola por SSO (Fase 7c).
 * Autor: Ing. Heri Espinosa
 *
 * - `groupsFromClaims`: lee la claim de grupos que eligió la organización. Solo cuenta si es una
 *   lista de textos; cada grupo se normaliza (NFC y sin espacios en los extremos) igual que las
 *   concesiones, y se ignoran los que sobran del tope.
 * - `roleFromGrants`: el rol más alto que conceden la configuración a esa persona, o `null`.
 *   Un correo solo cuenta si el proveedor lo verificó (lo decide quien construye la identidad).
 * - `ssoRef`: referencia seudónima estable (SHA-256 del emisor y el sujeto, 128 bits).
 */

import { hashSha256, utf8ToBytes } from '@tapkeypass/shared-crypto';
import { CONSOLE_LIMITS, type ConsoleRole, type SsoGrant } from '@tapkeypass/shared-types';

export interface SsoIdentity {
  /** Correo verificado en minúsculas, o `null`. */
  readonly email: string | null;
  readonly groups: readonly string[];
}

const ROLE_RANK: Readonly<Record<ConsoleRole, number>> = { auditor: 1, admin: 2 };

export function groupsFromClaims(claims: Readonly<Record<string, unknown>>, claimName: string): string[] {
  const value = claims[claimName];
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((group): group is string => typeof group === 'string')
    .map((group) => group.normalize('NFC').trim())
    .filter((group) => group.length > 0 && group.length <= CONSOLE_LIMITS.GROUP_MAX_CHARS)
    .slice(0, CONSOLE_LIMITS.MAX_GROUPS_PER_IDENTITY);
}

export function roleFromGrants(grants: readonly SsoGrant[], identity: SsoIdentity): ConsoleRole | null {
  let best: ConsoleRole | null = null;
  for (const grant of grants) {
    const matches =
      grant.kind === 'email' ? identity.email !== null && identity.email === grant.value : identity.groups.includes(grant.value);
    if (matches && (best === null || ROLE_RANK[grant.role] > ROLE_RANK[best])) {
      best = grant.role;
    }
  }
  return best;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function ssoRef(issuer: string, subject: string): string {
  return toHex(hashSha256(utf8ToBytes(`TAPKEYPASS-SSO-REF-V1|${issuer}|${subject}`))).slice(0, 32);
}

export function sha256Hex(value: string): string {
  return toHex(hashSha256(utf8ToBytes(value)));
}

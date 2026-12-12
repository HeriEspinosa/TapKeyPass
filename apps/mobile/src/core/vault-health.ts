/**
 * Panel de salud de la bóveda (módulo puro, sin dependencias de Expo ni de red).
 * Autor: Ing. Heri Espinosa
 *
 * Revisa cada credencial web y detecta cinco problemas, ordenados de mayor a menor gravedad:
 * 1. `breached`: la contraseña apareció en filtraciones públicas (si el usuario hizo la consulta).
 * 2. `weak`: el estimador (zxcvbn) le da una puntuación de 2 o menos sobre 4.
 * 3. `reused`: la misma contraseña se usa en dos o más cuentas. Se compara por hash SHA-256
 *    en memoria, sin guardar ni mostrar la contraseña.
 * 4. `stale`: lleva más de 365 días sin cambiarse.
 * 5. `missing_2fa`: el servicio ofrece 2FA y la cuenta no tiene TOTP guardado.
 *
 * Cada cuenta parte de 100 puntos y pierde puntos por problema; la nota de la bóveda es el
 * promedio redondeado. Una bóveda sin credenciales vale 100.
 */

import { encodeBase64Url, hashSha256, utf8ToBytes, zeroize } from '@tapkeypass/shared-crypto';
import {
  VAULT_HEALTH,
  getServicePresetByKey,
  type LoginItem,
  type ServiceIconKey,
} from '@tapkeypass/shared-types';
import type { PasswordStrengthPort } from './ports.js';

export type HealthIssueKind = 'breached' | 'weak' | 'reused' | 'stale' | 'missing_2fa';
export type HealthSeverity = 'critical' | 'high' | 'medium' | 'low';

/** Orden de gravedad: también es el orden en que se muestran las acciones sugeridas. */
export const HEALTH_ISSUE_ORDER: readonly HealthIssueKind[] = [
  'breached',
  'weak',
  'reused',
  'stale',
  'missing_2fa',
];

const ISSUE_PENALTY: Readonly<Record<HealthIssueKind, number>> = {
  breached: 50,
  weak: 30,
  reused: 25,
  stale: 10,
  missing_2fa: 10,
};

const ISSUE_SEVERITY: Readonly<Record<HealthIssueKind, HealthSeverity>> = {
  breached: 'critical',
  weak: 'high',
  reused: 'high',
  stale: 'medium',
  missing_2fa: 'low',
};

const DAY_MS = 86_400_000;

export interface ItemHealth {
  readonly itemId: string;
  readonly issues: readonly HealthIssueKind[];
  readonly score: number;
}

export interface HealthAction {
  readonly kind: HealthIssueKind;
  readonly severity: HealthSeverity;
  readonly itemIds: readonly string[];
}

export interface VaultHealthReport {
  readonly score: number;
  readonly loginCount: number;
  readonly issueCounts: Readonly<Record<HealthIssueKind, number>>;
  readonly items: readonly ItemHealth[];
  /** Acciones sugeridas, de la más grave a la menos grave; solo las que tienen cuentas afectadas. */
  readonly actions: readonly HealthAction[];
  /** Momento de la última consulta de filtraciones más antigua, o `null` si nunca se consultó. */
  readonly oldestBreachCheck: string | null;
}

export interface VaultHealthDeps {
  readonly strength: PasswordStrengthPort;
  readonly now: Date;
  /** Indica si el servicio ofrece 2FA; por defecto consulta el catálogo compartido. */
  readonly supports2fa?: (iconKey: ServiceIconKey) => boolean;
}

function passwordFingerprint(password: string): string {
  const bytes = utf8ToBytes(password);
  const digest = hashSha256(bytes);
  try {
    return encodeBase64Url(digest);
  } finally {
    zeroize(bytes, digest);
  }
}

/** Datos del propio usuario que zxcvbn debe penalizar si aparecen dentro de la contraseña. */
function userInputsFor(login: LoginItem): string[] {
  const localPart = login.username.split('@')[0] ?? '';
  return [login.serviceName, login.domain, login.username, localPart].filter((value) => value.length > 0);
}

/**
 * Calcula el informe de salud de un conjunto de credenciales web.
 */
export function evaluateVaultHealth(logins: readonly LoginItem[], deps: VaultHealthDeps): VaultHealthReport {
  const supports2fa = deps.supports2fa ?? ((iconKey: ServiceIconKey) => getServicePresetByKey(iconKey).supports2fa);
  const nowMs = deps.now.getTime();

  const byFingerprint = new Map<string, string[]>();
  const fingerprints = new Map<string, string>();
  for (const login of logins) {
    const fingerprint = passwordFingerprint(login.password);
    fingerprints.set(login.id, fingerprint);
    byFingerprint.set(fingerprint, [...(byFingerprint.get(fingerprint) ?? []), login.id]);
  }

  const issueCounts: Record<HealthIssueKind, number> = {
    breached: 0,
    weak: 0,
    reused: 0,
    stale: 0,
    missing_2fa: 0,
  };
  const affected: Record<HealthIssueKind, string[]> = {
    breached: [],
    weak: [],
    reused: [],
    stale: [],
    missing_2fa: [],
  };

  let oldestBreachCheck: string | null = null;
  const items: ItemHealth[] = logins.map((login) => {
    const issues: HealthIssueKind[] = [];

    if (login.breach) {
      if (login.breach.count > 0) {
        issues.push('breached');
      }
      if (!oldestBreachCheck || login.breach.checkedAt < oldestBreachCheck) {
        oldestBreachCheck = login.breach.checkedAt;
      }
    }
    if (deps.strength.score(login.password, userInputsFor(login)) <= VAULT_HEALTH.WEAK_SCORE_MAX) {
      issues.push('weak');
    }
    const fingerprint = fingerprints.get(login.id) ?? '';
    if ((byFingerprint.get(fingerprint)?.length ?? 0) > 1) {
      issues.push('reused');
    }
    const changedAtMs = Date.parse(login.passwordChangedAt ?? login.createdAt);
    if (nowMs - changedAtMs > VAULT_HEALTH.STALE_PASSWORD_DAYS * DAY_MS) {
      issues.push('stale');
    }
    if (!login.totp && supports2fa(login.iconKey)) {
      issues.push('missing_2fa');
    }

    for (const issue of issues) {
      issueCounts[issue] += 1;
      affected[issue].push(login.id);
    }
    const penalty = issues.reduce((total, issue) => total + ISSUE_PENALTY[issue], 0);
    return { itemId: login.id, issues, score: Math.max(0, 100 - penalty) };
  });

  const score =
    items.length === 0 ? 100 : Math.round(items.reduce((total, item) => total + item.score, 0) / items.length);

  const actions: HealthAction[] = HEALTH_ISSUE_ORDER.filter((kind) => affected[kind].length > 0).map((kind) => ({
    kind,
    severity: ISSUE_SEVERITY[kind],
    itemIds: affected[kind],
  }));

  return { score, loginCount: logins.length, issueCounts, items, actions, oldestBreachCheck };
}

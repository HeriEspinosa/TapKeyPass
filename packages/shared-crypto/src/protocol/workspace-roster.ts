/**
 * Registro firmado de miembros de un espacio (Fase 4b).
 * Autor: Ing. Heri Espinosa
 *
 * Reglas (las aplica cada dispositivo al recibir un registro):
 * 1. La firma híbrida (dominio `workspace-roster`) debe ser de un **dueño del registro que ya
 *    conocemos**. Si todavía no tenemos registro de ese espacio, solo vale la firma del
 *    dispositivo que nos presentó (el que nos invitó o con el que nos vinculamos).
 * 2. La versión debe ser mayor que la que tenemos: no se puede volver a un registro antiguo
 *    (por ejemplo, para reincorporar a alguien que fue sacado).
 * 3. La época de la clave nunca baja.
 * Con eso, un editor o un lector no pueden cambiar los roles, y el relay no puede inventar miembros.
 */

import {
  SignedWorkspaceRosterSchema,
  ValidationError,
  WorkspaceRosterSchema,
  type DeviceIdentityPublic,
  type RosterMember,
  type SignedWorkspaceRoster,
  type WorkspaceRole,
  type WorkspaceRoster,
} from '@tapkeypass/shared-types';
import { utf8ToBytes } from '../core/bytes.js';
import { identityFingerprint, verifyHybridSignature, type DeviceIdentityKeyPair } from '../core/identity.js';

/** Serialización canónica: arrays JSON con orden fijo y miembros ordenados por `deviceId`. */
function rosterSigningPayload(roster: WorkspaceRoster): Uint8Array {
  const members = [...roster.members]
    .sort((a, b) => a.deviceId.localeCompare(b.deviceId))
    .map((member) => [member.deviceId, member.role, identityFingerprint(member.identity), member.label]);
  return utf8ToBytes(
    JSON.stringify([
      'TAPKEYPASS-ROSTER-V1',
      roster.v,
      roster.workspaceId,
      roster.version,
      roster.keyEpoch,
      roster.issuedAt,
      roster.signerDeviceId,
      members,
    ]),
  );
}

/** Firma un registro. El firmante debe figurar como dueño (lo valida el esquema). */
export function signWorkspaceRoster(roster: WorkspaceRoster, signer: DeviceIdentityKeyPair): SignedWorkspaceRoster {
  const parsed = WorkspaceRosterSchema.safeParse(roster);
  if (!parsed.success) {
    throw new ValidationError('El registro de miembros no es válido.');
  }
  return { ...parsed.data, signature: signer.sign('workspace-roster', rosterSigningPayload(parsed.data)) };
}

export function verifyWorkspaceRosterSignature(
  roster: SignedWorkspaceRoster,
  signerIdentity: DeviceIdentityPublic,
): boolean {
  const { signature, ...unsigned } = roster;
  return verifyHybridSignature(signerIdentity, 'workspace-roster', rosterSigningPayload(unsigned), signature);
}

export function findRosterMember(roster: Pick<WorkspaceRoster, 'members'>, deviceId: string): RosterMember | null {
  return roster.members.find((member) => member.deviceId === deviceId) ?? null;
}

export function rosterRole(roster: Pick<WorkspaceRoster, 'members'> | null, deviceId: string): WorkspaceRole | null {
  return roster ? (findRosterMember(roster, deviceId)?.role ?? null) : null;
}

export type RosterDecision = 'accept' | 'same' | 'stale' | 'reject';

export interface EvaluateRosterParams {
  /** Registro vigente en este dispositivo (`null` si aún no somos miembros). */
  readonly current: SignedWorkspaceRoster | null;
  readonly incoming: unknown;
  /** Identidad del dispositivo que nos presentó; solo se usa si no hay registro vigente. */
  readonly introducer?: { readonly deviceId: string; readonly identity: DeviceIdentityPublic } | null;
}

/**
 * Decide si un registro recibido reemplaza al vigente:
 * - `accept`: válido y más nuevo.
 * - `same`: es exactamente la versión que ya tenemos.
 * - `stale`: válido pero más antiguo (se ignora).
 * - `reject`: forma, firmante o firma inválidos.
 */
export function evaluateIncomingRoster(params: EvaluateRosterParams): RosterDecision {
  const parsed = SignedWorkspaceRosterSchema.safeParse(params.incoming);
  if (!parsed.success) {
    return 'reject';
  }
  const incoming = parsed.data;
  const current = params.current;

  let signerIdentity: DeviceIdentityPublic | null = null;
  if (current) {
    if (current.workspaceId !== incoming.workspaceId) {
      return 'reject';
    }
    const signer = findRosterMember(current, incoming.signerDeviceId);
    signerIdentity = signer?.role === 'owner' ? signer.identity : null;
  } else if (params.introducer && params.introducer.deviceId === incoming.signerDeviceId) {
    signerIdentity = params.introducer.identity;
  }
  if (!signerIdentity || !verifyWorkspaceRosterSignature(incoming, signerIdentity)) {
    return 'reject';
  }
  if (!current) {
    return 'accept';
  }
  if (incoming.version === current.version) {
    return 'same';
  }
  if (incoming.version < current.version || incoming.keyEpoch < current.keyEpoch) {
    return 'stale';
  }
  return 'accept';
}

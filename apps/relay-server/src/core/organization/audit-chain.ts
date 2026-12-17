/**
 * Cadena de auditoría de una organización (núcleo puro, Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Cada evento guarda el hash del anterior y su propio hash SHA-256 sobre un texto canónico
 * (`auditEventHashInput`). Así:
 * - Cambiar un evento cambia su hash y deja de coincidir con el `prevHash` del siguiente.
 * - Borrar un evento intermedio deja un hueco en la secuencia.
 * - Reordenar eventos rompe la secuencia y los enlaces.
 * La cadena detecta la manipulación; no la impide. Desde la Fase 7c el algoritmo vive en
 * `@tapkeypass/shared-crypto` (`protocol/audit-chain.ts`) para que la consola y el teléfono lo
 * recalculen por su cuenta y lo comparen con puntos de control guardados fuera del relay.
 */

import { auditEventHash, verifyAuditChain as verifyChainWithAnchors } from '@tapkeypass/shared-crypto';
import {
  ORGANIZATION_LIMITS,
  type AuditAction,
  type AuditActor,
  type AuditEvent,
  type AuditVerifyResponse,
} from '@tapkeypass/shared-types';
import type { AuditTip } from './ports.js';

export interface AuditEntryInput {
  readonly eventId: string;
  readonly at: number;
  readonly actor: AuditActor;
  readonly action: AuditAction;
  readonly targetMemberId?: string | null;
  readonly targetDeviceId?: string | null;
  readonly detail?: string | null;
}

export { auditEventHash };

/** Construye el siguiente eslabón a partir del último (o del génesis si es el primero). */
export function buildAuditEvent(orgId: string, previous: AuditTip | null, input: AuditEntryInput): AuditEvent {
  const unsigned: Omit<AuditEvent, 'hash'> = {
    eventId: input.eventId,
    seq: (previous?.seq ?? 0) + 1,
    at: input.at,
    actor: input.actor,
    action: input.action,
    targetMemberId: input.targetMemberId ?? null,
    targetDeviceId: input.targetDeviceId ?? null,
    detail: input.detail ?? null,
    prevHash: previous?.hash ?? ORGANIZATION_LIMITS.AUDIT_GENESIS_HASH,
  };
  return { ...unsigned, hash: auditEventHash(orgId, unsigned) };
}

/**
 * Verifica un tramo de la cadena que empieza en `seq = 1`. Devuelve el primer número de
 * secuencia donde la cadena se rompe (evento alterado, hueco o enlace que no coincide).
 */
export function verifyAuditChain(orgId: string, events: readonly AuditEvent[]): AuditVerifyResponse {
  const { ok, checked, brokenAtSeq } = verifyChainWithAnchors(orgId, events);
  return { ok, checked, brokenAtSeq };
}

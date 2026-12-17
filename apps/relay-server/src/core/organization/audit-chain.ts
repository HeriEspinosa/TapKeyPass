/**
 * Cadena de auditoría de una organización (núcleo puro, Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Cada evento guarda el hash del anterior y su propio hash SHA-256 sobre un texto canónico
 * (`auditEventHashInput`). Así:
 * - Cambiar un evento cambia su hash y deja de coincidir con el `prevHash` del siguiente.
 * - Borrar un evento intermedio deja un hueco en la secuencia.
 * - Reordenar eventos rompe la secuencia y los enlaces.
 * La cadena detecta la manipulación; no la impide. Quien quiera además impedirla puede copiar
 * periódicamente el último hash fuera del relay (por ejemplo, desde la consola de la Fase 7c).
 */

import { hashSha256, utf8ToBytes } from '@tapkeypass/shared-crypto';
import {
  ORGANIZATION_LIMITS,
  auditEventHashInput,
  type AuditAction,
  type AuditActor,
  type AuditEvent,
  type AuditVerifyResponse,
} from '@tapkeypass/shared-types';
import type { AuditTip } from './ports.js';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface AuditEntryInput {
  readonly eventId: string;
  readonly at: number;
  readonly actor: AuditActor;
  readonly action: AuditAction;
  readonly targetMemberId?: string | null;
  readonly targetDeviceId?: string | null;
  readonly detail?: string | null;
}

export function auditEventHash(orgId: string, event: Omit<AuditEvent, 'hash'>): string {
  return toHex(hashSha256(utf8ToBytes(auditEventHashInput(orgId, event))));
}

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
  let expectedPrevHash: string = ORGANIZATION_LIMITS.AUDIT_GENESIS_HASH;
  let expectedSeq = 1;
  for (const event of events) {
    const { hash, ...unsigned } = event;
    if (event.seq !== expectedSeq || event.prevHash !== expectedPrevHash || auditEventHash(orgId, unsigned) !== hash) {
      return { ok: false, checked: expectedSeq - 1, brokenAtSeq: expectedSeq };
    }
    expectedPrevHash = hash;
    expectedSeq += 1;
  }
  return { ok: true, checked: events.length, brokenAtSeq: null };
}

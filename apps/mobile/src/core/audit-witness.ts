/**
 * Testigo de auditoría en el teléfono (núcleo puro, sin SDK nativo). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * El teléfono de un dueño o administrador guarda el último eslabón de la cadena de auditoría que
 * comprobó (un punto de control) y, cada vez que vuelve a mirar:
 * 1. Pide al relay los eventos desde ESE eslabón (incluido): solo lo nuevo, nada de la historia.
 * 2. Comprueba que el evento que ya vio sigue idéntico y que los nuevos se enlazan con él
 *    (`verifyAuditExtension`, el mismo algoritmo que la consola y el relay).
 * 3. Si todo enlaza, guarda el nuevo último eslabón. Si NO, conserva el punto de control antiguo
 *    como prueba y avisa: el relay reescribió o recortó una historia que este teléfono ya había
 *    visto. El aviso se repite en cada comprobación hasta que alguien lo investigue.
 *
 * El primer día (sin punto de control) comprueba la cadena entera desde el génesis.
 */

import {
  AUDIT_GENESIS_ANCHOR,
  auditCheckpointFrom,
  collectAuditEvents,
  verifyAuditExtension,
  type AuditAnchor,
  type AuditPage,
} from '@tapkeypass/shared-crypto';
import { AuditCheckpointSchema, type AuditCheckpoint } from '@tapkeypass/shared-types';

export type AuditWitnessStatus =
  | { readonly state: 'intact'; readonly seq: number; readonly checkedAt: number }
  | { readonly state: 'tampered'; readonly seq: number; readonly checkedAt: number };

export interface AuditWitnessDeps {
  /** Punto de control guardado (o `null` si es la primera vez). */
  readonly load: () => Promise<AuditCheckpoint | null>;
  readonly save: (checkpoint: AuditCheckpoint) => Promise<void>;
  /** Página de eventos con `seq > afterSeq`. */
  readonly fetchPage: (afterSeq: number) => Promise<AuditPage>;
  readonly now: () => number;
}

/** Lee el punto de control guardado; si está dañado, se trata como si no hubiera ninguno. */
export function parseStoredCheckpoint(raw: string | null): AuditCheckpoint | null {
  if (raw === null) {
    return null;
  }
  try {
    const parsed = AuditCheckpointSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function witnessAudit(orgId: string, deps: AuditWitnessDeps): Promise<AuditWitnessStatus> {
  const stored = await deps.load();
  // Un punto de control de otra organización (se salió y se unió a otra) no sirve aquí.
  const sameOrg = stored !== null && stored.orgId === orgId;
  const anchor: AuditAnchor = sameOrg ? { seq: stored.seq, hash: stored.hash } : AUDIT_GENESIS_ANCHOR;
  const events = await collectAuditEvents(deps.fetchPage, Math.max(0, anchor.seq - 1));
  const report = verifyAuditExtension(orgId, anchor, events);
  const checkedAt = deps.now();
  if (!report.ok) {
    return { state: 'tampered', seq: report.anchorMismatchSeq ?? report.brokenAtSeq ?? anchor.seq, checkedAt };
  }
  if (!sameOrg || report.tip.seq > anchor.seq) {
    await deps.save(auditCheckpointFrom(orgId, report.tip, checkedAt));
  }
  return { state: 'intact', seq: report.tip.seq, checkedAt };
}

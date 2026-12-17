/**
 * Verificación independiente de la auditoría desde la consola (núcleo puro). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * La consola NO se fía del `/verify` del relay: descarga la cadena completa y la recalcula con el
 * mismo algoritmo compartido (`@tapkeypass/shared-crypto`). Además:
 * - Si la cadena está sana, ofrece su último eslabón como **punto de control** descargable.
 * - Si se le entrega un punto de control guardado antes, comprueba que la cadena actual sigue
 *   pasando por él (no se reescribió nada anterior ni se borraron los últimos eventos).
 */
import { verifyAuditChain, auditCheckpointFrom } from '@tapkeypass/shared-crypto';
import { AuditCheckpointSchema, type AuditCheckpoint, type AuditEvent } from '@tapkeypass/shared-types';

export type AuditStatus = 'intact' | 'broken' | 'checkpoint_mismatch';

export interface AuditReport {
  readonly status: AuditStatus;
  readonly checked: number;
  readonly brokenAtSeq: number | null;
  readonly mismatchAtSeq: number | null;
  /** Último eslabón comprobado; solo es un punto de control fiable si `status` es `intact`. */
  readonly tip: { readonly seq: number; readonly hash: string };
}

export function buildAuditReport(orgId: string, events: readonly AuditEvent[], checkpoint: AuditCheckpoint | null = null): AuditReport {
  const report = verifyAuditChain(orgId, events, checkpoint ? [{ seq: checkpoint.seq, hash: checkpoint.hash }] : []);
  const status: AuditStatus =
    report.brokenAtSeq !== null ? 'broken' : report.anchorMismatchSeq !== null ? 'checkpoint_mismatch' : 'intact';
  return {
    status,
    checked: report.checked,
    brokenAtSeq: report.brokenAtSeq,
    mismatchAtSeq: report.anchorMismatchSeq,
    tip: report.tip,
  };
}

/** Punto de control portátil a partir de un informe sano (o `null` si la cadena no lo está). */
export function checkpointFromReport(orgId: string, report: AuditReport, savedAt: number): AuditCheckpoint | null {
  return report.status === 'intact' ? auditCheckpointFrom(orgId, report.tip, savedAt) : null;
}

export type CheckpointParseResult =
  | { readonly ok: true; readonly checkpoint: AuditCheckpoint }
  | { readonly ok: false; readonly reason: 'invalid' | 'other_org' };

/** Tamaño máximo de un archivo de punto de control (es un JSON de unos 200 bytes). */
export const CHECKPOINT_MAX_CHARS = 4_096;

/** Lee un archivo de punto de control que sube la persona (dato externo: se valida con Zod). */
export function parseCheckpointFile(text: string, orgId: string): CheckpointParseResult {
  if (text.length > CHECKPOINT_MAX_CHARS) {
    return { ok: false, reason: 'invalid' };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  const parsed = AuditCheckpointSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid' };
  }
  return parsed.data.orgId === orgId ? { ok: true, checkpoint: parsed.data } : { ok: false, reason: 'other_org' };
}

/** Nombre del archivo descargado: organización, número de evento y fecha (sin datos personales). */
export function checkpointFileName(checkpoint: AuditCheckpoint): string {
  const day = new Date(checkpoint.savedAt).toISOString().slice(0, 10);
  return `tapkeypass-auditoria-${checkpoint.orgId.slice(0, 8)}-${checkpoint.seq}-${day}.json`;
}

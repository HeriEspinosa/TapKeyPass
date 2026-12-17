/**
 * Verificación de la cadena de auditoría de una organización, fuera del relay (Fase 7c).
 * Autor: Ing. Heri Espinosa
 *
 * El relay encadena cada evento con el hash SHA-256 del anterior (Fase 7b). Este módulo permite
 * que OTROS comprueben esa cadena con el mismo algoritmo, sin fiarse de lo que el relay diga de
 * sí mismo:
 *
 * 1. `verifyAuditChain` (consola): recalcula la cadena completa desde el génesis y la compara con
 *    puntos de control guardados fuera del relay. Detecta eventos alterados, huecos, reordenación,
 *    historia reescrita (el hash de un punto de control deja de coincidir) y recortes (la cadena
 *    ya no llega hasta un punto de control).
 * 2. `verifyAuditExtension` (testigo en el teléfono): parte del último punto de control que vio el
 *    teléfono y comprueba que el relay sigue teniendo ese mismo evento y que los nuevos se
 *    enlazan a él. Es barato (solo descarga lo nuevo) y basta para notar una reescritura o un
 *    recorte de lo ya visto.
 *
 * Límite honesto: un relay malicioso podría mostrar historias distintas a clientes distintos.
 * Los puntos de control lo descubren en cuanto alguien compara el suyo con la cadena que recibe.
 */

import {
  ORGANIZATION_LIMITS,
  auditEventHashInput,
  type AuditCheckpoint,
  type AuditEvent,
} from '@tapkeypass/shared-types';
import { utf8ToBytes } from '../core/bytes.js';
import { hashSha256 } from '../core/kdf.js';

/** Eslabón de referencia: «el evento `seq` tenía este hash» (`seq = 0` es el génesis). */
export interface AuditAnchor {
  readonly seq: number;
  readonly hash: string;
}

export const AUDIT_GENESIS_ANCHOR: AuditAnchor = { seq: 0, hash: ORGANIZATION_LIMITS.AUDIT_GENESIS_HASH };

export interface AuditChainReport {
  /** `true` si la cadena enlaza bien y todos los puntos de control coinciden. */
  readonly ok: boolean;
  /** Eventos comprobados que enlazan bien desde el punto de partida. */
  readonly checked: number;
  /** Primer número de secuencia donde la cadena se rompe, o `null`. */
  readonly brokenAtSeq: number | null;
  /** Primer punto de control que no coincide o que la cadena ya no alcanza, o `null`. */
  readonly anchorMismatchSeq: number | null;
  /** Último eslabón comprobado (el nuevo punto de control si `ok`). */
  readonly tip: AuditAnchor;
}

/** Una página de eventos, tal como la sirve el relay. */
export interface AuditPage {
  readonly events: readonly AuditEvent[];
  readonly nextAfterSeq: number | null;
}

/** Tope de páginas al descargar una cadena (200 eventos por página → 200 000 eventos). */
const MAX_AUDIT_PAGES = 1_000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Hash SHA-256 (hexadecimal) del texto canónico de un evento. */
export function auditEventHash(orgId: string, event: Omit<AuditEvent, 'hash'>): string {
  return toHex(hashSha256(utf8ToBytes(auditEventHashInput(orgId, event))));
}

/** ¿El evento coincide con su propio hash? */
function isSelfConsistent(orgId: string, event: AuditEvent): boolean {
  const { hash, ...unsigned } = event;
  return auditEventHash(orgId, unsigned) === hash;
}

interface Walk {
  readonly checked: number;
  readonly brokenAtSeq: number | null;
  readonly tip: AuditAnchor;
  readonly hashes: ReadonlyMap<number, string>;
}

/** Recorre los eventos desde `start` y se detiene en el primer eslabón que no enlaza. */
function walk(orgId: string, start: AuditAnchor, events: readonly AuditEvent[]): Walk {
  const hashes = new Map<number, string>([[start.seq, start.hash]]);
  let tip = start;
  let checked = 0;
  for (const event of events) {
    if (event.seq !== tip.seq + 1 || event.prevHash !== tip.hash || !isSelfConsistent(orgId, event)) {
      return { checked, brokenAtSeq: tip.seq + 1, tip, hashes };
    }
    tip = { seq: event.seq, hash: event.hash };
    hashes.set(event.seq, event.hash);
    checked += 1;
  }
  return { checked, brokenAtSeq: null, tip, hashes };
}

/**
 * Verifica la cadena completa (debe empezar en `seq = 1`) y, si se dan, los puntos de control.
 * Un punto de control más allá del final de una cadena sana significa que se borraron eventos.
 */
export function verifyAuditChain(
  orgId: string,
  events: readonly AuditEvent[],
  anchors: readonly AuditAnchor[] = [],
): AuditChainReport {
  const result = walk(orgId, AUDIT_GENESIS_ANCHOR, events);
  let anchorMismatchSeq: number | null = null;
  for (const anchor of [...anchors].sort((a, b) => a.seq - b.seq)) {
    const known = result.hashes.get(anchor.seq);
    const unreachable = known === undefined && result.brokenAtSeq === null;
    if ((known !== undefined && known !== anchor.hash) || unreachable) {
      anchorMismatchSeq = anchor.seq;
      break;
    }
  }
  return {
    ok: result.brokenAtSeq === null && anchorMismatchSeq === null,
    checked: result.checked,
    brokenAtSeq: result.brokenAtSeq,
    anchorMismatchSeq,
    tip: result.tip,
  };
}

/**
 * Comprobación incremental de un testigo. `events` debe empezar en el propio evento del punto de
 * control (`anchor.seq`), salvo que el punto de control sea el génesis (entonces, en `seq = 1`).
 */
export function verifyAuditExtension(orgId: string, anchor: AuditAnchor, events: readonly AuditEvent[]): AuditChainReport {
  const mismatch = (): AuditChainReport => ({
    ok: false,
    checked: 0,
    brokenAtSeq: null,
    anchorMismatchSeq: anchor.seq,
    tip: anchor,
  });
  if (anchor.seq === 0) {
    return anchor.hash === AUDIT_GENESIS_ANCHOR.hash ? verifyAuditChain(orgId, events) : mismatch();
  }
  const [anchored, ...newer] = events;
  if (!anchored || anchored.seq !== anchor.seq || anchored.hash !== anchor.hash || !isSelfConsistent(orgId, anchored)) {
    return mismatch();
  }
  const result = walk(orgId, anchor, newer);
  return {
    ok: result.brokenAtSeq === null,
    checked: result.checked,
    brokenAtSeq: result.brokenAtSeq,
    anchorMismatchSeq: null,
    tip: result.tip,
  };
}

/** Descarga todas las páginas a partir de `afterSeq` (para verificar hace falta la cadena entera). */
export async function collectAuditEvents(
  fetchPage: (afterSeq: number) => Promise<AuditPage>,
  afterSeq = 0,
): Promise<AuditEvent[]> {
  const events: AuditEvent[] = [];
  let cursor: number | null = afterSeq;
  for (let page = 0; cursor !== null && page < MAX_AUDIT_PAGES; page += 1) {
    const result: AuditPage = await fetchPage(cursor);
    events.push(...result.events);
    cursor = result.nextAfterSeq;
  }
  return events;
}

/** Punto de control portátil (archivo JSON) a partir de un eslabón comprobado. */
export function auditCheckpointFrom(orgId: string, tip: AuditAnchor, savedAt: number): AuditCheckpoint {
  return { format: 'tapkeypass-audit-checkpoint', v: 1, orgId, seq: tip.seq, hash: tip.hash, savedAt };
}

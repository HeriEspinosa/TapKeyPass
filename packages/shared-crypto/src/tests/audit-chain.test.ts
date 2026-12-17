/**
 * Pruebas de la verificación de auditoría fuera del relay (Fase 7c).
 * Autor: Ing. Heri Espinosa
 *
 * Escenarios (cada uno es un ataque o accidente que el anclaje debe delatar):
 * 1. Cadena sana: enlaza y el punto de control coincide.
 * 2. Evento alterado sin recalcular: se rompe en ese evento.
 * 3. Historia REESCRITA y recalculada entera: la cadena en sí parece sana, pero el punto de
 *    control guardado fuera ya no coincide (esto es lo que la Fase 7b sola no podía ver).
 * 4. Recorte: se borran los últimos eventos; la cadena ya no alcanza el punto de control.
 * 5. Testigo incremental: acepta lo nuevo que se enlaza, delata la reescritura del evento visto y
 *    el recorte por debajo del testigo.
 * 6. Descarga paginada y punto de control portátil.
 */

import {
  ORGANIZATION_LIMITS,
  type AuditActor,
  type AuditCheckpoint,
  type AuditEvent,
} from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  AUDIT_GENESIS_ANCHOR,
  auditCheckpointFrom,
  auditEventHash,
  collectAuditEvents,
  verifyAuditChain,
  verifyAuditExtension,
  type AuditAnchor,
} from '../index.js';

const ORG_ID = '7f3a1a3e-4b9e-4d5c-9a63-2b7c1d9e8f10';
const OPERATOR: AuditActor = { type: 'operator' };

function eventId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** Construye una cadena válida de `count` eventos (opcionalmente con otro detalle, para reescribir). */
function buildChain(count: number, detailPrefix = 'v'): AuditEvent[] {
  const events: AuditEvent[] = [];
  let previous: AuditAnchor = AUDIT_GENESIS_ANCHOR;
  for (let seq = 1; seq <= count; seq += 1) {
    const unsigned: Omit<AuditEvent, 'hash'> = {
      eventId: eventId(seq),
      seq,
      at: 1_800_000_000_000 + seq,
      actor: seq % 2 === 0 ? { type: 'sso', ref: 'c'.repeat(32) } : OPERATOR,
      action: 'invite_created',
      targetMemberId: null,
      targetDeviceId: null,
      detail: `${detailPrefix}${seq}`,
      prevHash: previous.hash,
    };
    const hash = auditEventHash(ORG_ID, unsigned);
    events.push({ ...unsigned, hash });
    previous = { seq, hash };
  }
  return events;
}

function anchorOf(event: AuditEvent): AuditAnchor {
  return { seq: event.seq, hash: event.hash };
}

describe('verificación completa con puntos de control', () => {
  const chain = buildChain(6);
  const third = chain[2];
  if (!third) {
    throw new Error('Cadena de prueba incompleta.');
  }

  it('una cadena sana enlaza y coincide con su punto de control', () => {
    const report = verifyAuditChain(ORG_ID, chain, [anchorOf(third), AUDIT_GENESIS_ANCHOR]);
    expect(report).toMatchObject({ ok: true, checked: 6, brokenAtSeq: null, anchorMismatchSeq: null });
    expect(report.tip.seq).toBe(6);
  });

  it('un evento alterado sin recalcular rompe la cadena en ese punto', () => {
    const altered = chain.map((event) => (event.seq === 4 ? { ...event, detail: 'manipulado' } : event));
    expect(verifyAuditChain(ORG_ID, altered)).toMatchObject({ ok: false, checked: 3, brokenAtSeq: 4 });
  });

  it('una historia reescrita y recalculada entera solo se delata con el punto de control', () => {
    const rewritten = buildChain(6, 'otro');
    expect(verifyAuditChain(ORG_ID, rewritten).ok).toBe(true);
    expect(verifyAuditChain(ORG_ID, rewritten, [anchorOf(third)])).toMatchObject({
      ok: false,
      brokenAtSeq: null,
      anchorMismatchSeq: 3,
    });
  });

  it('borrar los últimos eventos deja la cadena por debajo del punto de control', () => {
    const last = chain[5];
    if (!last) {
      throw new Error('Cadena de prueba incompleta.');
    }
    expect(verifyAuditChain(ORG_ID, chain.slice(0, 4), [anchorOf(last)])).toMatchObject({
      ok: false,
      brokenAtSeq: null,
      anchorMismatchSeq: 6,
    });
  });

  it('la cadena de otra organización no verifica', () => {
    expect(verifyAuditChain('00000000-0000-4000-8000-000000000000', chain)).toMatchObject({ ok: false, brokenAtSeq: 1 });
  });
});

describe('testigo incremental', () => {
  const chain = buildChain(8);
  const witnessed = chain[4];
  if (!witnessed) {
    throw new Error('Cadena de prueba incompleta.');
  }
  const anchor = anchorOf(witnessed);

  it('acepta los eventos nuevos que se enlazan con el evento ya visto', () => {
    const report = verifyAuditExtension(ORG_ID, anchor, chain.slice(4));
    expect(report).toMatchObject({ ok: true, checked: 3, anchorMismatchSeq: null });
    expect(report.tip).toEqual(anchorOf(chain[7] ?? witnessed));
  });

  it('sin eventos nuevos, basta con que el evento visto siga igual', () => {
    expect(verifyAuditExtension(ORG_ID, anchor, chain.slice(4, 5))).toMatchObject({ ok: true, checked: 0, tip: anchor });
  });

  it('delata la reescritura del evento visto y el recorte por debajo del testigo', () => {
    const rewritten = buildChain(8, 'otro');
    expect(verifyAuditExtension(ORG_ID, anchor, rewritten.slice(4))).toMatchObject({ ok: false, anchorMismatchSeq: 5 });
    expect(verifyAuditExtension(ORG_ID, anchor, [])).toMatchObject({ ok: false, anchorMismatchSeq: 5 });
  });

  it('delata un evento nuevo que no se enlaza', () => {
    const broken = chain.slice(4).map((event) => (event.seq === 7 ? { ...event, prevHash: 'f'.repeat(64) } : event));
    expect(verifyAuditExtension(ORG_ID, anchor, broken)).toMatchObject({ ok: false, brokenAtSeq: 7 });
  });

  it('desde el génesis equivale a la verificación completa', () => {
    expect(verifyAuditExtension(ORG_ID, AUDIT_GENESIS_ANCHOR, chain)).toMatchObject({ ok: true, checked: 8 });
    expect(verifyAuditExtension(ORG_ID, { seq: 0, hash: 'f'.repeat(64) }, chain)).toMatchObject({
      ok: false,
      anchorMismatchSeq: 0,
    });
  });
});

describe('descarga paginada y punto de control', () => {
  it('recorre todas las páginas hasta que el relay no da cursor', async () => {
    const chain = buildChain(5);
    const requested: number[] = [];
    const events = await collectAuditEvents(async (afterSeq) => {
      requested.push(afterSeq);
      const page = chain.filter((event) => event.seq > afterSeq).slice(0, 2);
      const last = page.at(-1);
      return { events: page, nextAfterSeq: page.length === 2 && last ? last.seq : null };
    });
    expect(events.map((event) => event.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(requested).toEqual([0, 2, 4]);
  });

  it('el punto de control portátil conserva el eslabón y la organización', () => {
    const checkpoint: AuditCheckpoint = auditCheckpointFrom(ORG_ID, { seq: 3, hash: 'a'.repeat(64) }, 1_800_000_000_000);
    expect(checkpoint).toEqual({
      format: 'tapkeypass-audit-checkpoint',
      v: 1,
      orgId: ORG_ID,
      seq: 3,
      hash: 'a'.repeat(64),
      savedAt: 1_800_000_000_000,
    });
    expect(AUDIT_GENESIS_ANCHOR.hash).toBe(ORGANIZATION_LIMITS.AUDIT_GENESIS_HASH);
  });
});

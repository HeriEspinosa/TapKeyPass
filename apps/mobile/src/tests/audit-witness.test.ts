/**
 * Pruebas del testigo de auditoría del teléfono (Fase 7c).
 * Autor: Ing. Heri Espinosa
 *
 * Escenarios con un relay simulado que sirve páginas de una cadena:
 * 1. Primera vez: comprueba desde el génesis y guarda el último eslabón.
 * 2. Después: solo pide lo nuevo (desde el evento ya visto) y avanza el punto de control.
 * 3. El relay reescribe la historia: alerta y el punto de control antiguo NO se sobrescribe.
 * 4. El relay borra los últimos eventos: alerta.
 * 5. Punto de control de otra organización o dañado: se empieza de cero sin falsas alarmas.
 */

import { AUDIT_GENESIS_ANCHOR, auditEventHash, type AuditPage } from '@tapkeypass/shared-crypto';
import type { AuditCheckpoint, AuditEvent } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { parseStoredCheckpoint, witnessAudit } from '../core/audit-witness.js';

const ORG_ID = '7f3a1a3e-4b9e-4d5c-9a63-2b7c1d9e8f10';
const NOW = 1_800_000_000_000;

function chain(count: number, detail = 'v'): AuditEvent[] {
  const events: AuditEvent[] = [];
  let previous = AUDIT_GENESIS_ANCHOR;
  for (let seq = 1; seq <= count; seq += 1) {
    const unsigned: Omit<AuditEvent, 'hash'> = {
      eventId: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
      seq,
      at: NOW + seq,
      actor: { type: 'operator' },
      action: 'invite_created',
      targetMemberId: null,
      targetDeviceId: null,
      detail: `${detail}${seq}`,
      prevHash: previous.hash,
    };
    const hash = auditEventHash(ORG_ID, unsigned);
    events.push({ ...unsigned, hash });
    previous = { seq, hash };
  }
  return events;
}

/** Relay simulado (páginas de 2) y almacén del teléfono en memoria. */
function harness(initial: AuditCheckpoint | null = null) {
  let events: AuditEvent[] = [];
  let stored = initial;
  const requested: number[] = [];
  const deps = {
    load: async () => stored,
    save: async (checkpoint: AuditCheckpoint) => {
      stored = checkpoint;
    },
    fetchPage: async (afterSeq: number): Promise<AuditPage> => {
      requested.push(afterSeq);
      const page = events.filter((event) => event.seq > afterSeq).slice(0, 2);
      const last = page.at(-1);
      return { events: page, nextAfterSeq: page.length === 2 && last ? last.seq : null };
    },
    now: () => NOW,
  };
  return {
    deps,
    requested,
    serve: (next: AuditEvent[]) => {
      events = next;
    },
    stored: () => stored,
  };
}

describe('testigo de auditoría del teléfono', () => {
  it('la primera vez comprueba desde el génesis y guarda el último eslabón', async () => {
    const h = harness();
    h.serve(chain(3));
    expect(await witnessAudit(ORG_ID, h.deps)).toEqual({ state: 'intact', seq: 3, checkedAt: NOW });
    expect(h.stored()).toMatchObject({ orgId: ORG_ID, seq: 3, hash: chain(3)[2]?.hash });
    expect(h.requested[0]).toBe(0);
  });

  it('después solo pide lo nuevo y avanza el punto de control', async () => {
    const h = harness();
    h.serve(chain(3));
    await witnessAudit(ORG_ID, h.deps);
    h.requested.length = 0;
    h.serve(chain(6));
    expect(await witnessAudit(ORG_ID, h.deps)).toMatchObject({ state: 'intact', seq: 6 });
    expect(h.requested[0]).toBe(2);
    expect(h.stored()?.seq).toBe(6);
  });

  it('si el relay reescribe la historia, alerta y conserva el punto de control antiguo', async () => {
    const h = harness();
    h.serve(chain(4));
    await witnessAudit(ORG_ID, h.deps);
    const before = h.stored();
    h.serve(chain(6, 'reescrito'));
    expect(await witnessAudit(ORG_ID, h.deps)).toMatchObject({ state: 'tampered', seq: 4 });
    expect(h.stored()).toEqual(before);
    // Sigue alertando en cada comprobación.
    expect((await witnessAudit(ORG_ID, h.deps)).state).toBe('tampered');
  });

  it('si el relay borra los últimos eventos, alerta', async () => {
    const h = harness();
    h.serve(chain(5));
    await witnessAudit(ORG_ID, h.deps);
    h.serve(chain(3));
    expect(await witnessAudit(ORG_ID, h.deps)).toMatchObject({ state: 'tampered', seq: 5 });
  });

  it('un punto de control de otra organización o dañado no provoca falsas alarmas', async () => {
    const foreign: AuditCheckpoint = {
      format: 'tapkeypass-audit-checkpoint',
      v: 1,
      orgId: '00000000-0000-4000-8000-000000000000',
      seq: 9,
      hash: 'f'.repeat(64),
      savedAt: NOW,
    };
    const h = harness(foreign);
    h.serve(chain(2));
    expect(await witnessAudit(ORG_ID, h.deps)).toMatchObject({ state: 'intact', seq: 2 });
    expect(h.stored()?.orgId).toBe(ORG_ID);
    expect(parseStoredCheckpoint('{"roto":')).toBeNull();
    expect(parseStoredCheckpoint(null)).toBeNull();
    expect(parseStoredCheckpoint(JSON.stringify(foreign))).toEqual(foreign);
  });
});

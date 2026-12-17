/**
 * Fase 7b: organizaciones con repositorios en memoria y cadena de auditoría (núcleo puro).
 * Autor: Ing. Heri Espinosa
 *
 * - Ejecuta la batería compartida de organizaciones (`support/organization-suite.ts`).
 * - Comprueba que la cadena de auditoría detecta un evento alterado, uno borrado, un orden
 *   cambiado y una cadena copiada de otra organización.
 */

import { randomUuid } from '@tapkeypass/shared-crypto';
import { describe, expect, it } from 'vitest';
import { buildAuditEvent, verifyAuditChain } from '../core/organization/audit-chain.js';
import { createMemoryMailboxRepositories } from '../infrastructure/mailbox/memory-repositories.js';
import { createMemoryOrganizationRepositories } from '../infrastructure/organization/memory-repositories.js';
import { defineOrganizationSuite } from './support/organization-suite.js';

const NOW = Date.UTC(2026, 11, 17, 12, 0);

defineOrganizationSuite('organizaciones en memoria', () => ({
  mailbox: createMemoryMailboxRepositories(),
  organizations: createMemoryOrganizationRepositories(),
}));

describe('cadena de auditoría', () => {
  const ORG_ID = '5f0c2d1e-8a7b-4c3d-9e2f-1a0b9c8d7e6f';

  function chainOf(count: number) {
    const events = [];
    let previous: { seq: number; hash: string } | null = null;
    for (let index = 0; index < count; index += 1) {
      const event = buildAuditEvent(ORG_ID, previous, {
        eventId: randomUuid(),
        at: NOW + index,
        actor: { type: 'operator' },
        action: 'invite_created',
        detail: 'member',
      });
      events.push(event);
      previous = { seq: event.seq, hash: event.hash };
    }
    return events;
  }

  it('detecta un evento alterado, uno borrado o un orden cambiado', () => {
    const events = chainOf(4);
    expect(verifyAuditChain(ORG_ID, events)).toEqual({ ok: true, checked: 4, brokenAtSeq: null });

    const altered = events.map((event) => (event.seq === 2 ? { ...event, detail: 'owner' } : event));
    expect(verifyAuditChain(ORG_ID, altered)).toMatchObject({ ok: false, brokenAtSeq: 2 });

    const withoutThird = events.filter((event) => event.seq !== 3);
    expect(verifyAuditChain(ORG_ID, withoutThird)).toMatchObject({ ok: false, brokenAtSeq: 3 });

    const [first, second, ...rest] = events;
    if (!first || !second) {
      throw new Error('Cadena incompleta');
    }
    expect(verifyAuditChain(ORG_ID, [second, first, ...rest])).toMatchObject({ ok: false, brokenAtSeq: 1 });
    // La misma cadena no vale para otra organización.
    expect(verifyAuditChain('00000000-0000-4000-8000-000000000000', events)).toMatchObject({ ok: false, brokenAtSeq: 1 });
  });
});

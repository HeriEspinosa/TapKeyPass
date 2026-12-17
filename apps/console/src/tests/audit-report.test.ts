/**
 * Verificación independiente de la auditoría en la consola, permisos por rol y errores.
 * Autor: Ing. Heri Espinosa
 *
 * - Cadena íntegra → punto de control descargable; rota o con punto de control que no coincide →
 *   ninguno.
 * - Archivos de punto de control: válidos, de otra organización, mal formados o demasiado grandes.
 * - El administrador asigna solo miembros y lectores; el auditor, nada.
 * - Los códigos del relay se traducen a claves de texto conocidas.
 */
import { AUDIT_GENESIS_ANCHOR, auditEventHash } from '@tapkeypass/shared-crypto';
import type { AuditEvent } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  buildAuditReport,
  checkpointFileName,
  checkpointFromReport,
  parseCheckpointFile,
  CHECKPOINT_MAX_CHARS,
} from '../core/audit-report';
import { canManageMember, capabilitiesFor } from '../core/capabilities';
import { errorKeyFor } from '../core/relay-errors';

const ORG_ID = '7f3a1a3e-4b9e-4d5c-9a63-2b7c1d9e8f10';

function chain(count: number, detail = 'v'): AuditEvent[] {
  const events: AuditEvent[] = [];
  let previous = AUDIT_GENESIS_ANCHOR;
  for (let seq = 1; seq <= count; seq += 1) {
    const unsigned: Omit<AuditEvent, 'hash'> = {
      eventId: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
      seq,
      at: 1_800_000_000_000 + seq,
      actor: { type: 'sso', ref: 'd'.repeat(32) },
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

describe('informe de auditoría', () => {
  it('una cadena íntegra da un punto de control que sigue coincidiendo cuando la cadena crece', () => {
    const events = chain(4);
    const report = buildAuditReport(ORG_ID, events);
    expect(report).toMatchObject({ status: 'intact', checked: 4 });
    const checkpoint = checkpointFromReport(ORG_ID, report, Date.UTC(2026, 11, 18));
    expect(checkpoint).toMatchObject({ seq: 4, hash: events[3]?.hash });
    expect(checkpoint ? checkpointFileName(checkpoint) : '').toBe('tapkeypass-auditoria-7f3a1a3e-4-2026-12-18.json');
    // La cadena crece de forma legítima (quinto eslabón enlazado al cuarto): el punto de control sigue valiendo.
    expect(buildAuditReport(ORG_ID, chain(5), checkpoint)).toMatchObject({ status: 'intact', checked: 5 });
  });

  it('una historia reescrita no coincide con el punto de control y no da uno nuevo', () => {
    const original = buildAuditReport(ORG_ID, chain(4));
    const checkpoint = checkpointFromReport(ORG_ID, original, 1);
    const rewritten = buildAuditReport(ORG_ID, chain(6, 'otro'), checkpoint);
    expect(rewritten).toMatchObject({ status: 'checkpoint_mismatch', mismatchAtSeq: 4 });
    expect(checkpointFromReport(ORG_ID, rewritten, 1)).toBeNull();
  });

  it('lee archivos de punto de control con validación estricta', () => {
    const checkpoint = checkpointFromReport(ORG_ID, buildAuditReport(ORG_ID, chain(2)), 1);
    const text = JSON.stringify(checkpoint);
    expect(parseCheckpointFile(text, ORG_ID)).toEqual({ ok: true, checkpoint });
    expect(parseCheckpointFile(text, '00000000-0000-4000-8000-000000000000')).toEqual({ ok: false, reason: 'other_org' });
    expect(parseCheckpointFile('{"format":"otro"}', ORG_ID)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseCheckpointFile('no es json', ORG_ID)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseCheckpointFile(' '.repeat(CHECKPOINT_MAX_CHARS + 1), ORG_ID)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('permisos por rol de consola', () => {
  it('el administrador gestiona miembros y lectores; el auditor solo lee', () => {
    const admin = capabilitiesFor('admin');
    expect(admin).toEqual({ canWrite: true, assignableRoles: ['member', 'viewer'] });
    expect(canManageMember(admin, 'member')).toBe(true);
    expect(canManageMember(admin, 'owner')).toBe(false);
    expect(canManageMember(admin, 'admin')).toBe(false);
    const auditor = capabilitiesFor('auditor');
    expect(auditor.canWrite).toBe(false);
    expect(canManageMember(auditor, 'viewer')).toBe(false);
  });

  it('traduce los códigos del relay y usa un texto genérico para el resto', () => {
    expect(errorKeyFor('ORG_PERMISSION_DENIED')).toBe('permissionDenied');
    expect(errorKeyFor('CONSOLE_SESSION_INVALID')).toBe('sessionExpired');
    expect(errorKeyFor('<script>')).toBe('unexpected');
  });
});

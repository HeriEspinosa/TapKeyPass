/**
 * Pruebas de los contratos de la consola con SSO y del anclaje de auditoría (Fase 7c).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Emisores OIDC: solo `https`, o `http` hacia esta misma máquina; nunca con credenciales,
 *   consulta ni fragmento (evita peticiones a destinos arbitrarios).
 * - Concesiones: correos normalizados en minúsculas, grupos sin caracteres de control y sin
 *   repetidas; al menos una y como mucho 50.
 * - ID token con forma de JWT compacto y token de sesión de 256 bits.
 * - Actor `sso` de la auditoría: su referencia entra en el texto canónico y los eventos de
 *   miembros y del operador conservan exactamente el mismo texto que en la Fase 7b.
 * - Punto de control: formato, versión y `seq = 0` para el génesis.
 */

import { describe, expect, it } from 'vitest';
import {
  AuditActorSchema,
  AuditCheckpointSchema,
  ConsoleSessionRequestSchema,
  ConsoleSessionTokenSchema,
  ORGANIZATION_LIMITS,
  OrgSsoConfigSchema,
  auditEventHashInput,
  isAllowedIdentityProviderUrl,
  type AuditEvent,
} from '../index.js';

const ORG_ID = '7f3a1a3e-4b9e-4d5c-9a63-2b7c1d9e8f10';
const REF = 'a'.repeat(32);

describe('emisores OIDC permitidos', () => {
  it('acepta https y http solo hacia esta máquina', () => {
    expect(isAllowedIdentityProviderUrl('https://login.example.com/realms/acme')).toBe(true);
    expect(isAllowedIdentityProviderUrl('http://127.0.0.1:9000')).toBe(true);
    expect(isAllowedIdentityProviderUrl('http://localhost:9000/idp')).toBe(true);
    expect(isAllowedIdentityProviderUrl('http://[::1]:9000')).toBe(true);
  });

  it('rechaza http remoto, otros esquemas, credenciales, consulta y fragmento', () => {
    for (const value of [
      'http://login.example.com',
      'http://10.0.0.5',
      'ftp://login.example.com',
      'https://user:pass@login.example.com',
      'https://login.example.com/?tenant=x',
      'https://login.example.com/#x',
      'no es una url',
    ]) {
      expect(isAllowedIdentityProviderUrl(value), value).toBe(false);
    }
  });
});

describe('configuración SSO de una organización', () => {
  const base = {
    issuer: 'https://login.example.com',
    clientId: 'tapkeypass-console',
    grants: [{ kind: 'email', value: '  Ana@Example.COM ', role: 'admin' }],
  };

  it('normaliza correos y pone `groups` como claim por defecto', () => {
    const parsed = OrgSsoConfigSchema.parse(base);
    expect(parsed.grants[0]).toEqual({ kind: 'email', value: 'ana@example.com', role: 'admin' });
    expect(parsed.groupsClaim).toBe('groups');
  });

  it('rechaza concesiones vacías, repetidas o con roles desconocidos', () => {
    expect(OrgSsoConfigSchema.safeParse({ ...base, grants: [] }).success).toBe(false);
    expect(
      OrgSsoConfigSchema.safeParse({
        ...base,
        grants: [
          { kind: 'email', value: 'ana@example.com', role: 'admin' },
          { kind: 'email', value: 'ANA@example.com', role: 'auditor' },
        ],
      }).success,
    ).toBe(false);
    expect(
      OrgSsoConfigSchema.safeParse({ ...base, grants: [{ kind: 'group', value: 'ti', role: 'owner' }] }).success,
    ).toBe(false);
  });

  it('rechaza grupos con caracteres de control y client_id con espacios', () => {
    const controlChar = String.fromCharCode(7);
    expect(
      OrgSsoConfigSchema.safeParse({ ...base, grants: [{ kind: 'group', value: `ti${controlChar}`, role: 'admin' }] })
        .success,
    ).toBe(false);
    expect(OrgSsoConfigSchema.safeParse({ ...base, clientId: 'mi consola' }).success).toBe(false);
    expect(OrgSsoConfigSchema.safeParse({ ...base, issuer: 'http://idp.example.com' }).success).toBe(false);
  });
});

describe('sesión de consola', () => {
  it('el ID token debe tener forma de JWT compacto y un tamaño acotado', () => {
    expect(ConsoleSessionRequestSchema.safeParse({ idToken: 'aaa.bbb.ccc' }).success).toBe(true);
    expect(ConsoleSessionRequestSchema.safeParse({ idToken: 'aaa.bbb.' }).success).toBe(false);
    expect(ConsoleSessionRequestSchema.safeParse({ idToken: 'aaa.bbb' }).success).toBe(false);
    expect(ConsoleSessionRequestSchema.safeParse({ idToken: `${'a'.repeat(16_384)}.b.c` }).success).toBe(false);
  });

  it('el token de sesión tiene 256 bits en base64url', () => {
    expect(ConsoleSessionTokenSchema.safeParse('A'.repeat(43)).success).toBe(true);
    expect(ConsoleSessionTokenSchema.safeParse('A'.repeat(42)).success).toBe(false);
    expect(ConsoleSessionTokenSchema.safeParse(`${'A'.repeat(42)}+`).success).toBe(false);
  });
});

describe('auditoría con actor SSO', () => {
  const base: Omit<AuditEvent, 'hash'> = {
    eventId: '0b8d4c2e-6a1f-4e3b-8c7d-5f9a2b1c3d4e',
    seq: 1,
    at: 1_800_000_000_000,
    actor: { type: 'operator' },
    action: 'org_created',
    targetMemberId: null,
    targetDeviceId: null,
    detail: 'teams',
    prevHash: ORGANIZATION_LIMITS.AUDIT_GENESIS_HASH,
  };

  it('el texto canónico de miembros y operador no cambia respecto a la Fase 7b', () => {
    expect(auditEventHashInput(ORG_ID, base)).toBe(
      `TAPKEYPASS-AUDIT-V1|${ORG_ID}|${base.eventId}|1|1800000000000|operator||org_created|||teams|${'0'.repeat(64)}`,
    );
    const memberId = '11111111-1111-4111-8111-111111111111';
    expect(auditEventHashInput(ORG_ID, { ...base, actor: { type: 'member', memberId } })).toContain(
      `|member|${memberId}|`,
    );
  });

  it('la referencia SSO entra en el texto y dos personas distintas no comparten texto', () => {
    const first = auditEventHashInput(ORG_ID, { ...base, actor: { type: 'sso', ref: REF } });
    const second = auditEventHashInput(ORG_ID, { ...base, actor: { type: 'sso', ref: 'b'.repeat(32) } });
    expect(first).toContain(`|sso|${REF}|`);
    expect(first).not.toBe(second);
  });

  it('la referencia es hexadecimal de 128 bits', () => {
    expect(AuditActorSchema.safeParse({ type: 'sso', ref: REF }).success).toBe(true);
    expect(AuditActorSchema.safeParse({ type: 'sso', ref: 'ana@example.com' }).success).toBe(false);
  });
});

describe('punto de control de auditoría', () => {
  it('acepta el génesis (seq 0) y rechaza otro formato o versión', () => {
    const checkpoint = {
      format: 'tapkeypass-audit-checkpoint',
      v: 1,
      orgId: ORG_ID,
      seq: 0,
      hash: ORGANIZATION_LIMITS.AUDIT_GENESIS_HASH,
      savedAt: 1_800_000_000_000,
    };
    expect(AuditCheckpointSchema.safeParse(checkpoint).success).toBe(true);
    expect(AuditCheckpointSchema.safeParse({ ...checkpoint, v: 2 }).success).toBe(false);
    expect(AuditCheckpointSchema.safeParse({ ...checkpoint, format: 'otro' }).success).toBe(false);
    expect(AuditCheckpointSchema.safeParse({ ...checkpoint, hash: 'xyz' }).success).toBe(false);
  });
});

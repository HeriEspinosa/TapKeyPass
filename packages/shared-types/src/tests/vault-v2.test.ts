/**
 * Pruebas del modelo de bóveda v2 (espacios, unión discriminada y migración v1 → v2).
 * Autor: Ing. Heri Espinosa
 */

import { describe, expect, it } from 'vitest';
import {
  EncryptedVaultBackupSchema,
  VaultDocumentV2Schema,
  getServicePresetByKey,
  migrateVaultV1ToV2,
  type VaultDocument,
} from '../index.js';

const NOW = '2026-12-12T10:00:00.000Z';
const PERSONAL_ID = '11111111-1111-4111-8111-111111111111';

const V1: VaultDocument = {
  version: 1,
  vaultId: '22222222-2222-4222-8222-222222222222',
  revision: 4,
  updatedAt: '2026-01-01T00:00:00.000Z',
  entries: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      serviceName: 'GitHub',
      iconKey: 'github',
      accentColor: '#24292F',
      domain: 'github.com',
      username: 'dev@example.com',
      password: 'S3cret!Pass#2026',
      tags: ['code'],
      favorite: true,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-06-01T00:00:00.000Z',
    },
  ],
};

describe('Bóveda v2 — modelo y migración', () => {
  it('migra v1 a un espacio Personal conservando identificadores y fechas', () => {
    const v2 = migrateVaultV1ToV2(V1, {
      workspaceId: PERSONAL_ID,
      workspaceName: 'Personal',
      nowIso: NOW,
    });

    expect(VaultDocumentV2Schema.safeParse(v2).success).toBe(true);
    expect(v2.vaultId).toBe(V1.vaultId);
    expect(v2.revision).toBe(V1.revision + 1);
    expect(v2.workspaces).toHaveLength(1);
    expect(v2.workspaces[0]?.kind).toBe('personal');
    const item = v2.items[0];
    expect(item?.type).toBe('login');
    expect(item?.workspaceId).toBe(PERSONAL_ID);
    expect(item?.id).toBe(V1.entries[0]?.id);
    expect(item?.createdAt).toBe(V1.entries[0]?.createdAt);
  });

  it('rechaza elementos huérfanos, identificadores duplicados y endpoints sin HTTPS', () => {
    const v2 = migrateVaultV1ToV2(V1, {
      workspaceId: PERSONAL_ID,
      workspaceName: 'Personal',
      nowIso: NOW,
    });
    const orphan = {
      ...v2,
      items: [{ ...v2.items[0], workspaceId: '44444444-4444-4444-8444-444444444444' }],
    };
    expect(VaultDocumentV2Schema.safeParse(orphan).success).toBe(false);

    const duplicated = { ...v2, items: [v2.items[0], v2.items[0]] };
    expect(VaultDocumentV2Schema.safeParse(duplicated).success).toBe(false);

    const insecureApi = {
      ...v2,
      items: [
        {
          type: 'api_secret',
          id: '55555555-5555-4555-8555-555555555555',
          workspaceId: PERSONAL_ID,
          name: 'Stripe live',
          secret: 'sk_live_example',
          endpoint: 'http://api.example.com',
          tags: [],
          favorite: false,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    };
    expect(VaultDocumentV2Schema.safeParse(insecureApi).success).toBe(false);
  });

  it('acepta respaldos .tkpv v1 y v2 y rechaza formatos desconocidos', () => {
    const base = {
      kdf: 'ARGON2ID',
      kdfParams: { memoryKiB: 8_192, iterations: 2, parallelism: 1 },
      saltB64: 'A'.repeat(43),
      aead: 'XCHACHA20-POLY1305',
      nonceB64: 'B'.repeat(32),
      ciphertextB64: 'C'.repeat(40),
      exportedAt: NOW,
    };
    expect(EncryptedVaultBackupSchema.safeParse({ ...base, format: 'tapkeypass-vault-v1' }).success).toBe(true);
    expect(EncryptedVaultBackupSchema.safeParse({ ...base, format: 'tapkeypass-vault-v2' }).success).toBe(true);
    expect(EncryptedVaultBackupSchema.safeParse({ ...base, format: 'tapkeypass-vault-v9' }).success).toBe(false);
  });

  it('declara en el catálogo qué servicios ofrecen 2FA', () => {
    expect(getServicePresetByKey('github').supports2fa).toBe(true);
    expect(getServicePresetByKey('custom').supports2fa).toBe(false);
  });
});

describe('Origen HTTP del relay', () => {
  it('convierte ws/wss en http/https y rechaza otros esquemas', async () => {
    const { relayHttpOrigin } = await import('../index.js');
    expect(relayHttpOrigin('wss://relay.example.com/ws')).toBe('https://relay.example.com');
    expect(relayHttpOrigin('ws://192.168.1.25:8787/ws')).toBe('http://192.168.1.25:8787');
    expect(() => relayHttpOrigin('file:///etc/passwd')).toThrow();
    expect(() => relayHttpOrigin('no es url')).toThrow();
  });
});

/**
 * Pruebas del sellado de la bóveda v2 (Fase 3).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Ida y vuelta completa con varios espacios y los tres tipos de elemento.
 * - Que ninguna contraseña, nota ni secreto de API quede en texto plano en el sobre.
 * - Detección de borrado de elementos, de mezcla entre espacios y de clave raíz incorrecta.
 * - Rotación de la Clave de Espacio sin tocar los demás espacios.
 * - Respaldos `.tkpv` v2 e importación de respaldos v1.
 * - Consulta por rango de filtraciones: solo sale un prefijo de 5 caracteres.
 */

import {
  CryptoError,
  migrateVaultV1ToV2,
  type VaultDocument,
  type VaultDocumentV2,
} from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  WorkspaceKeyring,
  buildPasswordRangeQuery,
  countBreachesInRange,
  exportEncryptedVaultBackup,
  importEncryptedVaultBackup,
  isSealedVaultV2,
  randomBytes,
  sealVaultV2,
  unsealVaultV2,
} from '../index.js';

const NOW = '2026-12-12T10:00:00.000Z';
const PERSONAL = '11111111-1111-4111-8111-111111111111';
const CLIENT = '22222222-2222-4222-8222-222222222222';
const FAST_KDF = { memoryKiB: 8_192, iterations: 2, parallelism: 1 } as const;

function sampleVault(): VaultDocumentV2 {
  return {
    version: 2,
    vaultId: '33333333-3333-4333-8333-333333333333',
    revision: 7,
    updatedAt: NOW,
    workspaces: [
      { id: PERSONAL, name: 'Personal', color: '#1F6B4A', icon: 'person', kind: 'personal', createdAt: NOW, updatedAt: NOW },
      { id: CLIENT, name: 'Cliente Acme', color: '#C8F03C', icon: 'briefcase', kind: 'client', createdAt: NOW, updatedAt: NOW },
    ],
    items: [
      {
        type: 'login',
        id: '44444444-4444-4444-8444-444444444444',
        workspaceId: PERSONAL,
        serviceName: 'GitHub',
        iconKey: 'github',
        accentColor: '#24292F',
        domain: 'github.com',
        username: 'dev@example.com',
        password: 'LoginSecret#2026',
        tags: [],
        favorite: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        type: 'secure_note',
        id: '55555555-5555-4555-8555-555555555555',
        workspaceId: CLIENT,
        title: 'Acceso al rack',
        body: 'NoteSecretBody-42',
        tags: [],
        favorite: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        type: 'api_secret',
        id: '66666666-6666-4666-8666-666666666666',
        workspaceId: CLIENT,
        name: 'Pasarela de pagos',
        secret: 'sk_live_ApiSecretValue',
        environment: 'production',
        endpoint: 'https://api.example.com',
        tags: [],
        favorite: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
  };
}

function sealSample(): { vault: VaultDocumentV2; rootKey: Uint8Array; keyring: WorkspaceKeyring } {
  const vault = sampleVault();
  const rootKey = randomBytes(32);
  const keyring = new WorkspaceKeyring();
  keyring.syncWith(vault);
  return { vault, rootKey, keyring };
}

describe('Bóveda v2 — Clave Raíz, Claves de Espacio y manifiesto', () => {
  it('sella y abre la bóveda completa sin dejar secretos en texto plano', () => {
    const { vault, rootKey, keyring } = sealSample();
    const sealed = sealVaultV2(vault, rootKey, keyring);

    const raw = JSON.stringify(sealed);
    for (const secret of ['LoginSecret#2026', 'NoteSecretBody-42', 'sk_live_ApiSecretValue', 'Cliente Acme', 'dev@example.com']) {
      expect(raw).not.toContain(secret);
    }
    expect(isSealedVaultV2(sealed)).toBe(true);

    const opened = unsealVaultV2(sealed, rootKey);
    expect(opened.document).toEqual(vault);
    expect(opened.keyring.has(CLIENT)).toBe(true);
  });

  it('detecta el borrado de un elemento y la clave raíz incorrecta', () => {
    const { vault, rootKey, keyring } = sealSample();
    const sealed = sealVaultV2(vault, rootKey, keyring);

    const withoutItem = { ...sealed, items: sealed.items.slice(1) };
    expect(() => unsealVaultV2(withoutItem, rootKey)).toThrow(CryptoError);

    expect(() => unsealVaultV2(sealed, randomBytes(32))).toThrow(CryptoError);
  });

  it('impide mover un elemento cifrado a otro espacio o reutilizarlo en otra revisión', () => {
    const { vault, rootKey, keyring } = sealSample();
    const sealed = sealVaultV2(vault, rootKey, keyring);
    const moved = {
      ...sealed,
      items: sealed.items.map((record) =>
        record.workspaceId === PERSONAL ? { ...record, workspaceId: CLIENT } : record,
      ),
    };
    expect(() => unsealVaultV2(moved, rootKey)).toThrow(CryptoError);

    // Mezclar un elemento de la revisión 7 dentro de la revisión 8 también se rechaza
    const nextRevision = sealVaultV2({ ...vault, revision: 8 }, rootKey, keyring);
    const mixed = { ...nextRevision, items: [sealed.items[0], ...nextRevision.items.slice(1)] };
    expect(() => unsealVaultV2(mixed, rootKey)).toThrow(CryptoError);
  });

  it('rota la clave de un espacio sin cambiar la de los demás', () => {
    const { vault, rootKey, keyring } = sealSample();
    const before = sealVaultV2(vault, rootKey, keyring);
    const personalKeyBefore = new Uint8Array(keyring.get(PERSONAL));
    const clientKeyBefore = new Uint8Array(keyring.get(CLIENT));

    keyring.rotate(CLIENT);
    const after = sealVaultV2(vault, rootKey, keyring);
    const opened = unsealVaultV2(after, rootKey);

    expect(opened.keyring.get(PERSONAL)).toEqual(personalKeyBefore);
    expect(opened.keyring.get(CLIENT)).not.toEqual(clientKeyBefore);
    expect(opened.document).toEqual(vault);
    expect(before.manifestMacB64).not.toBe(after.manifestMacB64);
  });

  it('borra de memoria las claves de espacios eliminados al sincronizar el llavero', () => {
    const { vault, keyring } = sealSample();
    const clientKey = keyring.get(CLIENT);
    keyring.syncWith({ workspaces: vault.workspaces.filter((workspace) => workspace.id !== CLIENT) });
    expect(keyring.has(CLIENT)).toBe(false);
    expect(clientKey.every((byte) => byte === 0)).toBe(true);
  });
});

describe('Respaldos .tkpv v2 y filtraciones por rango', () => {
  it('exporta e importa respaldos v2 y sigue importando respaldos v1', () => {
    const vault = sampleVault();
    const backupV2 = exportEncryptedVaultBackup(vault, 'Respaldo#2026', { kdfParams: FAST_KDF });
    expect(backupV2.format).toBe('tapkeypass-vault-v2');
    expect(importEncryptedVaultBackup(backupV2, 'Respaldo#2026')).toEqual(vault);

    const v1: VaultDocument = {
      version: 1,
      vaultId: vault.vaultId,
      revision: 1,
      updatedAt: NOW,
      entries: [],
    };
    const backupV1 = exportEncryptedVaultBackup(v1, 'Respaldo#2026', { kdfParams: FAST_KDF });
    expect(backupV1.format).toBe('tapkeypass-vault-v1');
    const restored = importEncryptedVaultBackup(backupV1, 'Respaldo#2026');
    expect(restored.version).toBe(1);
    if (restored.version === 1) {
      const migrated = migrateVaultV1ToV2(restored, { workspaceId: PERSONAL, workspaceName: 'Personal', nowIso: NOW });
      expect(migrated.workspaces[0]?.id).toBe(PERSONAL);
    }

    // Cambiar el formato declarado invalida el AAD del respaldo
    expect(() =>
      importEncryptedVaultBackup({ ...backupV2, format: 'tapkeypass-vault-v1' }, 'Respaldo#2026'),
    ).toThrow(CryptoError);
  });

  it('solo expone un prefijo de 5 caracteres y encuentra el sufijo en la respuesta', () => {
    const query = buildPasswordRangeQuery('password');
    expect(query.prefix).toBe('5BAA6');
    expect(query.suffix).toBe('1E4C9B93F3F0682250B6CF8331B7EE68FD8');

    const body = [
      '0018A45C4D1DEF81644B54AB7F969B88D65:1',
      `${query.suffix}:3861493`,
      '00D4F6E8FA6EECAD2A3AA415EEC418D38EC:0',
    ].join('\r\n');
    expect(countBreachesInRange(body, query.suffix)).toBe(3_861_493);
    expect(countBreachesInRange(body, buildPasswordRangeQuery('otra-clave-unica').suffix)).toBe(0);
  });
});

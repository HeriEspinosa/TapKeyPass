/**
 * Pruebas de la bóveda v2 en el móvil (Fase 3).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica con dobles de prueba de los puertos:
 * - Migración v1 → v2 con copia previa, verificación y reversión si algo falla.
 * - Recuperación de una migración interrumpida.
 * - Espacios, notas seguras y secretos de API cifrados por espacio.
 * - Renovación de `passwordChangedAt` y descarte del resultado de filtraciones al cambiar la contraseña.
 * - Importación de respaldos v1 dentro de una bóveda v2.
 * - Panel de salud (débil, reutilizada, antigua, sin 2FA, filtrada) y su puntuación.
 * - Consulta de filtraciones: solo sale el prefijo de 5 caracteres y con relleno activado.
 */

import {
  exportEncryptedVaultBackup,
  isSealedVaultV2,
  randomBytes,
  sealLocalVault,
  type SealedLocalVault,
} from '@tapkeypass/shared-crypto';
import {
  TapKeyPassError,
  isLoginItem,
  type LoginItem,
  type VaultDocument,
} from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { scanLoginsForBreaches } from '../core/breach-scan.js';
import type {
  BiometricAuthPort,
  EncryptedStoragePort,
  KeyringPort,
  PasswordStrengthPort,
  StoredVaultEnvelope,
} from '../core/ports.js';
import { evaluateVaultHealth } from '../core/vault-health.js';
import { VaultService } from '../core/vault-service.js';
import { HibpRangeBreachAdapter, type RangeFetch } from '../infrastructure/hibp-breach.adapter.js';
import { ZxcvbnStrengthAdapter } from '../infrastructure/zxcvbn-strength.adapter.js';

const PROMPT = 'Unlock TapKeyPass vault';
const FAST_KDF = { memoryKiB: 8_192, iterations: 2, parallelism: 1 } as const;

interface MemoryStorage extends EncryptedStoragePort {
  current: StoredVaultEnvelope | null;
  snapshot: SealedLocalVault | null;
  /** Permite simular un disco que corrompe lo que se escribe (para probar la reversión). */
  corruptNextV2Write: boolean;
}

function createDeps(rootKey: Uint8Array = randomBytes(32)): {
  keyring: KeyringPort;
  storage: MemoryStorage;
  biometrics: BiometricAuthPort;
} {
  let savedKey: Uint8Array | null = new Uint8Array(rootKey);
  const storage: MemoryStorage = {
    current: null,
    snapshot: null,
    corruptNextV2Write: false,
    readSealedVault: async () => storage.current,
    writeSealedVault: async (sealed) => {
      if (storage.corruptNextV2Write && isSealedVaultV2(sealed)) {
        storage.corruptNextV2Write = false;
        storage.current = { ...sealed, items: sealed.items.slice(1) };
        return;
      }
      storage.current = sealed;
    },
    readMigrationSnapshot: async () => storage.snapshot,
    writeMigrationSnapshot: async (sealed) => {
      storage.snapshot = sealed;
    },
    clearMigrationSnapshot: async () => {
      storage.snapshot = null;
    },
  };
  return {
    keyring: {
      getVaultMasterKey: async () => (savedKey ? new Uint8Array(savedKey) : null),
      saveVaultMasterKey: async (key) => {
        savedKey = new Uint8Array(key);
      },
      deleteVaultMasterKey: async () => {
        savedKey = null;
      },
    },
    storage,
    biometrics: {
      isAvailable: async () => true,
      authenticate: async () => ({ authenticated: true, method: 'biometric' }),
    },
  };
}

function legacyVault(): VaultDocument {
  return {
    version: 1,
    vaultId: '77777777-7777-4777-8777-777777777777',
    revision: 3,
    updatedAt: '2026-01-01T00:00:00.000Z',
    entries: [
      {
        id: '88888888-8888-4888-8888-888888888888',
        serviceName: 'GitHub',
        iconKey: 'github',
        accentColor: '#24292F',
        domain: 'github.com',
        username: 'legacy@example.com',
        password: 'LegacyPassword#2025',
        tags: [],
        favorite: false,
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ],
  };
}

describe('Bóveda v2 — migración segura desde v1', () => {
  it('migra al espacio Personal, guarda la v2 y borra la copia previa', async () => {
    const rootKey = randomBytes(32);
    const deps = createDeps(rootKey);
    deps.storage.current = sealLocalVault(legacyVault(), rootKey);

    const vault = await new VaultService(deps).unlock(PROMPT, { personalWorkspaceName: 'Mi espacio' });

    expect(vault.workspaces).toHaveLength(1);
    expect(vault.workspaces[0]?.name).toBe('Mi espacio');
    const logins = vault.items.filter(isLoginItem);
    expect(logins[0]?.username).toBe('legacy@example.com');
    expect(isSealedVaultV2(deps.storage.current)).toBe(true);
    expect(deps.storage.snapshot).toBeNull();
  });

  it('restaura la v1 intacta si la v2 escrita no supera la verificación', async () => {
    const rootKey = randomBytes(32);
    const deps = createDeps(rootKey);
    const originalV1 = sealLocalVault(legacyVault(), rootKey);
    deps.storage.current = originalV1;
    deps.storage.corruptNextV2Write = true;

    await expect(new VaultService(deps).unlock(PROMPT)).rejects.toMatchObject({
      code: 'VAULT_MIGRATION_FAILED',
    });
    expect(deps.storage.current).toEqual(originalV1);
    expect(deps.storage.snapshot).toBeNull();

    // El siguiente intento, con el disco sano, migra sin perder nada
    const vault = await new VaultService(deps).unlock(PROMPT);
    expect(vault.items).toHaveLength(1);
  });

  it('recupera una migración interrumpida restaurando la copia previa', async () => {
    const rootKey = randomBytes(32);
    const deps = createDeps(rootKey);
    const originalV1 = sealLocalVault(legacyVault(), rootKey);
    // Simula un cierre a mitad: copia previa guardada y un archivo principal ilegible
    deps.storage.snapshot = originalV1;
    deps.storage.current = { ...originalV1, ciphertextB64: originalV1.ciphertextB64.slice(0, -4) + 'AAAA' };

    const vault = await new VaultService(deps).unlock(PROMPT);
    expect(vault.items.filter(isLoginItem)[0]?.password).toBe('LegacyPassword#2025');
    expect(deps.storage.snapshot).toBeNull();
  });
});

describe('Bóveda v2 — espacios y tipos de elemento', () => {
  it('cifra notas y secretos de API por espacio y respeta las reglas de borrado', async () => {
    const deps = createDeps();
    const service = new VaultService(deps);
    await service.unlock(PROMPT);

    const client = await service.createWorkspace({ name: 'Cliente Acme', kind: 'client', icon: 'briefcase' });
    const note = await service.addSecureNote({ title: 'Rack', body: 'CodigoDelRack-9931' }, client.id);
    const api = await service.addApiSecret(
      { name: 'Pagos', secret: 'sk_live_TopSecretKey', environment: 'production', endpoint: 'https://api.example.com' },
      client.id,
    );

    const raw = JSON.stringify(deps.storage.current);
    for (const secret of ['CodigoDelRack-9931', 'sk_live_TopSecretKey', 'Cliente Acme']) {
      expect(raw).not.toContain(secret);
    }

    await expect(service.deleteWorkspace(client.id)).rejects.toMatchObject({ code: 'WORKSPACE_NOT_EMPTY' });
    await service.moveItem(note.id, service.defaultWorkspaceId());
    await service.deleteItem(api.id);
    await service.deleteWorkspace(client.id);

    service.lock();
    const reopened = await service.unlock(PROMPT);
    expect(reopened.workspaces).toHaveLength(1);
    expect(reopened.items).toHaveLength(1);
    expect(reopened.items[0]?.type).toBe('secure_note');
    expect(reopened.items[0]?.workspaceId).toBe(reopened.workspaces[0]?.id);
  });

  it('renueva la fecha de cambio y descarta el resultado de filtraciones al cambiar la contraseña', async () => {
    const service = new VaultService(createDeps());
    await service.unlock(PROMPT);
    const login = await service.addCredential({
      serviceName: 'Correo',
      iconKey: 'custom',
      accentColor: '#0D9488',
      domain: 'mail.example.com',
      username: 'yo@example.com',
      password: 'Primera#Clave2026',
      tags: [],
      favorite: false,
    });
    await service.recordBreachResults(new Map([[login.id, 12]]));
    const flagged = service.searchCredentials('')[0];
    expect(flagged?.breach?.count).toBe(12);

    const updated = await service.updateCredential(login.id, { password: 'Segunda#Clave2026' });
    expect(updated.breach).toBeUndefined();
    expect(updated.passwordChangedAt).toBe(updated.updatedAt);
  });

  it('importa un respaldo v1 dentro del espacio por defecto de una bóveda v2', async () => {
    const service = new VaultService(createDeps());
    await service.unlock(PROMPT);
    const backupV1 = exportEncryptedVaultBackup(legacyVault(), 'Respaldo#2026', { kdfParams: FAST_KDF });

    const merged = await service.importBackup(backupV1, 'Respaldo#2026', 'merge');
    const login = merged.items.find(isLoginItem);
    expect(login?.workspaceId).toBe(service.defaultWorkspaceId());
    expect(login?.username).toBe('legacy@example.com');
  });

  it('rechaza operaciones con la bóveda bloqueada', async () => {
    const service = new VaultService(createDeps());
    await expect(service.createWorkspace({ name: 'X' })).rejects.toThrow(TapKeyPassError);
  });
});

function login(overrides: Partial<LoginItem> & Pick<LoginItem, 'id' | 'password'>): LoginItem {
  return {
    type: 'login',
    workspaceId: '11111111-1111-4111-8111-111111111111',
    serviceName: 'Servicio',
    iconKey: 'custom',
    accentColor: '#1F6B4A',
    domain: 'example.com',
    username: 'yo@example.com',
    tags: [],
    favorite: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Estimador falso: las contraseñas que empiezan con "weak" valen 1; el resto, 4. */
const fakeStrength: PasswordStrengthPort = {
  score: (password) => (password.startsWith('weak') ? 1 : 4),
};

describe('Salud de la bóveda', () => {
  it('detecta los cinco problemas y calcula la puntuación', () => {
    const report = evaluateVaultHealth(
      [
        login({ id: 'a0000000-0000-4000-8000-000000000001', password: 'weak-1' }),
        login({ id: 'a0000000-0000-4000-8000-000000000002', password: 'Repetida#2026' }),
        login({ id: 'a0000000-0000-4000-8000-000000000003', password: 'Repetida#2026' }),
        login({
          id: 'a0000000-0000-4000-8000-000000000004',
          password: 'Antigua#Pero#Fuerte',
          passwordChangedAt: '2024-01-01T00:00:00.000Z',
        }),
        login({ id: 'a0000000-0000-4000-8000-000000000005', password: 'Sin2FA#Fuerte', iconKey: 'github' }),
        login({
          id: 'a0000000-0000-4000-8000-000000000006',
          password: 'Filtrada#Fuerte',
          breach: { count: 42, checkedAt: '2026-12-10T00:00:00.000Z' },
        }),
        login({ id: 'a0000000-0000-4000-8000-000000000007', password: 'Perfecta#Unica#2026' }),
      ],
      { strength: fakeStrength, now: new Date('2026-12-12T00:00:00.000Z') },
    );

    expect(report.issueCounts).toEqual({ breached: 1, weak: 1, reused: 2, stale: 1, missing_2fa: 1 });
    expect(report.actions.map((action) => action.kind)).toEqual([
      'breached',
      'weak',
      'reused',
      'stale',
      'missing_2fa',
    ]);
    expect(report.actions[0]?.severity).toBe('critical');
    // (70 + 75 + 75 + 90 + 90 + 50 + 100) / 7 = 78.57…
    expect(report.score).toBe(79);
    expect(report.oldestBreachCheck).toBe('2026-12-10T00:00:00.000Z');
  });

  it('da 100 puntos a una bóveda sin credenciales', () => {
    const report = evaluateVaultHealth([], { strength: fakeStrength, now: new Date() });
    expect(report.score).toBe(100);
    expect(report.actions).toHaveLength(0);
  });

  it('usa zxcvbn con diccionarios en español e inglés', () => {
    const strength = new ZxcvbnStrengthAdapter();
    expect(strength.score('contraseña123', [])).toBeLessThanOrEqual(2);
    expect(strength.score('password1', [])).toBeLessThanOrEqual(2);
    expect(strength.score('yo@example.com', ['yo@example.com'])).toBeLessThanOrEqual(2);
    expect(strength.score('Tq7#vR9!mZ2@xL4$wP8&', [])).toBe(4);
  });
});

describe('Consulta de filtraciones con anonimato k', () => {
  it('solo envía el prefijo de 5 caracteres, pide relleno y consulta una vez por contraseña', async () => {
    const requests: { url: string; headers: Readonly<Record<string, string>> }[] = [];
    const fakeFetch: RangeFetch = async (url, init) => {
      requests.push({ url, headers: init.headers });
      return {
        ok: true,
        status: 200,
        // SHA-1("password") = 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8
        text: async () => '1E4C9B93F3F0682250B6CF8331B7EE68FD8:99\r\n0000000000000000000000000000000000A:0',
      };
    };
    const adapter = new HibpRangeBreachAdapter(fakeFetch);

    const result = await scanLoginsForBreaches(
      [
        login({ id: 'b0000000-0000-4000-8000-000000000001', password: 'password' }),
        login({ id: 'b0000000-0000-4000-8000-000000000002', password: 'password' }),
      ],
      adapter,
    );

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe('https://api.pwnedpasswords.com/range/5BAA6');
    expect(requests[0]?.headers['Add-Padding']).toBe('true');
    // El sufijo del hash (lo que identificaría la contraseña) nunca sale del teléfono
    expect(JSON.stringify(requests)).not.toContain('1E4C9B93F3F0682250B6CF8331B7EE68FD8');
    expect(result.counts.get('b0000000-0000-4000-8000-000000000002')).toBe(99);
    expect(result.failed).toBeNull();
  });

  it('informa el fallo del servicio sin perder los resultados ya obtenidos', async () => {
    let calls = 0;
    const flakyFetch: RangeFetch = async () => {
      calls += 1;
      return calls === 1
        ? { ok: true, status: 200, text: async () => '' }
        : { ok: false, status: 503, text: async () => '' };
    };
    const result = await scanLoginsForBreaches(
      [
        login({ id: 'c0000000-0000-4000-8000-000000000001', password: 'Unica#Uno' }),
        login({ id: 'c0000000-0000-4000-8000-000000000002', password: 'Unica#Dos' }),
      ],
      new HibpRangeBreachAdapter(flakyFetch),
    );
    expect(result.counts.get('c0000000-0000-4000-8000-000000000001')).toBe(0);
    expect(result.failed).toBeInstanceOf(TapKeyPassError);
  });
});

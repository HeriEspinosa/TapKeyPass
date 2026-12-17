/**
 * Pruebas del kit de recuperación en el teléfono (Fase 4).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica con dobles de los puertos:
 * - Activar el respaldo en un teléfono y restaurar la bóveda completa en otro con el código.
 * - Que el respaldo se actualice tras nuevos cambios sin volver a pedir el código.
 * - Que el teléfono nunca guarde las palabras, solo el localizador.
 * - Rechazo de códigos inválidos y protección contra sobrescribir una bóveda existente.
 * - Que el respaldo presente el token del teléfono cuando lo hay (plan individual).
 */

import {
  isSealedVaultV2,
  type MailboxApi,
  type SealedLocalVault,
} from '@tapkeypass/shared-crypto';
import { TapKeyPassError, isLoginItem, type RecoveryBackup } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import type { EncryptedStoragePort, KeyringPort, SecretStorePort, StoredVaultEnvelope } from '../core/ports.js';
import { RecoveryService } from '../core/recovery-service.js';
import { VaultService } from '../core/vault-service.js';

const ORIGIN = 'https://relay.example.com';
const FAST_KDF = { memoryKiB: 8_192, iterations: 2, parallelism: 1 } as const;

/** Relay falso: solo implementa el respaldo de recuperación (igual que el real, por localizador). */
function fakeRecoveryApi(uploadTokens: (string | undefined)[] = []): MailboxApi {
  const store = new Map<string, { authKeyB64: string; backup: RecoveryBackup }>();
  const notUsed = async (): Promise<never> => {
    throw new Error('No se usa en esta prueba.');
  };
  return {
    register: notUsed,
    challenge: notUsed,
    authenticate: notUsed,
    lookupPrekey: notUsed,
    deposit: notUsed,
    fetchPending: notUsed,
    acknowledge: notUsed,
    setPushToken: notUsed,
    eraseDevice: notUsed,
    putRecovery: async (_origin, locator, backup, token) => {
      uploadTokens.push(token);
      const existing = store.get(locator.recoveryId);
      if (existing && existing.authKeyB64 !== locator.authKeyB64) {
        throw new TapKeyPassError('MAILBOX_AUTH_FAILED', 'clave');
      }
      store.set(locator.recoveryId, { authKeyB64: locator.authKeyB64, backup });
    },
    fetchRecovery: async (_origin, locator) => {
      const existing = store.get(locator.recoveryId);
      if (!existing || existing.authKeyB64 !== locator.authKeyB64) {
        throw new TapKeyPassError('RECOVERY_NOT_FOUND', 'no');
      }
      return existing.backup;
    },
    deleteRecovery: async (_origin, locator) => {
      store.delete(locator.recoveryId);
    },
  };
}

function phoneDeps() {
  let rootKey: Uint8Array | null = null;
  let sealed: StoredVaultEnvelope | null = null;
  let snapshot: SealedLocalVault | null = null;
  const secrets = new Map<string, string>();
  const keyring: KeyringPort = {
    getVaultMasterKey: async () => (rootKey ? new Uint8Array(rootKey) : null),
    saveVaultMasterKey: async (key) => {
      rootKey = new Uint8Array(key);
    },
    deleteVaultMasterKey: async () => {
      rootKey = null;
    },
  };
  const storage: EncryptedStoragePort = {
    readSealedVault: async () => sealed,
    writeSealedVault: async (value) => {
      sealed = value;
    },
    readMigrationSnapshot: async () => snapshot,
    writeMigrationSnapshot: async (value) => {
      snapshot = value;
    },
    clearMigrationSnapshot: async () => {
      snapshot = null;
    },
  };
  const secretStore: SecretStorePort = {
    getSecret: async (alias) => secrets.get(alias) ?? null,
    saveSecret: async (alias, value) => {
      secrets.set(alias, value);
    },
    deleteSecret: async (alias) => {
      secrets.delete(alias);
    },
  };
  const vault = new VaultService({
    keyring,
    storage,
    biometrics: { isAvailable: async () => true, authenticate: async () => ({ authenticated: true, method: 'biometric' }) },
  });
  return { keyring, storage, secrets, secretStore, vault };
}

function login(serviceName: string) {
  return {
    serviceName,
    iconKey: 'custom' as const,
    accentColor: '#0D9488',
    domain: `${serviceName.toLowerCase()}.example.com`,
    username: 'yo@example.com',
    password: `${serviceName}#Clave2026`,
    tags: [],
    favorite: false,
  };
}

describe('Kit de recuperación en el teléfono', () => {
  it('presenta el token del teléfono al subir el respaldo si hay uno (el plan es el de ese teléfono)', async () => {
    const tokens: (string | undefined)[] = [];
    const api = fakeRecoveryApi(tokens);
    const phone = phoneDeps();
    await phone.vault.unlock('prompt');
    const origins: string[] = [];
    const recovery = new RecoveryService({
      api,
      secrets: phone.secretStore,
      keyring: phone.keyring,
      storage: phone.storage,
      kdfParams: FAST_KDF,
      accessToken: async (origin) => {
        origins.push(origin);
        return origins.length === 1 ? 'token-del-telefono' : null;
      },
    });
    await recovery.enableOnlineBackup(ORIGIN, recovery.generateWords('es'));
    expect(await recovery.refreshOnlineBackup()).toBe(true);
    expect(tokens).toEqual(['token-del-telefono', undefined]);
    expect(origins).toEqual([ORIGIN, ORIGIN]);
  });

  it('restaura la bóveda completa en un teléfono nuevo y sigue la actualización sin pedir el código', async () => {
    const api = fakeRecoveryApi();
    const oldPhone = phoneDeps();
    await oldPhone.vault.unlock('prompt');
    await oldPhone.vault.addCredential(login('Correo'));

    const oldRecovery = new RecoveryService({ api, secrets: oldPhone.secretStore, keyring: oldPhone.keyring, storage: oldPhone.storage, kdfParams: FAST_KDF });
    const words = oldRecovery.generateWords('es');
    await oldRecovery.enableOnlineBackup(ORIGIN, words);
    expect(await oldRecovery.isOnlineBackupEnabled()).toBe(true);
    // El teléfono no guarda las palabras en ningún lado
    expect(Array.from(oldPhone.secrets.values()).join(' ')).not.toContain(words[0] ?? '');

    await oldPhone.vault.addCredential(login('Banco'));
    expect(await oldRecovery.refreshOnlineBackup()).toBe(true);

    const newPhone = phoneDeps();
    const newRecovery = new RecoveryService({ api, secrets: newPhone.secretStore, keyring: newPhone.keyring, storage: newPhone.storage, kdfParams: FAST_KDF });
    await newRecovery.restore(ORIGIN, words.join(' ').toUpperCase(), { overwrite: false });
    expect(isSealedVaultV2(await newPhone.storage.readSealedVault())).toBe(true);

    const restored = await newPhone.vault.unlock('prompt');
    expect(restored.items.filter(isLoginItem).map((item) => item.serviceName).sort()).toEqual(['Banco', 'Correo']);
    expect(await newRecovery.isOnlineBackupEnabled()).toBe(true);
  });

  it('rechaza códigos inválidos, códigos de otro respaldo y la sobrescritura sin confirmar', async () => {
    const api = fakeRecoveryApi();
    const phone = phoneDeps();
    await phone.vault.unlock('prompt');
    const recovery = new RecoveryService({ api, secrets: phone.secretStore, keyring: phone.keyring, storage: phone.storage, kdfParams: FAST_KDF });
    const words = recovery.generateWords('en');
    await recovery.enableOnlineBackup(ORIGIN, words);

    await expect(recovery.restore(ORIGIN, 'palabras sueltas', { overwrite: true })).rejects.toMatchObject({ code: 'RECOVERY_PHRASE_INVALID' });
    await expect(recovery.restore(ORIGIN, words.join(' '), { overwrite: false })).rejects.toMatchObject({ code: 'RECOVERY_OVERWRITE_REQUIRED' });
    const otherWords = recovery.generateWords('en');
    await expect(recovery.restore(ORIGIN, otherWords.join(' '), { overwrite: true })).rejects.toMatchObject({ code: 'RECOVERY_NOT_FOUND' });

    await recovery.disableOnlineBackup();
    expect(await recovery.isOnlineBackupEnabled()).toBe(false);
    await expect(recovery.restore(ORIGIN, words.join(' '), { overwrite: true })).rejects.toMatchObject({ code: 'RECOVERY_NOT_FOUND' });
  });
});

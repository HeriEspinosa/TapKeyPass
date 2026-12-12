/**
 * Pruebas unitarias de la capa Core de TapKeyPass Mobile (VaultService y PasswordGenerator).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica mediante dobles de prueba de puertos hexagonales:
 * - Desbloqueo biométrico y bloqueo con zeroización de clave maestra en RAM.
 * - Almacenamiento estrictamente cifrado en disco (cero contraseñas en texto plano).
 * - Priorización automática de cuentas que coinciden con la pestaña del navegador.
 * - Exportación e importación de respaldos cifrados `.tkpv` con Argon2id.
 */

import type { SealedLocalVault } from '@tapkeypass/shared-crypto';
import { TapKeyPassError, isLoginItem } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { generateStrongPassword } from '../core/password-generator.js';
import type {
  BiometricAuthPort,
  EncryptedStoragePort,
  KeyringPort,
  StoredVaultEnvelope,
} from '../core/ports.js';
import { VaultService } from '../core/vault-service.js';
import { MmkvEncryptedStorageAdapter } from '../infrastructure/mmkv-storage.adapter.js';

function createTestDeps(authSuccess = true): {
  keyring: KeyringPort;
  storage: EncryptedStoragePort & { getRawWritten: () => StoredVaultEnvelope | null };
  biometrics: BiometricAuthPort;
} {
  let savedKey: Uint8Array | null = null;
  let sealedVault: StoredVaultEnvelope | null = null;
  let migrationSnapshot: SealedLocalVault | null = null;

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
    storage: {
      readSealedVault: async () => sealedVault,
      writeSealedVault: async (sealed) => {
        sealedVault = sealed;
      },
      readMigrationSnapshot: async () => migrationSnapshot,
      writeMigrationSnapshot: async (sealed) => {
        migrationSnapshot = sealed;
      },
      clearMigrationSnapshot: async () => {
        migrationSnapshot = null;
      },
      getRawWritten: () => sealedVault,
    },
    biometrics: {
      isAvailable: async () => true,
      authenticate: async () => ({
        authenticated: authSuccess,
        method: 'biometric',
        reason: authSuccess ? undefined : 'Huella no reconocida',
      }),
    },
  };
}

/** Texto de diálogo biométrico usado en pruebas (la interfaz real lo traduce con i18n). */
const UNLOCK_PROMPT = 'Unlock TapKeyPass vault';

describe('TapKeyPass Mobile — VaultService y Generador CSPRNG', () => {
  it('cifra todas las credenciales antes de persistirlas y bloquea accesos cuando la bóveda está cerrada', async () => {
    const deps = createTestDeps(true);
    const service = new VaultService(deps);

    expect(() => service.getVaultSnapshot()).toThrow(TapKeyPassError);

    await service.unlock(UNLOCK_PROMPT);
    const aws = await service.addCredential({
      serviceName: 'AWS Console',
      iconKey: 'custom',
      accentColor: '#0D9488',
      domain: 'signin.aws.amazon.com',
      username: 'devops@tapkeypass.dev',
      password: 'AwsTopSecretPassword!2026',
      tags: ['cloud'],
      favorite: false,
    });

    // Asignación automática de ícono AWS desde el catálogo
    expect(aws.iconKey).toBe('aws');
    expect(aws.accentColor).toBe('#FF9900');

    // En disco solo existe ciphertext AEAD, jamás contraseñas en texto plano
    const persisted = deps.storage.getRawWritten();
    expect(persisted).not.toBeNull();
    expect(JSON.stringify(persisted)).not.toContain('AwsTopSecretPassword!2026');
    expect(JSON.stringify(persisted)).not.toContain('devops@tapkeypass.dev');

    // Bloqueo y reapertura con descifrado limpio
    service.lock();
    expect(service.isUnlocked()).toBe(false);
    const reopened = await service.unlock(UNLOCK_PROMPT);
    const reopenedLogins = reopened.items.filter(isLoginItem);
    expect(reopenedLogins).toHaveLength(1);
    expect(reopenedLogins[0]?.username).toBe('devops@tapkeypass.dev');
  });

  it('prioriza en búsqueda las cuentas que coinciden con el dominio activo del navegador', async () => {
    const deps = createTestDeps(true);
    const service = new VaultService(deps);
    await service.unlock(UNLOCK_PROMPT);

    await service.addCredential({
      serviceName: 'Facebook',
      iconKey: 'facebook',
      accentColor: '#1877F2',
      domain: 'facebook.com',
      username: 'social@example.com',
      password: 'PasswordFacebook!2026',
      tags: [],
      favorite: true,
    });
    await service.addCredential({
      serviceName: 'GitHub',
      iconKey: 'github',
      accentColor: '#24292F',
      domain: 'github.com',
      username: 'heri@github.com',
      password: 'PasswordGitHub!2026',
      tags: [],
      favorite: false,
    });

    const ranked = service.searchCredentials('', 'https://github.com/login');
    expect(ranked[0]?.serviceName).toBe('GitHub');
  });

  it('exporta e importa respaldos cifrados .tkpv combinando entradas de forma segura', async () => {
    const depsA = createTestDeps(true);
    const vaultA = new VaultService(depsA);
    await vaultA.unlock(UNLOCK_PROMPT);
    await vaultA.addCredential({
      serviceName: 'Outlook',
      iconKey: 'outlook',
      accentColor: '#0078D4',
      domain: 'outlook.live.com',
      username: 'heri@outlook.com',
      password: 'OutlookSecretPassword#2026',
      tags: ['mail'],
      favorite: false,
    });

    const backup = vaultA.exportBackup('RespaldoMaestro#2026', {
      memoryKiB: 8_192,
      iterations: 2,
      parallelism: 1,
    });

    const depsB = createTestDeps(true);
    const vaultB = new VaultService(depsB);
    await vaultB.unlock(UNLOCK_PROMPT);
    const merged = await vaultB.importBackup(backup, 'RespaldoMaestro#2026', 'merge');
    const mergedLogins = merged.items.filter(isLoginItem);
    expect(mergedLogins).toHaveLength(1);
    expect(mergedLogins[0]?.serviceName).toBe('Outlook');
  });

  it('rechaza desbloqueo si la autenticación biométrica falla y genera contraseñas fuertes CSPRNG', async () => {
    const deniedService = new VaultService(createTestDeps(false));
    await expect(deniedService.unlock(UNLOCK_PROMPT)).rejects.toThrow(TapKeyPassError);

    const password = generateStrongPassword({ length: 24, includeSymbols: true });
    expect(password).toHaveLength(24);
    expect(/[A-Z]/.test(password)).toBe(true);
    expect(/[a-z]/.test(password)).toBe(true);
    expect(/[0-9]/.test(password)).toBe(true);
    expect(/[!@#$%^&*()\-_=+[\]{}]/.test(password)).toBe(true);
  });

  it('funciona de forma transparente con MmkvEncryptedStorageAdapter y persiste secretos 2FA TOTP cifrados', async () => {
    const mmkvMemory = new Map<string, string>();
    const mmkvAdapter = new MmkvEncryptedStorageAdapter({
      getString: (k) => mmkvMemory.get(k),
      set: (k, v) => {
        mmkvMemory.set(k, v);
      },
      remove: (k) => {
        mmkvMemory.delete(k);
      },
    });
    const baseDeps = createTestDeps(true);
    const service = new VaultService({
      keyring: baseDeps.keyring,
      storage: mmkvAdapter,
      biometrics: baseDeps.biometrics,
    });

    await service.unlock(UNLOCK_PROMPT);
    const created = await service.addCredential({
      serviceName: 'GitHub Enterprise',
      iconKey: 'github',
      accentColor: '#24292F',
      domain: 'github.com',
      username: 'heri@tapkeypass.dev',
      password: 'PasswordWith2FA!2026',
      totp: {
        secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
      },
      tags: ['2fa'],
      favorite: true,
    });

    expect(created.totp?.secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    // En MMKV jamás se guarda el secreto TOTP ni la contraseña en texto plano
    const rawMmkvDump = Array.from(mmkvMemory.values()).join('');
    expect(rawMmkvDump).not.toContain('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(rawMmkvDump).not.toContain('PasswordWith2FA!2026');
  });
});

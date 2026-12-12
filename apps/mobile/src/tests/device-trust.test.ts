/**
 * Pruebas de seguridad del núcleo móvil de la Fase 2.
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Que un teléfono SIN bloqueo de pantalla nunca se considere autenticado (corrige el bypass).
 * - Que la bóveda no se abra en ese caso y devuelva un error propio.
 * - El portapapeles seguro: borra solo si sigue conteniendo el secreto.
 * - La identidad persistente del teléfono y la lista de confianza sellada.
 */

import { randomUuid, verifyHybridSignature, utf8ToBytes } from '@tapkeypass/shared-crypto';
import { DEFAULT_KEM_SUITE, type TrustedDeviceRecord } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { evaluateLocalAuthentication } from '../core/auth-policy.js';
import { DeviceTrustService, IDENTITY_SECRET_ALIAS } from '../core/device-trust-service.js';
import type { ClipboardPort, SecretStorePort, TimerPort, TrustedDeviceStoragePort } from '../core/ports.js';
import { SecureClipboard } from '../core/secure-clipboard.js';
import { VaultService } from '../core/vault-service.js';

class MemorySecrets implements SecretStorePort {
  public readonly values = new Map<string, string>();
  public async getSecret(alias: string): Promise<string | null> {
    return this.values.get(alias) ?? null;
  }
  public async saveSecret(alias: string, value: string): Promise<void> {
    this.values.set(alias, value);
  }
  public async deleteSecret(alias: string): Promise<void> {
    this.values.delete(alias);
  }
}

class MemoryTrustFile implements TrustedDeviceStoragePort {
  public sealed: unknown = null;
  public async readSealed(): Promise<unknown> {
    return this.sealed;
  }
  public async writeSealed(sealed: unknown): Promise<void> {
    this.sealed = sealed;
  }
}

function sampleRecord(overrides: Partial<TrustedDeviceRecord> = {}): TrustedDeviceRecord {
  const now = Date.now();
  return {
    deviceId: randomUuid(),
    label: 'Chrome · Windows',
    platform: 'browser_extension',
    identity: { v: 1, mlDsa87B64: 'A'.repeat(3456), ed25519B64: 'B'.repeat(43) },
    channelId: randomUuid(),
    relayUrl: 'wss://relay.tapkeypass.dev/ws',
    suite: DEFAULT_KEM_SUITE,
    safetyCode: '12345 67890 11111 22222 33333 44444',
    trustedAt: now,
    lastSeenAt: now,
    ...overrides,
  };
}

describe('Política de autenticación local', () => {
  it('rechaza un teléfono sin ningún bloqueo de pantalla aunque no tenga biometría', () => {
    expect(evaluateLocalAuthentication({ hasHardware: false, isEnrolled: false, securityLevel: 'none' })).toBe(
      'unsecured',
    );
    expect(evaluateLocalAuthentication({ hasHardware: true, isEnrolled: false, securityLevel: 'none' })).toBe(
      'unsecured',
    );
  });

  it('usa el PIN del sistema cuando no hay biometría registrada y biometría cuando la hay', () => {
    expect(evaluateLocalAuthentication({ hasHardware: false, isEnrolled: false, securityLevel: 'secret' })).toBe(
      'device_credential',
    );
    expect(evaluateLocalAuthentication({ hasHardware: true, isEnrolled: false, securityLevel: 'secret' })).toBe(
      'device_credential',
    );
    expect(
      evaluateLocalAuthentication({ hasHardware: true, isEnrolled: true, securityLevel: 'biometric_strong' }),
    ).toBe('biometric');
  });

  it('la bóveda no se abre en un teléfono sin bloqueo y devuelve DEVICE_NOT_SECURED', async () => {
    let keyRequested = false;
    const vault = new VaultService({
      keyring: {
        getVaultMasterKey: async () => {
          keyRequested = true;
          return null;
        },
        saveVaultMasterKey: async () => undefined,
        deleteVaultMasterKey: async () => undefined,
      },
      storage: {
        readSealedVault: async () => null,
        writeSealedVault: async () => undefined,
        readMigrationSnapshot: async () => null,
        writeMigrationSnapshot: async () => undefined,
        clearMigrationSnapshot: async () => undefined,
      },
      biometrics: {
        isAvailable: async () => false,
        authenticate: async () => ({ authenticated: false, method: 'unavailable', deviceNotSecured: true }),
      },
    });

    await expect(vault.unlock('Desbloquear')).rejects.toMatchObject({ code: 'DEVICE_NOT_SECURED' });
    expect(keyRequested).toBe(false);
    expect(vault.isUnlocked()).toBe(false);
  });
});

describe('Portapapeles seguro', () => {
  function setup() {
    let clipboard = '';
    const scheduled: (() => void)[] = [];
    const port: ClipboardPort = {
      setText: async (text) => {
        clipboard = text;
      },
      getText: async () => clipboard,
    };
    const timers: TimerPort = {
      setTimeout: (callback) => {
        scheduled.push(callback);
        return scheduled.length;
      },
    };
    return {
      secure: new SecureClipboard(port, timers, 30_000),
      read: () => clipboard,
      write: (text: string) => {
        clipboard = text;
      },
      runTimers: async () => {
        scheduled.splice(0).forEach((callback) => callback());
        await new Promise((r) => setTimeout(r, 0));
      },
    };
  }

  it('copia el secreto y lo borra al vencer el plazo', async () => {
    const env = setup();
    expect(await env.secure.copySecret('Secreta!2026')).toBe(30_000);
    expect(env.read()).toBe('Secreta!2026');
    await env.runTimers();
    expect(env.read()).toBe('');
  });

  it('no borra el portapapeles si el usuario copió otra cosa después', async () => {
    const env = setup();
    await env.secure.copySecret('Secreta!2026');
    env.write('texto del usuario');
    await env.runTimers();
    expect(env.read()).toBe('texto del usuario');
  });
});

describe('Identidad del teléfono y navegadores de confianza', () => {
  it('crea la identidad una vez y la recupera igual en un arranque posterior', async () => {
    const secrets = new MemorySecrets();
    const file = new MemoryTrustFile();
    const first = await new DeviceTrustService({ secrets, storage: file }).getSigner();
    const second = await new DeviceTrustService({ secrets, storage: file }).getSigner();

    expect(second.deviceId).toBe(first.deviceId);
    expect(second.identity.publicIdentity).toEqual(first.identity.publicIdentity);
    // En el almacén seguro solo vive la semilla de 32 bytes (≈ 100 caracteres), no las claves.
    expect((secrets.values.get(IDENTITY_SECRET_ALIAS) ?? '').length).toBeLessThan(200);

    const message = utf8ToBytes('respuesta');
    const signature = second.identity.sign('handshake-answer', message);
    expect(verifyHybridSignature(first.identity.publicIdentity, 'handshake-answer', message, signature)).toBe(true);
  });

  it('guarda la lista sellada, ordena por uso reciente, reemplaza duplicados y revoca', async () => {
    const service = new DeviceTrustService({ secrets: new MemorySecrets(), storage: new MemoryTrustFile() });
    const older = sampleRecord({ lastSeenAt: 1_000, label: 'Edge · macOS' });
    const newer = sampleRecord({ lastSeenAt: 2_000 });
    await service.trust(older);
    await service.trust(newer);
    expect((await service.listDevices()).map((d) => d.deviceId)).toEqual([newer.deviceId, older.deviceId]);

    // Volver a confiar en el mismo navegador lo reemplaza, no lo duplica.
    await service.trust({ ...older, label: 'Edge · macOS (renovado)' });
    expect(await service.listDevices()).toHaveLength(2);

    await service.touch(older.deviceId, 3_000);
    expect((await service.mostRecent())?.deviceId).toBe(older.deviceId);

    await service.revoke(older.deviceId);
    expect((await service.listDevices()).map((d) => d.deviceId)).toEqual([newer.deviceId]);
  });

  it('el archivo de confianza no se puede leer ni alterar sin la clave del Keychain', async () => {
    const secrets = new MemorySecrets();
    const file = new MemoryTrustFile();
    const service = new DeviceTrustService({ secrets, storage: file });
    await service.trust(sampleRecord());

    expect(JSON.stringify(file.sealed)).not.toContain('Chrome');

    // Otro teléfono (otra clave) no puede abrirlo.
    const foreign = new DeviceTrustService({ secrets: new MemorySecrets(), storage: file });
    await expect(foreign.listDevices()).rejects.toThrow();
  });
});

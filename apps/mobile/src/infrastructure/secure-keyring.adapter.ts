/**
 * Adaptador de custodia de clave maestra mediante Keychain (iOS) y Keystore (Android).
 * Autor: Ing. Heri Espinosa
 *
 * Cumplimiento OWASP MASVS: jamás almacena claves maestras en AsyncStorage ni archivos planos.
 */

import { decodeBase64Url, encodeBase64Url } from '@tapkeypass/shared-crypto';
import * as SecureStore from 'expo-secure-store';
import type { KeyringPort, SecretStorePort } from '../core/ports.js';

const MASTER_KEY_ALIAS = 'tapkeypass_vault_master_key_v1';

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export class ExpoSecureKeyringAdapter implements KeyringPort {
  public async getVaultMasterKey(): Promise<Uint8Array | null> {
    const encoded = await SecureStore.getItemAsync(MASTER_KEY_ALIAS, SECURE_STORE_OPTIONS);
    if (!encoded) {
      return null;
    }
    return decodeBase64Url(encoded);
  }

  public async saveVaultMasterKey(key: Uint8Array): Promise<void> {
    await SecureStore.setItemAsync(MASTER_KEY_ALIAS, encodeBase64Url(key), SECURE_STORE_OPTIONS);
  }

  public async deleteVaultMasterKey(): Promise<void> {
    await SecureStore.deleteItemAsync(MASTER_KEY_ALIAS, SECURE_STORE_OPTIONS);
  }
}

/** Secretos pequeños por alias (identidad del teléfono, clave de la lista de confianza). */
export class ExpoSecretStoreAdapter implements SecretStorePort {
  public async getSecret(alias: string): Promise<string | null> {
    return SecureStore.getItemAsync(alias, SECURE_STORE_OPTIONS);
  }

  public async saveSecret(alias: string, value: string): Promise<void> {
    await SecureStore.setItemAsync(alias, value, SECURE_STORE_OPTIONS);
  }

  public async deleteSecret(alias: string): Promise<void> {
    await SecureStore.deleteItemAsync(alias, SECURE_STORE_OPTIONS);
  }
}

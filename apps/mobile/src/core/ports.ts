/**
 * Puertos Hexagonales de la capa Core de TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * Permiten desacoplar completamente la lógica de la bóveda cifrada de los SDKs nativos
 * de Expo (`expo-secure-store`, `expo-local-authentication`, `expo-file-system`),
 * garantizando pruebas unitarias deterministas y facilitando futuros adaptadores (por ejemplo MMKV).
 */

import type { SealedLocalVault } from '@tapkeypass/shared-crypto';

export interface KeyringPort {
  /** Obtiene la clave maestra de 256 bits desde Keychain/Keystore o devuelve `null` si aún no existe. */
  getVaultMasterKey: () => Promise<Uint8Array | null>;
  /** Almacena de forma protegida por hardware la clave maestra de 256 bits. */
  saveVaultMasterKey: (key: Uint8Array) => Promise<void>;
  /** Elimina la clave maestra en un borrado seguro total. */
  deleteVaultMasterKey: () => Promise<void>;
}

export interface EncryptedStoragePort {
  /** Lee el sobre cifrado AEAD almacenado en disco; devuelve `null` si la bóveda está vacía. */
  readSealedVault: () => Promise<SealedLocalVault | null>;
  /** Escribe únicamente el sobre cifrado (jamás texto plano) en almacenamiento persistente. */
  writeSealedVault: (sealed: SealedLocalVault) => Promise<void>;
}

export interface BiometricAuthResult {
  readonly authenticated: boolean;
  readonly method: 'biometric' | 'passcode' | 'unavailable';
  readonly reason?: string;
}

export interface BiometricAuthPort {
  /** Verifica si el dispositivo cuenta con hardware biométrico o PIN seguro configurado. */
  isAvailable: () => Promise<boolean>;
  /** Solicita autorización biométrica o fallback de PIN del sistema operativo. */
  authenticate: (promptMessage: string) => Promise<BiometricAuthResult>;
}

/**
 * Puertos Hexagonales de la capa Core de TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * Permiten desacoplar completamente la lógica de la bóveda cifrada de los SDKs nativos
 * de Expo (`expo-secure-store`, `expo-local-authentication`, `expo-file-system`),
 * garantizando pruebas unitarias deterministas y facilitando futuros adaptadores (por ejemplo MMKV).
 */

import type { SealedLocalVault, SealedVaultV2 } from '@tapkeypass/shared-crypto';

/** Sobre cifrado guardado en disco: v1 (bóveda heredada) o v2 (espacios + claves por espacio). */
export type StoredVaultEnvelope = SealedLocalVault | SealedVaultV2;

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
  readSealedVault: () => Promise<StoredVaultEnvelope | null>;
  /** Escribe únicamente el sobre cifrado (jamás texto plano) en almacenamiento persistente. */
  writeSealedVault: (sealed: StoredVaultEnvelope) => Promise<void>;
  /**
   * Copia del sobre v1 que se conserva mientras dura la migración a v2. Sigue cifrada con la
   * Clave Raíz; si la app se cierra a mitad de camino, el siguiente desbloqueo la restaura.
   */
  readMigrationSnapshot: () => Promise<SealedLocalVault | null>;
  writeMigrationSnapshot: (sealed: SealedLocalVault) => Promise<void>;
  clearMigrationSnapshot: () => Promise<void>;
}

export interface BiometricAuthResult {
  readonly authenticated: boolean;
  readonly method: 'biometric' | 'passcode' | 'unavailable';
  readonly reason?: string;
  /** `true` si se rechazó porque el teléfono no tiene ningún bloqueo de pantalla configurado. */
  readonly deviceNotSecured?: boolean;
}

export interface BiometricAuthPort {
  /** Verifica si el dispositivo cuenta con hardware biométrico o PIN seguro configurado. */
  isAvailable: () => Promise<boolean>;
  /** Solicita autorización biométrica o fallback de PIN del sistema operativo. */
  authenticate: (promptMessage: string) => Promise<BiometricAuthResult>;
}

/** Secretos pequeños custodiados por Keychain/Keystore, identificados por alias. */
export interface SecretStorePort {
  getSecret: (alias: string) => Promise<string | null>;
  saveSecret: (alias: string, value: string) => Promise<void>;
  deleteSecret: (alias: string) => Promise<void>;
}

/** Archivo sellado con la lista de dispositivos de confianza (nunca en texto plano). */
export interface TrustedDeviceStoragePort {
  readSealed: () => Promise<unknown>;
  writeSealed: (sealed: unknown) => Promise<void>;
}

/** Portapapeles del sistema (solo texto). */
export interface ClipboardPort {
  setText: (text: string) => Promise<void>;
  getText: () => Promise<string>;
}

/** Temporizador inyectable para poder probar el borrado diferido sin esperar en tiempo real. */
export interface TimerPort {
  setTimeout: (callback: () => void, delayMs: number) => unknown;
}

/** Estimador de fortaleza de contraseñas (0 = muy débil … 4 = muy fuerte). */
export interface PasswordStrengthPort {
  score: (password: string, userInputs: readonly string[]) => 0 | 1 | 2 | 3 | 4;
}

/**
 * Consulta de filtraciones con anonimato k: la implementación solo puede enviar
 * el prefijo del hash, nunca la contraseña ni el hash completo.
 */
export interface BreachCheckPort {
  countBreaches: (password: string) => Promise<number>;
}

/** Permiso y token de avisos push del sistema; `null` si el usuario no los concede. */
export interface PushRegistrationPort {
  requestPushToken: () => Promise<string | null>;
}

/**
 * Adaptador desacoplado de alta velocidad para MMKV en builds nativos EAS.
 * Autor: Ing. Heri Espinosa
 *
 * Permite enchufar `react-native-mmkv` (en builds EAS Development/Production con cifrado
 * nativo AES de MMKV + capa XChaCha20-Poly1305 de TapKeyPass) implementando el mismo puerto
 * `EncryptedStoragePort` sin introducir dependencias nativas obligatorias para Expo Go.
 * Guarda el sobre v1 o v2 y, durante la migración, una copia previa del sobre v1.
 */

import type { SealedLocalVault } from '@tapkeypass/shared-crypto';
import type { EncryptedStoragePort, StoredVaultEnvelope } from '../core/ports.js';
import { parseLegacySnapshot, parseStoredVaultEnvelope } from './vault-envelope.js';

const MMKV_VAULT_KEY = 'tapkeypass.sealed_vault.v1';
const MMKV_MIGRATION_SNAPSHOT_KEY = 'tapkeypass.sealed_vault.premigration';

/** Contrato mínimo compatible con `react-native-mmkv` v4 (`getString` / `set` / `remove`). */
export interface MmkvInstanceLike {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
  remove: (key: string) => void;
}

export class MmkvEncryptedStorageAdapter implements EncryptedStoragePort {
  private readonly store: MmkvInstanceLike;

  public constructor(mmkvInstance: MmkvInstanceLike) {
    this.store = mmkvInstance;
  }

  public async readSealedVault(): Promise<StoredVaultEnvelope | null> {
    const raw = this.store.getString(MMKV_VAULT_KEY);
    return raw ? parseStoredVaultEnvelope(raw, 'MMKV') : null;
  }

  public async writeSealedVault(sealed: StoredVaultEnvelope): Promise<void> {
    this.store.set(MMKV_VAULT_KEY, JSON.stringify(sealed));
  }

  public async readMigrationSnapshot(): Promise<SealedLocalVault | null> {
    const raw = this.store.getString(MMKV_MIGRATION_SNAPSHOT_KEY);
    return raw ? parseLegacySnapshot(raw, 'MMKV') : null;
  }

  public async writeMigrationSnapshot(sealed: SealedLocalVault): Promise<void> {
    this.store.set(MMKV_MIGRATION_SNAPSHOT_KEY, JSON.stringify(sealed));
  }

  public async clearMigrationSnapshot(): Promise<void> {
    this.store.remove(MMKV_MIGRATION_SNAPSHOT_KEY);
  }
}

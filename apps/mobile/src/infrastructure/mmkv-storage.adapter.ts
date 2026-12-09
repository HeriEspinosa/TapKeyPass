/**
 * Adaptador desacoplado de alta velocidad para MMKV en builds nativos EAS.
 * Autor: Ing. Heri Espinosa
 *
 * Permite enchufar `react-native-mmkv` (en builds EAS Development/Production con cifrado
 * nativo AES de MMKV + capa XChaCha20-Poly1305 de TapKeyPass) implementando el mismo puerto
 * `EncryptedStoragePort` sin introducir dependencias nativas obligatorias para Expo Go.
 */

import { SealedLocalVaultSchema, type SealedLocalVault } from '@tapkeypass/shared-crypto';
import type { EncryptedStoragePort } from '../core/ports.js';

const MMKV_VAULT_KEY = 'tapkeypass.sealed_vault.v1';

/** Contrato mínimo compatible con `react-native-mmkv` v3/v4 (`getString` / `set`). */
export interface MmkvInstanceLike {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
}

export class MmkvEncryptedStorageAdapter implements EncryptedStoragePort {
  private readonly store: MmkvInstanceLike;

  public constructor(mmkvInstance: MmkvInstanceLike) {
    this.store = mmkvInstance;
  }

  public async readSealedVault(): Promise<SealedLocalVault | null> {
    const raw = this.store.getString(MMKV_VAULT_KEY);
    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);
    const validated = SealedLocalVaultSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error('El sobre cifrado almacenado en MMKV presenta un formato inválido.');
    }
    return validated.data;
  }

  public async writeSealedVault(sealed: SealedLocalVault): Promise<void> {
    this.store.set(MMKV_VAULT_KEY, JSON.stringify(sealed));
  }
}

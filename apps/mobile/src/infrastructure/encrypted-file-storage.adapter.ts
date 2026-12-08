/**
 * Adaptador de almacenamiento cifrado en disco para la bóveda móvil.
 * Autor: Ing. Heri Espinosa
 *
 * Persiste únicamente el sobre autenticado `SealedLocalVault` (XChaCha20-Poly1305)
 * dentro del directorio sandbox privado de la aplicación utilizando la API moderna
 * de `expo-file-system` (Expo SDK 58).
 */

import { SealedLocalVaultSchema, type SealedLocalVault } from '@tapkeypass/shared-crypto';
import { File, Paths } from 'expo-file-system';
import type { EncryptedStoragePort } from '../core/ports.js';

const VAULT_FILE_NAME = 'tapkeypass.vault.enc.json';

export class EncryptedFileStorageAdapter implements EncryptedStoragePort {
  private getVaultFile(): File {
    return new File(Paths.document, VAULT_FILE_NAME);
  }

  public async readSealedVault(): Promise<SealedLocalVault | null> {
    const file = this.getVaultFile();
    if (!file.exists) {
      return null;
    }

    const content = await file.text();
    const parsed: unknown = JSON.parse(content);
    const validated = SealedLocalVaultSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error('El archivo local de bóveda cifrada presenta un formato inválido.');
    }
    return validated.data;
  }

  public async writeSealedVault(sealed: SealedLocalVault): Promise<void> {
    const file = this.getVaultFile();
    file.write(JSON.stringify(sealed));
  }
}

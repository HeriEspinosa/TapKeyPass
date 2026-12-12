/**
 * Adaptador de almacenamiento cifrado en disco para la bóveda móvil.
 * Autor: Ing. Heri Espinosa
 *
 * Persiste únicamente sobres autenticados (v1 heredado o v2 con claves por espacio)
 * dentro del directorio sandbox privado de la aplicación utilizando la API moderna
 * de `expo-file-system` (Expo SDK 58). Durante la migración v1 → v2 guarda además
 * una copia previa del sobre v1 en un archivo aparte, que se borra al verificar la v2.
 */

import type { SealedLocalVault } from '@tapkeypass/shared-crypto';
import { File, Paths } from 'expo-file-system';
import type { EncryptedStoragePort, StoredVaultEnvelope } from '../core/ports.js';
import { parseLegacySnapshot, parseStoredVaultEnvelope } from './vault-envelope.js';

const VAULT_FILE_NAME = 'tapkeypass.vault.enc.json';
const MIGRATION_SNAPSHOT_FILE_NAME = 'tapkeypass.vault.premigration.enc.json';

export class EncryptedFileStorageAdapter implements EncryptedStoragePort {
  public async readSealedVault(): Promise<StoredVaultEnvelope | null> {
    const file = new File(Paths.document, VAULT_FILE_NAME);
    return file.exists ? parseStoredVaultEnvelope(await file.text(), 'el archivo local') : null;
  }

  public async writeSealedVault(sealed: StoredVaultEnvelope): Promise<void> {
    new File(Paths.document, VAULT_FILE_NAME).write(JSON.stringify(sealed));
  }

  public async readMigrationSnapshot(): Promise<SealedLocalVault | null> {
    const file = new File(Paths.document, MIGRATION_SNAPSHOT_FILE_NAME);
    return file.exists ? parseLegacySnapshot(await file.text(), 'el archivo local') : null;
  }

  public async writeMigrationSnapshot(sealed: SealedLocalVault): Promise<void> {
    new File(Paths.document, MIGRATION_SNAPSHOT_FILE_NAME).write(JSON.stringify(sealed));
  }

  public async clearMigrationSnapshot(): Promise<void> {
    const file = new File(Paths.document, MIGRATION_SNAPSHOT_FILE_NAME);
    if (file.exists) {
      file.delete();
    }
  }
}

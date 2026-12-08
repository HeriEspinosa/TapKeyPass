/**
 * Adaptador de exportación e importación nativa de respaldos cifrados `.tkpv`.
 * Autor: Ing. Heri Espinosa
 */

import type { EncryptedVaultBackup } from '@tapkeypass/shared-types';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function shareEncryptedBackupFile(backup: EncryptedVaultBackup): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `tapkeypass-backup-${stamp}.tkpv`;
  const file = new File(Paths.cache, fileName);
  file.write(JSON.stringify(backup, null, 2));

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Guardar respaldo cifrado TapKeyPass (.tkpv)',
    });
  }

  return file.uri;
}

export async function pickEncryptedBackupFile(): Promise<unknown | null> {
  const selection = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (selection.canceled) {
    return null;
  }

  const asset = selection.assets[0];
  if (!asset) {
    return null;
  }

  const file = new File(asset.uri);
  const raw = await file.text();
  return JSON.parse(raw) as unknown;
}

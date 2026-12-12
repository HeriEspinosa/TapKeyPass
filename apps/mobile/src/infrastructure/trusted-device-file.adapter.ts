/**
 * Archivo sellado de dispositivos de confianza en el directorio privado de la app.
 * Autor: Ing. Heri Espinosa
 *
 * Solo escribe el sobre cifrado que produce `DeviceTrustService`; la validación del contenido
 * ocurre al descifrar (Zod), nunca aquí.
 */

import { File, Paths } from 'expo-file-system';
import type { TrustedDeviceStoragePort } from '../core/ports.js';

const TRUST_FILE_NAME = 'tapkeypass.trusted-devices.enc.json';

export class TrustedDeviceFileAdapter implements TrustedDeviceStoragePort {
  private file(): File {
    return new File(Paths.document, TRUST_FILE_NAME);
  }

  public async readSealed(): Promise<unknown> {
    const file = this.file();
    if (!file.exists) {
      return null;
    }
    try {
      return JSON.parse(await file.text());
    } catch {
      return null;
    }
  }

  public async writeSealed(sealed: unknown): Promise<void> {
    this.file().write(JSON.stringify(sealed));
  }
}

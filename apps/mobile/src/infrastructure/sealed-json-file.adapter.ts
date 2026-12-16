/**
 * Archivo JSON sellado en el directorio privado de la app.
 * Autor: Ing. Heri Espinosa
 *
 * Solo escribe y lee el sobre cifrado que producen los servicios del core (lista de confianza,
 * estado de sincronía); la validación del contenido ocurre al descifrar (Zod), nunca aquí.
 */

import { File, Paths } from 'expo-file-system';
import type { TrustedDeviceStoragePort } from '../core/ports.js';

export class SealedJsonFileAdapter implements TrustedDeviceStoragePort {
  private readonly fileName: string;

  public constructor(fileName: string) {
    this.fileName = fileName;
  }

  private file(): File {
    return new File(Paths.document, this.fileName);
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

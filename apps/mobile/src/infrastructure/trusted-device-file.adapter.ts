/**
 * Archivo sellado de dispositivos de confianza en el directorio privado de la app.
 * Autor: Ing. Heri Espinosa
 *
 * Solo escribe el sobre cifrado que produce `DeviceTrustService`; la validación del contenido
 * ocurre al descifrar (Zod), nunca aquí.
 */

import { SealedJsonFileAdapter } from './sealed-json-file.adapter.js';

const TRUST_FILE_NAME = 'tapkeypass.trusted-devices.enc.json';

export class TrustedDeviceFileAdapter extends SealedJsonFileAdapter {
  public constructor() {
    super(TRUST_FILE_NAME);
  }
}

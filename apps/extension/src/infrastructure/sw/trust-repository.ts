/**
 * Repositorio del teléfono de confianza de la extensión (patrón Repository).
 * Autor: Ing. Heri Espinosa
 *
 * Guarda en `chrome.storage.local` SOLO material público: la identidad del teléfono, el canal
 * estable del relay, la suite acordada y el código de seguridad confirmado. Se valida con Zod
 * al leer; un registro corrupto se trata como inexistente (hay que volver a emparejar).
 */

import { TrustedDeviceRecordSchema, type TrustedDeviceRecord } from '@tapkeypass/shared-types';

export interface TrustRepository {
  load: () => Promise<TrustedDeviceRecord | null>;
  save: (record: TrustedDeviceRecord) => Promise<void>;
  clear: () => Promise<void>;
}

export class ChromeTrustRepository implements TrustRepository {
  private static readonly KEY = 'tapkeypass:trustedPhone';

  public async load(): Promise<TrustedDeviceRecord | null> {
    const data = await chrome.storage.local.get(ChromeTrustRepository.KEY);
    const parsed = TrustedDeviceRecordSchema.safeParse(data[ChromeTrustRepository.KEY]);
    return parsed.success ? parsed.data : null;
  }

  public async save(record: TrustedDeviceRecord): Promise<void> {
    await chrome.storage.local.set({ [ChromeTrustRepository.KEY]: TrustedDeviceRecordSchema.parse(record) });
  }

  public async clear(): Promise<void> {
    await chrome.storage.local.remove(ChromeTrustRepository.KEY);
  }
}

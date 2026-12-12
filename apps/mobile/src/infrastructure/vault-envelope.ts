/**
 * Validación del sobre de bóveda leído desde disco (v1 heredado o v2).
 * Autor: Ing. Heri Espinosa
 *
 * Compartido por los adaptadores de archivo y MMKV para que ambos acepten exactamente
 * los mismos formatos y rechacen cualquier otro contenido antes de intentar descifrarlo.
 */

import { SealedLocalVaultSchema, SealedVaultV2Schema } from '@tapkeypass/shared-crypto';
import { z } from 'zod';
import type { StoredVaultEnvelope } from '../core/ports.js';

const StoredVaultEnvelopeSchema = z.union([SealedVaultV2Schema, SealedLocalVaultSchema]);

export function parseStoredVaultEnvelope(raw: string, source: string): StoredVaultEnvelope {
  const validated = StoredVaultEnvelopeSchema.safeParse(JSON.parse(raw));
  if (!validated.success) {
    throw new Error(`El sobre cifrado almacenado en ${source} presenta un formato inválido.`);
  }
  return validated.data;
}

export function parseLegacySnapshot(raw: string, source: string): z.infer<typeof SealedLocalVaultSchema> {
  const validated = SealedLocalVaultSchema.safeParse(JSON.parse(raw));
  if (!validated.success) {
    throw new Error(`La copia previa a la migración en ${source} presenta un formato inválido.`);
  }
  return validated.data;
}

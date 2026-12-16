/**
 * Lotes de cambios de un espacio cifrados con su Clave de Espacio (Fase 4b).
 * Autor: Ing. Heri Espinosa
 *
 * Doble capa:
 * - **Capa de espacio:** XChaCha20-Poly1305 con la Clave de Espacio de la época indicada y el AAD
 *   `workspaceId | época | batchId`. Solo los miembros con la clave vigente pueden leerlo; al sacar
 *   a alguien la clave cambia y sus copias antiguas dejan de servir para los lotes nuevos.
 * - **Capa de sobre:** el lote cifrado viaja dentro de un sobre sellado para cada miembro,
 *   firmado por quien lo envía (autoría y destinatario).
 *
 * `splitChangeSet` reparte un conjunto grande en lotes que caben en un sobre.
 */

import {
  CRYPTO_ALGORITHMS,
  CryptoError,
  SYNC,
  ValidationError,
  WorkspaceChangeSetSchema,
  WorkspaceItemsPayloadSchema,
  type WorkspaceChangeSet,
  type WorkspaceItemsPayload,
} from '@tapkeypass/shared-types';
import { decryptAead, encryptAead } from '../core/aead.js';
import { bytesToUtf8, decodeBase64Url, encodeBase64Url, randomUuid, utf8ToBytes, zeroize } from '../core/bytes.js';

function changesAad(workspaceId: string, keyEpoch: number, batchId: string): Uint8Array {
  return utf8ToBytes(`tapkeypass:workspace-changes:v1|${workspaceId}|${keyEpoch}|${batchId}`);
}

/** Cifra un lote con la Clave de Espacio. */
export function sealWorkspaceChanges(
  workspaceKey: Uint8Array,
  keyEpoch: number,
  changes: WorkspaceChangeSet,
): WorkspaceItemsPayload {
  const validated = WorkspaceChangeSetSchema.safeParse(changes);
  if (!validated.success) {
    throw new ValidationError('El lote de cambios no cumple el esquema.');
  }
  const batchId = randomUuid();
  const plaintext = utf8ToBytes(JSON.stringify(validated.data));
  try {
    const sealed = encryptAead(
      workspaceKey,
      plaintext,
      changesAad(validated.data.workspaceId, keyEpoch, batchId),
      CRYPTO_ALGORITHMS.AEAD_PRIMARY,
    );
    return {
      kind: 'workspace_items',
      workspaceId: validated.data.workspaceId,
      keyEpoch,
      batchId,
      nonceB64: encodeBase64Url(sealed.nonce),
      ciphertextB64: encodeBase64Url(sealed.ciphertext),
    };
  } finally {
    zeroize(plaintext);
  }
}

/** Descifra y valida un lote. Lanza `ENVELOPE_INVALID` si la clave no corresponde o fue alterado. */
export function openWorkspaceChanges(workspaceKey: Uint8Array, rawPayload: unknown): WorkspaceChangeSet {
  const payload = WorkspaceItemsPayloadSchema.safeParse(rawPayload);
  if (!payload.success) {
    throw new CryptoError('ENVELOPE_INVALID', 'El lote de cambios no tiene un formato válido.');
  }
  let plaintext: Uint8Array | null = null;
  try {
    plaintext = decryptAead(
      workspaceKey,
      decodeBase64Url(payload.data.nonceB64),
      decodeBase64Url(payload.data.ciphertextB64),
      changesAad(payload.data.workspaceId, payload.data.keyEpoch, payload.data.batchId),
      CRYPTO_ALGORITHMS.AEAD_PRIMARY,
    );
    const changes = WorkspaceChangeSetSchema.safeParse(JSON.parse(bytesToUtf8(plaintext)));
    if (!changes.success || changes.data.workspaceId !== payload.data.workspaceId) {
      throw new CryptoError('ENVELOPE_INVALID', 'El contenido del lote no cumple el esquema.');
    }
    return changes.data;
  } catch (error) {
    if (error instanceof CryptoError && error.code === 'ENVELOPE_INVALID') {
      throw error;
    }
    throw new CryptoError('ENVELOPE_INVALID', 'No fue posible descifrar el lote con la clave del espacio.');
  } finally {
    zeroize(plaintext);
  }
}

function byteLength(value: unknown): number {
  return utf8ToBytes(JSON.stringify(value)).byteLength;
}

/**
 * Reparte un conjunto de cambios en lotes de hasta `targetBytes` (JSON sin cifrar) y
 * `SYNC.MAX_CHANGESET_ITEMS` entradas. Los metadatos del espacio van en el primer lote.
 * Un conjunto sin metadatos, elementos ni borrados no produce lotes.
 */
export function splitChangeSet(
  changes: WorkspaceChangeSet,
  targetBytes: number = SYNC.CHANGESET_TARGET_BYTES,
): WorkspaceChangeSet[] {
  const batches: WorkspaceChangeSet[] = [];
  const empty = (): WorkspaceChangeSet => ({ workspaceId: changes.workspaceId, upserts: [], deletions: [] });
  let current: WorkspaceChangeSet = changes.workspace ? { ...empty(), workspace: changes.workspace } : empty();
  let currentBytes = byteLength(current);

  const entries = (batch: WorkspaceChangeSet): number => batch.upserts.length + batch.deletions.length;
  const makeRoom = (extraBytes: number): void => {
    const full = entries(current) >= SYNC.MAX_CHANGESET_ITEMS || currentBytes + extraBytes > targetBytes;
    if (full && entries(current) > 0) {
      batches.push(current);
      current = empty();
      currentBytes = byteLength(current);
    }
  };

  for (const item of changes.upserts) {
    const itemBytes = byteLength(item) + 1;
    makeRoom(itemBytes);
    current.upserts.push(item);
    currentBytes += itemBytes;
  }
  for (const deletion of changes.deletions) {
    const deletionBytes = byteLength(deletion) + 1;
    makeRoom(deletionBytes);
    current.deletions.push(deletion);
    currentBytes += deletionBytes;
  }
  if (entries(current) > 0 || current.workspace) {
    batches.push(current);
  }
  return batches;
}

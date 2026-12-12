/**
 * Sellado en reposo de la bóveda v2 con jerarquía de claves por espacio.
 * Autor: Ing. Heri Espinosa
 *
 * Jerarquía:
 * 1. **Clave Raíz** (32 bytes): la clave maestra custodiada por Keychain/Keystore.
 * 2. **Clave de Espacio** (32 bytes, una por espacio): aleatoria, guardada envuelta con la Raíz.
 * 3. **Elementos**: cada uno se cifra con la clave de su espacio y un AAD que liga
 *    `vaultId | itemId | workspaceId | revision`, así un elemento no se puede mover a otro
 *    espacio ni reutilizar en otra revisión sin que falle la autenticación.
 *
 * Además, un **MAC de manifiesto** (HMAC-SHA256 con una subclave HKDF de la Raíz) cubre la
 * lista completa de espacios y elementos cifrados. Sin él, quien tuviera acceso al archivo
 * podría borrar elementos sueltos sin que nadie lo notara; con él, cualquier borrado,
 * reordenamiento o mezcla de piezas de otra revisión se detecta antes de descifrar nada.
 *
 * Límite conocido: sustituir el archivo completo por una copia antigua íntegra (rollback total)
 * no se detecta en local; requiere un contador externo y queda para el buzón de la Fase 4.
 */

import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  CRYPTO_ALGORITHMS,
  CryptoError,
  SEALED_VAULT_V2_FORMAT,
  VAULT_LIMITS,
  ValidationError,
  VaultDocumentV2Schema,
  VaultItemSchema,
  WorkspaceSchema,
  type AeadAlgorithm,
  type VaultDocumentV2,
  type VaultItem,
  type Workspace,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import { decryptAead, encryptAead } from '../core/aead.js';
import {
  bytesToUtf8,
  constantTimeEqual,
  decodeBase64Url,
  encodeBase64Url,
  randomBytes,
  utf8ToBytes,
  zeroize,
} from '../core/bytes.js';

const AeadBlobSchema = z.object({
  nonceB64: z.string().min(16).max(64),
  ciphertextB64: z.string().min(24),
});

type AeadBlob = z.infer<typeof AeadBlobSchema>;

export const SealedWorkspaceRecordSchema = z.object({
  id: z.string().uuid(),
  wrappedKey: AeadBlobSchema,
  sealedMeta: AeadBlobSchema,
});

export const SealedItemRecordSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  nonceB64: z.string().min(16).max(64),
  ciphertextB64: z.string().min(24),
});

export const SealedVaultV2Schema = z.object({
  format: z.literal(SEALED_VAULT_V2_FORMAT),
  algorithm: z.enum([CRYPTO_ALGORITHMS.AEAD_PRIMARY, CRYPTO_ALGORITHMS.AEAD_FALLBACK]),
  vaultId: z.string().uuid(),
  revision: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
  workspaces: z.array(SealedWorkspaceRecordSchema).min(1).max(VAULT_LIMITS.MAX_WORKSPACES),
  items: z.array(SealedItemRecordSchema).max(VAULT_LIMITS.MAX_ITEMS),
  manifestMacB64: z.string().min(40).max(64),
});

export type SealedVaultV2 = z.infer<typeof SealedVaultV2Schema>;

/**
 * Llavero en memoria de Claves de Espacio. Solo existe mientras la bóveda está desbloqueada
 * y se borra con `zeroizeAll()` al bloquear.
 */
export class WorkspaceKeyring {
  private readonly keys = new Map<string, Uint8Array>();

  public has(workspaceId: string): boolean {
    return this.keys.has(workspaceId);
  }

  /** Devuelve la clave del espacio o lanza si no existe (nunca la genera en silencio). */
  public get(workspaceId: string): Uint8Array {
    const key = this.keys.get(workspaceId);
    if (!key) {
      throw new CryptoError('CRYPTO_ERROR', 'Falta la clave del espacio solicitado.');
    }
    return key;
  }

  public set(workspaceId: string, key: Uint8Array): void {
    if (key.byteLength !== VAULT_LIMITS.WORKSPACE_KEY_BYTES) {
      throw new CryptoError('CRYPTO_ERROR', 'La clave de espacio debe medir 32 bytes.');
    }
    const previous = this.keys.get(workspaceId);
    if (previous && previous !== key) {
      zeroize(previous);
    }
    this.keys.set(workspaceId, key);
  }

  /**
   * Alinea el llavero con los espacios del documento: genera claves nuevas para espacios
   * recién creados y borra de memoria las de espacios eliminados.
   */
  public syncWith(document: Pick<VaultDocumentV2, 'workspaces'>): void {
    const wanted = new Set(document.workspaces.map((workspace) => workspace.id));
    for (const [workspaceId, key] of this.keys) {
      if (!wanted.has(workspaceId)) {
        zeroize(key);
        this.keys.delete(workspaceId);
      }
    }
    for (const workspaceId of wanted) {
      if (!this.keys.has(workspaceId)) {
        this.keys.set(workspaceId, randomBytes(VAULT_LIMITS.WORKSPACE_KEY_BYTES));
      }
    }
  }

  /**
   * Sustituye la clave de un espacio por una nueva. Los elementos de ese espacio quedan
   * recifrados en el siguiente sellado; los demás espacios no se tocan.
   */
  public rotate(workspaceId: string): void {
    this.get(workspaceId);
    this.set(workspaceId, randomBytes(VAULT_LIMITS.WORKSPACE_KEY_BYTES));
  }

  public zeroizeAll(): void {
    for (const key of this.keys.values()) {
      zeroize(key);
    }
    this.keys.clear();
  }
}

function workspaceKeyAad(vaultId: string, workspaceId: string): Uint8Array {
  return utf8ToBytes(`tapkeypass:vault-v2:ws-key|${vaultId}|${workspaceId}`);
}

function workspaceMetaAad(vaultId: string, workspaceId: string): Uint8Array {
  return utf8ToBytes(`tapkeypass:vault-v2:ws-meta|${vaultId}|${workspaceId}`);
}

function itemAad(vaultId: string, itemId: string, workspaceId: string, revision: number): Uint8Array {
  return utf8ToBytes(`tapkeypass:vault-v2:item|${vaultId}|${itemId}|${workspaceId}|${revision}`);
}

function deriveManifestKey(rootKey: Uint8Array, vaultId: string): Uint8Array {
  return hkdf(sha256, rootKey, utf8ToBytes(vaultId), utf8ToBytes('tapkeypass:vault-v2:manifest'), 32);
}

/**
 * Serializa de forma canónica todo lo que el MAC protege. Los campos son UUID, enteros,
 * fechas ISO o base64url, ninguno contiene `|` ni saltos de línea, así que la concatenación
 * no es ambigua.
 */
function manifestBytes(sealed: Omit<SealedVaultV2, 'manifestMacB64'>): Uint8Array {
  const lines = [
    `${sealed.format}|${sealed.algorithm}|${sealed.vaultId}|${sealed.revision}|${sealed.updatedAt}`,
    ...sealed.workspaces.map(
      (record) =>
        `w|${record.id}|${record.wrappedKey.nonceB64}|${record.wrappedKey.ciphertextB64}|${record.sealedMeta.nonceB64}|${record.sealedMeta.ciphertextB64}`,
    ),
    ...sealed.items.map(
      (record) => `i|${record.id}|${record.workspaceId}|${record.nonceB64}|${record.ciphertextB64}`,
    ),
  ];
  return utf8ToBytes(lines.join('\n'));
}

function computeManifestMac(
  rootKey: Uint8Array,
  sealed: Omit<SealedVaultV2, 'manifestMacB64'>,
): Uint8Array {
  const macKey = deriveManifestKey(rootKey, sealed.vaultId);
  try {
    return hmac(sha256, macKey, manifestBytes(sealed));
  } finally {
    zeroize(macKey);
  }
}

function sealJson(key: Uint8Array, value: unknown, aad: Uint8Array, algorithm: AeadAlgorithm): AeadBlob {
  const plaintext = utf8ToBytes(JSON.stringify(value));
  try {
    const sealed = encryptAead(key, plaintext, aad, algorithm);
    return {
      nonceB64: encodeBase64Url(sealed.nonce),
      ciphertextB64: encodeBase64Url(sealed.ciphertext),
    };
  } finally {
    zeroize(plaintext);
  }
}

function openJson(key: Uint8Array, blob: AeadBlob, aad: Uint8Array, algorithm: AeadAlgorithm): unknown {
  const plaintext = decryptAead(
    key,
    decodeBase64Url(blob.nonceB64),
    decodeBase64Url(blob.ciphertextB64),
    aad,
    algorithm,
  );
  try {
    return JSON.parse(bytesToUtf8(plaintext));
  } finally {
    zeroize(plaintext);
  }
}

/**
 * Sella la bóveda v2 completa. El llavero debe contener la clave de cada espacio del documento
 * (usa `keyring.syncWith(document)` antes de llamar).
 */
export function sealVaultV2(
  document: VaultDocumentV2,
  rootKey: Uint8Array,
  keyring: WorkspaceKeyring,
  algorithm: AeadAlgorithm = CRYPTO_ALGORITHMS.AEAD_PRIMARY,
): SealedVaultV2 {
  const validated = VaultDocumentV2Schema.safeParse(document);
  if (!validated.success) {
    throw new ValidationError('La bóveda v2 no cumple el esquema requerido antes del cifrado.');
  }
  const vault = validated.data;

  const workspaces = vault.workspaces.map((workspace) => {
    const workspaceKey = keyring.get(workspace.id);
    const wrappedKey = encryptAead(
      rootKey,
      workspaceKey,
      workspaceKeyAad(vault.vaultId, workspace.id),
      algorithm,
    );
    return {
      id: workspace.id,
      wrappedKey: {
        nonceB64: encodeBase64Url(wrappedKey.nonce),
        ciphertextB64: encodeBase64Url(wrappedKey.ciphertext),
      },
      sealedMeta: sealJson(workspaceKey, workspace, workspaceMetaAad(vault.vaultId, workspace.id), algorithm),
    };
  });

  const items = vault.items.map((item) => {
    const blob = sealJson(
      keyring.get(item.workspaceId),
      item,
      itemAad(vault.vaultId, item.id, item.workspaceId, vault.revision),
      algorithm,
    );
    return { id: item.id, workspaceId: item.workspaceId, ...blob };
  });

  const unsigned = {
    format: SEALED_VAULT_V2_FORMAT,
    algorithm,
    vaultId: vault.vaultId,
    revision: vault.revision,
    updatedAt: vault.updatedAt,
    workspaces,
    items,
  } as const;

  return { ...unsigned, manifestMacB64: encodeBase64Url(computeManifestMac(rootKey, unsigned)) };
}

export interface UnsealedVaultV2 {
  readonly document: VaultDocumentV2;
  readonly keyring: WorkspaceKeyring;
}

/**
 * Verifica el MAC del manifiesto, desenvuelve las Claves de Espacio y descifra cada elemento.
 * Si algo falla se borran de memoria las claves ya desenvueltas.
 */
export function unsealVaultV2(rawSealed: unknown, rootKey: Uint8Array): UnsealedVaultV2 {
  const parsed = SealedVaultV2Schema.safeParse(rawSealed);
  if (!parsed.success) {
    throw new ValidationError('El sobre cifrado de la bóveda v2 está corrupto.');
  }
  const sealed = parsed.data;
  const { manifestMacB64, ...unsigned } = sealed;

  const expectedMac = computeManifestMac(rootKey, unsigned);
  const validMac = constantTimeEqual(expectedMac, decodeBase64Url(manifestMacB64));
  zeroize(expectedMac);
  if (!validMac) {
    throw new CryptoError(
      'VAULT_INTEGRITY_FAILED',
      'La bóveda fue alterada: el manifiesto no coincide con su contenido.',
    );
  }

  const keyring = new WorkspaceKeyring();
  try {
    const workspaces: Workspace[] = sealed.workspaces.map((record) => {
      const workspaceKey = decryptAead(
        rootKey,
        decodeBase64Url(record.wrappedKey.nonceB64),
        decodeBase64Url(record.wrappedKey.ciphertextB64),
        workspaceKeyAad(sealed.vaultId, record.id),
        sealed.algorithm,
      );
      keyring.set(record.id, workspaceKey);
      const meta = WorkspaceSchema.safeParse(
        openJson(workspaceKey, record.sealedMeta, workspaceMetaAad(sealed.vaultId, record.id), sealed.algorithm),
      );
      if (!meta.success || meta.data.id !== record.id) {
        throw new ValidationError('Los metadatos de un espacio no cumplen el esquema esperado.');
      }
      return meta.data;
    });

    const items: VaultItem[] = sealed.items.map((record) => {
      const item = VaultItemSchema.safeParse(
        openJson(
          keyring.get(record.workspaceId),
          record,
          itemAad(sealed.vaultId, record.id, record.workspaceId, sealed.revision),
          sealed.algorithm,
        ),
      );
      if (!item.success || item.data.id !== record.id || item.data.workspaceId !== record.workspaceId) {
        throw new ValidationError('Un elemento descifrado no cumple el esquema esperado.');
      }
      return item.data;
    });

    const document = VaultDocumentV2Schema.safeParse({
      version: 2,
      vaultId: sealed.vaultId,
      revision: sealed.revision,
      updatedAt: sealed.updatedAt,
      workspaces,
      items,
    });
    if (!document.success) {
      throw new ValidationError('La bóveda v2 descifrada no cumple el esquema esperado.');
    }
    return { document: document.data, keyring };
  } catch (error) {
    keyring.zeroizeAll();
    throw error;
  }
}

/** Guarda de tipo: distingue el sobre v2 del sobre v1 (`SealedLocalVault`). */
export function isSealedVaultV2(raw: unknown): raw is SealedVaultV2 {
  return SealedVaultV2Schema.safeParse(raw).success;
}

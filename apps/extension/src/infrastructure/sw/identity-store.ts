/**
 * Custodia de la identidad de largo plazo de la extensión (ML-DSA-87 + Ed25519).
 * Autor: Ing. Heri Espinosa
 *
 * Modelo de custodia:
 * - La identidad completa se deriva de una semilla de 32 bytes (ver shared-crypto/identity.ts).
 * - La semilla se guarda en `chrome.storage.local` CIFRADA con AES-256-GCM.
 * - La clave AES es una `CryptoKey` NO EXTRAÍBLE creada con WebCrypto y guardada en IndexedDB:
 *   el código JavaScript puede usarla para cifrar/descifrar, pero nunca leer sus bytes. Copiar
 *   el perfil de `chrome.storage` a otra máquina no basta para robar la identidad.
 * - Si la clave de IndexedDB se pierde (perfil limpiado), la semilla ya no se puede abrir: se
 *   genera una identidad nueva y el vínculo de confianza anterior se descarta (hay que volver a
 *   escanear el QR). Es el comportamiento seguro por defecto.
 * - Nunca se guardan credenciales en la extensión.
 */

import {
  decodeBase64Url,
  deriveDeviceIdentity,
  encodeBase64Url,
  generateDeviceIdentitySeed,
  randomUuid,
  utf8ToBytes,
  zeroize,
  type HandshakeSigner,
} from '@tapkeypass/shared-crypto';
import { z } from 'zod';

/** Puerto: clave de envoltura no extraíble (IndexedDB en producción). */
export interface WrappingKeyPort {
  getOrCreateKey: () => Promise<CryptoKey>;
}

/** Puerto: almacenamiento clave-valor del registro sellado (`chrome.storage.local`). */
export interface IdentityRecordPort {
  load: () => Promise<unknown>;
  save: (record: StoredExtensionIdentity) => Promise<void>;
}

export const StoredExtensionIdentitySchema = z.object({
  v: z.literal(1),
  deviceId: z.string().uuid(),
  ivB64: z.string().min(16).max(24),
  sealedSeedB64: z.string().min(40).max(80),
});
export type StoredExtensionIdentity = z.infer<typeof StoredExtensionIdentitySchema>;

function aadFor(deviceId: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(utf8ToBytes(`tapkeypass:extension-identity:v1|${deviceId}`));
}

export class ExtensionIdentityStore {
  private readonly wrappingKey: WrappingKeyPort;
  private readonly records: IdentityRecordPort;
  private readonly onIdentityReset: () => Promise<void>;
  private cached: HandshakeSigner | null = null;

  public constructor(deps: {
    readonly wrappingKey: WrappingKeyPort;
    readonly records: IdentityRecordPort;
    /** Se invoca si hubo que crear una identidad nueva sobre una anterior ilegible. */
    readonly onIdentityReset: () => Promise<void>;
  }) {
    this.wrappingKey = deps.wrappingKey;
    this.records = deps.records;
    this.onIdentityReset = deps.onIdentityReset;
  }

  /** Devuelve el firmante de la extensión, creándolo la primera vez. */
  public async loadSigner(): Promise<HandshakeSigner> {
    if (this.cached) {
      return this.cached;
    }
    const key = await this.wrappingKey.getOrCreateKey();
    const parsed = StoredExtensionIdentitySchema.safeParse(await this.records.load());

    if (parsed.success) {
      const seed = await this.openSeed(key, parsed.data);
      if (seed) {
        this.cached = { deviceId: parsed.data.deviceId, identity: deriveDeviceIdentity(seed) };
        zeroize(seed);
        return this.cached;
      }
      // Registro presente pero ilegible: la clave de IndexedDB cambió o el registro fue alterado.
      await this.onIdentityReset();
    }

    this.cached = await this.createIdentity(key);
    return this.cached;
  }

  private async openSeed(key: CryptoKey, record: StoredExtensionIdentity): Promise<Uint8Array | null> {
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(decodeBase64Url(record.ivB64)), additionalData: aadFor(record.deviceId) },
        key,
        new Uint8Array(decodeBase64Url(record.sealedSeedB64)),
      );
      return new Uint8Array(plain);
    } catch {
      return null;
    }
  }

  private async createIdentity(key: CryptoKey): Promise<HandshakeSigner> {
    const deviceId = randomUuid();
    const seed = generateDeviceIdentitySeed();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    try {
      const sealed = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aadFor(deviceId) },
        key,
        new Uint8Array(seed),
      );
      await this.records.save({
        v: 1,
        deviceId,
        ivB64: encodeBase64Url(iv),
        sealedSeedB64: encodeBase64Url(new Uint8Array(sealed)),
      });
      return { deviceId, identity: deriveDeviceIdentity(seed) };
    } finally {
      zeroize(seed);
    }
  }
}

/** Adaptador IndexedDB: crea y conserva una CryptoKey AES-GCM no extraíble. */
export class IndexedDbWrappingKeyStore implements WrappingKeyPort {
  private static readonly DB_NAME = 'tapkeypass-keystore';
  private static readonly STORE = 'keys';
  private static readonly KEY_ID = 'identity-wrapping-key-v1';

  public async getOrCreateKey(): Promise<CryptoKey> {
    const db = await this.openDb();
    try {
      const existing = await this.request<unknown>(
        db.transaction(IndexedDbWrappingKeyStore.STORE, 'readonly')
          .objectStore(IndexedDbWrappingKeyStore.STORE)
          .get(IndexedDbWrappingKeyStore.KEY_ID),
      );
      if (existing instanceof CryptoKey) {
        return existing;
      }
      const created = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]);
      await this.request(
        db.transaction(IndexedDbWrappingKeyStore.STORE, 'readwrite')
          .objectStore(IndexedDbWrappingKeyStore.STORE)
          .put(created, IndexedDbWrappingKeyStore.KEY_ID),
      );
      return created;
    } finally {
      db.close();
    }
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(IndexedDbWrappingKeyStore.DB_NAME, 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore(IndexedDbWrappingKeyStore.STORE);
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error ?? new Error('IndexedDB no disponible.'));
    });
  }

  private request<T>(req: IDBRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error ?? new Error('Operación IndexedDB fallida.'));
    });
  }
}

/** Adaptador `chrome.storage.local` del registro sellado de identidad. */
export class ChromeIdentityRecordStore implements IdentityRecordPort {
  private static readonly KEY = 'tapkeypass:extensionIdentity';

  public async load(): Promise<unknown> {
    const data = await chrome.storage.local.get(ChromeIdentityRecordStore.KEY);
    return data[ChromeIdentityRecordStore.KEY];
  }

  public async save(record: StoredExtensionIdentity): Promise<void> {
    await chrome.storage.local.set({ [ChromeIdentityRecordStore.KEY]: record });
  }
}

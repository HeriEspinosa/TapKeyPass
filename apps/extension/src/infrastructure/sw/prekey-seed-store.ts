/**
 * Custodia de las semillas de prekey del buzón en la extensión.
 * Autor: Ing. Heri Espinosa
 *
 * Mismo modelo que la identidad: el JSON con las semillas se cifra con AES-256-GCM usando la
 * `CryptoKey` NO EXTRAÍBLE de IndexedDB y solo el texto cifrado va a `chrome.storage.local`.
 * Si no se puede abrir (clave perdida o registro alterado) se trata como inexistente: el
 * cliente del buzón genera una prekey nueva y la vuelve a publicar.
 */

import {
  StoredPrekeySeedsSchema,
  bytesToUtf8,
  decodeBase64Url,
  encodeBase64Url,
  utf8ToBytes,
  type PrekeySeedStore,
  type StoredPrekeySeeds,
} from '@tapkeypass/shared-crypto';
import { z } from 'zod';
import type { WrappingKeyPort } from './identity-store.js';

const STORAGE_KEY = 'tapkeypass:mailboxPrekeys';
const AAD = new Uint8Array(utf8ToBytes('tapkeypass:extension-prekeys:v1'));

const SealedSeedsSchema = z.object({
  v: z.literal(1),
  ivB64: z.string().min(16).max(24),
  sealedB64: z.string().min(40).max(1_024),
});

/** Almacenamiento clave-valor mínimo (en producción, `chrome.storage.local`). */
export interface KeyValuePort {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
}

export const chromeLocalKeyValue: KeyValuePort = {
  get: async (key) => (await chrome.storage.local.get(key))[key],
  set: async (key, value) => {
    await chrome.storage.local.set({ [key]: value });
  },
};

export class SealedPrekeySeedStore implements PrekeySeedStore {
  private readonly wrappingKey: WrappingKeyPort;
  private readonly storage: KeyValuePort;

  public constructor(wrappingKey: WrappingKeyPort, storage: KeyValuePort = chromeLocalKeyValue) {
    this.wrappingKey = wrappingKey;
    this.storage = storage;
  }

  public async load(): Promise<StoredPrekeySeeds | null> {
    const sealed = SealedSeedsSchema.safeParse(await this.storage.get(STORAGE_KEY));
    if (!sealed.success) {
      return null;
    }
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(decodeBase64Url(sealed.data.ivB64)), additionalData: AAD },
        await this.wrappingKey.getOrCreateKey(),
        new Uint8Array(decodeBase64Url(sealed.data.sealedB64)),
      );
      const parsed = StoredPrekeySeedsSchema.safeParse(JSON.parse(bytesToUtf8(new Uint8Array(plain))));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  public async save(seeds: StoredPrekeySeeds): Promise<void> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: AAD },
      await this.wrappingKey.getOrCreateKey(),
      new Uint8Array(utf8ToBytes(JSON.stringify(StoredPrekeySeedsSchema.parse(seeds)))),
    );
    await this.storage.set(STORAGE_KEY, {
      v: 1,
      ivB64: encodeBase64Url(iv),
      sealedB64: encodeBase64Url(new Uint8Array(sealed)),
    });
  }
}

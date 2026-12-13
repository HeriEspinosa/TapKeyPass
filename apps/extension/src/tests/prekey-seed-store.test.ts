// @vitest-environment node
/**
 * Pruebas del almacén cifrado de semillas de prekey del buzón en la extensión (Fase 4).
 * Autor: Ing. Heri Espinosa
 *
 * Usa WebCrypto real de Node con una CryptoKey no extraíble y un almacén clave-valor en memoria.
 */

import { encodeBase64Url, randomBytes } from '@tapkeypass/shared-crypto';
import { describe, expect, it } from 'vitest';
import type { WrappingKeyPort } from '../infrastructure/sw/identity-store.js';
import { SealedPrekeySeedStore, type KeyValuePort } from '../infrastructure/sw/prekey-seed-store.js';

class MemoryWrappingKey implements WrappingKeyPort {
  private key: CryptoKey | null = null;
  public async getOrCreateKey(): Promise<CryptoKey> {
    this.key ??= await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return this.key;
  }
}

function memoryKeyValue(): KeyValuePort & { readonly data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, value);
    },
  };
}

const seeds = {
  v: 1 as const,
  current: { seedB64: encodeBase64Url(randomBytes(32)), issuedAt: 1_800_000_000_000 },
};

describe('Semillas de prekey de la extensión', () => {
  it('guarda solo texto cifrado y lo recupera con la misma clave no extraíble', async () => {
    const storage = memoryKeyValue();
    const store = new SealedPrekeySeedStore(new MemoryWrappingKey(), storage);
    expect(await store.load()).toBeNull();

    await store.save(seeds);
    expect(JSON.stringify(Array.from(storage.data.values()))).not.toContain(seeds.current.seedB64);
    expect(await store.load()).toEqual(seeds);
  });

  it('trata como inexistente un registro que otra clave no puede abrir', async () => {
    const storage = memoryKeyValue();
    await new SealedPrekeySeedStore(new MemoryWrappingKey(), storage).save(seeds);
    expect(await new SealedPrekeySeedStore(new MemoryWrappingKey(), storage).load()).toBeNull();
  });
});

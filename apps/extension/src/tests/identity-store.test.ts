// @vitest-environment node
/**
 * Pruebas de la custodia de identidad de la extensión y de la etiqueta del navegador.
 * Autor: Ing. Heri Espinosa
 *
 * Usa WebCrypto real de Node con dobles en memoria de IndexedDB y `chrome.storage.local`.
 */

import { verifyHybridSignature, utf8ToBytes } from '@tapkeypass/shared-crypto';
import { describe, expect, it, vi } from 'vitest';
import { describeBrowser } from '../infrastructure/sw/device-label.js';
import {
  ExtensionIdentityStore,
  StoredExtensionIdentitySchema,
  type IdentityRecordPort,
  type StoredExtensionIdentity,
  type WrappingKeyPort,
} from '../infrastructure/sw/identity-store.js';

class MemoryWrappingKey implements WrappingKeyPort {
  private key: CryptoKey | null = null;
  public async getOrCreateKey(): Promise<CryptoKey> {
    this.key ??= await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return this.key;
  }
}

class MemoryRecords implements IdentityRecordPort {
  public record: StoredExtensionIdentity | null = null;
  public async load(): Promise<unknown> {
    return this.record;
  }
  public async save(record: StoredExtensionIdentity): Promise<void> {
    this.record = record;
  }
}

describe('Custodia de identidad de la extensión', () => {
  it('crea la identidad una vez y guarda solo la semilla cifrada', async () => {
    const records = new MemoryRecords();
    const store = new ExtensionIdentityStore({
      wrappingKey: new MemoryWrappingKey(),
      records,
      onIdentityReset: vi.fn(async () => undefined),
    });

    const signer = await store.loadSigner();
    expect(StoredExtensionIdentitySchema.safeParse(records.record).success).toBe(true);
    expect(JSON.stringify(records.record)).not.toContain(signer.identity.publicIdentity.ed25519B64);
    expect(await store.loadSigner()).toBe(signer);

    const message = utf8ToBytes('prueba');
    const signature = signer.identity.sign('handshake-offer', message);
    expect(verifyHybridSignature(signer.identity.publicIdentity, 'handshake-offer', message, signature)).toBe(true);
  });

  it('recupera la misma identidad tras reiniciar el Service Worker', async () => {
    const wrappingKey = new MemoryWrappingKey();
    const records = new MemoryRecords();
    const first = await new ExtensionIdentityStore({ wrappingKey, records, onIdentityReset: async () => undefined }).loadSigner();
    const second = await new ExtensionIdentityStore({ wrappingKey, records, onIdentityReset: async () => undefined }).loadSigner();

    expect(second.deviceId).toBe(first.deviceId);
    expect(second.identity.publicIdentity).toEqual(first.identity.publicIdentity);
  });

  it('si la clave no extraíble cambió, crea otra identidad y avisa para borrar el vínculo', async () => {
    const records = new MemoryRecords();
    const original = await new ExtensionIdentityStore({
      wrappingKey: new MemoryWrappingKey(),
      records,
      onIdentityReset: async () => undefined,
    }).loadSigner();

    const onIdentityReset = vi.fn(async () => undefined);
    const replaced = await new ExtensionIdentityStore({
      wrappingKey: new MemoryWrappingKey(),
      records,
      onIdentityReset,
    }).loadSigner();

    expect(onIdentityReset).toHaveBeenCalledTimes(1);
    expect(replaced.deviceId).not.toBe(original.deviceId);
  });
});

describe('Etiqueta del navegador', () => {
  it('describe navegador y sistema sin datos identificativos', () => {
    expect(
      describeBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36'),
    ).toBe('Chrome · Windows');
    expect(
      describeBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/141.0 Safari/537.36 Edg/141.0'),
    ).toBe('Edge · macOS');
    expect(describeBrowser('desconocido')).toBe('Navegador · Escritorio');
  });
});

/**
 * Casos de uso de identidad y dispositivos de confianza del teléfono (Clean Architecture — Core).
 * Autor: Ing. Heri Espinosa
 *
 * - Identidad: una semilla de 32 bytes en Keychain/Keystore (cabe holgadamente en SecureStore)
 *   de la que se derivan las claves ML-DSA-87 + Ed25519 en cada arranque.
 * - Lista de confianza: documento sellado con XChaCha20-Poly1305 en disco. La clave del sello
 *   vive en Keychain/Keystore, así que un atacante con acceso al archivo no puede leer ni
 *   AÑADIR un navegador «de confianza» sin pasar por el código de seguridad.
 * - Solo se guarda material público de los otros dispositivos; nunca sus secretos.
 */

import {
  decodeBase64Url,
  deriveDeviceIdentity,
  encodeBase64Url,
  generateDeviceIdentitySeed,
  randomBytes,
  randomUuid,
  sealDocument,
  unsealDocument,
  zeroize,
  type HandshakeSigner,
} from '@tapkeypass/shared-crypto';
import {
  TrustedDeviceListSchema,
  type TrustedDeviceList,
  type TrustedDeviceRecord,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import type { SecretStorePort, TrustedDeviceStoragePort } from './ports.js';

export const IDENTITY_SECRET_ALIAS = 'tapkeypass_device_identity_v1';
export const TRUST_LIST_KEY_ALIAS = 'tapkeypass_trust_list_key_v1';
const TRUST_LIST_AAD = 'trusted-devices';

const StoredIdentitySchema = z.object({
  v: z.literal(1),
  deviceId: z.string().uuid(),
  seedB64: z.string().length(43),
});

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export class DeviceTrustService {
  private readonly secrets: SecretStorePort;
  private readonly storage: TrustedDeviceStoragePort;
  private signer: HandshakeSigner | null = null;

  public constructor(deps: { readonly secrets: SecretStorePort; readonly storage: TrustedDeviceStoragePort }) {
    this.secrets = deps.secrets;
    this.storage = deps.storage;
  }

  /** Firmante de este teléfono; crea la identidad la primera vez. */
  public async getSigner(): Promise<HandshakeSigner> {
    if (this.signer) {
      return this.signer;
    }
    const raw = await this.secrets.getSecret(IDENTITY_SECRET_ALIAS);
    const parsed = raw ? StoredIdentitySchema.safeParse(safeJsonParse(raw)) : null;

    if (parsed?.success) {
      const seed = decodeBase64Url(parsed.data.seedB64);
      this.signer = { deviceId: parsed.data.deviceId, identity: deriveDeviceIdentity(seed) };
      zeroize(seed);
      return this.signer;
    }

    const deviceId = randomUuid();
    const seed = generateDeviceIdentitySeed();
    try {
      await this.secrets.saveSecret(
        IDENTITY_SECRET_ALIAS,
        JSON.stringify({ v: 1, deviceId, seedB64: encodeBase64Url(seed) }),
      );
      this.signer = { deviceId, identity: deriveDeviceIdentity(seed) };
      return this.signer;
    } finally {
      zeroize(seed);
    }
  }

  /** Dispositivos de confianza, del uso más reciente al más antiguo. */
  public async listDevices(): Promise<TrustedDeviceRecord[]> {
    const list = await this.readList();
    return [...list.devices].sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  }

  public async mostRecent(): Promise<TrustedDeviceRecord | null> {
    return (await this.listDevices())[0] ?? null;
  }

  /** Guarda (o reemplaza) un dispositivo tras confirmar el código de seguridad. */
  public async trust(record: TrustedDeviceRecord): Promise<TrustedDeviceRecord[]> {
    const list = await this.readList();
    const others = list.devices.filter(
      (device) => device.deviceId !== record.deviceId && device.channelId !== record.channelId,
    );
    await this.writeList({ version: 1, devices: [...others, record] });
    return this.listDevices();
  }

  /** Olvida un dispositivo (revocación local). */
  public async revoke(deviceId: string): Promise<TrustedDeviceRecord[]> {
    const list = await this.readList();
    await this.writeList({ version: 1, devices: list.devices.filter((d) => d.deviceId !== deviceId) });
    return this.listDevices();
  }

  /** Actualiza la última conexión de un dispositivo. */
  public async touch(deviceId: string, at: number = Date.now()): Promise<TrustedDeviceRecord[]> {
    const list = await this.readList();
    await this.writeList({
      version: 1,
      devices: list.devices.map((d) => (d.deviceId === deviceId ? { ...d, lastSeenAt: at } : d)),
    });
    return this.listDevices();
  }

  private async listKey(): Promise<Uint8Array> {
    const stored = await this.secrets.getSecret(TRUST_LIST_KEY_ALIAS);
    if (stored) {
      return decodeBase64Url(stored);
    }
    const key = randomBytes(32);
    await this.secrets.saveSecret(TRUST_LIST_KEY_ALIAS, encodeBase64Url(key));
    return key;
  }

  private async readList(): Promise<TrustedDeviceList> {
    const sealed = await this.storage.readSealed();
    if (sealed === null || sealed === undefined) {
      return { version: 1, devices: [] };
    }
    const key = await this.listKey();
    try {
      return unsealDocument(TrustedDeviceListSchema, sealed, key, TRUST_LIST_AAD);
    } finally {
      zeroize(key);
    }
  }

  private async writeList(list: TrustedDeviceList): Promise<void> {
    const key = await this.listKey();
    try {
      await this.storage.writeSealed(sealDocument(TrustedDeviceListSchema, list, key, TRUST_LIST_AAD));
    } finally {
      zeroize(key);
    }
  }
}

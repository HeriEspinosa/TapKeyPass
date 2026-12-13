/**
 * Custodia de las semillas de prekey del buzón en Keychain/Keystore.
 * Autor: Ing. Heri Espinosa
 *
 * Solo se guardan dos semillas de 32 bytes (la vigente y la anterior). Al rotar, la más
 * antigua se descarta para siempre: los sobres sellados hacia ella ya no podrán abrirse.
 */

import { StoredPrekeySeedsSchema, type PrekeySeedStore, type StoredPrekeySeeds } from '@tapkeypass/shared-crypto';
import type { SecretStorePort } from '../core/ports.js';

export const PREKEY_SEEDS_ALIAS = 'tapkeypass_mailbox_prekeys_v1';

export class SecretPrekeySeedStore implements PrekeySeedStore {
  private readonly secrets: SecretStorePort;

  public constructor(secrets: SecretStorePort) {
    this.secrets = secrets;
  }

  public async load(): Promise<StoredPrekeySeeds | null> {
    const raw = await this.secrets.getSecret(PREKEY_SEEDS_ALIAS);
    if (!raw) {
      return null;
    }
    try {
      const parsed = StoredPrekeySeedsSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  public async save(seeds: StoredPrekeySeeds): Promise<void> {
    await this.secrets.saveSecret(PREKEY_SEEDS_ALIAS, JSON.stringify(seeds));
  }
}

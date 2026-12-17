/**
 * Casos de uso del kit de recuperación de 24 palabras (Clean Architecture — Core).
 * Autor: Ing. Heri Espinosa
 *
 * - `generateWords`: crea un código nuevo; NUNCA se guarda en el teléfono.
 * - `enableOnlineBackup`: sube al relay la Clave Raíz envuelta con el código y el sobre de la
 *   bóveda (ya cifrado). Solo guarda en Keychain/Keystore el localizador (id + clave de
 *   autorización), que permite actualizar el respaldo pero no abrirlo.
 * - `refreshOnlineBackup`: reemplaza el sobre de la bóveda tras cada cambio (sin el código).
 * - `disableOnlineBackup`: borra el respaldo del relay y el localizador local.
 * - `restore`: en un teléfono nuevo, con el código, descarga, verifica que la bóveda abra con la
 *   Clave Raíz recuperada y solo entonces la instala.
 */

import {
  createRecoveryBackup,
  deriveRecoveryLocator,
  generateRecoveryPhrase,
  isSealedVaultV2,
  openRecoveryBackup,
  refreshRecoveryBackup,
  resolveRecoveryPhrase,
  unsealVaultV2,
  zeroize,
  type MailboxApi,
  type ResolvedRecoveryPhrase,
} from '@tapkeypass/shared-crypto';
import {
  RecoveryLocatorSchema,
  type RecoveryBackup,
  type RecoveryLocator,
  TapKeyPassError,
  type Argon2Params,
  type RecoveryWordlist,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import type { EncryptedStoragePort, KeyringPort, SecretStorePort } from './ports.js';

export const RECOVERY_LOCATOR_ALIAS = 'tapkeypass_recovery_locator_v1';

const StoredLocatorSchema = RecoveryLocatorSchema.extend({
  v: z.literal(1),
  origin: z.string().regex(/^https?:\/\/[^/]+$/),
});
type StoredLocator = z.infer<typeof StoredLocatorSchema>;

export interface RecoveryServiceDeps {
  readonly api: MailboxApi;
  readonly secrets: SecretStorePort;
  readonly keyring: KeyringPort;
  readonly storage: EncryptedStoragePort;
  /**
   * Token del teléfono para ese relay, o `null` si no conviene presentarlo. Con token, el relay
   * aplica el plan del teléfono (por ejemplo, su Plus individual) en lugar del plan por defecto.
   */
  readonly accessToken?: (origin: string) => Promise<string | null>;
  readonly now?: () => number;
  /** Solo para pruebas: parámetros Argon2id más rápidos. */
  readonly kdfParams?: Argon2Params;
}

function requirePhrase(input: string): ResolvedRecoveryPhrase {
  const phrase = resolveRecoveryPhrase(input);
  if (!phrase) {
    throw new TapKeyPassError('RECOVERY_PHRASE_INVALID', 'El código de 24 palabras no es válido.');
  }
  return phrase;
}

export class RecoveryService {
  private readonly deps: RecoveryServiceDeps;

  public constructor(deps: RecoveryServiceDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  public generateWords(wordlist: RecoveryWordlist): string[] {
    return generateRecoveryPhrase(wordlist);
  }

  public async isOnlineBackupEnabled(): Promise<boolean> {
    return (await this.readLocator()) !== null;
  }

  public async enableOnlineBackup(origin: string, words: readonly string[]): Promise<void> {
    const phrase = requirePhrase(words.join(' '));
    const sealedVault = await this.deps.storage.readSealedVault();
    if (!sealedVault || !isSealedVaultV2(sealedVault)) {
      throw new TapKeyPassError('VAULT_LOCKED', 'Desbloquea la bóveda antes de activar la recuperación.');
    }
    const rootKey = await this.deps.keyring.getVaultMasterKey();
    if (!rootKey) {
      throw new TapKeyPassError('VAULT_LOCKED', 'No hay Clave Raíz en este teléfono.');
    }
    try {
      const { locator, backup } = createRecoveryBackup({
        phrase,
        rootKey,
        sealedVault,
        nowMs: this.now(),
        ...(this.deps.kdfParams ? { kdfParams: this.deps.kdfParams } : {}),
      });
      await this.upload(origin, locator, backup);
      await this.writeLocator({ v: 1, origin, ...locator });
    } finally {
      zeroize(rootKey);
    }
  }

  /** Actualiza el sobre de la bóveda del respaldo. Devuelve `false` si la recuperación está apagada. */
  public async refreshOnlineBackup(): Promise<boolean> {
    const stored = await this.readLocator();
    if (!stored) {
      return false;
    }
    const sealedVault = await this.deps.storage.readSealedVault();
    if (!sealedVault || !isSealedVaultV2(sealedVault)) {
      return false;
    }
    const locator = { recoveryId: stored.recoveryId, authKeyB64: stored.authKeyB64 };
    const current = await this.deps.api.fetchRecovery(stored.origin, locator);
    await this.upload(stored.origin, locator, refreshRecoveryBackup(current, sealedVault, this.now()));
    return true;
  }

  /** Sube el respaldo presentando el token del teléfono si hay uno disponible. */
  private async upload(origin: string, locator: RecoveryLocator, backup: RecoveryBackup): Promise<void> {
    const token = (await this.deps.accessToken?.(origin)) ?? undefined;
    await this.deps.api.putRecovery(origin, locator, backup, token);
  }

  public async disableOnlineBackup(): Promise<void> {
    const stored = await this.readLocator();
    if (stored) {
      try {
        await this.deps.api.deleteRecovery(stored.origin, { recoveryId: stored.recoveryId, authKeyB64: stored.authKeyB64 });
      } catch (error) {
        if (!(error instanceof TapKeyPassError && error.code === 'RECOVERY_NOT_FOUND')) {
          throw error;
        }
      }
    }
    await this.deps.secrets.deleteSecret(RECOVERY_LOCATOR_ALIAS);
  }

  /**
   * Restaura la bóveda desde el relay con el código. Si el teléfono ya tiene una bóveda, exige
   * `overwrite: true` (la interfaz lo confirma antes con el usuario).
   */
  public async restore(origin: string, input: string, options: { readonly overwrite: boolean }): Promise<void> {
    const phrase = requirePhrase(input);
    const existing = await this.deps.storage.readSealedVault().catch(() => null);
    if (existing && !options.overwrite) {
      throw new TapKeyPassError('RECOVERY_OVERWRITE_REQUIRED', 'Este teléfono ya tiene una bóveda.');
    }

    const locator = deriveRecoveryLocator(phrase);
    const backup = await this.deps.api.fetchRecovery(origin, locator);
    const { rootKey, sealedVault } = openRecoveryBackup(phrase, backup);
    try {
      if (!isSealedVaultV2(sealedVault)) {
        throw new TapKeyPassError('VAULT_INTEGRITY_FAILED', 'El respaldo no contiene una bóveda válida.');
      }
      // Verificación previa: la bóveda debe abrir con la Clave Raíz recuperada antes de instalarla.
      unsealVaultV2(sealedVault, rootKey).keyring.zeroizeAll();
      await this.deps.keyring.saveVaultMasterKey(rootKey);
      await this.deps.storage.writeSealedVault(sealedVault);
      await this.writeLocator({ v: 1, origin, ...locator });
    } finally {
      zeroize(rootKey);
    }
  }

  private async readLocator(): Promise<StoredLocator | null> {
    const raw = await this.deps.secrets.getSecret(RECOVERY_LOCATOR_ALIAS);
    if (!raw) {
      return null;
    }
    try {
      const parsed = StoredLocatorSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  private async writeLocator(locator: StoredLocator): Promise<void> {
    await this.deps.secrets.saveSecret(RECOVERY_LOCATOR_ALIAS, JSON.stringify(locator));
  }
}

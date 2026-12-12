/**
 * Servicio de casos de uso de la bóveda cifrada móvil (Clean Architecture — Core).
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades:
 * - Desbloqueo biométrico + custodia de clave maestra en Keychain/Keystore (`KeyringPort`).
 * - Persistencia exclusivamente cifrada con XChaCha20-Poly1305 (`EncryptedStoragePort`).
 * - Gestión CRUD validada con Zod y enriquecimiento automático desde `SERVICE_CATALOG`.
 * - Ranking inteligente de credenciales priorizando la pestaña activa enviada por la extensión.
 * - Exportación e importación de respaldos cifrados `.tkpv` con Argon2id.
 * - Bloqueo inmediato y zeroización de clave maestra en RAM.
 */

import {
  exportEncryptedVaultBackup,
  importEncryptedVaultBackup,
  randomBytes,
  randomUuid,
  sealLocalVault,
  unsealLocalVault,
  zeroize,
} from '@tapkeypass/shared-crypto';
import {
  CreateCredentialInputSchema,
  TapKeyPassError,
  UpdateCredentialInputSchema,
  ValidationError,
  evaluateDomainMatch,
  getServicePresetByKey,
  matchServiceByDomain,
  type Argon2Params,
  type CreateCredentialInput,
  type CredentialEntry,
  type EncryptedVaultBackup,
  type UpdateCredentialInput,
  type VaultDocument,
} from '@tapkeypass/shared-types';
import type { BiometricAuthPort, EncryptedStoragePort, KeyringPort } from './ports.js';

export interface VaultServiceDeps {
  readonly keyring: KeyringPort;
  readonly storage: EncryptedStoragePort;
  readonly biometrics: BiometricAuthPort;
}

export class VaultService {
  private readonly deps: VaultServiceDeps;
  private activeMasterKey: Uint8Array | null = null;
  private activeVault: VaultDocument | null = null;

  public constructor(deps: VaultServiceDeps) {
    this.deps = deps;
  }

  public isUnlocked(): boolean {
    return this.activeMasterKey !== null && this.activeVault !== null;
  }

  public getVaultSnapshot(): VaultDocument {
    this.assertUnlocked();
    return this.activeVault as VaultDocument;
  }

  /**
   * Solicita autenticación biométrica (o PIN del dispositivo), recupera o provisiona
   * la clave de 256 bits en hardware y descifra la bóveda en memoria.
   * @param promptMessage Texto ya traducido que el sistema operativo mostrará en el diálogo biométrico.
   */
  public async unlock(promptMessage: string): Promise<VaultDocument> {
    const auth = await this.deps.biometrics.authenticate(promptMessage);
    if (!auth.authenticated) {
      if (auth.deviceNotSecured) {
        throw new TapKeyPassError(
          'DEVICE_NOT_SECURED',
          'El teléfono no tiene bloqueo de pantalla: configura un PIN, patrón o biometría para usar la bóveda.',
        );
      }
      throw new TapKeyPassError(
        'BIOMETRIC_FAILED',
        auth.reason ?? 'Autenticación biométrica cancelada o fallida.',
      );
    }

    let masterKey = await this.deps.keyring.getVaultMasterKey();
    if (!masterKey) {
      masterKey = randomBytes(32);
      await this.deps.keyring.saveVaultMasterKey(masterKey);
    }

    const sealed = await this.deps.storage.readSealedVault();
    let vault: VaultDocument;
    if (sealed) {
      vault = unsealLocalVault(sealed, masterKey);
    } else {
      vault = {
        version: 1,
        vaultId: randomUuid(),
        revision: 0,
        updatedAt: new Date().toISOString(),
        entries: [],
      };
      await this.deps.storage.writeSealedVault(sealLocalVault(vault, masterKey));
    }

    this.activeMasterKey = masterKey;
    this.activeVault = vault;
    return vault;
  }

  /**
   * Bloquea la bóveda y borra la clave maestra y el documento descifrado de la memoria RAM.
   */
  public lock(): void {
    if (this.activeMasterKey) {
      zeroize(this.activeMasterKey);
      this.activeMasterKey = null;
    }
    this.activeVault = null;
  }

  /**
   * Crea una nueva credencial validada con Zod, asignando automáticamente ícono y color de marca
   * cuando corresponde al catálogo de servicios populares.
   */
  public async addCredential(rawInput: CreateCredentialInput): Promise<CredentialEntry> {
    this.assertUnlocked();
    const parsed = CreateCredentialInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Los datos de la credencial no superaron la validación.');
    }

    const input = parsed.data;
    const matchedPreset =
      input.iconKey === 'custom'
        ? matchServiceByDomain(input.domain)
        : getServicePresetByKey(input.iconKey);

    const nowIso = new Date().toISOString();
    const entry: CredentialEntry = {
      id: randomUuid(),
      serviceName: input.serviceName,
      iconKey: input.iconKey === 'custom' ? matchedPreset.key : input.iconKey,
      accentColor:
        input.accentColor === '#0D9488' && matchedPreset.key !== 'custom'
          ? matchedPreset.accentColor
          : input.accentColor,
      faviconUrl: input.faviconUrl,
      domain: input.domain,
      username: input.username,
      password: input.password,
      totp: input.totp,
      notes: input.notes,
      tags: input.tags,
      favorite: input.favorite,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const current = this.activeVault as VaultDocument;
    const nextVault: VaultDocument = {
      ...current,
      revision: current.revision + 1,
      updatedAt: nowIso,
      entries: [entry, ...current.entries],
    };

    await this.commitVault(nextVault);
    return entry;
  }

  /**
   * Actualiza parcialmente una credencial existente y re-cifra la bóveda en disco.
   */
  public async updateCredential(
    credentialId: string,
    rawPatch: UpdateCredentialInput,
  ): Promise<CredentialEntry> {
    this.assertUnlocked();
    const parsed = UpdateCredentialInputSchema.safeParse(rawPatch);
    if (!parsed.success) {
      throw new ValidationError('Los cambios de la credencial contienen campos inválidos.');
    }

    const current = this.activeVault as VaultDocument;
    const existing = current.entries.find((item) => item.id === credentialId);
    if (!existing) {
      throw new ValidationError('No se encontró la credencial solicitada.');
    }

    const nowIso = new Date().toISOString();
    const updated: CredentialEntry = {
      ...existing,
      ...parsed.data,
      updatedAt: nowIso,
    };

    const nextVault: VaultDocument = {
      ...current,
      revision: current.revision + 1,
      updatedAt: nowIso,
      entries: current.entries.map((item) => (item.id === credentialId ? updated : item)),
    };

    await this.commitVault(nextVault);
    return updated;
  }

  /**
   * Registra la marca de último uso tras un envío exitoso hacia la extensión.
   */
  public async markCredentialUsed(credentialId: string): Promise<void> {
    this.assertUnlocked();
    const current = this.activeVault as VaultDocument;
    const nowIso = new Date().toISOString();
    const nextVault: VaultDocument = {
      ...current,
      revision: current.revision + 1,
      updatedAt: nowIso,
      entries: current.entries.map((item) =>
        item.id === credentialId ? { ...item, lastUsedAt: nowIso } : item,
      ),
    };
    await this.commitVault(nextVault);
  }

  /**
   * Elimina una credencial permanentemente y re-cifra la bóveda.
   */
  public async deleteCredential(credentialId: string): Promise<void> {
    this.assertUnlocked();
    const current = this.activeVault as VaultDocument;
    const nowIso = new Date().toISOString();
    const nextVault: VaultDocument = {
      ...current,
      revision: current.revision + 1,
      updatedAt: nowIso,
      entries: current.entries.filter((item) => item.id !== credentialId),
    };
    await this.commitVault(nextVault);
  }

  /**
   * Filtra y ordena las cuentas priorizando coincidencia exacta/same-site con la pestaña
   * preparada en el navegador, seguidas de favoritas y uso más reciente.
   */
  public searchCredentials(query: string, activeBrowserHost?: string | null): CredentialEntry[] {
    this.assertUnlocked();
    const current = this.activeVault as VaultDocument;
    const normalizedQuery = query.trim().toLowerCase();

    const filtered =
      normalizedQuery.length === 0
        ? [...current.entries]
        : current.entries.filter((entry) => {
            const haystack = `${entry.serviceName} ${entry.domain} ${entry.username} ${entry.tags.join(' ')}`.toLowerCase();
            return haystack.includes(normalizedQuery);
          });

    return filtered.sort((a, b) => {
      if (activeBrowserHost) {
        const matchA = evaluateDomainMatch(a.domain, activeBrowserHost).isSafeForAutoInject ? 1 : 0;
        const matchB = evaluateDomainMatch(b.domain, activeBrowserHost).isSafeForAutoInject ? 1 : 0;
        if (matchA !== matchB) {
          return matchB - matchA;
        }
      }
      if (a.favorite !== b.favorite) {
        return a.favorite ? -1 : 1;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }

  /**
   * Exporta la bóveda entera como respaldo cifrado `.tkpv` protegido por Argon2id + XChaCha20-Poly1305.
   */
  public exportBackup(passphrase: string, kdfParams?: Argon2Params): EncryptedVaultBackup {
    this.assertUnlocked();
    return exportEncryptedVaultBackup(this.activeVault as VaultDocument, passphrase, {
      kdfParams,
    });
  }

  /**
   * Importa un respaldo cifrado `.tkpv`, verificando integridad y combinando o reemplazando entradas.
   */
  public async importBackup(
    rawBackup: unknown,
    passphrase: string,
    mode: 'merge' | 'replace' = 'merge',
  ): Promise<VaultDocument> {
    this.assertUnlocked();
    const imported = importEncryptedVaultBackup(rawBackup, passphrase);
    const current = this.activeVault as VaultDocument;
    const nowIso = new Date().toISOString();

    let nextEntries: CredentialEntry[];
    if (mode === 'replace') {
      nextEntries = imported.entries;
    } else {
      const byId = new Map<string, CredentialEntry>();
      for (const entry of current.entries) {
        byId.set(entry.id, entry);
      }
      for (const incoming of imported.entries) {
        const existing = byId.get(incoming.id);
        if (!existing || incoming.updatedAt > existing.updatedAt) {
          byId.set(incoming.id, incoming);
        }
      }
      nextEntries = Array.from(byId.values());
    }

    const nextVault: VaultDocument = {
      ...current,
      revision: Math.max(current.revision, imported.revision) + 1,
      updatedAt: nowIso,
      entries: nextEntries,
    };

    await this.commitVault(nextVault);
    return nextVault;
  }

  private async commitVault(nextVault: VaultDocument): Promise<void> {
    const sealed = sealLocalVault(nextVault, this.activeMasterKey as Uint8Array);
    await this.deps.storage.writeSealedVault(sealed);
    this.activeVault = nextVault;
  }

  private assertUnlocked(): void {
    if (!this.activeMasterKey || !this.activeVault) {
      throw new TapKeyPassError('VAULT_LOCKED', 'La bóveda está bloqueada. Desbloquéala primero.');
    }
  }
}

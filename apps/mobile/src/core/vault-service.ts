/**
 * Servicio de casos de uso de la bóveda cifrada móvil (Clean Architecture — Core).
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades:
 * - Desbloqueo biométrico + custodia de la Clave Raíz en Keychain/Keystore (`KeyringPort`).
 * - Bóveda v2: espacios de trabajo, una Clave de Espacio por espacio y tres tipos de elemento
 *   (credencial web, nota segura y secreto de API).
 * - Migración automática y verificada v1 → v2 al desbloquear, con copia previa y reversión.
 * - Persistencia exclusivamente cifrada (`EncryptedStoragePort`).
 * - Ranking de credenciales priorizando la pestaña activa enviada por la extensión.
 * - Exportación e importación de respaldos cifrados `.tkpv` (v1 y v2) con Argon2id.
 * - Bloqueo inmediato y borrado de claves en RAM.
 */

import {
  WorkspaceKeyring,
  exportEncryptedVaultBackup,
  importEncryptedVaultBackup,
  isSealedVaultV2,
  randomBytes,
  randomUuid,
  sealVaultV2,
  unsealLocalVault,
  unsealVaultV2,
  zeroize,
  type SealedLocalVault,
} from '@tapkeypass/shared-crypto';
import {
  CreateApiSecretInputSchema,
  CreateCredentialInputSchema,
  CreatePasskeyInputSchema,
  CreateSecureNoteInputSchema,
  CreateWorkspaceInputSchema,
  TapKeyPassError,
  UpdateApiSecretInputSchema,
  UpdateCredentialInputSchema,
  UpdateSecureNoteInputSchema,
  UpdateWorkspaceInputSchema,
  ValidationError,
  createEmptyVaultV2,
  credentialToLoginItem,
  evaluateDomainMatch,
  getServicePresetByKey,
  isLoginItem,
  matchServiceByDomain,
  migrateVaultV1ToV2,
  type ApiSecretItem,
  type Argon2Params,
  type CreateApiSecretInput,
  type CreateCredentialInput,
  type CreatePasskeyInput,
  type CreateSecureNoteInput,
  type CreateWorkspaceInput,
  type EncryptedVaultBackup,
  type LoginItem,
  type PasskeyItem,
  type SecureNoteItem,
  type UpdateApiSecretInput,
  type UpdateCredentialInput,
  type UpdateSecureNoteInput,
  type UpdateWorkspaceInput,
  type VaultDocumentV2,
  type VaultItem,
  type Workspace,
} from '@tapkeypass/shared-types';
import { canonicalJson } from './canonical-json.js';
import type { BiometricAuthPort, EncryptedStoragePort, KeyringPort } from './ports.js';

export interface VaultServiceDeps {
  readonly keyring: KeyringPort;
  readonly storage: EncryptedStoragePort;
  readonly biometrics: BiometricAuthPort;
}

export interface UnlockOptions {
  /** Nombre ya traducido del espacio personal que se crea en bóvedas nuevas o migradas. */
  readonly personalWorkspaceName?: string;
}

const DEFAULT_PERSONAL_WORKSPACE_NAME = 'Personal';
/** Color por defecto del formulario: si llega sin cambios se reemplaza por el del catálogo. */
const DEFAULT_ACCENT_COLOR = '#0D9488';

/** Cambios ya decididos que llegaron de otro dispositivo (ver `applyRemoteChanges`). */
export interface RemoteVaultChanges {
  /** Espacios nuevos o con metadatos más recientes; `key` instala su Clave de Espacio. */
  readonly workspaces?: readonly { readonly workspace: Workspace; readonly key?: Uint8Array }[];
  readonly removedWorkspaceIds?: readonly string[];
  /** Si es `true`, se quitan los espacios locales que no vengan en `workspaces` (unirse a otra bóveda). */
  readonly replaceAll?: boolean;
  readonly upserts?: readonly VaultItem[];
  readonly deletedItemIds?: readonly string[];
  /** Nombre del espacio personal que se crea si la bóveda queda sin espacios. */
  readonly fallbackWorkspaceName?: string;
}

interface OpenedVault {
  readonly document: VaultDocumentV2;
  readonly keyring: WorkspaceKeyring;
}

interface PersonalSeed {
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly nowIso: string;
}

export class VaultService {
  private readonly deps: VaultServiceDeps;
  private activeRootKey: Uint8Array | null = null;
  private activeVault: VaultDocumentV2 | null = null;
  private workspaceKeys: WorkspaceKeyring | null = null;

  public constructor(deps: VaultServiceDeps) {
    this.deps = deps;
  }

  public isUnlocked(): boolean {
    return this.activeRootKey !== null && this.activeVault !== null;
  }

  public getVaultSnapshot(): VaultDocumentV2 {
    return this.requireVault();
  }

  /**
   * Solicita autenticación biométrica (o PIN del dispositivo), recupera o provisiona
   * la Clave Raíz en hardware y abre la bóveda en memoria. Si encuentra una bóveda v1
   * la migra a v2 antes de devolverla.
   * @param promptMessage Texto ya traducido que el sistema operativo mostrará en el diálogo biométrico.
   */
  public async unlock(promptMessage: string, options: UnlockOptions = {}): Promise<VaultDocumentV2> {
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

    let rootKey = await this.deps.keyring.getVaultMasterKey();
    if (!rootKey) {
      rootKey = randomBytes(32);
      await this.deps.keyring.saveVaultMasterKey(rootKey);
    }

    const personalWorkspaceName = options.personalWorkspaceName ?? DEFAULT_PERSONAL_WORKSPACE_NAME;
    try {
      await this.recoverInterruptedMigration(rootKey);
      const opened = await this.openOrCreate(rootKey, personalWorkspaceName);
      // Si ya había una sesión abierta, sus claves se borran antes de reemplazarlas.
      this.lock();
      this.activeRootKey = rootKey;
      this.activeVault = opened.document;
      this.workspaceKeys = opened.keyring;
      return opened.document;
    } catch (error) {
      zeroize(rootKey);
      throw error;
    }
  }

  /**
   * Bloquea la bóveda y borra la Clave Raíz, las Claves de Espacio y el documento de la RAM.
   */
  public lock(): void {
    if (this.activeRootKey) {
      zeroize(this.activeRootKey);
      this.activeRootKey = null;
    }
    this.workspaceKeys?.zeroizeAll();
    this.workspaceKeys = null;
    this.activeVault = null;
  }

  // ───────────────────────────── Espacios ─────────────────────────────

  public listWorkspaces(): readonly Workspace[] {
    return this.requireVault().workspaces;
  }

  /** Espacio por defecto para elementos nuevos: el personal o, si no existe, el primero. */
  public defaultWorkspaceId(): string {
    const vault = this.requireVault();
    const personal = vault.workspaces.find((workspace) => workspace.kind === 'personal');
    return (personal ?? (vault.workspaces[0] as Workspace)).id;
  }

  public async createWorkspace(rawInput: CreateWorkspaceInput): Promise<Workspace> {
    const vault = this.requireVault();
    const parsed = CreateWorkspaceInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Los datos del espacio no superaron la validación.');
    }
    const nowIso = new Date().toISOString();
    const workspace: Workspace = { id: randomUuid(), ...parsed.data, createdAt: nowIso, updatedAt: nowIso };
    await this.commit({ ...vault, workspaces: [...vault.workspaces, workspace] }, nowIso);
    return workspace;
  }

  public async updateWorkspace(workspaceId: string, rawPatch: UpdateWorkspaceInput): Promise<Workspace> {
    const vault = this.requireVault();
    const parsed = UpdateWorkspaceInputSchema.safeParse(rawPatch);
    if (!parsed.success) {
      throw new ValidationError('Los cambios del espacio contienen campos inválidos.');
    }
    const existing = this.requireWorkspace(workspaceId);
    const nowIso = new Date().toISOString();
    const updated: Workspace = { ...existing, ...parsed.data, updatedAt: nowIso };
    await this.commit(
      { ...vault, workspaces: vault.workspaces.map((w) => (w.id === workspaceId ? updated : w)) },
      nowIso,
    );
    return updated;
  }

  /**
   * Elimina un espacio vacío. Nunca borra elementos en cascada: el usuario debe moverlos
   * o eliminarlos antes, para que un toque accidental no destruya secretos.
   */
  public async deleteWorkspace(workspaceId: string): Promise<void> {
    const vault = this.requireVault();
    this.requireWorkspace(workspaceId);
    if (vault.workspaces.length === 1) {
      throw new ValidationError('La bóveda necesita al menos un espacio.');
    }
    if (vault.items.some((item) => item.workspaceId === workspaceId)) {
      throw new TapKeyPassError('WORKSPACE_NOT_EMPTY', 'El espacio todavía contiene elementos.');
    }
    await this.commit(
      { ...vault, workspaces: vault.workspaces.filter((w) => w.id !== workspaceId) },
      new Date().toISOString(),
    );
  }

  // ─────────────────────────── Credenciales web ───────────────────────────

  /**
   * Crea una nueva credencial validada con Zod, asignando automáticamente ícono y color de marca
   * cuando corresponde al catálogo de servicios populares.
   */
  public async addCredential(rawInput: CreateCredentialInput, workspaceId?: string): Promise<LoginItem> {
    const vault = this.requireVault();
    const parsed = CreateCredentialInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Los datos de la credencial no superaron la validación.');
    }
    const targetWorkspace = this.requireWorkspace(workspaceId ?? this.defaultWorkspaceId()).id;

    const input = parsed.data;
    const matchedPreset =
      input.iconKey === 'custom' ? matchServiceByDomain(input.domain) : getServicePresetByKey(input.iconKey);

    const nowIso = new Date().toISOString();
    const entry: LoginItem = {
      type: 'login',
      id: randomUuid(),
      workspaceId: targetWorkspace,
      serviceName: input.serviceName,
      iconKey: input.iconKey === 'custom' ? matchedPreset.key : input.iconKey,
      accentColor:
        input.accentColor === DEFAULT_ACCENT_COLOR && matchedPreset.key !== 'custom'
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
      passwordChangedAt: nowIso,
    };

    await this.commit({ ...vault, items: [entry, ...vault.items] }, nowIso);
    return entry;
  }

  /**
   * Actualiza parcialmente una credencial. Si cambia la contraseña se renueva
   * `passwordChangedAt` y se descarta el resultado de filtraciones anterior.
   */
  public async updateCredential(credentialId: string, rawPatch: UpdateCredentialInput): Promise<LoginItem> {
    const parsed = UpdateCredentialInputSchema.safeParse(rawPatch);
    if (!parsed.success) {
      throw new ValidationError('Los cambios de la credencial contienen campos inválidos.');
    }
    const existing = this.requireItem(credentialId, 'login');
    const nowIso = new Date().toISOString();
    const passwordChanged = parsed.data.password !== undefined && parsed.data.password !== existing.password;
    const updated: LoginItem = {
      ...existing,
      ...parsed.data,
      updatedAt: nowIso,
      ...(passwordChanged ? { passwordChangedAt: nowIso, breach: undefined } : {}),
    };
    await this.replaceItem(updated, nowIso);
    return updated;
  }

  /**
   * Registra la marca de último uso tras un envío exitoso hacia la extensión.
   */
  public async markCredentialUsed(credentialId: string): Promise<void> {
    const existing = this.requireItem(credentialId, 'login');
    const nowIso = new Date().toISOString();
    await this.replaceItem({ ...existing, lastUsedAt: nowIso }, nowIso);
  }

  /**
   * Guarda (cifrado, dentro de la bóveda) el resultado de la consulta de filtraciones.
   */
  public async recordBreachResults(counts: ReadonlyMap<string, number>): Promise<void> {
    const vault = this.requireVault();
    const nowIso = new Date().toISOString();
    const items = vault.items.map((item) => {
      const count = counts.get(item.id);
      return isLoginItem(item) && count !== undefined
        ? { ...item, breach: { count, checkedAt: nowIso } }
        : item;
    });
    await this.commit({ ...vault, items }, nowIso);
  }

  /**
   * Filtra y ordena las credenciales priorizando coincidencia exacta/same-site con la pestaña
   * preparada en el navegador, seguidas de favoritas y uso más reciente.
   */
  public searchCredentials(
    query: string,
    activeBrowserHost?: string | null,
    workspaceId?: string | null,
  ): LoginItem[] {
    const vault = this.requireVault();
    const normalizedQuery = query.trim().toLowerCase();

    const filtered = vault.items.filter(isLoginItem).filter((entry) => {
      if (workspaceId && entry.workspaceId !== workspaceId) {
        return false;
      }
      if (normalizedQuery.length === 0) {
        return true;
      }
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

  // ───────────────────── Notas seguras y secretos de API ─────────────────────

  public async addSecureNote(rawInput: CreateSecureNoteInput, workspaceId?: string): Promise<SecureNoteItem> {
    const vault = this.requireVault();
    const parsed = CreateSecureNoteInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Los datos de la nota no superaron la validación.');
    }
    const nowIso = new Date().toISOString();
    const note: SecureNoteItem = {
      type: 'secure_note',
      id: randomUuid(),
      workspaceId: this.requireWorkspace(workspaceId ?? this.defaultWorkspaceId()).id,
      ...parsed.data,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await this.commit({ ...vault, items: [note, ...vault.items] }, nowIso);
    return note;
  }

  public async updateSecureNote(noteId: string, rawPatch: UpdateSecureNoteInput): Promise<SecureNoteItem> {
    const parsed = UpdateSecureNoteInputSchema.safeParse(rawPatch);
    if (!parsed.success) {
      throw new ValidationError('Los cambios de la nota contienen campos inválidos.');
    }
    const existing = this.requireItem(noteId, 'secure_note');
    const nowIso = new Date().toISOString();
    const updated: SecureNoteItem = { ...existing, ...parsed.data, updatedAt: nowIso };
    await this.replaceItem(updated, nowIso);
    return updated;
  }

  public async addApiSecret(rawInput: CreateApiSecretInput, workspaceId?: string): Promise<ApiSecretItem> {
    const vault = this.requireVault();
    const parsed = CreateApiSecretInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Los datos del secreto de API no superaron la validación.');
    }
    const nowIso = new Date().toISOString();
    const secret: ApiSecretItem = {
      type: 'api_secret',
      id: randomUuid(),
      workspaceId: this.requireWorkspace(workspaceId ?? this.defaultWorkspaceId()).id,
      ...parsed.data,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await this.commit({ ...vault, items: [secret, ...vault.items] }, nowIso);
    return secret;
  }

  public async updateApiSecret(secretId: string, rawPatch: UpdateApiSecretInput): Promise<ApiSecretItem> {
    const parsed = UpdateApiSecretInputSchema.safeParse(rawPatch);
    if (!parsed.success) {
      throw new ValidationError('Los cambios del secreto de API contienen campos inválidos.');
    }
    const existing = this.requireItem(secretId, 'api_secret');
    const nowIso = new Date().toISOString();
    const updated: ApiSecretItem = { ...existing, ...parsed.data, updatedAt: nowIso };
    await this.replaceItem(updated, nowIso);
    return updated;
  }

  // ───────────────────────────── Llaves de acceso ─────────────────────────────

  /**
   * Guarda una llave de acceso recién creada para un sitio (Fase 5b). La clave privada queda
   * cifrada con la Clave de Espacio, como cualquier otro secreto de la bóveda.
   */
  public async addPasskey(rawInput: CreatePasskeyInput, workspaceId?: string): Promise<PasskeyItem> {
    const vault = this.requireVault();
    const parsed = CreatePasskeyInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Los datos de la llave de acceso no superaron la validación.');
    }
    const nowIso = new Date().toISOString();
    const passkey: PasskeyItem = {
      type: 'passkey',
      id: randomUuid(),
      workspaceId: this.requireWorkspace(workspaceId ?? this.defaultWorkspaceId()).id,
      ...parsed.data,
      signCount: 0,
      tags: [],
      favorite: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastUsedAt: nowIso,
    };
    await this.commit({ ...vault, items: [passkey, ...vault.items] }, nowIso);
    return passkey;
  }

  /** Registra el último uso de una llave de acceso tras un inicio de sesión firmado. */
  public async markPasskeyUsed(passkeyId: string): Promise<void> {
    const existing = this.requireItem(passkeyId, 'passkey');
    const nowIso = new Date().toISOString();
    await this.replaceItem({ ...existing, lastUsedAt: nowIso }, nowIso);
  }

  // ─────────────────────────── Elementos (genérico) ───────────────────────────

  /** Mueve un elemento a otro espacio; queda cifrado con la clave del espacio destino. */
  public async moveItem(itemId: string, workspaceId: string): Promise<VaultItem> {
    const existing = this.requireAnyItem(itemId);
    const target = this.requireWorkspace(workspaceId);
    const nowIso = new Date().toISOString();
    const moved: VaultItem = { ...existing, workspaceId: target.id, updatedAt: nowIso };
    await this.replaceItem(moved, nowIso);
    return moved;
  }

  /**
   * Elimina un elemento permanentemente y re-cifra la bóveda.
   */
  public async deleteItem(itemId: string): Promise<void> {
    const vault = this.requireVault();
    this.requireAnyItem(itemId);
    await this.commit(
      { ...vault, items: vault.items.filter((item) => item.id !== itemId) },
      new Date().toISOString(),
    );
  }

  // ─────────────────────────────── Respaldos ───────────────────────────────

  /**
   * Exporta la bóveda entera como respaldo cifrado `.tkpv` v2 (Argon2id + XChaCha20-Poly1305).
   */
  public exportBackup(passphrase: string, kdfParams?: Argon2Params): EncryptedVaultBackup {
    return exportEncryptedVaultBackup(this.requireVault(), passphrase, { kdfParams });
  }

  /**
   * Importa un respaldo `.tkpv` v1 o v2.
   * - `merge`: combina espacios y elementos por identificador, conservando el más reciente (`updatedAt`).
   * - `replace`: sustituye el contenido manteniendo el identificador de esta bóveda.
   * Las credenciales de un respaldo v1 entran en el espacio por defecto.
   */
  public async importBackup(
    rawBackup: unknown,
    passphrase: string,
    mode: 'merge' | 'replace' = 'merge',
  ): Promise<VaultDocumentV2> {
    const current = this.requireVault();
    const imported = importEncryptedVaultBackup(rawBackup, passphrase);
    const nowIso = new Date().toISOString();

    const incomingWorkspaces = imported.version === 2 ? imported.workspaces : [];
    const defaultWorkspaceId = this.defaultWorkspaceId();
    const incomingItems: VaultItem[] =
      imported.version === 2
        ? imported.items
        : imported.entries.map((entry) => credentialToLoginItem(entry, defaultWorkspaceId));

    let workspaces: Workspace[];
    let items: VaultItem[];
    if (mode === 'replace') {
      workspaces = incomingWorkspaces.length > 0 ? incomingWorkspaces : current.workspaces;
      items = incomingItems;
    } else {
      workspaces = mergeByNewest(current.workspaces, incomingWorkspaces);
      items = mergeByNewest(current.items, incomingItems);
    }

    await this.commit(
      { ...current, revision: Math.max(current.revision, imported.revision), workspaces, items },
      nowIso,
    );
    return this.requireVault();
  }

  // ───────────────────── Sincronía con otros dispositivos ─────────────────────

  /** Copia de la Clave de Espacio vigente, para enviarla dentro de un sobre sellado. */
  public exportWorkspaceKey(workspaceId: string): Uint8Array {
    this.requireWorkspace(workspaceId);
    return new Uint8Array(this.requireKeys().keyring.get(workspaceId));
  }

  /**
   * Sustituye la clave de un espacio y vuelve a sellar la bóveda. Devuelve una copia de la
   * clave nueva (al sacar a un miembro, para enviársela a los que quedan).
   */
  public async rotateWorkspaceKey(workspaceId: string): Promise<Uint8Array> {
    const vault = this.requireVault();
    this.requireWorkspace(workspaceId);
    this.requireKeys().keyring.rotate(workspaceId);
    await this.commit(vault, new Date().toISOString());
    return this.exportWorkspaceKey(workspaceId);
  }

  /**
   * Aplica en un solo sellado cambios que llegaron de otro dispositivo. Las decisiones de
   * «quién gana» (última escritura, lápidas, roles) ya las tomó el servicio de sincronía.
   * - Los espacios recibidos instalan su clave antes de sellar.
   * - Quitar un espacio quita también sus elementos (lo decidió su dueño, no un toque local).
   * - Un elemento cuyo espacio no existe se ignora.
   * - Si la bóveda queda sin espacios, se crea uno personal vacío.
   */
  public async applyRemoteChanges(changes: RemoteVaultChanges): Promise<VaultDocumentV2> {
    const vault = this.requireVault();
    const { keyring } = this.requireKeys();
    const removed = new Set(changes.removedWorkspaceIds ?? []);
    const incoming = new Map((changes.workspaces ?? []).map((entry) => [entry.workspace.id, entry]));

    let workspaces = vault.workspaces
      .filter((workspace) => !removed.has(workspace.id))
      .filter((workspace) => !changes.replaceAll || incoming.has(workspace.id))
      .map((workspace) => incoming.get(workspace.id)?.workspace ?? workspace);
    for (const entry of incoming.values()) {
      if (!workspaces.some((workspace) => workspace.id === entry.workspace.id)) {
        workspaces.push(entry.workspace);
      }
    }
    for (const entry of incoming.values()) {
      if (entry.key) {
        keyring.set(entry.workspace.id, new Uint8Array(entry.key));
      }
    }
    const nowIso = new Date().toISOString();
    if (workspaces.length === 0) {
      workspaces = [
        createEmptyVaultV2(vault.vaultId, {
          workspaceId: randomUuid(),
          workspaceName: changes.fallbackWorkspaceName ?? DEFAULT_PERSONAL_WORKSPACE_NAME,
          nowIso,
        }).workspaces[0] as Workspace,
      ];
    }

    const workspaceIds = new Set(workspaces.map((workspace) => workspace.id));
    const deleted = new Set(changes.deletedItemIds ?? []);
    const byId = new Map<string, VaultItem>();
    for (const item of vault.items) {
      if (!deleted.has(item.id) && workspaceIds.has(item.workspaceId)) {
        byId.set(item.id, item);
      }
    }
    for (const item of changes.upserts ?? []) {
      if (workspaceIds.has(item.workspaceId)) {
        byId.set(item.id, item);
      }
    }
    await this.commit({ ...vault, workspaces, items: Array.from(byId.values()) }, nowIso);
    return this.requireVault();
  }

  // ─────────────────────────────── Internos ───────────────────────────────

  private async openOrCreate(rootKey: Uint8Array, personalWorkspaceName: string): Promise<OpenedVault> {
    const stored = await this.deps.storage.readSealedVault();
    const seed: PersonalSeed = {
      workspaceId: randomUuid(),
      workspaceName: personalWorkspaceName,
      nowIso: new Date().toISOString(),
    };

    if (!stored) {
      const document = createEmptyVaultV2(randomUuid(), seed);
      const keyring = new WorkspaceKeyring();
      keyring.syncWith(document);
      await this.deps.storage.writeSealedVault(sealVaultV2(document, rootKey, keyring));
      return { document, keyring };
    }
    if (isSealedVaultV2(stored)) {
      return unsealVaultV2(stored, rootKey);
    }
    return this.migrateFromV1(stored, rootKey, seed);
  }

  /**
   * Migración v1 → v2 en cuatro pasos:
   * 1. Descifrar la v1 (si falla, no se ha tocado nada).
   * 2. Guardar la copia previa (sobre v1 intacto, sigue cifrado con la Clave Raíz).
   * 3. Escribir la v2, volver a leerla desde disco, abrirla y comparar su contenido.
   * 4. Solo si coincide, borrar la copia previa. Si algo falla, restaurar la v1.
   */
  private async migrateFromV1(
    sealedV1: SealedLocalVault,
    rootKey: Uint8Array,
    seed: PersonalSeed,
  ): Promise<OpenedVault> {
    const legacy = unsealLocalVault(sealedV1, rootKey);
    await this.deps.storage.writeMigrationSnapshot(sealedV1);

    const document = migrateVaultV1ToV2(legacy, seed);
    const keyring = new WorkspaceKeyring();
    keyring.syncWith(document);

    try {
      await this.deps.storage.writeSealedVault(sealVaultV2(document, rootKey, keyring));
      const reread = await this.deps.storage.readSealedVault();
      const verified = unsealVaultV2(reread, rootKey);
      verified.keyring.zeroizeAll();
      if (canonicalJson(verified.document) !== canonicalJson(document)) {
        throw new Error('La bóveda migrada no coincide con la original.');
      }
    } catch (cause) {
      keyring.zeroizeAll();
      await this.deps.storage.writeSealedVault(sealedV1);
      await this.deps.storage.clearMigrationSnapshot();
      const reason = cause instanceof Error ? ` ${cause.message}` : '';
      throw new TapKeyPassError(
        'VAULT_MIGRATION_FAILED',
        `No se pudo migrar la bóveda; se restauró la versión anterior.${reason}`,
      );
    }

    await this.deps.storage.clearMigrationSnapshot();
    return { document, keyring };
  }

  /**
   * Si quedó una copia previa (la app se cerró durante la migración), comprueba si la v2
   * en disco abre bien; si no, restaura la v1 para que la migración se repita limpia.
   */
  private async recoverInterruptedMigration(rootKey: Uint8Array): Promise<void> {
    const snapshot = await this.deps.storage.readMigrationSnapshot();
    if (!snapshot) {
      return;
    }
    try {
      const current = await this.deps.storage.readSealedVault();
      if (current && isSealedVaultV2(current)) {
        unsealVaultV2(current, rootKey).keyring.zeroizeAll();
        await this.deps.storage.clearMigrationSnapshot();
        return;
      }
    } catch {
      // La v2 a medio escribir no abre: se restaura la copia previa a continuación.
    }
    await this.deps.storage.writeSealedVault(snapshot);
    await this.deps.storage.clearMigrationSnapshot();
  }

  private async replaceItem(updated: VaultItem, nowIso: string): Promise<void> {
    const vault = this.requireVault();
    await this.commit(
      { ...vault, items: vault.items.map((item) => (item.id === updated.id ? updated : item)) },
      nowIso,
    );
  }

  /** Sube la revisión, alinea el llavero con los espacios, sella y persiste. */
  private async commit(next: VaultDocumentV2, nowIso: string): Promise<void> {
    const { rootKey, keyring } = this.requireKeys();
    const document: VaultDocumentV2 = { ...next, revision: next.revision + 1, updatedAt: nowIso };
    keyring.syncWith(document);
    await this.deps.storage.writeSealedVault(sealVaultV2(document, rootKey, keyring));
    this.activeVault = document;
  }

  private requireKeys(): { readonly rootKey: Uint8Array; readonly keyring: WorkspaceKeyring } {
    if (!this.activeRootKey || !this.activeVault || !this.workspaceKeys) {
      throw new TapKeyPassError('VAULT_LOCKED', 'La bóveda está bloqueada. Desbloquéala primero.');
    }
    return { rootKey: this.activeRootKey, keyring: this.workspaceKeys };
  }

  private requireVault(): VaultDocumentV2 {
    this.requireKeys();
    return this.activeVault as VaultDocumentV2;
  }

  private requireWorkspace(workspaceId: string): Workspace {
    const workspace = this.requireVault().workspaces.find((w) => w.id === workspaceId);
    if (!workspace) {
      throw new ValidationError('No se encontró el espacio solicitado.');
    }
    return workspace;
  }

  private requireAnyItem(itemId: string): VaultItem {
    const item = this.requireVault().items.find((candidate) => candidate.id === itemId);
    if (!item) {
      throw new ValidationError('No se encontró el elemento solicitado.');
    }
    return item;
  }

  private requireItem<T extends VaultItem['type']>(itemId: string, type: T): Extract<VaultItem, { type: T }> {
    const item = this.requireAnyItem(itemId);
    if (!isItemOfType(item, type)) {
      throw new ValidationError('El elemento solicitado es de otro tipo.');
    }
    return item;
  }
}

function isItemOfType<T extends VaultItem['type']>(
  item: VaultItem,
  type: T,
): item is Extract<VaultItem, { type: T }> {
  return item.type === type;
}

/** Combina dos listas por `id`, quedándose con la versión de `updatedAt` más reciente. */
function mergeByNewest<T extends { readonly id: string; readonly updatedAt: string }>(
  current: readonly T[],
  incoming: readonly T[],
): T[] {
  const byId = new Map<string, T>();
  for (const entry of current) {
    byId.set(entry.id, entry);
  }
  for (const entry of incoming) {
    const existing = byId.get(entry.id);
    if (!existing || entry.updatedAt > existing.updatedAt) {
      byId.set(entry.id, entry);
    }
  }
  return Array.from(byId.values());
}

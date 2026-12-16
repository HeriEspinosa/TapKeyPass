/**
 * Estado local de la sincronía entre teléfonos y de los espacios compartidos (Fase 4b).
 * Autor: Ing. Heri Espinosa
 *
 * Se guarda sellado (XChaCha20-Poly1305) con una clave propia en Keychain/Keystore, igual que la
 * lista de dispositivos de confianza. Contiene:
 * - `linked`: los OTROS teléfonos vinculados a esta bóveda (versión creciente).
 * - `rosters`: registro firmado de miembros de cada espacio sincronizado.
 * - `previousKeys`: clave anterior de un espacio tras rotarla, para abrir lotes que ya estaban en camino.
 * - `tombstones`: borrados recientes, para que un cambio antiguo no resucite un elemento.
 * - `published`: lo último que este teléfono envió (base para calcular qué cambió).
 * - `invitesOut` / `invitesIn`: invitaciones a espacios enviadas y recibidas.
 * - `joining`: teléfono con el que este se está vinculando (espera su primera concesión).
 */

import {
  decodeBase64Url,
  encodeBase64Url,
  randomBytes,
  sealDocument,
  unsealDocument,
  zeroize,
} from '@tapkeypass/shared-crypto';
import {
  DeviceIdentityPublicSchema,
  DeviceLabelSchema,
  InviteRoleSchema,
  LinkedPhoneSchema,
  SYNC,
  SignedWorkspaceRosterSchema,
  WorkspaceSchema,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import type { SecretStorePort, TrustedDeviceStoragePort } from './ports.js';

export const SYNC_STATE_KEY_ALIAS = 'tapkeypass_sync_state_key_v1';
const SYNC_STATE_AAD = 'vault-sync-state';

const UUID = z.string().uuid();

export const SyncPeerSchema = z.object({
  deviceId: UUID,
  label: DeviceLabelSchema,
  identity: DeviceIdentityPublicSchema,
});
export type SyncPeer = z.infer<typeof SyncPeerSchema>;

export const SyncStateSchema = z.object({
  v: z.literal(1),
  linked: z.object({
    version: z.number().int().nonnegative(),
    phones: z.array(LinkedPhoneSchema).max(SYNC.MAX_LINKED_PHONES),
  }),
  rosters: z.record(UUID, SignedWorkspaceRosterSchema),
  previousKeys: z.record(
    UUID,
    z.object({ keyEpoch: z.number().int().min(1), keyB64: z.string().length(43), expiresAt: z.number().int() }),
  ),
  tombstones: z
    .array(z.object({ itemId: UUID, workspaceId: UUID, deletedAt: z.string().datetime() }))
    .max(SYNC.MAX_TOMBSTONES),
  /** `null` hasta la primera vez que se toma la foto base (no se envía nada en esa vuelta). */
  published: z
    .object({
      items: z.record(UUID, z.object({ w: UUID, u: z.string().datetime() })),
      workspaces: z.record(UUID, z.string().datetime()),
    })
    .nullable(),
  invitesOut: z
    .array(
      z.object({
        inviteId: UUID,
        workspaceId: UUID,
        peer: SyncPeerSchema,
        role: InviteRoleSchema,
        sentAt: z.number().int().positive(),
      }),
    )
    .max(64),
  invitesIn: z
    .array(
      z.object({
        inviteId: UUID,
        peer: SyncPeerSchema,
        role: InviteRoleSchema,
        workspace: WorkspaceSchema.pick({ id: true, name: true, color: true, icon: true, kind: true }),
        receivedAt: z.number().int().positive(),
        accepted: z.boolean(),
      }),
    )
    .max(64),
  joining: z.object({ peer: SyncPeerSchema, startedAt: z.number().int().positive() }).nullable(),
});
export type SyncState = z.infer<typeof SyncStateSchema>;

export function emptySyncState(): SyncState {
  return {
    v: 1,
    linked: { version: 0, phones: [] },
    rosters: {},
    previousKeys: {},
    tombstones: [],
    published: null,
    invitesOut: [],
    invitesIn: [],
    joining: null,
  };
}

/** Lee y escribe el estado sellado. La clave del sello vive en Keychain/Keystore. */
export class SyncStateRepository {
  private readonly secrets: SecretStorePort;
  private readonly storage: TrustedDeviceStoragePort;

  public constructor(deps: { readonly secrets: SecretStorePort; readonly storage: TrustedDeviceStoragePort }) {
    this.secrets = deps.secrets;
    this.storage = deps.storage;
  }

  public async load(): Promise<SyncState> {
    const sealed = await this.storage.readSealed();
    if (sealed === null || sealed === undefined) {
      return emptySyncState();
    }
    const key = await this.stateKey();
    try {
      return unsealDocument(SyncStateSchema, sealed, key, SYNC_STATE_AAD);
    } finally {
      zeroize(key);
    }
  }

  public async save(state: SyncState): Promise<void> {
    const key = await this.stateKey();
    try {
      await this.storage.writeSealed(sealDocument(SyncStateSchema, state, key, SYNC_STATE_AAD));
    } finally {
      zeroize(key);
    }
  }

  private async stateKey(): Promise<Uint8Array> {
    const stored = await this.secrets.getSecret(SYNC_STATE_KEY_ALIAS);
    if (stored) {
      return decodeBase64Url(stored);
    }
    const key = randomBytes(32);
    await this.secrets.saveSecret(SYNC_STATE_KEY_ALIAS, encodeBase64Url(key));
    return key;
  }
}

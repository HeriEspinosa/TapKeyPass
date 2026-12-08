/**
 * Store global Zustand de TapKeyPass Mobile que orquesta la bóveda cifrada y el canal PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 */

import type {
  CreateCredentialInput,
  CredentialEntry,
  UpdateCredentialInput,
} from '@tapkeypass/shared-types';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { VaultService } from '../core/vault-service.js';
import { pickEncryptedBackupFile, shareEncryptedBackupFile } from '../infrastructure/backup-file.adapter.js';
import { ExpoBiometricAuthAdapter } from '../infrastructure/biometric.adapter.js';
import { ensureMobileCryptoBootstrap } from '../infrastructure/crypto-bootstrap.js';
import { EncryptedFileStorageAdapter } from '../infrastructure/encrypted-file-storage.adapter.js';
import {
  MobileRelaySyncClient,
  type InjectionResultNotice,
  type MobileSyncState,
  type ReadyBrowserTabContext,
} from '../infrastructure/relay-sync.client.js';
import { ExpoSecureKeyringAdapter } from '../infrastructure/secure-keyring.adapter.js';

ensureMobileCryptoBootstrap();

const biometricsAdapter = new ExpoBiometricAuthAdapter();
const vaultService = new VaultService({
  keyring: new ExpoSecureKeyringAdapter(),
  storage: new EncryptedFileStorageAdapter(),
  biometrics: biometricsAdapter,
});

interface MobileAppStore {
  unlocked: boolean;
  entries: CredentialEntry[];
  revision: number;
  syncState: MobileSyncState;
  syncDetail: string | null;
  peerOnline: boolean;
  readyTab: ReadyBrowserTabContext | null;
  lastInjectionNotice: InjectionResultNotice | null;
  statusBanner: string | null;
  busy: boolean;
  unlockVault: () => Promise<void>;
  lockVault: () => void;
  addCredential: (input: CreateCredentialInput) => Promise<CredentialEntry>;
  updateCredential: (id: string, patch: UpdateCredentialInput) => Promise<CredentialEntry>;
  deleteCredential: (id: string) => Promise<void>;
  pairFromQrUri: (rawUri: string) => void;
  disconnectRelay: () => void;
  sendCredentialToBrowser: (
    credential: CredentialEntry,
    allowDomainOverride?: boolean,
  ) => Promise<void>;
  syncVaultSnapshot: () => void;
  exportVaultBackup: (passphrase: string) => Promise<string>;
  importVaultBackup: (passphrase: string, mode?: 'merge' | 'replace') => Promise<number>;
  clearBanner: () => void;
}

let relayClient: MobileRelaySyncClient | null = null;

function getRelayClient(): MobileRelaySyncClient {
  if (!relayClient) {
    const label = Platform.OS === 'ios' ? 'TapKeyPass iOS' : 'TapKeyPass Android';
    relayClient = new MobileRelaySyncClient(
      {
        onStateChange: (nextState, detail) => {
          useMobileAppStore.setState({
            syncState: nextState,
            syncDetail: detail ?? null,
            statusBanner: detail ?? null,
          });
        },
        onPeerOnlineChange: (online) => {
          useMobileAppStore.setState({ peerOnline: online });
        },
        onReadyForCredential: (context) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          useMobileAppStore.setState({
            readyTab: context,
            statusBanner: `Extensión lista en ${context.tabHostname}. Toca la cuenta para autocompletar.`,
          });
        },
        onInjectionAck: (ack) => {
          void Haptics.notificationAsync(
            ack.status === 'injected'
              ? Haptics.NotificationFeedbackType.Success
              : Haptics.NotificationFeedbackType.Warning,
          );
          useMobileAppStore.setState({
            lastInjectionNotice: ack,
            readyTab: ack.status === 'injected' ? null : useMobileAppStore.getState().readyTab,
            statusBanner: ack.message ?? `Estado de inyección: ${ack.status}`,
          });
        },
      },
      label,
    );
  }
  return relayClient;
}

export const useMobileAppStore = create<MobileAppStore>((set, get) => ({
  unlocked: false,
  entries: [],
  revision: 0,
  syncState: 'disconnected',
  syncDetail: null,
  peerOnline: false,
  readyTab: null,
  lastInjectionNotice: null,
  statusBanner: null,
  busy: false,

  unlockVault: async () => {
    set({ busy: true, statusBanner: null });
    try {
      const vault = await vaultService.unlock('Desbloquear bóveda cifrada TapKeyPass');
      set({
        unlocked: true,
        entries: vault.entries,
        revision: vault.revision,
        busy: false,
      });
    } catch (err: unknown) {
      set({
        busy: false,
        statusBanner: err instanceof Error ? err.message : 'No se pudo desbloquear la bóveda.',
      });
    }
  },

  lockVault: () => {
    vaultService.lock();
    set({
      unlocked: false,
      entries: [],
      readyTab: null,
      statusBanner: 'Bóveda bloqueada y claves eliminadas de memoria.',
    });
  },

  addCredential: async (input) => {
    const created = await vaultService.addCredential(input);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: `Cuenta "${created.serviceName}" cifrada y guardada.`,
    });
    return created;
  },

  updateCredential: async (id, patch) => {
    const updated = await vaultService.updateCredential(id, patch);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: `Cuenta "${updated.serviceName}" actualizada.`,
    });
    return updated;
  },

  deleteCredential: async (id) => {
    await vaultService.deleteCredential(id);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: 'Credencial eliminada permanentemente.',
    });
  },

  pairFromQrUri: (rawUri) => {
    try {
      getRelayClient().pairFromQrUri(rawUri);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (err: unknown) {
      set({
        syncState: 'error',
        statusBanner: err instanceof Error ? err.message : 'Código QR inválido o expirado.',
      });
    }
  },

  disconnectRelay: () => {
    getRelayClient().disconnect();
    set({ readyTab: null });
  },

  sendCredentialToBrowser: async (credential, allowDomainOverride = false) => {
    // Requerimos autorización biométrica explícita antes de liberar la contraseña por red.
    const auth = await biometricsAdapter.authenticate(
      `Autorizar envío seguro de ${credential.serviceName}`,
    );
    if (!auth.authenticated) {
      set({ statusBanner: 'Envío cancelado: verificación biométrica no completada.' });
      return;
    }

    const readyTab = get().readyTab;
    getRelayClient().sendCredential(credential, {
      requestId: readyTab?.requestId,
      targetOrigin: readyTab?.tabOrigin,
      allowDomainOverride,
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    await vaultService.markCredentialUsed(credential.id);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: `Credencial de ${credential.serviceName} cifrada y enviada al navegador.`,
    });
  },

  syncVaultSnapshot: () => {
    const snap = vaultService.getVaultSnapshot();
    getRelayClient().sendEncryptedVaultSnapshot(snap);
    set({ statusBanner: `Instantánea cifrada (rev. ${snap.revision}) enviada por canal PQ-E2EE.` });
  },

  exportVaultBackup: async (passphrase) => {
    const backup = vaultService.exportBackup(passphrase);
    const uri = await shareEncryptedBackupFile(backup);
    set({ statusBanner: 'Respaldo cifrado .tkpv generado con Argon2id + XChaCha20-Poly1305.' });
    return uri;
  },

  importVaultBackup: async (passphrase, mode = 'merge') => {
    const raw = await pickEncryptedBackupFile();
    if (!raw) {
      return 0;
    }
    const updatedVault = await vaultService.importBackup(raw, passphrase, mode);
    set({
      entries: updatedVault.entries,
      revision: updatedVault.revision,
      statusBanner: `Respaldo importado correctamente (${updatedVault.entries.length} cuentas cifradas).`,
    });
    return updatedVault.entries.length;
  },

  clearBanner: () => set({ statusBanner: null }),
}));

/**
 * Store global Zustand de TapKeyPass Mobile que orquesta la bóveda cifrada y el canal PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 *
 * Los mensajes de estado se guardan como `AppNotice` tipados (código + parámetros) y la interfaz
 * los traduce con i18n; los textos de los diálogos biométricos del sistema se traducen aquí.
 */

import type {
  CreateCredentialInput,
  CredentialEntry,
  UpdateCredentialInput,
} from '@tapkeypass/shared-types';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createNotice, noticeFromError, type AppNotice } from '../core/notices.js';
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
import i18n from './i18n.js';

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
  syncNotice: AppNotice | null;
  peerOnline: boolean;
  readyTab: ReadyBrowserTabContext | null;
  lastInjectionNotice: InjectionResultNotice | null;
  statusBanner: AppNotice | null;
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
        onStateChange: (nextState, notice) => {
          useMobileAppStore.setState({
            syncState: nextState,
            syncNotice: notice ?? null,
            statusBanner: notice ?? null,
          });
        },
        onPeerOnlineChange: (online) => {
          useMobileAppStore.setState({ peerOnline: online });
        },
        onReadyForCredential: (context) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          useMobileAppStore.setState({
            readyTab: context,
            statusBanner: createNotice('browser.ready', { host: context.tabHostname }),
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
            statusBanner: createNotice(`injection.${ack.status}`, {
              host: ack.activeHostname ?? '',
            }),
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
  syncNotice: null,
  peerOnline: false,
  readyTab: null,
  lastInjectionNotice: null,
  statusBanner: null,
  busy: false,

  unlockVault: async () => {
    set({ busy: true, statusBanner: null });
    try {
      const vault = await vaultService.unlock(i18n.t('biometric.unlockPrompt'));
      set({
        unlocked: true,
        entries: vault.entries,
        revision: vault.revision,
        busy: false,
      });
    } catch (err: unknown) {
      set({
        busy: false,
        statusBanner: noticeFromError(err, 'vault.unlockFailed'),
      });
    }
  },

  lockVault: () => {
    vaultService.lock();
    set({
      unlocked: false,
      entries: [],
      readyTab: null,
      statusBanner: createNotice('vault.locked'),
    });
  },

  addCredential: async (input) => {
    const created = await vaultService.addCredential(input);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: createNotice('vault.saved', { service: created.serviceName }),
    });
    return created;
  },

  updateCredential: async (id, patch) => {
    const updated = await vaultService.updateCredential(id, patch);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: createNotice('vault.updated', { service: updated.serviceName }),
    });
    return updated;
  },

  deleteCredential: async (id) => {
    await vaultService.deleteCredential(id);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: createNotice('vault.deleted'),
    });
  },

  pairFromQrUri: (rawUri) => {
    try {
      getRelayClient().pairFromQrUri(rawUri);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (err: unknown) {
      set({
        syncState: 'error',
        statusBanner: noticeFromError(err, 'qr.invalid'),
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
      i18n.t('biometric.sendPrompt', { service: credential.serviceName }),
    );
    if (!auth.authenticated) {
      set({ statusBanner: createNotice('send.cancelledBiometric') });
      return;
    }

    const readyTab = get().readyTab;
    try {
      getRelayClient().sendCredential(credential, {
        requestId: readyTab?.requestId,
        targetOrigin: readyTab?.tabOrigin,
        allowDomainOverride,
      });
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    await vaultService.markCredentialUsed(credential.id);
    const snap = vaultService.getVaultSnapshot();
    set({
      entries: snap.entries,
      revision: snap.revision,
      statusBanner: createNotice('send.sent', { service: credential.serviceName }),
    });
  },

  exportVaultBackup: async (passphrase) => {
    const backup = vaultService.exportBackup(passphrase);
    const uri = await shareEncryptedBackupFile(backup);
    set({ statusBanner: createNotice('backup.exported') });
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
      statusBanner: createNotice('backup.imported', { count: updatedVault.entries.length }),
    });
    return updatedVault.entries.length;
  },

  clearBanner: () => set({ statusBanner: null }),
}));

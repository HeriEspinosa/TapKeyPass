/**
 * Store global Zustand de TapKeyPass Mobile que orquesta la bóveda cifrada y el canal PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 *
 * Los mensajes de estado se guardan como `AppNotice` tipados (código + parámetros) y la interfaz
 * los traduce con i18n; los textos de los diálogos biométricos del sistema se traducen aquí.
 *
 * Fase 2: identidad del teléfono, navegadores de confianza (código de seguridad, reconexión sin
 * QR y revocación), revelado de contraseñas con biometría y copia con borrado a los 30 s.
 */

import type {
  CreateCredentialInput,
  CredentialEntry,
  TrustedDeviceRecord,
  UpdateCredentialInput,
} from '@tapkeypass/shared-types';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { DeviceTrustService } from '../core/device-trust-service.js';
import { createNotice, noticeFromError, type AppNotice } from '../core/notices.js';
import { SecureClipboard } from '../core/secure-clipboard.js';
import { VaultService } from '../core/vault-service.js';
import { pickEncryptedBackupFile, shareEncryptedBackupFile } from '../infrastructure/backup-file.adapter.js';
import { ExpoBiometricAuthAdapter } from '../infrastructure/biometric.adapter.js';
import { ExpoClipboardAdapter, systemTimers } from '../infrastructure/clipboard.adapter.js';
import { ensureMobileCryptoBootstrap } from '../infrastructure/crypto-bootstrap.js';
import { EncryptedFileStorageAdapter } from '../infrastructure/encrypted-file-storage.adapter.js';
import {
  MobileRelaySyncClient,
  type InjectionResultNotice,
  type MobileSyncState,
  type PendingTrustRequest,
  type ReadyBrowserTabContext,
} from '../infrastructure/relay-sync.client.js';
import {
  ExpoSecretStoreAdapter,
  ExpoSecureKeyringAdapter,
} from '../infrastructure/secure-keyring.adapter.js';
import { TrustedDeviceFileAdapter } from '../infrastructure/trusted-device-file.adapter.js';
import i18n from './i18n.js';

ensureMobileCryptoBootstrap();

const biometricsAdapter = new ExpoBiometricAuthAdapter();
const vaultService = new VaultService({
  keyring: new ExpoSecureKeyringAdapter(),
  storage: new EncryptedFileStorageAdapter(),
  biometrics: biometricsAdapter,
});
const trustService = new DeviceTrustService({
  secrets: new ExpoSecretStoreAdapter(),
  storage: new TrustedDeviceFileAdapter(),
});
const secureClipboard = new SecureClipboard(new ExpoClipboardAdapter(), systemTimers);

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
  /** Navegador que espera que el usuario compare el código de seguridad. */
  trustRequest: PendingTrustRequest | null;
  trustedDevices: TrustedDeviceRecord[];
  connectedTrustedId: string | null;
  unlockVault: () => Promise<void>;
  lockVault: () => void;
  addCredential: (input: CreateCredentialInput) => Promise<CredentialEntry>;
  updateCredential: (id: string, patch: UpdateCredentialInput) => Promise<CredentialEntry>;
  deleteCredential: (id: string) => Promise<void>;
  pairFromQrUri: (rawUri: string) => Promise<void>;
  confirmTrust: (approved: boolean) => Promise<void>;
  loadTrustedDevices: () => Promise<void>;
  connectTrustedDevice: (deviceId: string) => Promise<void>;
  revokeTrustedDevice: (deviceId: string) => Promise<void>;
  /** Pide biometría antes de mostrar una contraseña en pantalla. */
  authorizeReveal: (serviceName: string) => Promise<boolean>;
  /** Copia un secreto y lo borra del portapapeles a los 30 s. */
  copySecret: (secret: string) => Promise<void>;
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
            ...(nextState === 'paired' ? {} : { connectedTrustedId: null }),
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
        onTrustRequest: (request) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          useMobileAppStore.setState({ trustRequest: request });
        },
        onDeviceTrusted: async (record) => {
          const devices = await trustService.trust(record);
          useMobileAppStore.setState({
            trustRequest: null,
            trustedDevices: devices,
            statusBanner: createNotice('trust.confirmed', { device: record.label }),
          });
        },
        onDeviceRevoked: (deviceId) => {
          void trustService.revoke(deviceId).then((devices) => {
            useMobileAppStore.setState({ trustedDevices: devices, connectedTrustedId: null });
          });
        },
        onTrustedSessionRestored: (deviceId) => {
          useMobileAppStore.setState({ connectedTrustedId: deviceId });
          void trustService.touch(deviceId).then((devices) => {
            useMobileAppStore.setState({ trustedDevices: devices });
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
  trustRequest: null,
  trustedDevices: [],
  connectedTrustedId: null,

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
      // Con la bóveda abierta, el teléfono vuelve a encontrarse solo con el último navegador
      // de confianza (sin QR).
      await get().loadTrustedDevices();
      const latest = get().trustedDevices[0];
      if (latest && !getRelayClient().isPaired()) {
        await get().connectTrustedDevice(latest.deviceId);
      }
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

  pairFromQrUri: async (rawUri) => {
    try {
      const signer = await trustService.getSigner();
      getRelayClient().pairFromQrUri(rawUri, signer);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (err: unknown) {
      set({
        syncState: 'error',
        statusBanner: noticeFromError(err, 'qr.invalid'),
      });
    }
  },

  confirmTrust: async (approved) => {
    set({ trustRequest: null });
    await getRelayClient().confirmTrust(approved);
  },

  loadTrustedDevices: async () => {
    try {
      set({ trustedDevices: await trustService.listDevices() });
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
    }
  },

  connectTrustedDevice: async (deviceId) => {
    const device = get().trustedDevices.find((d) => d.deviceId === deviceId);
    if (!device) {
      return;
    }
    getRelayClient().connectTrusted(device, await trustService.getSigner());
  },

  revokeTrustedDevice: async (deviceId) => {
    getRelayClient().revokeTrusted(deviceId);
    const devices = await trustService.revoke(deviceId);
    const label = get().trustedDevices.find((d) => d.deviceId === deviceId)?.label ?? '';
    set({ trustedDevices: devices, statusBanner: createNotice('trust.revoked', { device: label }) });
  },

  authorizeReveal: async (serviceName) => {
    const auth = await biometricsAdapter.authenticate(i18n.t('biometric.revealPrompt', { service: serviceName }));
    if (!auth.authenticated) {
      set({
        statusBanner: auth.deviceNotSecured
          ? createNotice('error.DEVICE_NOT_SECURED')
          : createNotice('privacy.revealCancelled'),
      });
    }
    return auth.authenticated;
  },

  copySecret: async (secret) => {
    const clearAfterMs = await secureClipboard.copySecret(secret);
    void Haptics.selectionAsync();
    set({ statusBanner: createNotice('privacy.copied', { seconds: Math.round(clearAfterMs / 1000) }) });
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
      set({
        statusBanner: auth.deviceNotSecured
          ? createNotice('error.DEVICE_NOT_SECURED')
          : createNotice('send.cancelledBiometric'),
      });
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

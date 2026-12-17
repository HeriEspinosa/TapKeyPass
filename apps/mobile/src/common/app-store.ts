/**
 * Store global Zustand de TapKeyPass Mobile que orquesta la bóveda cifrada y el canal PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 *
 * Los mensajes de estado se guardan como `AppNotice` tipados (código + parámetros) y la interfaz
 * los traduce con i18n; los textos de los diálogos biométricos del sistema se traducen aquí.
 *
 * Fase 2: identidad del teléfono, navegadores de confianza (código de seguridad, reconexión sin
 * QR y revocación), revelado de contraseñas con biometría y copia con borrado a los 30 s.
 *
 * Fase 3: bóveda v2 con espacios (`workspaces`), elementos tipados (`items`), panel de salud
 * y consulta opcional de filtraciones por rango.
 *
 * Fase 4: buzón cifrado del relay (revocaciones aunque el otro lado esté desconectado),
 * avisos push sin contenido y kit de recuperación de 24 palabras.
 *
 * Fase 4b: varios teléfonos con la misma bóveda y espacios compartidos con roles. Un lector no
 * puede modificar los elementos de un espacio que le compartieron (`WORKSPACE_READ_ONLY`).
 *
 * Fase 5: ofertas de guardado del navegador (con biometría y elección de espacio), envío del
 * código 2FA vigente al navegador y registro asistido con contraseña generada en el teléfono.
 *
 * Fase 5b: el teléfono es el autenticador de llaves de acceso (passkeys) de los sitios. Crear o
 * usar una llave exige biometría; la clave privada vive cifrada en la bóveda y solo viajan firmas.
 *
 * Fase 7a: lee la política pública del relay de la app (`GET /v1/policy`) para mostrarla y para
 * acortar el bloqueo automático si la empresa lo exige. Nunca relaja un límite local.
 *
 * Fase 7b: organizaciones. El teléfono se une con un código, suma a la persona sus navegadores (por
 * el canal en vivo cifrado) y sus teléfonos vinculados (por sobre sellado) con atestaciones
 * firmadas, y los dueños y administradores invitan, cambian roles y quitan miembros.
 */

import { FetchMailboxApi, MailboxDeviceClient, OrganizationClient, generateTotpToken } from '@tapkeypass/shared-crypto';
import {
  TapKeyPassError,
  isLoginItem,
  relayHttpOrigin,
  type ApiSecretItem,
  type ContactPurpose,
  type CreateApiSecretInput,
  type CreateCredentialInput,
  type CreateSecureNoteInput,
  type CreateWorkspaceInput,
  type InviteRole,
  type LoginItem,
  type OrgInvite,
  type OrgInviteCreated,
  type OrgMember,
  type OrgMembership,
  type OrgRole,
  type PasskeyRequest,
  type PasskeyResult,
  type RelayPolicyDocument,
  type RecoveryWordlist,
  type SecureNoteItem,
  type TrustedDeviceRecord,
  type UpdateCredentialInput,
  type VaultDocumentV2,
  type VaultItem,
  type Workspace,
} from '@tapkeypass/shared-types';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { scanLoginsForBreaches } from '../core/breach-scan.js';
import { buildLoginInput, planCapturedLogin } from '../core/captured-login.js';
import { generateStrongPassword } from '../core/password-generator.js';
import {
  completePasskeyAssertion,
  completePasskeyCreation,
  passkeyDeadline,
  planPasskeyRequest,
} from '../core/passkey-requests.js';
import { DeviceTrustService } from '../core/device-trust-service.js';
import { createNotice, noticeFromError, type AppNotice } from '../core/notices.js';
import { parseStoredCheckpoint, witnessAudit, type AuditWitnessStatus } from '../core/audit-witness.js';
import { canAdminister, needsAttestation } from '../core/organization.js';
import { SecureClipboard } from '../core/secure-clipboard.js';
import { RecoveryService } from '../core/recovery-service.js';
import { eraseRelayData } from '../core/relay-erasure.js';
import { shouldFetchRelayPolicy } from '../core/relay-policy.js';
import { evaluateVaultHealth, type VaultHealthReport } from '../core/vault-health.js';
import { SyncStateRepository } from '../core/sync-state.js';
import { VaultService } from '../core/vault-service.js';
import {
  VaultSyncService,
  type SyncEvent,
  type SyncOverview,
  type WorkspaceMemberView,
} from '../core/vault-sync-service.js';
import { pickEncryptedBackupFile, shareEncryptedBackupFile } from '../infrastructure/backup-file.adapter.js';
import { ExpoBiometricAuthAdapter } from '../infrastructure/biometric.adapter.js';
import { ExpoClipboardAdapter, systemTimers } from '../infrastructure/clipboard.adapter.js';
import { ensureMobileCryptoBootstrap } from '../infrastructure/crypto-bootstrap.js';
import { EncryptedFileStorageAdapter } from '../infrastructure/encrypted-file-storage.adapter.js';
import { HibpRangeBreachAdapter } from '../infrastructure/hibp-breach.adapter.js';
import { SecretPrekeySeedStore } from '../infrastructure/prekey-seed-store.adapter.js';
import { ExpoPushRegistrationAdapter } from '../infrastructure/push-registration.adapter.js';
import {
  MobileRelaySyncClient,
  type BrowserSaveOffer,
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
import { SealedJsonFileAdapter } from '../infrastructure/sealed-json-file.adapter.js';
import { ZxcvbnStrengthAdapter } from '../infrastructure/zxcvbn-strength.adapter.js';
import i18n from './i18n.js';
import { defaultRelayOrigin } from './relay-config.js';

ensureMobileCryptoBootstrap();

const biometricsAdapter = new ExpoBiometricAuthAdapter();
const keyringAdapter = new ExpoSecureKeyringAdapter();
const vaultStorage = new EncryptedFileStorageAdapter();
const secretStore = new ExpoSecretStoreAdapter();
const vaultService = new VaultService({
  keyring: keyringAdapter,
  storage: vaultStorage,
  biometrics: biometricsAdapter,
});
const trustService = new DeviceTrustService({
  secrets: secretStore,
  storage: new TrustedDeviceFileAdapter(),
});
const mailboxApi = new FetchMailboxApi();
const mailboxClient = new MailboxDeviceClient({
  api: mailboxApi,
  seeds: new SecretPrekeySeedStore(secretStore),
  signer: () => trustService.getSigner(),
  platform: 'mobile',
});
const organizationClient = new OrganizationClient({
  api: mailboxApi,
  mailbox: mailboxClient,
  signer: () => trustService.getSigner(),
});
/** Marca local (no secreta): este teléfono pertenece a una organización del relay de la app. */
const ORG_MEMBER_ALIAS = 'tapkeypass_org_member_v1';
/**
 * Último punto de control de la auditoría que comprobó este teléfono (Fase 7c). No es secreto, pero
 * vive en el almacén seguro para que otra app no pueda cambiarlo y borrar así la prueba.
 */
const ORG_AUDIT_WITNESS_ALIAS = 'tapkeypass_org_audit_witness_v1';
const recoveryService = new RecoveryService({
  api: mailboxApi,
  secrets: secretStore,
  keyring: keyringAdapter,
  storage: vaultStorage,
  // Solo un teléfono de una organización (por ejemplo, un Plus individual) presenta su token al
  // subir el respaldo: así el relay aplica su plan. Los demás no se registran solo por esto.
  accessToken: async (origin) =>
    (await secretStore.getSecret(ORG_MEMBER_ALIAS)) !== null ? mailboxClient.accessToken(origin) : null,
});
/** Nombre con el que este teléfono aparece ante el navegador y los demás teléfonos. */
const DEVICE_LABEL = Platform.OS === 'ios' ? 'TapKeyPass iOS' : 'TapKeyPass Android';
const vaultSync = new VaultSyncService({
  mailbox: mailboxClient,
  vault: vaultService,
  state: new SyncStateRepository({
    secrets: secretStore,
    storage: new SealedJsonFileAdapter('tapkeypass.vault-sync.enc.json'),
  }),
  signer: () => trustService.getSigner(),
  origin: defaultRelayOrigin,
  label: () => DEVICE_LABEL,
  fallbackWorkspaceName: () => i18n.t('workspaces.personalDefault'),
});
/** El token push ya se registró en el relay de la app durante esta sesión. */
let pushRegisteredAtAppRelay = false;
/** Espera tras un cambio antes de enviarlo a los demás teléfonos y miembros (agrupa ráfagas). */
const SYNC_PUBLISH_DEBOUNCE_MS = 2_000;
const pushRegistration = new ExpoPushRegistrationAdapter();
/** Token de Expo Push guardado si el usuario activó los avisos (no es un secreto de la bóveda). */
const PUSH_TOKEN_ALIAS = 'tapkeypass_push_token_v1';
/** Espera tras un cambio antes de actualizar el respaldo de recuperación (agrupa ráfagas de cambios). */
const RECOVERY_REFRESH_DEBOUNCE_MS = 5_000;
const secureClipboard = new SecureClipboard(new ExpoClipboardAdapter(), systemTimers);
const passwordStrength = new ZxcvbnStrengthAdapter();
const breachCheck = new HibpRangeBreachAdapter();

/** Decisión del usuario ante una oferta de guardado del navegador. */
export interface SaveOfferDecision {
  readonly accept: boolean;
  /** Usuario corregido en la hoja (la página pudo no tener campo de usuario). */
  readonly username?: string;
  readonly workspaceId?: string;
}

/** Datos del registro asistido: la contraseña la genera el teléfono, nunca el usuario. */
export interface AssistedSignupInput {
  readonly username: string;
  readonly workspaceId?: string;
}

/** Petición de llave de acceso a la espera de que el usuario decida en la hoja. */
export interface PendingPasskeyRequest {
  readonly request: PasskeyRequest;
  readonly receivedAt: number;
}

/**
 * Decisión del usuario en la hoja de llaves de acceso:
 * - `approve`: crear la llave, entrar con `passkeyId` o confirmar que ya existe (excluida).
 * - `fallback`: usar el método propio del navegador (otro autenticador).
 * - `decline`: cancelar; el sitio recibe «operación no permitida».
 */
export interface PasskeyDecision {
  readonly choice: 'approve' | 'fallback' | 'decline';
  readonly passkeyId?: string;
  readonly workspaceId?: string;
}

let passkeyTimer: ReturnType<typeof setTimeout> | null = null;

function clearPasskeyTimer(): void {
  if (passkeyTimer) {
    clearTimeout(passkeyTimer);
    passkeyTimer = null;
  }
}

/** Envía la respuesta y cierra la petición. Si el canal se cerró, el navegador dejará de esperar solo. */
function finishPasskey(requestId: string, result: PasskeyResult, notice: AppNotice): void {
  clearPasskeyTimer();
  try {
    getRelayClient().sendPasskeyResponse(requestId, result);
  } catch {
    // Sin canal: la extensión responde «cancelado» al sitio cuando vence su espera.
  }
  useMobileAppStore.setState({ passkeyRequest: null, statusBanner: notice });
}

/**
 * Resuelve sin preguntar lo que no necesita al usuario: un dominio que no corresponde al origen
 * (se rechaza) o un sitio sin llaves en el teléfono (el navegador usa su propio método).
 * Solo se evalúa con la bóveda abierta; bloqueada, la hoja pide desbloquear.
 */
function settleAutomaticPasskey(): void {
  const state = useMobileAppStore.getState();
  const pending = state.passkeyRequest;
  if (!pending || !state.unlocked) {
    return;
  }
  const plan = planPasskeyRequest(state.items, pending.request);
  if (plan.action === 'reject') {
    finishPasskey(pending.request.requestId, { outcome: 'cancelled' }, createNotice('passkey.rejected', { site: pending.request.rpId }));
  } else if (plan.action === 'fallback') {
    finishPasskey(pending.request.requestId, { outcome: 'fallback' }, createNotice('passkey.fallback', { site: pending.request.rpId }));
  }
}

/** La extensión retiene la contraseña capturada 120 s; aquí se descarta al mismo tiempo. */
const SAVE_OFFER_TTL_MS = 120_000;
let saveOfferTimer: ReturnType<typeof setTimeout> | null = null;

function clearSaveOfferTimer(): void {
  if (saveOfferTimer) {
    clearTimeout(saveOfferTimer);
    saveOfferTimer = null;
  }
}

export interface BreachScanProgress {
  readonly running: boolean;
  readonly done: number;
  readonly total: number;
}

interface MobileAppStore {
  unlocked: boolean;
  items: VaultItem[];
  workspaces: Workspace[];
  /** Espacio que se muestra en la bóveda; `null` = todos. */
  activeWorkspaceId: string | null;
  revision: number;
  breachScan: BreachScanProgress;
  /** Respaldo de recuperación activo en el relay. */
  recoveryEnabled: boolean;
  /** Avisos push sin contenido activados. */
  pushEnabled: boolean;
  syncState: MobileSyncState;
  syncNotice: AppNotice | null;
  peerOnline: boolean;
  readyTab: ReadyBrowserTabContext | null;
  lastInjectionNotice: InjectionResultNotice | null;
  statusBanner: AppNotice | null;
  busy: boolean;
  /** Navegador que espera que el usuario compare el código de seguridad. */
  trustRequest: PendingTrustRequest | null;
  /** Oferta de guardado del navegador pendiente de decisión (solo en memoria). */
  saveOffer: BrowserSaveOffer | null;
  /** Petición de llave de acceso pendiente de decisión. */
  passkeyRequest: PendingPasskeyRequest | null;
  trustedDevices: TrustedDeviceRecord[];
  connectedTrustedId: string | null;
  /** Política pública del relay de la app; `null` si no se consultó o no hay relay en uso. */
  relayPolicy: RelayPolicyDocument | null;
  /** Organización a la que pertenece este teléfono en el relay de la app (Fase 7b). */
  organization: OrgMembership | null;
  /** Miembros e invitaciones vigentes (solo dueños y administradores). */
  orgMembers: OrgMember[];
  orgInvites: OrgInvite[];
  /** Resultado del testigo de auditoría (solo dueños y administradores; `null` si no aplica). */
  auditWitness: AuditWitnessStatus | null;
  unlockVault: () => Promise<void>;
  lockVault: () => void;
  setActiveWorkspace: (workspaceId: string | null) => void;
  createWorkspace: (input: CreateWorkspaceInput) => Promise<Workspace>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  addCredential: (input: CreateCredentialInput, workspaceId?: string) => Promise<LoginItem>;
  updateCredential: (id: string, patch: UpdateCredentialInput) => Promise<LoginItem>;
  addSecureNote: (input: CreateSecureNoteInput, workspaceId?: string) => Promise<SecureNoteItem>;
  addApiSecret: (input: CreateApiSecretInput, workspaceId?: string) => Promise<ApiSecretItem>;
  moveItem: (id: string, workspaceId: string) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  /** Informe de salud calculado en el teléfono (sin red) para los elementos indicados. */
  evaluateHealth: (items: readonly VaultItem[]) => VaultHealthReport;
  /** Consulta opcional de filtraciones por rango; la inicia siempre el usuario. */
  checkBreaches: () => Promise<void>;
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
  sendCredentialToBrowser: (credential: LoginItem, allowDomainOverride?: boolean) => Promise<void>;
  resolveSaveOffer: (decision: SaveOfferDecision) => Promise<void>;
  sendTotpToBrowser: (credential: LoginItem) => Promise<void>;
  createAccountForBrowser: (input: AssistedSignupInput) => Promise<boolean>;
  resolvePasskeyRequest: (decision: PasskeyDecision) => Promise<void>;
  exportVaultBackup: (passphrase: string) => Promise<string>;
  importVaultBackup: (passphrase: string, mode?: 'merge' | 'replace') => Promise<number>;
  /** Recoge el buzón de cada relay de confianza y aplica las revocaciones recibidas. */
  syncMailbox: () => Promise<void>;
  refreshProtectionStatus: () => Promise<void>;
  /** Lee la política del relay de la app, solo si el teléfono ya usa ese relay. */
  refreshRelayPolicy: () => Promise<void>;
  /** Vuelve a leer la organización de este teléfono (solo si se unió a una). */
  refreshOrganization: () => Promise<void>;
  /** Se une con un código de invitación; `label` es el nombre visible de la persona. */
  joinOrganization: (code: string, label: string) => Promise<void>;
  /** Entrega la atestación al navegador conectado y a los teléfonos vinculados. */
  shareOrganizationWithMyDevices: () => Promise<void>;
  leaveOrganization: () => Promise<void>;
  loadOrganizationAdmin: () => Promise<void>;
  /** Comprueba que la auditoría sigue pasando por el último punto de control que vio este teléfono. */
  witnessOrganizationAudit: () => Promise<void>;
  createOrgInvite: (role: OrgRole) => Promise<OrgInviteCreated>;
  revokeOrgInvite: (inviteId: string) => Promise<void>;
  setOrgMemberRole: (memberId: string, role: OrgRole) => Promise<void>;
  removeOrgMember: (memberId: string) => Promise<void>;
  generateRecoveryWords: (wordlist: RecoveryWordlist) => string[];
  enableRecovery: (words: readonly string[]) => Promise<void>;
  disableRecovery: () => Promise<void>;
  /** Restaura la bóveda desde el relay con el código de 24 palabras (teléfono nuevo). */
  restoreFromRecovery: (input: string, overwrite: boolean) => Promise<void>;
  setPushEnabled: (enabled: boolean) => Promise<void>;
  /**
   * Borra los datos de este teléfono en el relay (respaldo en línea, vínculos, organización y
   * registro) tras confirmar con biometría. La bóveda del teléfono no se toca.
   */
  eraseRelayAccount: () => Promise<void>;
  /** Teléfonos vinculados, invitaciones y roles en espacios sincronizados. */
  syncOverview: SyncOverview | null;
  refreshSyncOverview: () => Promise<void>;
  /** Envía a los demás teléfonos y miembros lo que cambió en la bóveda. */
  publishVaultChanges: () => Promise<void>;
  createContactCard: (purpose: ContactPurpose) => Promise<{ uri: string; code: string; expiresAt: number }>;
  discardContactCard: (code: string) => void;
  /** Teléfono nuevo: se une a la bóveda del teléfono cuyo QR escaneó. */
  joinVaultFromCard: (uri: string, overwrite: boolean) => Promise<{ label: string; safetyCode: string }>;
  /** Teléfono con la bóveda: aprueba (con biometría) o rechaza un teléfono nuevo. */
  answerLinkRequest: (deviceId: string, approve: boolean) => Promise<void>;
  unlinkPhone: (deviceId: string) => Promise<void>;
  /** Dueño: invita (con biometría) a quien mostró su tarjeta para recibir espacios. */
  inviteToWorkspace: (uri: string, workspaceId: string, role: InviteRole) => Promise<{ label: string; safetyCode: string } | null>;
  answerInvite: (inviteId: string, accept: boolean) => Promise<void>;
  workspaceMembers: (workspaceId: string) => Promise<WorkspaceMemberView[]>;
  removeWorkspaceMember: (workspaceId: string, deviceId: string) => Promise<void>;
  leaveWorkspace: (workspaceId: string) => Promise<void>;
  clearBanner: () => void;
}

/** Aviso que se muestra por cada novedad de la sincronía. */
function noticeForSyncEvent(event: SyncEvent): AppNotice {
  switch (event.type) {
    case 'link_request':
      return createNotice('sync.linkRequest', { device: event.label });
    case 'link_completed':
      return createNotice('sync.linkCompleted', { device: event.label });
    case 'phone_unlinked':
      return createNotice('sync.phoneUnlinked', { device: event.label });
    case 'invite_received':
      return createNotice('sync.inviteReceived', { device: event.label, workspace: event.workspace });
    case 'invite_accepted':
      return createNotice('sync.inviteAccepted', { device: event.label, workspace: event.workspace });
    case 'invite_declined':
      return createNotice('sync.inviteDeclined', { device: event.label, workspace: event.workspace });
    case 'workspace_received':
      return createNotice('sync.workspaceReceived', { workspace: event.workspace });
    case 'workspace_removed':
      return createNotice('sync.workspaceRemoved', { workspace: event.workspace });
  }
}

/** Orígenes HTTP distintos de los relays de los dispositivos de confianza. */
function trustedOrigins(devices: readonly TrustedDeviceRecord[]): Map<string, TrustedDeviceRecord[]> {
  const byOrigin = new Map<string, TrustedDeviceRecord[]>();
  for (const device of devices) {
    try {
      const origin = relayHttpOrigin(device.relayUrl);
      byOrigin.set(origin, [...(byOrigin.get(origin) ?? []), device]);
    } catch {
      // URL inválida en un registro antiguo: se ignora para el buzón.
    }
  }
  return byOrigin;
}

let relayClient: MobileRelaySyncClient | null = null;

/** Estado derivado del documento descifrado que necesita la interfaz. */
function vaultState(vault: VaultDocumentV2): Pick<MobileAppStore, 'items' | 'workspaces' | 'revision'> {
  return { items: vault.items, workspaces: vault.workspaces, revision: vault.revision };
}

/**
 * Si este teléfono pertenece a una organización y el navegador de confianza conectado usa el relay
 * de la app y aún no está sumado, le entrega la atestación por el canal en vivo cifrado.
 */
async function offerAttestationToConnectedBrowser(): Promise<void> {
  const { organization, trustedDevices } = useMobileAppStore.getState();
  const deviceId = getRelayClient().connectedTrustedDeviceId();
  const device = trustedDevices.find((candidate) => candidate.deviceId === deviceId);
  if (!organization || !device || !needsAttestation(organization, device.deviceId)) {
    return;
  }
  if (relayHttpOrigin(device.relayUrl) !== defaultRelayOrigin()) {
    return;
  }
  getRelayClient().sendOrgAttestation(await organizationClient.issueAttestation(organization, device.deviceId));
}

/** El relay ya no reconoce a este teléfono en la organización (lo quitaron o se dio de baja). */
function isMembershipGone(err: unknown): boolean {
  return err instanceof TapKeyPassError && (err.code === 'MAILBOX_AUTH_FAILED' || err.code === 'DEVICE_NOT_TRUSTED');
}

function getRelayClient(): MobileRelaySyncClient {
  if (!relayClient) {
    const label = DEVICE_LABEL;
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
          // Publica la prekey del teléfono para que este navegador pueda dejarle avisos sellados.
          void (async () => {
            const origin = relayHttpOrigin(record.relayUrl);
            await mailboxClient.ensureRegistered(origin);
            const pushToken = await secretStore.getSecret(PUSH_TOKEN_ALIAS);
            if (pushToken) {
              await mailboxClient.setPushToken(origin, pushToken);
            }
          })().catch(() => undefined);
        },
        onDeviceRevoked: (deviceId) => {
          void trustService.revoke(deviceId).then((devices) => {
            useMobileAppStore.setState({ trustedDevices: devices, connectedTrustedId: null });
          });
        },
        onTrustedSessionRestored: (deviceId) => {
          useMobileAppStore.setState({ connectedTrustedId: deviceId });
          void offerAttestationToConnectedBrowser().catch(() => undefined);
          void trustService.touch(deviceId).then((devices) => {
            useMobileAppStore.setState({ trustedDevices: devices });
          });
        },
        onSaveOffer: (offer) => {
          if (!useMobileAppStore.getState().unlocked) {
            // Con la bóveda bloqueada no hay dónde guardar: se rechaza sin retener la contraseña.
            getRelayClient().sendSaveResult(offer.offerId, 'dismissed');
            return;
          }
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          clearSaveOfferTimer();
          saveOfferTimer = setTimeout(() => {
            saveOfferTimer = null;
            if (useMobileAppStore.getState().saveOffer?.offerId === offer.offerId) {
              useMobileAppStore.setState({ saveOffer: null, statusBanner: createNotice('save.expired') });
            }
          }, SAVE_OFFER_TTL_MS);
          useMobileAppStore.setState({
            saveOffer: offer,
            statusBanner: createNotice('save.offered', { host: offer.tabHostname }),
          });
        },
        onPasskeyRequest: (request) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          const previous = useMobileAppStore.getState().passkeyRequest;
          if (previous) {
            // Solo una petición a la vez: la nueva reemplaza a la anterior.
            try {
              getRelayClient().sendPasskeyResponse(previous.request.requestId, { outcome: 'cancelled' });
            } catch {
              // Sin canal no hay a quién avisar.
            }
          }
          clearPasskeyTimer();
          const receivedAt = Date.now();
          passkeyTimer = setTimeout(() => {
            passkeyTimer = null;
            const current = useMobileAppStore.getState().passkeyRequest;
            if (current?.request.requestId === request.requestId) {
              finishPasskey(request.requestId, { outcome: 'cancelled' }, createNotice('passkey.expired'));
            }
          }, Math.max(0, passkeyDeadline(receivedAt, request) - receivedAt));
          useMobileAppStore.setState({
            passkeyRequest: { request, receivedAt },
            statusBanner: createNotice('passkey.requested', { site: request.rpId }),
          });
          settleAutomaticPasskey();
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
  items: [],
  workspaces: [],
  activeWorkspaceId: null,
  revision: 0,
  breachScan: { running: false, done: 0, total: 0 },
  recoveryEnabled: false,
  pushEnabled: false,
  syncState: 'disconnected',
  syncNotice: null,
  peerOnline: false,
  readyTab: null,
  lastInjectionNotice: null,
  statusBanner: null,
  busy: false,
  trustRequest: null,
  saveOffer: null,
  passkeyRequest: null,
  trustedDevices: [],
  connectedTrustedId: null,
  relayPolicy: null,
  organization: null,
  orgMembers: [],
  orgInvites: [],
  auditWitness: null,
  syncOverview: null,

  unlockVault: async () => {
    set({ busy: true, statusBanner: null });
    try {
      const vault = await vaultService.unlock(i18n.t('biometric.unlockPrompt'), {
        personalWorkspaceName: i18n.t('workspaces.personalDefault'),
      });
      set({ unlocked: true, ...vaultState(vault), busy: false });
      // Una petición de llave que llegó con la bóveda bloqueada se evalúa ahora.
      settleAutomaticPasskey();
      // Con la bóveda abierta, el teléfono vuelve a encontrarse solo con el último navegador
      // de confianza (sin QR).
      await get().loadTrustedDevices();
      // Antes de reconectar, aplica las revocaciones que llegaron al buzón con el teléfono apagado.
      await get().syncMailbox();
      void get().publishVaultChanges();
      // La política se consulta después de saber si la recuperación en línea está activa.
      void get()
        .refreshProtectionStatus()
        .finally(() => void get().refreshRelayPolicy());
      void get().refreshOrganization();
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
    const pendingOffer = get().saveOffer;
    if (pendingOffer) {
      // Bloquear descarta la contraseña capturada y avisa al navegador.
      clearSaveOfferTimer();
      try {
        getRelayClient().sendSaveResult(pendingOffer.offerId, 'dismissed');
      } catch {
        // Sin canal, la extensión caduca la oferta sola.
      }
    }
    vaultService.lock();
    vaultSync.reset();
    pushRegisteredAtAppRelay = false;
    set({
      syncOverview: null,
      unlocked: false,
      items: [],
      workspaces: [],
      activeWorkspaceId: null,
      readyTab: null,
      saveOffer: null,
      statusBanner: createNotice('vault.locked'),
    });
  },

  setActiveWorkspace: (workspaceId) => set({ activeWorkspaceId: workspaceId }),

  createWorkspace: async (input) => {
    const workspace = await vaultService.createWorkspace(input);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      activeWorkspaceId: workspace.id,
      statusBanner: createNotice('workspace.created', { workspace: workspace.name }),
    });
    return workspace;
  },

  deleteWorkspace: async (workspaceId) => {
    assertEditable(get().syncOverview, workspaceId);
    await vaultService.deleteWorkspace(workspaceId);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      activeWorkspaceId: null,
      statusBanner: createNotice('workspace.deleted'),
    });
  },

  addCredential: async (input, workspaceId) => {
    assertEditable(get().syncOverview, workspaceId ?? vaultService.defaultWorkspaceId());
    const created = await vaultService.addCredential(input, workspaceId);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('vault.saved', { service: created.serviceName }),
    });
    return created;
  },

  updateCredential: async (id, patch) => {
    assertEditable(get().syncOverview, workspaceOfItem(get().items, id));
    const updated = await vaultService.updateCredential(id, patch);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('vault.updated', { service: updated.serviceName }),
    });
    return updated;
  },

  addSecureNote: async (input, workspaceId) => {
    assertEditable(get().syncOverview, workspaceId ?? vaultService.defaultWorkspaceId());
    const created = await vaultService.addSecureNote(input, workspaceId);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('vault.saved', { service: created.title }),
    });
    return created;
  },

  addApiSecret: async (input, workspaceId) => {
    assertEditable(get().syncOverview, workspaceId ?? vaultService.defaultWorkspaceId());
    const created = await vaultService.addApiSecret(input, workspaceId);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('vault.saved', { service: created.name }),
    });
    return created;
  },

  moveItem: async (id, workspaceId) => {
    assertEditable(get().syncOverview, workspaceOfItem(get().items, id));
    assertEditable(get().syncOverview, workspaceId);
    await vaultService.moveItem(id, workspaceId);
    const workspace = vaultService.listWorkspaces().find((w) => w.id === workspaceId);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('item.moved', { workspace: workspace?.name ?? '' }),
    });
  },

  deleteItem: async (id) => {
    assertEditable(get().syncOverview, workspaceOfItem(get().items, id));
    await vaultService.deleteItem(id);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('vault.deleted'),
    });
  },

  evaluateHealth: (items) =>
    evaluateVaultHealth(items.filter(isLoginItem), { strength: passwordStrength, now: new Date() }),

  checkBreaches: async () => {
    if (get().breachScan.running) {
      return;
    }
    const logins = get().items.filter(isLoginItem);
    set({ breachScan: { running: true, done: 0, total: logins.length } });
    try {
      const result = await scanLoginsForBreaches(logins, breachCheck, (done, total) => {
        set({ breachScan: { running: true, done, total } });
      });
      // Los resultados obtenidos se guardan cifrados aunque la consulta se haya cortado.
      if (result.counts.size > 0) {
        await vaultService.recordBreachResults(result.counts);
      }
      const found = Array.from(result.counts.values()).filter((count) => count > 0).length;
      set({
        ...vaultState(vaultService.getVaultSnapshot()),
        statusBanner: result.failed
          ? noticeFromError(result.failed, 'breach.partial')
          : createNotice('breach.done', { count: found }),
      });
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'breach.partial') });
    } finally {
      set({ breachScan: { running: false, done: 0, total: 0 } });
    }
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
    const record = get().trustedDevices.find((d) => d.deviceId === deviceId);
    // Aviso inmediato si el navegador está conectado...
    getRelayClient().revokeTrusted(deviceId);
    // ...y aviso sellado en su buzón por si no lo está (lo recoge al volver).
    let delivered = true;
    if (record) {
      try {
        await mailboxClient.sendRevocation(relayHttpOrigin(record.relayUrl), {
          deviceId: record.deviceId,
          identity: record.identity,
        });
      } catch {
        delivered = false;
      }
    }
    const devices = await trustService.revoke(deviceId);
    const label = record?.label ?? '';
    set({
      trustedDevices: devices,
      statusBanner: createNotice(delivered ? 'trust.revoked' : 'mailbox.revokeNotDelivered', { device: label }),
    });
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
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('send.sent', { service: credential.serviceName }),
    });
  },

  resolveSaveOffer: async ({ accept, username, workspaceId }) => {
    const offer = get().saveOffer;
    if (!offer) {
      return;
    }
    const reply = (status: 'saved' | 'updated' | 'dismissed'): void => {
      try {
        getRelayClient().sendSaveResult(offer.offerId, status);
      } catch {
        // Si el canal se cerró, la extensión caduca la oferta sola a los 120 s.
      }
    };
    const finish = (): void => {
      clearSaveOfferTimer();
      set({ saveOffer: null });
    };

    if (!accept) {
      reply('dismissed');
      finish();
      set({ statusBanner: createNotice('save.dismissed') });
      return;
    }

    const plan = planCapturedLogin(get().items, {
      hostname: offer.tabHostname,
      username: username ?? offer.username,
      password: offer.password,
    });
    if (plan.action === 'unchanged') {
      reply('saved');
      finish();
      set({ statusBanner: createNotice('save.unchanged', { service: plan.serviceName }) });
      return;
    }

    // Comprueba permisos antes de pedir la huella: un lector no puede escribir en ese espacio.
    if (plan.action === 'update') {
      assertEditable(get().syncOverview, workspaceOfItem(get().items, plan.itemId));
    } else {
      assertEditable(get().syncOverview, workspaceId ?? vaultService.defaultWorkspaceId());
    }

    const auth = await biometricsAdapter.authenticate(
      i18n.t('biometric.savePrompt', { host: offer.tabHostname }),
    );
    if (!auth.authenticated) {
      // La oferta sigue abierta: el usuario puede reintentar o descartarla.
      set({
        statusBanner: auth.deviceNotSecured
          ? createNotice('error.DEVICE_NOT_SECURED')
          : createNotice('save.cancelledBiometric'),
      });
      return;
    }

    if (plan.action === 'update') {
      const updated = await vaultService.updateCredential(plan.itemId, { password: offer.password });
      reply('updated');
      finish();
      set({
        ...vaultState(vaultService.getVaultSnapshot()),
        statusBanner: createNotice('save.updated', { service: updated.serviceName }),
      });
      return;
    }

    const created = await vaultService.addCredential(plan.input, workspaceId);
    reply('saved');
    finish();
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('save.saved', { service: created.serviceName }),
    });
  },

  sendTotpToBrowser: async (credential) => {
    if (!credential.totp) {
      return;
    }
    const auth = await biometricsAdapter.authenticate(
      i18n.t('biometric.totpPrompt', { service: credential.serviceName }),
    );
    if (!auth.authenticated) {
      set({
        statusBanner: auth.deviceNotSecured
          ? createNotice('error.DEVICE_NOT_SECURED')
          : createNotice('send.cancelledBiometric'),
      });
      return;
    }
    // El código se calcula justo después de la huella para que llegue con la ventana más larga.
    const { code } = generateTotpToken(credential.totp);
    try {
      getRelayClient().sendTotp(
        { id: credential.id, serviceName: credential.serviceName, domain: credential.domain },
        code,
        get().readyTab?.requestId,
      );
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    set({ statusBanner: createNotice('totp.sent', { service: credential.serviceName }) });
  },

  createAccountForBrowser: async ({ username, workspaceId }) => {
    const readyTab = get().readyTab;
    if (!readyTab?.fields.isRegistrationForm) {
      return false;
    }
    assertEditable(get().syncOverview, workspaceId ?? vaultService.defaultWorkspaceId());
    const auth = await biometricsAdapter.authenticate(
      i18n.t('biometric.signupPrompt', { host: readyTab.tabHostname }),
    );
    if (!auth.authenticated) {
      set({
        statusBanner: auth.deviceNotSecured
          ? createNotice('error.DEVICE_NOT_SECURED')
          : createNotice('send.cancelledBiometric'),
      });
      return false;
    }

    // Se guarda ANTES de enviar: si el envío falla, la contraseña no se pierde.
    const created = await vaultService.addCredential(
      buildLoginInput({
        hostname: readyTab.tabHostname,
        username,
        password: generateStrongPassword({ length: 24 }),
      }),
      workspaceId,
    );
    set(vaultState(vaultService.getVaultSnapshot()));
    try {
      getRelayClient().sendCredential(created, {
        requestId: readyTab.requestId,
        targetOrigin: readyTab.tabOrigin,
        allowDomainOverride: false,
      });
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
      return true;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await vaultService.markCredentialUsed(created.id);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      statusBanner: createNotice('signup.created', { service: created.serviceName }),
    });
    return true;
  },

  resolvePasskeyRequest: async ({ choice, passkeyId, workspaceId }) => {
    const pending = get().passkeyRequest;
    if (!pending) {
      return;
    }
    const { request } = pending;
    if (choice === 'decline') {
      finishPasskey(request.requestId, { outcome: 'cancelled' }, createNotice('passkey.cancelled'));
      return;
    }
    if (choice === 'fallback') {
      finishPasskey(request.requestId, { outcome: 'fallback' }, createNotice('passkey.fallback', { site: request.rpId }));
      return;
    }

    const plan = planPasskeyRequest(get().items, request);
    if (plan.action === 'reject' || plan.action === 'fallback') {
      settleAutomaticPasskey();
      return;
    }
    if (plan.action === 'excluded') {
      finishPasskey(request.requestId, { outcome: 'excluded' }, createNotice('passkey.excluded', { site: request.rpId }));
      return;
    }
    if (plan.action === 'create') {
      assertEditable(get().syncOverview, workspaceId ?? vaultService.defaultWorkspaceId());
    }

    const auth = await biometricsAdapter.authenticate(
      i18n.t(plan.action === 'create' ? 'biometric.passkeyCreatePrompt' : 'biometric.passkeySignInPrompt', {
        site: request.rpId,
      }),
    );
    if (!auth.authenticated) {
      // La petición sigue abierta: el usuario puede reintentar, usar otro método o cancelar.
      set({
        statusBanner: auth.deviceNotSecured
          ? createNotice('error.DEVICE_NOT_SECURED')
          : createNotice('passkey.cancelledBiometric'),
      });
      return;
    }
    if (get().passkeyRequest?.request.requestId !== request.requestId) {
      return; // Caducó o la reemplazó otra mientras se pedía la huella.
    }

    if (plan.action === 'create') {
      const { input, result } = completePasskeyCreation(request);
      // Se guarda ANTES de responder: si el envío falla, la llave no se pierde.
      await vaultService.addPasskey(input, workspaceId);
      set(vaultState(vaultService.getVaultSnapshot()));
      finishPasskey(request.requestId, result, createNotice('passkey.created', { site: request.rpId }));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return;
    }

    const chosen = plan.candidates.find((passkey) => passkey.id === passkeyId) ?? plan.candidates[0];
    if (!chosen) {
      return;
    }
    const result = completePasskeyAssertion(request, chosen);
    finishPasskey(request.requestId, result, createNotice('passkey.signedIn', { site: request.rpId }));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await vaultService.markPasskeyUsed(chosen.id);
    set(vaultState(vaultService.getVaultSnapshot()));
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
      ...vaultState(updatedVault),
      statusBanner: createNotice('backup.imported', { count: updatedVault.items.length }),
    });
    return updatedVault.items.length;
  },

  syncMailbox: async () => {
    if (!get().unlocked) {
      return;
    }
    const appOrigin = defaultRelayOrigin();
    const byOrigin = trustedOrigins(get().trustedDevices);

    const applyBrowserRevocations = async (
      revokedIds: readonly string[],
      devices: readonly TrustedDeviceRecord[],
    ): Promise<void> => {
      for (const revokedId of revokedIds) {
        const label = devices.find((device) => device.deviceId === revokedId)?.label ?? '';
        if (getRelayClient().connectedTrustedDeviceId() === revokedId) {
          getRelayClient().disconnect();
        }
        const remaining = await trustService.revoke(revokedId);
        set({
          trustedDevices: remaining,
          connectedTrustedId: null,
          statusBanner: createNotice('trust.revokedByBrowser', { device: label }),
        });
      }
    };

    // Relay de la app: sincronía entre teléfonos y espacios, más los navegadores que lo comparten.
    // Solo se consulta si hay algo que sincronizar (no registra el teléfono sin necesidad).
    const appBrowsers = byOrigin.get(appOrigin) ?? [];
    const overview = await vaultSync.overview().catch(() => null);
    if (overview?.active || appBrowsers.length > 0) {
      try {
        const result = await vaultSync.processInbox(
          appBrowsers.map((device) => ({ deviceId: device.deviceId, identity: device.identity })),
        );
        await applyBrowserRevocations(result.browserRevocations, appBrowsers);
        // Un teléfono vinculado entregó la atestación: este teléfono se suma a su organización. Un
        // rechazo (por ejemplo, el límite de dispositivos del plan) no corta el resto de la sincronía.
        for (const attestation of result.orgAttestations) {
          try {
            const membership = await organizationClient.attach(appOrigin, attestation);
            await secretStore.saveSecret(ORG_MEMBER_ALIAS, '1');
            set({
              organization: membership,
              statusBanner: createNotice('org.joined', { organization: membership.organization.name }),
            });
          } catch (err: unknown) {
            set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
          }
        }
        if (result.vaultChanged && vaultService.isUnlocked()) {
          set(vaultState(vaultService.getVaultSnapshot()));
        }
        // Si los avisos están activos, el relay de la app también debe poder despertarnos.
        const pushToken = pushRegisteredAtAppRelay ? null : await secretStore.getSecret(PUSH_TOKEN_ALIAS);
        if (pushToken) {
          await mailboxClient.setPushToken(appOrigin, pushToken);
          pushRegisteredAtAppRelay = true;
        }
        const lastEvent = result.events[result.events.length - 1];
        if (lastEvent) {
          set({ statusBanner: noticeForSyncEvent(lastEvent) });
        }
      } catch {
        // Relay inalcanzable: se reintentará en el próximo desbloqueo, regreso a la app o aviso push.
      }
    }

    for (const [origin, devices] of byOrigin) {
      if (origin === appOrigin) {
        continue;
      }
      try {
        const result = await mailboxClient.processInbox(
          origin,
          devices.map((device) => ({ deviceId: device.deviceId, identity: device.identity })),
        );
        await applyBrowserRevocations(result.revokedBy, devices);
      } catch {
        // Relay inalcanzable: se reintentará en el próximo desbloqueo o aviso push.
      }
    }
    await get().refreshSyncOverview();
  },

  refreshProtectionStatus: async () => {
    set({
      recoveryEnabled: await recoveryService.isOnlineBackupEnabled(),
      pushEnabled: (await secretStore.getSecret(PUSH_TOKEN_ALIAS)) !== null,
    });
  },

  refreshRelayPolicy: async () => {
    const overview = await vaultSync.overview().catch(() => null);
    const usage = {
      trustedBrowsers: get().trustedDevices.length,
      syncActive: overview?.active === true,
      recoveryEnabled: get().recoveryEnabled,
    };
    if (!shouldFetchRelayPolicy(usage)) {
      return;
    }
    try {
      set({ relayPolicy: await mailboxApi.policy(defaultRelayOrigin()) });
    } catch {
      // Sin respuesta válida se conserva la última política conocida: un corte de red no debe
      // devolver el bloqueo automático a un valor más laxo que el que la empresa pidió.
    }
  },

  refreshOrganization: async () => {
    if ((await secretStore.getSecret(ORG_MEMBER_ALIAS)) === null) {
      set({ organization: null, orgMembers: [], orgInvites: [] });
      return;
    }
    try {
      const membership = await organizationClient.membership(defaultRelayOrigin());
      if (membership) {
        set({ organization: membership });
        void get().witnessOrganizationAudit();
        return;
      }
    } catch (err: unknown) {
      if (!isMembershipGone(err)) {
        // Sin red: se conserva lo último que se supo.
        return;
      }
    }
    await secretStore.deleteSecret(ORG_MEMBER_ALIAS);
    await secretStore.deleteSecret(ORG_AUDIT_WITNESS_ALIAS);
    const hadOrganization = get().organization !== null;
    set({
      organization: null,
      orgMembers: [],
      orgInvites: [],
      auditWitness: null,
      ...(hadOrganization ? { statusBanner: createNotice('org.removed') } : {}),
    });
  },

  joinOrganization: async (code, label) => {
    try {
      const membership = await organizationClient.enroll(defaultRelayOrigin(), code, label);
      await secretStore.saveSecret(ORG_MEMBER_ALIAS, '1');
      set({
        organization: membership,
        statusBanner: createNotice('org.joined', { organization: membership.organization.name }),
      });
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
      throw err;
    }
    void get().shareOrganizationWithMyDevices().catch(() => undefined);
  },

  shareOrganizationWithMyDevices: async () => {
    const membership = get().organization;
    if (!membership) {
      return;
    }
    await offerAttestationToConnectedBrowser();
    const phones = await vaultSync.shareOrgAttestation((deviceId) => organizationClient.issueAttestation(membership, deviceId));
    set({ statusBanner: createNotice('org.shared', { count: phones }) });
  },

  leaveOrganization: async () => {
    try {
      await organizationClient.leave(defaultRelayOrigin());
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
      throw err;
    }
    await secretStore.deleteSecret(ORG_MEMBER_ALIAS);
    await secretStore.deleteSecret(ORG_AUDIT_WITNESS_ALIAS);
    set({ organization: null, orgMembers: [], orgInvites: [], auditWitness: null, statusBanner: createNotice('org.left') });
  },

  loadOrganizationAdmin: async () => {
    const origin = defaultRelayOrigin();
    const [orgMembers, orgInvites] = await Promise.all([
      organizationClient.listMembers(origin),
      organizationClient.listInvites(origin),
    ]);
    set({ orgMembers, orgInvites });
    void get().witnessOrganizationAudit();
  },

  witnessOrganizationAudit: async () => {
    const membership = get().organization;
    if (!membership || !canAdminister(membership)) {
      set({ auditWitness: null });
      return;
    }
    const origin = defaultRelayOrigin();
    try {
      const status = await witnessAudit(membership.organization.orgId, {
        load: async () => parseStoredCheckpoint(await secretStore.getSecret(ORG_AUDIT_WITNESS_ALIAS)),
        save: (checkpoint) => secretStore.saveSecret(ORG_AUDIT_WITNESS_ALIAS, JSON.stringify(checkpoint)),
        fetchPage: (afterSeq) => organizationClient.auditPage(origin, afterSeq),
        now: () => Date.now(),
      });
      // El aviso se muestra la primera vez que se detecta; la tarjeta lo mantiene visible después.
      const firstDetection = status.state === 'tampered' && get().auditWitness?.state !== 'tampered';
      set({
        auditWitness: status,
        ...(firstDetection ? { statusBanner: createNotice('org.auditTampered', { seq: status.seq }) } : {}),
      });
    } catch {
      // Sin red o sin permiso en este momento: se conserva el último resultado conocido.
    }
  },

  createOrgInvite: async (role) => {
    const created = await organizationClient.createInvite(defaultRelayOrigin(), role);
    set({ orgInvites: [created.invite, ...get().orgInvites], statusBanner: createNotice('org.inviteCreated') });
    return created;
  },

  revokeOrgInvite: async (inviteId) => {
    await organizationClient.revokeInvite(defaultRelayOrigin(), inviteId);
    set({ orgInvites: get().orgInvites.filter((invite) => invite.inviteId !== inviteId) });
  },

  setOrgMemberRole: async (memberId, role) => {
    const updated = await organizationClient.setMemberRole(defaultRelayOrigin(), memberId, role);
    set({
      orgMembers: get().orgMembers.map((member) => (member.memberId === memberId ? updated : member)),
      statusBanner: createNotice('org.roleChanged', { member: updated.label }),
    });
  },

  removeOrgMember: async (memberId) => {
    const removed = get().orgMembers.find((member) => member.memberId === memberId);
    await organizationClient.removeMember(defaultRelayOrigin(), memberId);
    set({
      orgMembers: get().orgMembers.filter((member) => member.memberId !== memberId),
      statusBanner: createNotice('org.memberRemoved', { member: removed?.label ?? '' }),
    });
  },

  generateRecoveryWords: (wordlist) => recoveryService.generateWords(wordlist),

  enableRecovery: async (words) => {
    try {
      await recoveryService.enableOnlineBackup(defaultRelayOrigin(), words);
      set({ recoveryEnabled: true, statusBanner: createNotice('recovery.enabled') });
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
      throw err;
    }
  },

  disableRecovery: async () => {
    try {
      await recoveryService.disableOnlineBackup();
      set({ recoveryEnabled: false, statusBanner: createNotice('recovery.disabled') });
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
    }
  },

  restoreFromRecovery: async (input, overwrite) => {
    await recoveryService.restore(defaultRelayOrigin(), input, { overwrite });
    vaultService.lock();
    set({ unlocked: false, items: [], workspaces: [], recoveryEnabled: true, statusBanner: createNotice('recovery.restored') });
  },

  setPushEnabled: async (enabled) => {
    const origins = Array.from(
      new Set([...trustedOrigins(get().trustedDevices).keys(), ...(get().syncOverview?.active ? [defaultRelayOrigin()] : [])]),
    );
    if (!enabled) {
      await Promise.allSettled(origins.map((origin) => mailboxClient.setPushToken(origin, null)));
      await secretStore.deleteSecret(PUSH_TOKEN_ALIAS);
      set({ pushEnabled: false, statusBanner: createNotice('push.disabled') });
      return;
    }
    const pushToken = await pushRegistration.requestPushToken();
    if (!pushToken) {
      set({ pushEnabled: false, statusBanner: createNotice('push.unavailable') });
      return;
    }
    await secretStore.saveSecret(PUSH_TOKEN_ALIAS, pushToken);
    await Promise.allSettled(origins.map((origin) => mailboxClient.setPushToken(origin, pushToken)));
    set({ pushEnabled: true, statusBanner: createNotice('push.enabled') });
  },

  eraseRelayAccount: async () => {
    const auth = await biometricsAdapter.authenticate(i18n.t('biometric.erasePrompt'));
    if (!auth.authenticated) {
      set({ statusBanner: createNotice('account.eraseCancelled') });
      return;
    }
    await get().refreshSyncOverview();
    try {
      const result = await eraseRelayData({
        origins: () => [defaultRelayOrigin(), ...trustedOrigins(get().trustedDevices).keys()],
        disableOnlineBackup: () => recoveryService.disableOnlineBackup(),
        revokeBrowsers: async () => {
          for (const device of [...get().trustedDevices]) {
            await get().revokeTrustedDevice(device.deviceId);
          }
        },
        unlinkPhones: async () => {
          for (const phone of get().syncOverview?.linkedPhones ?? []) {
            await vaultSync.unlinkPhone(phone.deviceId);
          }
        },
        eraseDevice: (origin) => mailboxClient.eraseRegistration(origin),
        forgetLocalRelayState: async () => {
          await secretStore.deleteSecret(ORG_MEMBER_ALIAS);
          await secretStore.deleteSecret(ORG_AUDIT_WITNESS_ALIAS);
          await secretStore.deleteSecret(PUSH_TOKEN_ALIAS);
          pushRegisteredAtAppRelay = false;
        },
      });
      const complete = result.failed.length === 0;
      set({
        recoveryEnabled: false,
        ...(complete
          ? { pushEnabled: false, organization: null, orgMembers: [], orgInvites: [], auditWitness: null }
          : {}),
        statusBanner: complete
          ? createNotice('account.erased')
          : createNotice('account.erasePartial', { count: result.failed.length }),
      });
      await get().refreshSyncOverview();
    } catch (err: unknown) {
      set({ statusBanner: noticeFromError(err, 'relay.unreachable') });
      throw err;
    }
  },

  refreshSyncOverview: async () => {
    if (!get().unlocked) {
      return;
    }
    try {
      set({ syncOverview: await vaultSync.overview() });
    } catch {
      // Sin estado de sincronía legible: la interfaz trata todos los espacios como propios.
    }
  },

  publishVaultChanges: async () => {
    if (!get().unlocked) {
      return;
    }
    try {
      await vaultSync.publishLocalChanges();
    } catch {
      // Sin conexión: lo pendiente se vuelve a calcular y enviar en la próxima vuelta.
    }
  },

  createContactCard: async (purpose) => {
    const { uri, card } = await vaultSync.createCard(purpose);
    await get().refreshSyncOverview();
    return { uri, code: card.code, expiresAt: card.expiresAt };
  },

  discardContactCard: (code) => {
    vaultSync.discardCard(code);
  },

  joinVaultFromCard: async (uri, overwrite) => {
    const result = await vaultSync.startLink(uri, overwrite);
    await get().refreshSyncOverview();
    set({ statusBanner: createNotice('sync.linkSent', { device: result.label }) });
    return result;
  },

  answerLinkRequest: async (deviceId, approve) => {
    if (approve) {
      const label = get().syncOverview?.linkRequests.find((request) => request.peer.deviceId === deviceId)?.peer.label ?? '';
      const auth = await biometricsAdapter.authenticate(i18n.t('biometric.linkPrompt', { device: label }));
      if (!auth.authenticated) {
        set({ statusBanner: createNotice('send.cancelledBiometric') });
        return;
      }
    }
    await vaultSync.answerLinkRequest(deviceId, approve);
    await get().refreshSyncOverview();
  },

  unlinkPhone: async (deviceId) => {
    const label = get().syncOverview?.linkedPhones.find((phone) => phone.deviceId === deviceId)?.label ?? '';
    await vaultSync.unlinkPhone(deviceId);
    await get().refreshSyncOverview();
    set({ statusBanner: createNotice('sync.phoneRemoved', { device: label }) });
  },

  inviteToWorkspace: async (uri, workspaceId, role) => {
    const workspace = get().workspaces.find((candidate) => candidate.id === workspaceId);
    const auth = await biometricsAdapter.authenticate(
      i18n.t('biometric.sharePrompt', { workspace: workspace?.name ?? '' }),
    );
    if (!auth.authenticated) {
      set({ statusBanner: createNotice('send.cancelledBiometric') });
      return null;
    }
    const result = await vaultSync.inviteToWorkspace(uri, workspaceId, role);
    await get().refreshSyncOverview();
    set({ statusBanner: createNotice('sync.inviteSent', { device: result.label, workspace: workspace?.name ?? '' }) });
    return result;
  },

  answerInvite: async (inviteId, accept) => {
    await vaultSync.answerInvite(inviteId, accept);
    await get().refreshSyncOverview();
  },

  workspaceMembers: (workspaceId) => vaultSync.members(workspaceId),

  removeWorkspaceMember: async (workspaceId, deviceId) => {
    await vaultSync.removeMember(workspaceId, deviceId);
    await get().refreshSyncOverview();
    set({ statusBanner: createNotice('sync.memberRemoved') });
  },

  leaveWorkspace: async (workspaceId) => {
    const name = get().workspaces.find((workspace) => workspace.id === workspaceId)?.name ?? '';
    await vaultSync.leaveWorkspace(workspaceId);
    set({
      ...vaultState(vaultService.getVaultSnapshot()),
      activeWorkspaceId: null,
      statusBanner: createNotice('sync.workspaceLeft', { workspace: name }),
    });
    await get().refreshSyncOverview();
  },

  clearBanner: () => set({ statusBanner: null }),
}));

/** Espacio de un elemento cargado en la interfaz. */
function workspaceOfItem(items: readonly VaultItem[], itemId: string): string | null {
  return items.find((item) => item.id === itemId)?.workspaceId ?? null;
}

/** Un lector no puede modificar un espacio que le compartieron. */
function assertEditable(overview: SyncOverview | null, workspaceId: string | null): void {
  if (workspaceId && overview?.roles[workspaceId] === 'viewer') {
    throw new TapKeyPassError('WORKSPACE_READ_ONLY', 'Solo puedes leer este espacio.');
  }
}

// Cada cambio de la bóveda se envía (agrupado) a los demás teléfonos y miembros.
let syncPublishTimer: ReturnType<typeof setTimeout> | null = null;
useMobileAppStore.subscribe((state, previous) => {
  if (!state.unlocked || state.revision === previous.revision) {
    return;
  }
  if (syncPublishTimer) {
    clearTimeout(syncPublishTimer);
  }
  syncPublishTimer = setTimeout(() => {
    syncPublishTimer = null;
    void useMobileAppStore.getState().publishVaultChanges();
  }, SYNC_PUBLISH_DEBOUNCE_MS);
});

// Cada cambio de la bóveda actualiza (agrupado) el respaldo de recuperación, si está activo.
let recoveryRefreshTimer: ReturnType<typeof setTimeout> | null = null;
useMobileAppStore.subscribe((state, previous) => {
  if (!state.unlocked || !state.recoveryEnabled || state.revision === previous.revision) {
    return;
  }
  if (recoveryRefreshTimer) {
    clearTimeout(recoveryRefreshTimer);
  }
  recoveryRefreshTimer = setTimeout(() => {
    recoveryRefreshTimer = null;
    recoveryService.refreshOnlineBackup().catch(() => undefined);
  }, RECOVERY_REFRESH_DEBOUNCE_MS);
});

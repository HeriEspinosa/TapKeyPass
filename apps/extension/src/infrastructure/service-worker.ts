/**
 * Service Worker Manifest V3 de TapKeyPass — Raíz de composición.
 * Autor: Ing. Heri Espinosa
 *
 * Este archivo solo ensambla los componentes y enruta los comandos del Popup:
 * - `ExtensionStateRepository` (sw/state-repository.ts): estado público y persistencia en
 *   `chrome.storage.session` (RAM del navegador) / `chrome.storage.local` (URL del relay).
 * - `RelayConnection` (sw/relay-connection.ts): WebSocket con heartbeat y reconexión con backoff + jitter.
 * - `PairingController` (sw/pairing-controller.ts): QR post-cuántico, confianza con código de
 *   seguridad, reconexión sin QR con firmas híbridas, revocación y canal cifrado.
 * - `ExtensionIdentityStore` (sw/identity-store.ts): identidad ML-DSA-87 + Ed25519 de la extensión,
 *   con la semilla cifrada por una CryptoKey AES-GCM no extraíble guardada en IndexedDB.
 * - `ChromeTrustRepository` (sw/trust-repository.ts): teléfono de confianza (solo datos públicos).
 * - `MailboxDeviceClient` (shared-crypto) + `SealedPrekeySeedStore` (sw/prekey-seed-store.ts):
 *   buzón cifrado del relay para enviar y recibir revocaciones aunque el otro lado no esté conectado.
 * - `InjectionController` (sw/injection-controller.ts): detección de campos, anti-phishing e inyección.
 * - `ChromeTabGateway` (sw/tab-gateway.ts): adaptador de `chrome.tabs` / `chrome.scripting`.
 * - `SaveOfferController` (sw/save-offer-controller.ts): «guardar este acceso en el teléfono».
 * - `site-access.ts`: Content Script registrado solo en los sitios que el usuario activó.
 * - Atajo de teclado (`commands`) y menú contextual: preparan la pestaña como «Detectar».
 * - `PasskeyController` (sw/passkey-controller.ts): llaves de acceso con el teléfono como
 *   autenticador, solo si el usuario activa el ajuste (Fase 5b).
 *
 * Ciclo de vida MV3: el navegador puede suspender este Service Worker tras ~30 s de inactividad.
 * Al despertar, `PairingController.hydrate()` restaura la sesión desde `chrome.storage.session`.
 * Ninguna contraseña se persiste: ante una alerta anti-phishing la credencial vive en memoria
 * volátil un máximo de 60 segundos y se borra al resolverse.
 */

import '../common/zod-jitless.js';
import { PASSKEYS_ENABLED_KEY, loadPasskeysEnabled } from '../common/passkey-settings.js';
import { THEME } from '@tapkeypass/design-tokens';
import { FetchMailboxApi, MailboxDeviceClient, OrganizationClient } from '@tapkeypass/shared-crypto';
import {
  ContentToSwMessageSchema,
  PopupToSwMessageSchema,
  type ContentToSwMessage,
  type ExtensionPublicState,
  type PopupToSwMessage,
} from '../core/internal-messages.js';
import { describeBrowser } from './sw/device-label.js';
import {
  ChromeIdentityRecordStore,
  ExtensionIdentityStore,
  IndexedDbWrappingKeyStore,
} from './sw/identity-store.js';
import { InjectionController } from './sw/injection-controller.js';
import { PairingController } from './sw/pairing-controller.js';
import { PasskeyController } from './sw/passkey-controller.js';
import { SealedPrekeySeedStore } from './sw/prekey-seed-store.js';
import { RelayConnection } from './sw/relay-connection.js';
import { SaveOfferController, type BadgePort } from './sw/save-offer-controller.js';
import { syncAutoContentScripts, syncPasskeyScripts } from './sw/site-access.js';
import { ExtensionStateRepository, createEvent } from './sw/state-repository.js';
import { ChromeTabGateway } from './sw/tab-gateway.js';
import { ChromeTrustRepository } from './sw/trust-repository.js';

interface SwCommandResponse {
  readonly ok: boolean;
  readonly state?: ExtensionPublicState;
  readonly error?: string;
}

const repository = new ExtensionStateRepository();
const tabs = new ChromeTabGateway();
const trust = new ChromeTrustRepository();
const wrappingKey = new IndexedDbWrappingKeyStore();
const identity = new ExtensionIdentityStore({
  wrappingKey,
  records: new ChromeIdentityRecordStore(),
  // Si la identidad anterior quedó ilegible, el vínculo firmado con ella ya no sirve.
  onIdentityReset: () => trust.clear(),
});

// Los manejadores se resuelven de forma diferida: solo se invocan tras `connect()`,
// cuando todos los componentes ya están construidos.
const connection = new RelayConnection({
  onOpen: () => void pairing.handleRelayOpen(),
  onMessage: (message) => void pairing.handleRelayMessage(message),
  onUnexpectedClose: () => void pairing.handleRelayInterrupted(),
  onError: () => void pairing.handleRelayError(),
});

/** Identificadores del atajo de teclado y del menú contextual. */
const FILL_COMMAND = 'fill-credential';
const FILL_MENU_ID = 'tapkeypass-fill';

/** Insignia «1» en el icono de la pestaña con un acceso pendiente de guardar. */
const badge: BadgePort = {
  show: async (tabId) => {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: THEME.color.light.brand });
    await chrome.action.setBadgeText({ tabId, text: '1' });
  },
  clear: async (tabId) => {
    await chrome.action.setBadgeText({ tabId, text: '' }).catch(() => undefined);
  },
};

const saveOffers: SaveOfferController = new SaveOfferController({
  repository,
  tabs,
  badge,
  sendToMobile: (message) => pairing.sendEncrypted(message),
  hasActiveSession: (): boolean => pairing.hasActiveSession(),
});

const passkeys: PasskeyController = new PasskeyController({
  repository,
  sendToMobile: (message) => pairing.sendEncrypted(message),
  hasActiveSession: (): boolean => pairing.hasActiveSession(),
  isEnabled: loadPasskeysEnabled,
});

const injection: InjectionController = new InjectionController({
  repository,
  tabs,
  sendToMobile: (message) => pairing.sendEncrypted(message),
  hasActiveSession: (): boolean => pairing.hasActiveSession(),
  onSaveResult: (message) => saveOffers.handleResult(message),
  onPasskeyResponse: (message) => passkeys.handleResponse(message),
});

const mailboxApi = new FetchMailboxApi();
const mailboxClient = new MailboxDeviceClient({
  api: mailboxApi,
  seeds: new SealedPrekeySeedStore(wrappingKey),
  signer: () => identity.loadSigner(),
  platform: 'browser_extension',
});

const pairing: PairingController = new PairingController({
  repository,
  connection,
  identity,
  trust,
  deviceLabel: describeBrowser(navigator.userAgent),
  onDecryptedMessage: (message): Promise<void> => injection.handleMobileMessage(message),
  onSessionReset: () => {
    injection.clearPendingOverride();
    passkeys.cancelPending();
  },
  onSessionReady: () => void saveOffers.flushQueued(),
  mailbox: mailboxClient,
  organization: new OrganizationClient({
    api: mailboxApi,
    mailbox: mailboxClient,
    signer: () => identity.loadSigner(),
  }),
});

/**
 * Ejecuta un comando validado del Popup y devuelve el estado público resultante.
 */
async function executePopupCommand(command: PopupToSwMessage): Promise<ExtensionPublicState> {
  switch (command.action) {
    case 'GET_STATE':
      return repository.current;

    case 'START_PAIRING':
      return pairing.startPairing(command.relayUrl);

    case 'UNPAIR_SESSION':
      return pairing.unpair();

    case 'UPDATE_RELAY_URL':
      await repository.saveRelayUrl(command.relayUrl);
      repository.update({ relayUrl: command.relayUrl });
      return repository.publish();

    case 'DETECT_AND_PREPARE_TAB':
      return injection.detectAndPrepareActiveTab();

    case 'CLEAR_TAB_HIGHLIGHTS':
      return injection.clearActiveTabHighlights();

    case 'RESOLVE_PHISHING_ALERT':
      return injection.resolvePhishingAlert(command.alertId, command.decision);

    case 'RESOLVE_SAVE_OFFER':
      await saveOffers.decide(command.captureId, command.decision, true);
      return repository.current;

    case 'ACTIVATE_SITE_TAB': {
      const tab = await tabs.getActiveTab();
      if (tab?.id !== undefined) {
        await tabs.injectContentScript(tab.id);
      }
      return repository.current;
    }
  }
}

/**
 * Mensajes del Content Script. El origen sale de `sender` (lo fija el navegador), nunca del
 * mensaje; solo se atiende al marco principal de una pestaña.
 */
async function executeContentMessage(message: ContentToSwMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const tab = sender.tab;
  if (sender.id !== chrome.runtime.id || tab?.id === undefined || sender.frameId !== 0) {
    return null;
  }
  switch (message.type) {
    case 'CONTENT_FILL_REQUEST':
      await injection.detectAndPrepareTab(tab.id);
      return { ok: true };
    case 'CONTENT_LOGIN_CAPTURED':
      return saveOffers.capture(
        { tabId: tab.id, url: sender.url ?? tab.url ?? '', title: tab.title ?? '' },
        { username: message.username, password: message.password, formKind: message.formKind },
      );
    case 'CONTENT_SAVE_DECISION':
      return { status: await saveOffers.decide(message.captureId, message.decision, false) };
    case 'CONTENT_PASSKEY_REQUEST':
      // La página pudo despertar al Service Worker: primero se restaura la sesión con el teléfono.
      await pairing.hydrate();
      return passkeys.handleRequest({ url: sender.url ?? tab.url ?? '', title: tab.title ?? '' }, message.request);
  }
}

// Hidratación inicial al arrancar o despertar el Service Worker MV3. Registrar `onStartup`
// hace que el navegador despierte este Service Worker al abrirse, para que la extensión vuelva
// a encontrarse sola con el teléfono de confianza.
void pairing.hydrate();
chrome.runtime.onStartup.addListener(() => {
  void pairing.hydrate();
});

// Menú contextual «Rellenar con TapKeyPass» y registro de los sitios activados.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: FILL_MENU_ID,
      title: chrome.i18n.getMessage('menuFill'),
      contexts: ['editable', 'page'],
    });
  });
  void syncAutoContentScripts();
  void loadPasskeysEnabled().then(syncPasskeyScripts);
});

// El atajo y el menú conceden `activeTab` sobre esa pestaña, como el botón «Detectar».
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === FILL_COMMAND) {
    void pairing.hydrate().then(() => injection.detectAndPrepareTab(tab?.id ?? null));
  }
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === FILL_MENU_ID && tab?.id !== undefined) {
    void pairing.hydrate().then(() => injection.detectAndPrepareTab(tab.id ?? null));
  }
});

// Activar o desactivar un sitio en el Popup cambia los permisos: el registro se alinea solo.
const onSitesChanged = (enabled: boolean) => (): void => {
  void Promise.all([syncAutoContentScripts(), loadPasskeysEnabled().then(syncPasskeyScripts)]).then(async () => {
    repository.update({ lastEvent: createEvent(enabled ? 'site.enabled' : 'site.disabled') });
    await repository.publish();
  });
};
chrome.permissions.onAdded.addListener(onSitesChanged(true));
chrome.permissions.onRemoved.addListener(onSitesChanged(false));

// El Popup cambia el ajuste «Llaves de acceso con el teléfono»: se registran o retiran los scripts.
chrome.storage.onChanged.addListener((changes, areaName) => {
  const change = changes[PASSKEYS_ENABLED_KEY];
  if (areaName !== 'local' || !change) {
    return;
  }
  const enabled = change.newValue === true;
  void syncPasskeyScripts(enabled).then(async () => {
    if (!enabled) {
      passkeys.cancelPending();
    }
    repository.update({ lastEvent: createEvent(enabled ? 'passkeys.enabled' : 'passkeys.disabled') });
    await repository.publish();
  });
});

// Envío clásico de formulario: tras cargar la página siguiente se vuelve a ofrecer guardar.
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete') {
    void saveOffers.handleTabLoaded(tabId);
  }
});

chrome.runtime.onMessage.addListener(
  (
    rawMessage: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ) => {
    const parsed = PopupToSwMessageSchema.safeParse(rawMessage);
    if (!parsed.success) {
      const fromContent = ContentToSwMessageSchema.safeParse(rawMessage);
      if (!fromContent.success) {
        return false;
      }
      void executeContentMessage(fromContent.data, sender)
        .then((response) => sendResponse(response))
        .catch(() => sendResponse({ ok: false, error: 'ServiceWorkerError' }));
      return true;
    }

    void (async () => {
      try {
        await pairing.hydrate();
        const reply: SwCommandResponse = { ok: true, state: await executePopupCommand(parsed.data) };
        sendResponse(reply);
      } catch (err: unknown) {
        const reply: SwCommandResponse = {
          ok: false,
          error: err instanceof Error ? err.name : 'ServiceWorkerError',
        };
        sendResponse(reply);
      }
    })();

    return true;
  },
);

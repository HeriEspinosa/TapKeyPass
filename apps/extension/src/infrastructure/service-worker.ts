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
 *
 * Ciclo de vida MV3: el navegador puede suspender este Service Worker tras ~30 s de inactividad.
 * Al despertar, `PairingController.hydrate()` restaura la sesión desde `chrome.storage.session`.
 * Ninguna contraseña se persiste: ante una alerta anti-phishing la credencial vive en memoria
 * volátil un máximo de 60 segundos y se borra al resolverse.
 */

import { FetchMailboxApi, MailboxDeviceClient } from '@tapkeypass/shared-crypto';
import {
  PopupToSwMessageSchema,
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
import { SealedPrekeySeedStore } from './sw/prekey-seed-store.js';
import { RelayConnection } from './sw/relay-connection.js';
import { ExtensionStateRepository } from './sw/state-repository.js';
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

const injection: InjectionController = new InjectionController({
  repository,
  tabs,
  sendToMobile: (message) => pairing.sendEncrypted(message),
  hasActiveSession: (): boolean => pairing.hasActiveSession(),
});

const pairing: PairingController = new PairingController({
  repository,
  connection,
  identity,
  trust,
  deviceLabel: describeBrowser(navigator.userAgent),
  onDecryptedMessage: (message): Promise<void> => injection.handleMobileMessage(message),
  onSessionReset: () => injection.clearPendingOverride(),
  mailbox: new MailboxDeviceClient({
    api: new FetchMailboxApi(),
    seeds: new SealedPrekeySeedStore(wrappingKey),
    signer: () => identity.loadSigner(),
    platform: 'browser_extension',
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
  }
}

// Hidratación inicial al arrancar o despertar el Service Worker MV3. Registrar `onStartup`
// hace que el navegador despierte este Service Worker al abrirse, para que la extensión vuelva
// a encontrarse sola con el teléfono de confianza.
void pairing.hydrate();
chrome.runtime.onStartup.addListener(() => {
  void pairing.hydrate();
});

chrome.runtime.onMessage.addListener(
  (
    rawMessage: unknown,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: SwCommandResponse) => void,
  ) => {
    const parsed = PopupToSwMessageSchema.safeParse(rawMessage);
    if (!parsed.success) {
      return false;
    }

    void (async () => {
      try {
        await pairing.hydrate();
        const state = await executePopupCommand(parsed.data);
        sendResponse({ ok: true, state });
      } catch (err: unknown) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.name : 'ServiceWorkerError',
        });
      }
    })();

    return true;
  },
);

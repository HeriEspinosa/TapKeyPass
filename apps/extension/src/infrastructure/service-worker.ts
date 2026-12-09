/**
 * Service Worker Manifest V3 de TapKeyPass con resiliencia a hibernación y reconexión automática.
 * Autor: Ing. Heri Espinosa
 *
 * Arquitectura de ciclo de vida MV3:
 * - El navegador puede suspender este Service Worker tras ~30 s de inactividad.
 * - Las claves de sesión efímeras (`SerializedSessionState`) se guardan ÚNICAMENTE en
 *   `chrome.storage.session` (memoria volátil del proceso navegador, nunca en disco).
 * - Los metadatos no sensibles (`relayUrl`, idioma) se almacenan en `chrome.storage.local`.
 * - Ninguna contraseña se persiste en `chrome.storage.local`; ante alerta anti-phishing, la
 *   credencial pendiente reside en memoria volátil por un máximo de 60 segundos y se borra al resolver.
 * - Reconexión WebSocket automática con backoff exponencial + jitter (500 ms → 15 s).
 */

import {
  SessionCryptoEngine,
  completeHandshakeOnExtension,
  createHandshakePqOffer,
  createPairingQrData,
  generateExtensionHybridKeyPair,
  randomUuid,
  type ExtensionHybridKeyPair,
  type SerializedSessionState,
} from '@tapkeypass/shared-crypto';
import {
  RelayServerMessageSchema,
  evaluateDomainMatch,
  type DecryptedChannelMessage,
  type RelayClientMessage,
  type RelayServerMessage,
} from '@tapkeypass/shared-types';
import {
  PopupToSwMessageSchema,
  type ContentHighlightResponse,
  type ContentInjectResponse,
  type ExtensionPublicState,
  type PendingPhishingAlert,
  type SwToContentMessage,
} from '../core/internal-messages.js';

const STORAGE_LOCAL_RELAY_KEY = 'tapkeypass:relayUrl';
const STORAGE_SESSION_CRYPTO_KEY = 'tapkeypass:sessionCrypto';
const STORAGE_SESSION_PUBLIC_KEY = 'tapkeypass:publicState';

const DEFAULT_RELAY_URL = 'ws://127.0.0.1:8787/ws';
const INITIAL_RECONNECT_DELAY_MS = 500;
const MAX_RECONNECT_DELAY_MS = 15_000;
const HEARTBEAT_INTERVAL_MS = 20_000;
const PHISHING_ALERT_TTL_MS = 60_000;

interface PendingSensitiveOverride {
  readonly alert: PendingPhishingAlert;
  username: string | null;
  password: string | null;
  readonly requestId?: string;
}

let socket: WebSocket | null = null;
let sessionEngine: SessionCryptoEngine | null = null;
let pendingKeyPair: ExtensionHybridKeyPair | null = null;
let pendingOverride: PendingSensitiveOverride | null = null;
let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let isIntentionalClose = false;

let publicState: ExtensionPublicState = {
  status: 'disconnected',
  relayUrl: DEFAULT_RELAY_URL,
  sessionId: null,
  qrUri: null,
  qrExpiresAt: null,
  pairedDeviceLabel: null,
  peerOnline: false,
  lastPreparedTab: null,
  lastEventMessage: null,
  pendingPhishingAlert: null,
};

async function persistPublicState(): Promise<void> {
  try {
    await chrome.storage.session.set({ [STORAGE_SESSION_PUBLIC_KEY]: publicState });
  } catch {
    // En entornos donde storage.session no esté habilitado, el estado permanece en RAM.
  }

  try {
    await chrome.runtime.sendMessage({ type: 'STATE_UPDATED', state: publicState });
  } catch {
    // Es normal que no haya ningún Popup abierto escuchando en este momento.
  }
}

async function persistSessionCrypto(): Promise<void> {
  if (!sessionEngine) {
    await chrome.storage.session.remove(STORAGE_SESSION_CRYPTO_KEY);
    return;
  }
  await chrome.storage.session.set({
    [STORAGE_SESSION_CRYPTO_KEY]: sessionEngine.exportSerializedState(),
  });
}

function clearPendingOverride(): void {
  if (pendingOverride) {
    pendingOverride.username = null;
    pendingOverride.password = null;
    pendingOverride = null;
  }
  publicState = {
    ...publicState,
    pendingPhishingAlert: null,
  };
}

function stopTimers(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function sendRelayMessage(message: RelayClientMessage): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    return false;
  }
  socket.send(JSON.stringify(message));
  return true;
}

function startHeartbeatLoop(sessionId: string): void {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
  }
  heartbeatTimer = setInterval(() => {
    sendRelayMessage({
      type: 'heartbeat',
      sessionId,
      timestamp: Date.now(),
    });
  }, HEARTBEAT_INTERVAL_MS);
}

function scheduleReconnect(): void {
  if (isIntentionalClose || !publicState.sessionId) {
    return;
  }
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
  }

  const exponentialDelay = Math.min(
    INITIAL_RECONNECT_DELAY_MS * 2 ** reconnectAttempt,
    MAX_RECONNECT_DELAY_MS,
  );
  const jitter = Math.floor(Math.random() * 250);
  reconnectAttempt += 1;

  reconnectTimer = setTimeout(() => {
    void connectRelaySocket();
  }, exponentialDelay + jitter);
}

async function hydrateFromStorage(): Promise<void> {
  const localData = await chrome.storage.local.get(STORAGE_LOCAL_RELAY_KEY);
  const storedRelay = localData[STORAGE_LOCAL_RELAY_KEY];
  if (typeof storedRelay === 'string' && storedRelay.length > 0) {
    publicState = { ...publicState, relayUrl: storedRelay };
  }

  const sessionData = await chrome.storage.session.get([
    STORAGE_SESSION_PUBLIC_KEY,
    STORAGE_SESSION_CRYPTO_KEY,
  ]);
  const savedPublic = sessionData[STORAGE_SESSION_PUBLIC_KEY] as ExtensionPublicState | undefined;
  const savedCrypto = sessionData[STORAGE_SESSION_CRYPTO_KEY] as SerializedSessionState | undefined;

  if (savedPublic) {
    publicState = {
      ...savedPublic,
      pendingPhishingAlert: null, // Nunca retenemos alertas con secretos tras hibernación
    };
  }

  if (savedCrypto && !sessionEngine) {
    sessionEngine = SessionCryptoEngine.fromSerializedState(savedCrypto);
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      await connectRelaySocket();
    }
  }
}

async function connectRelaySocket(): Promise<void> {
  const sessionId = publicState.sessionId;
  if (!sessionId) {
    return;
  }

  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  isIntentionalClose = false;
  const ws = new WebSocket(publicState.relayUrl);
  socket = ws;

  ws.addEventListener('open', () => {
    reconnectAttempt = 0;
    sendRelayMessage({
      type: 'join_session',
      sessionId,
      role: 'extension',
    });

    // Si estamos esperando el escaneo QR, depositamos la oferta post-cuántica en el relay.
    if (pendingKeyPair) {
      sendRelayMessage(createHandshakePqOffer(sessionId, pendingKeyPair));
      publicState = {
        ...publicState,
        status: 'awaiting_scan',
        lastEventMessage: 'Escanea el código QR desde tu app móvil TapKeyPass.',
      };
      void persistPublicState();
    }

    startHeartbeatLoop(sessionId);
  });

  ws.addEventListener('message', (event: MessageEvent<string>) => {
    void handleIncomingRelayRaw(event.data);
  });

  ws.addEventListener('close', () => {
    stopTimers();
    socket = null;
    if (!isIntentionalClose && publicState.sessionId) {
      publicState = {
        ...publicState,
        peerOnline: false,
        lastEventMessage: 'Conexión con el relay interrumpida. Reconectando automáticamente...',
      };
      void persistPublicState();
      scheduleReconnect();
    }
  });

  ws.addEventListener('error', () => {
    publicState = {
      ...publicState,
      status: publicState.status === 'paired' ? 'paired' : 'error',
      lastEventMessage: 'No se pudo conectar al servidor relay configurado.',
    };
    void persistPublicState();
  });
}

async function handleIncomingRelayRaw(rawData: string): Promise<void> {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawData);
  } catch {
    return;
  }

  const parsed = RelayServerMessageSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return;
  }

  const message: RelayServerMessage = parsed.data;

  switch (message.type) {
    case 'session_joined':
      publicState = {
        ...publicState,
        peerOnline: message.peerConnected,
      };
      await persistPublicState();
      return;

    case 'peer_status':
      publicState = {
        ...publicState,
        peerOnline: message.connected,
        lastEventMessage: message.connected
          ? 'Dispositivo móvil conectado al canal cifrado.'
          : 'Dispositivo móvil desconectado temporalmente.',
      };
      await persistPublicState();
      return;

    case 'handshake_pq_answer': {
      const activeSessionId = publicState.sessionId;
      const activeKeyPair = pendingKeyPair;
      if (!activeKeyPair || !activeSessionId) {
        return;
      }

      try {
        publicState = { ...publicState, status: 'handshaking' };
        await persistPublicState();

        const completed = completeHandshakeOnExtension({
          sessionId: activeSessionId,
          keyPair: activeKeyPair,
          answer: message,
        });

        // Destruimos el par efímero inicial inmediatamente tras completar el acuerdo PQ.
        pendingKeyPair = null;
        sessionEngine = completed.engine;
        await persistSessionCrypto();

        sendRelayMessage(completed.confirm);

        publicState = {
          ...publicState,
          status: 'paired',
          qrUri: null,
          qrExpiresAt: null,
          pairedDeviceLabel: message.deviceLabel,
          peerOnline: true,
          lastEventMessage: `Emparejado con ${message.deviceLabel} (ML-KEM-768 + X25519).`,
        };
        await persistPublicState();
      } catch (err: unknown) {
        pendingKeyPair?.zeroizeSecrets();
        pendingKeyPair = null;
        publicState = {
          ...publicState,
          status: 'error',
          lastEventMessage:
            err instanceof Error ? err.message : 'Fallo en la verificación del handshake PQ.',
        };
        await persistPublicState();
      }
      return;
    }

    case 'encrypted_frame': {
      if (!sessionEngine) {
        await hydrateFromStorage();
      }
      if (!sessionEngine) {
        return;
      }

      try {
        const decrypted = sessionEngine.decryptFrame(message);
        await persistSessionCrypto(); // Persiste la caché anti-replay actualizada
        await handleDecryptedMobileMessage(decrypted);
      } catch (err: unknown) {
        publicState = {
          ...publicState,
          lastEventMessage:
            err instanceof Error
              ? err.message
              : 'Trama cifrada rechazada por validación criptográfica o anti-replay.',
        };
        await persistPublicState();
      }
      return;
    }

    case 'relay_error':
      publicState = {
        ...publicState,
        lastEventMessage: `Relay (${message.code}): ${message.message}`,
      };
      await persistPublicState();
      return;

    case 'heartbeat_ack':
    case 'handshake_pq_offer':
    case 'handshake_confirm':
      return;
  }
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0] ?? null;
}

async function ensureContentScriptInjected(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content-script.js'],
  });
}

async function sendToContentScript<T>(tabId: number, payload: SwToContentMessage): Promise<T> {
  try {
    return (await chrome.tabs.sendMessage(tabId, payload)) as T;
  } catch {
    await ensureContentScriptInjected(tabId);
    return (await chrome.tabs.sendMessage(tabId, payload)) as T;
  }
}

function sendEncryptedToMobile(message: DecryptedChannelMessage): void {
  if (!sessionEngine) {
    return;
  }
  const frame = sessionEngine.encryptMessage(message);
  sendRelayMessage(frame);
}

async function handleDecryptedMobileMessage(message: DecryptedChannelMessage): Promise<void> {
  if (message.kind === 'ping') {
    sendEncryptedToMobile({
      kind: 'pong',
      echoedSentAt: message.sentAt,
      respondedAt: Date.now(),
    });
    return;
  }

  if (message.kind !== 'credential_inject') {
    return;
  }

  const targetTabId = publicState.lastPreparedTab?.tabId ?? (await getActiveTab())?.id;
  if (targetTabId === undefined) {
    sendEncryptedToMobile({
      kind: 'injection_ack',
      requestId: message.requestId,
      credentialId: message.credentialId,
      status: 'error',
      message: 'No hay una pestaña web activa para recibir la credencial.',
      completedAt: Date.now(),
    });
    return;
  }

  const tab = await chrome.tabs.get(targetTabId);
  const tabUrl =
    tab.url && tab.url.length > 0
      ? tab.url
      : publicState.lastPreparedTab?.tabId === targetTabId
        ? publicState.lastPreparedTab.origin
        : '';
  const domainCheck = evaluateDomainMatch(message.credentialDomain, tabUrl);
  const activeHostname = domainCheck.activeHost ?? 'desconocido';

  // Protección anti-phishing en doble capa (Service Worker + Content Script)
  if (!domainCheck.isSafeForAutoInject && !message.allowDomainOverride) {
    const alert: PendingPhishingAlert = {
      alertId: randomUuid(),
      credentialId: message.credentialId,
      serviceName: message.serviceName,
      credentialDomain: message.credentialDomain,
      activeHostname,
      activeTabId: targetTabId,
      expiresAt: Date.now() + PHISHING_ALERT_TTL_MS,
    };

    pendingOverride = {
      alert,
      username: message.username,
      password: message.password,
      requestId: message.requestId,
    };

    // Expira y limpia los secretos en memoria automáticamente si el usuario no responde.
    setTimeout(() => {
      if (pendingOverride?.alert.alertId === alert.alertId) {
        clearPendingOverride();
        void persistPublicState();
      }
    }, PHISHING_ALERT_TTL_MS);

    publicState = {
      ...publicState,
      pendingPhishingAlert: alert,
      lastEventMessage: `Alerta anti-phishing: dominio "${message.credentialDomain}" no coincide con "${activeHostname}".`,
    };
    await persistPublicState();

    sendEncryptedToMobile({
      kind: 'injection_ack',
      requestId: message.requestId,
      credentialId: message.credentialId,
      status: 'domain_mismatch_blocked',
      activeHostname,
      message: 'Bloqueado en el navegador por posible phishing; requiere confirmación explícita.',
      completedAt: Date.now(),
    });
    return;
  }

  await dispatchInjectionToTab({
    tabId: targetTabId,
    credentialId: message.credentialId,
    serviceName: message.serviceName,
    credentialDomain: message.credentialDomain,
    username: message.username,
    password: message.password,
    allowDomainOverride: message.allowDomainOverride,
    requestId: message.requestId,
  });
}

async function dispatchInjectionToTab(params: {
  readonly tabId: number;
  readonly credentialId: string;
  readonly serviceName: string;
  readonly credentialDomain: string;
  readonly username: string;
  readonly password: string;
  readonly allowDomainOverride: boolean;
  readonly requestId?: string;
}): Promise<ContentInjectResponse> {
  let result: ContentInjectResponse;
  try {
    result = await sendToContentScript<ContentInjectResponse>(params.tabId, {
      action: 'INJECT_CREDENTIAL',
      credentialId: params.credentialId,
      serviceName: params.serviceName,
      credentialDomain: params.credentialDomain,
      username: params.username,
      password: params.password,
      allowDomainOverride: params.allowDomainOverride,
    });
  } catch {
    result = {
      ok: false,
      status: 'error',
      activeHostname: '',
      message: 'No se pudo acceder a la pestaña activa (página restringida por el navegador).',
    };
  }

  sendEncryptedToMobile({
    kind: 'injection_ack',
    requestId: params.requestId,
    credentialId: params.credentialId,
    status: result.status,
    activeHostname: result.activeHostname,
    message: result.message,
    completedAt: Date.now(),
  });

  publicState = {
    ...publicState,
    lastEventMessage: result.ok
      ? `Credencial de ${params.serviceName} inyectada de forma segura.`
      : result.message,
  };
  await persistPublicState();

  return result;
}

async function startPairingFlow(relayUrlOverride?: string): Promise<ExtensionPublicState> {
  await unpairSession();

  const relayUrl = relayUrlOverride ?? publicState.relayUrl;
  await chrome.storage.local.set({ [STORAGE_LOCAL_RELAY_KEY]: relayUrl });

  const sessionId = randomUuid();
  const keyPair = generateExtensionHybridKeyPair();
  const { uri, payload } = createPairingQrData({
    sessionId,
    relayUrl,
    keyPair,
  });

  pendingKeyPair = keyPair;
  publicState = {
    status: 'connecting',
    relayUrl,
    sessionId,
    qrUri: uri,
    qrExpiresAt: payload.exp,
    pairedDeviceLabel: null,
    peerOnline: false,
    lastPreparedTab: null,
    lastEventMessage: 'Conectando al relay seguro y preparando código QR post-cuántico...',
    pendingPhishingAlert: null,
  };
  await persistPublicState();
  await connectRelaySocket();

  return publicState;
}

async function unpairSession(): Promise<ExtensionPublicState> {
  isIntentionalClose = true;
  stopTimers();
  clearPendingOverride();

  if (socket && socket.readyState === WebSocket.OPEN && publicState.sessionId) {
    sendRelayMessage({ type: 'leave_session', sessionId: publicState.sessionId });
  }
  socket?.close(1000, 'Desemparejado por el usuario');
  socket = null;

  pendingKeyPair?.zeroizeSecrets();
  pendingKeyPair = null;

  sessionEngine?.destroy();
  sessionEngine = null;

  await chrome.storage.session.remove([STORAGE_SESSION_CRYPTO_KEY, STORAGE_SESSION_PUBLIC_KEY]);

  publicState = {
    status: 'disconnected',
    relayUrl: publicState.relayUrl,
    sessionId: null,
    qrUri: null,
    qrExpiresAt: null,
    pairedDeviceLabel: null,
    peerOnline: false,
    lastPreparedTab: null,
    lastEventMessage: 'Sesión cerrada y claves efímeras borradas de memoria.',
    pendingPhishingAlert: null,
  };
  await persistPublicState();
  return publicState;
}

async function detectAndPrepareActiveTab(): Promise<ExtensionPublicState> {
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url || (!tab.url.startsWith('https://') && !tab.url.startsWith('http://'))) {
    publicState = {
      ...publicState,
      lastEventMessage: 'Abre una pestaña web (http/https) con un formulario para detectar campos.',
    };
    await persistPublicState();
    return publicState;
  }

  const response = await sendToContentScript<ContentHighlightResponse>(tab.id, {
    action: 'HIGHLIGHT_FIELDS',
  });

  const preparedAt = Date.now();
  publicState = {
    ...publicState,
    lastPreparedTab: {
      tabId: tab.id,
      origin: response.origin,
      hostname: response.hostname,
      title: response.title,
      fields: response.fields,
      preparedAt,
    },
    lastEventMessage:
      response.fields.fieldCount > 0
        ? `Campos resaltados en ${response.hostname}. Toca la cuenta en tu móvil para autocompletar.`
        : `No se detectaron campos de login visibles en ${response.hostname}.`,
  };
  await persistPublicState();

  if (sessionEngine && response.fields.fieldCount > 0) {
    sendEncryptedToMobile({
      kind: 'ready_for_credential',
      requestId: randomUuid(),
      tabOrigin: response.origin,
      tabHostname: response.hostname,
      tabTitle: response.title,
      fields: response.fields,
      requestedAt: preparedAt,
    });
  }

  return publicState;
}

async function resolvePhishingAlert(
  alertId: string,
  decision: 'cancel' | 'override_inject',
): Promise<ExtensionPublicState> {
  if (!pendingOverride || pendingOverride.alert.alertId !== alertId) {
    clearPendingOverride();
    await persistPublicState();
    return publicState;
  }

  if (decision === 'cancel' || Date.now() > pendingOverride.alert.expiresAt) {
    clearPendingOverride();
    publicState = {
      ...publicState,
      lastEventMessage: 'Inyección cancelada por seguridad. Credenciales eliminadas de memoria.',
    };
    await persistPublicState();
    return publicState;
  }

  const { alert, username, password, requestId } = pendingOverride;
  clearPendingOverride();

  if (username && password) {
    await dispatchInjectionToTab({
      tabId: alert.activeTabId,
      credentialId: alert.credentialId,
      serviceName: alert.serviceName,
      credentialDomain: alert.credentialDomain,
      username,
      password,
      allowDomainOverride: true,
      requestId,
    });
  }

  return publicState;
}

// Hidratación inicial al arrancar o despertar el Service Worker MV3
void hydrateFromStorage();

chrome.runtime.onMessage.addListener(
  (
    rawMessage: unknown,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: { ok: boolean; state?: ExtensionPublicState; error?: string }) => void,
  ) => {
    const parsed = PopupToSwMessageSchema.safeParse(rawMessage);
    if (!parsed.success) {
      return false;
    }

    const msg = parsed.data;
    void (async () => {
      try {
        await hydrateFromStorage();

        switch (msg.action) {
          case 'GET_STATE':
            sendResponse({ ok: true, state: publicState });
            return;

          case 'START_PAIRING': {
            const state = await startPairingFlow(msg.relayUrl);
            sendResponse({ ok: true, state });
            return;
          }

          case 'UNPAIR_SESSION': {
            const state = await unpairSession();
            sendResponse({ ok: true, state });
            return;
          }

          case 'UPDATE_RELAY_URL':
            await chrome.storage.local.set({ [STORAGE_LOCAL_RELAY_KEY]: msg.relayUrl });
            publicState = { ...publicState, relayUrl: msg.relayUrl };
            await persistPublicState();
            sendResponse({ ok: true, state: publicState });
            return;

          case 'DETECT_AND_PREPARE_TAB': {
            const state = await detectAndPrepareActiveTab();
            sendResponse({ ok: true, state });
            return;
          }

          case 'CLEAR_TAB_HIGHLIGHTS': {
            const tab = await getActiveTab();
            if (tab?.id !== undefined) {
              await sendToContentScript(tab.id, { action: 'CLEAR_HIGHLIGHTS' });
            }
            sendResponse({ ok: true, state: publicState });
            return;
          }

          case 'RESOLVE_PHISHING_ALERT': {
            const state = await resolvePhishingAlert(msg.alertId, msg.decision);
            sendResponse({ ok: true, state });
            return;
          }
        }
      } catch (err: unknown) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Error interno en el Service Worker.',
        });
      }
    })();

    return true;
  },
);

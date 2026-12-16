/**
 * Pruebas E2E reales en Chromium con la Extensión Manifest V3 compilada (`apps/extension/dist`),
 * el proceso compilado real del Servidor Relay (`apps/relay-server/dist/main.js`) y el Sandbox HTTP.
 * Autor: Ing. Heri Espinosa
 *
 * Fase 5: guardar en el teléfono un acceso escrito a mano (aviso en la página y tarjeta del Popup)
 * y escribir el código 2FA enviado por el teléfono, bloqueado si el sitio no coincide.
 *
 * Fase 5b: llaves de acceso. Un sitio WebAuthn del sandbox crea una llave y entra con ella; el
 * teléfono simulado usa el autenticador real de `shared-crypto` y el sitio verifica la firma con
 * WebCrypto. Si el teléfono responde «otro método», actúa el autenticador virtual de Chromium.
 */

import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import {
  acceptHandshakeOfferOnMobile,
  constantTimeEqual,
  createPasskey,
  decodeBase64Url,
  encodeBase64Url,
  signPasskeyAssertion,
  parsePairingQrUri,
  randomUuid,
  type SessionCryptoEngine,
} from '../packages/shared-crypto/dist/index.js';
import {
  RelayServerMessageSchema,
  type DecryptedChannelMessage,
  type RelayServerMessage,
} from '../packages/shared-types/dist/index.js';
import { createSandboxServer } from '../tools/sandbox/server.mjs';

const EXTENSION_DIST_PATH = resolve(import.meta.dirname, '../apps/extension/dist');
const RELAY_DIST_ENTRY = resolve(import.meta.dirname, '../apps/relay-server/dist/main.js');

interface ChromeBridgeGlobal {
  chrome: {
    runtime: {
      sendMessage: (msg: Record<string, unknown>) => Promise<Record<string, unknown>>;
    };
    tabs: {
      query: (queryInfo: Record<string, unknown>) => Promise<{ id?: number; url?: string }[]>;
      update: (tabId: number, updateProperties: { active: boolean }) => Promise<unknown>;
    };
  };
}

async function allocateFreePort(): Promise<number> {
  return new Promise<number>((resolvePort, rejectPort) => {
    const probe = createServer();
    probe.once('error', rejectPort);
    probe.listen(0, '127.0.0.1', () => {
      const addr = probe.address() as AddressInfo;
      probe.close(() => resolvePort(addr.port));
    });
  });
}

async function waitForRelayHealth(baseUrl: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) {
        return;
      }
    } catch {
      // Aún arrancando el proceso Node del relay
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`El servidor Relay no respondió en ${baseUrl}/health tras ${timeoutMs} ms.`);
}

class SimulatedMobilePeer {
  private readonly ws: WebSocket;
  private readonly queue: RelayServerMessage[] = [];
  private readonly waiters: ((msg: RelayServerMessage) => void)[] = [];
  public engine: SessionCryptoEngine | null = null;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    this.ws.addEventListener('message', (event) => {
      const text = typeof event.data === 'string' ? event.data : String(event.data);
      const parsed = RelayServerMessageSchema.parse(JSON.parse(text));
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        this.queue.push(parsed);
      }
    });
  }

  public static async pairWithQr(rawQrUri: string): Promise<SimulatedMobilePeer> {
    const qrPayload = parsePairingQrUri(rawQrUri);
    const ws = new WebSocket(qrPayload.relay);
    await new Promise<void>((resolveOpen, rejectOpen) => {
      ws.addEventListener('open', () => resolveOpen(), { once: true });
      ws.addEventListener('error', () => rejectOpen(new Error('Fallo al abrir WebSocket móvil')), {
        once: true,
      });
    });

    const peer = new SimulatedMobilePeer(ws);
    ws.send(JSON.stringify({ type: 'join_session', sessionId: qrPayload.sid, role: 'mobile' }));

    const joined = await peer.nextMessage();
    expect(joined.type).toBe('session_joined');

    const offer = await peer.nextMessage();
    expect(offer.type).toBe('handshake_pq_offer');
    if (offer.type !== 'handshake_pq_offer') {
      throw new Error('Se esperaba handshake_pq_offer');
    }

    const accepted = acceptHandshakeOfferOnMobile({
      qrPayload,
      offer,
      deviceLabel: 'Pixel E2E Mobile',
    });
    peer.engine = accepted.engine;
    ws.send(JSON.stringify(accepted.answer));

    const confirm = await peer.nextMessage();
    expect(confirm.type).toBe('handshake_confirm');
    if (confirm.type !== 'handshake_confirm') {
      throw new Error('Se esperaba handshake_confirm');
    }

    const receivedExtMac = decodeBase64Url(confirm.extensionConfirmMacB64);
    expect(constantTimeEqual(receivedExtMac, accepted.expectedExtensionConfirmMac)).toBe(true);
    return peer;
  }

  public async nextMessage(timeoutMs = 5_000): Promise<RelayServerMessage> {
    const queued = this.queue.shift();
    if (queued) {
      return queued;
    }
    return new Promise<RelayServerMessage>((resolveMsg, rejectMsg) => {
      const timer = setTimeout(() => rejectMsg(new Error('Timeout esperando mensaje WS')), timeoutMs);
      this.waiters.push((msg) => {
        clearTimeout(timer);
        resolveMsg(msg);
      });
    });
  }

  public sendEncrypted(payload: Parameters<SessionCryptoEngine['encryptMessage']>[0]): void {
    if (!this.engine) {
      throw new Error('Motor PQ-E2EE móvil no inicializado.');
    }
    const frame = this.engine.encryptMessage(payload);
    this.ws.send(JSON.stringify(frame));
  }

  public close(): void {
    this.engine?.destroy();
    this.ws.close();
  }
}

/** Activa la pestaña con esa URL y pide a la extensión que la prepare (como el botón del Popup). */
async function prepareTab(popupPage: Page, targetUrl: string): Promise<void> {
  await popupPage.evaluate(async (url: string) => {
    const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
    const tabs = await api.tabs.query({});
    const found = tabs.find((t) => t.url === url);
    if (found?.id === undefined) {
      throw new Error(`No se encontró la pestaña ${url} en Chrome.`);
    }
    await api.tabs.update(found.id, { active: true });
    const res = (await api.runtime.sendMessage({ action: 'DETECT_AND_PREPARE_TAB' })) as { ok?: boolean };
    if (!res.ok) {
      throw new Error('DETECT_AND_PREPARE_TAB falló.');
    }
  }, targetUrl);
}

type PasskeyRequestMessage = Extract<DecryptedChannelMessage, { kind: 'passkey_request' }>;

/** Lee tramas del teléfono simulado hasta recibir una petición de llave de acceso. */
async function nextPasskeyRequest(peer: SimulatedMobilePeer, engine: SessionCryptoEngine): Promise<PasskeyRequestMessage> {
  for (;;) {
    const frame = await peer.nextMessage(15_000);
    if (frame.type !== 'encrypted_frame') {
      continue;
    }
    const message = engine.decryptFrame(frame);
    if (message.kind === 'passkey_request') {
      return message;
    }
  }
}

/** Cuenta los scripts de llaves registrados por el Service Worker (vista desde el Popup). */
async function registeredPasskeyScripts(popupPage: Page): Promise<number> {
  return popupPage.evaluate(async () => {
    const api = (globalThis as unknown as {
      chrome: { scripting: { getRegisteredContentScripts: () => Promise<{ id: string }[]> } };
    }).chrome;
    const scripts = await api.scripting.getRegisteredContentScripts();
    return scripts.filter((script) => script.id.startsWith('tapkeypass-passkey-')).length;
  });
}

async function getExtensionServiceWorker(context: BrowserContext): Promise<Worker> {
  let [sw] = context.serviceWorkers();
  if (!sw) {
    sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  }
  return sw;
}

test.describe('TapKeyPass E2E Real — Extensión MV3 + Relay Compilado + Sandbox', () => {
  let relayProcess: ChildProcess;
  let relayWsUrl: string;
  let sandboxServer: ReturnType<typeof createSandboxServer>;
  let sandboxBaseUrl: string;
  let userDataDir: string;
  let context: BrowserContext;
  let extensionId: string;
  let mobilePeer: SimulatedMobilePeer | null = null;

  test.beforeAll(async () => {
    const relayPort = await allocateFreePort();
    relayProcess = spawn(process.execPath, [RELAY_DIST_ENTRY], {
      env: {
        ...process.env,
        RELAY_HOST: '127.0.0.1',
        RELAY_PORT: String(relayPort),
        RELAY_LOG_LEVEL: 'silent',
      },
      stdio: 'ignore',
    });

    const relayHttpUrl = `http://127.0.0.1:${relayPort}`;
    await waitForRelayHealth(relayHttpUrl);
    relayWsUrl = `ws://127.0.0.1:${relayPort}/ws`;

    sandboxServer = createSandboxServer();
    await new Promise<void>((resolveListen) => {
      sandboxServer.listen(0, '127.0.0.1', () => resolveListen());
    });
    const addr = sandboxServer.address() as AddressInfo;
    sandboxBaseUrl = `http://127.0.0.1:${addr.port}`;

    userDataDir = mkdtempSync(resolve(tmpdir(), 'tapkeypass-e2e-'));
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [
        '--headless=new',
        `--disable-extensions-except=${EXTENSION_DIST_PATH}`,
        `--load-extension=${EXTENSION_DIST_PATH}`,
        '--no-sandbox',
      ],
    });

    const sw = await getExtensionServiceWorker(context);
    extensionId = new URL(sw.url()).host;
  });

  test.afterAll(async () => {
    mobilePeer?.close();
    await context.close();
    await new Promise<void>((resolveClose) => sandboxServer.close(() => resolveClose()));
    relayProcess.kill();
    rmSync(userDataDir, { recursive: true, force: true });
  });

  test('empareja vía PQ-E2EE, resalta inputs, limpia texto previo e inyecta en Login clásico y Shadow DOM, y bloquea Phishing', async () => {
    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extensionId}/index.html`);

    const relayInput = popupPage.locator('#relay-url-input');
    await expect(relayInput).toBeVisible();
    await relayInput.fill(relayWsUrl);
    await popupPage.getByRole('button', { name: /Guardar relay/i }).click();

    await popupPage.getByRole('button', { name: /Vincular app móvil/i }).click();
    await expect(popupPage.getByText(/Esperando escaneo QR/i)).toBeVisible({ timeout: 10_000 });

    const qrUri = await popupPage.evaluate(async () => {
      const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
      const response = (await api.runtime.sendMessage({ action: 'GET_STATE' })) as {
        state?: { qrUri?: string | null };
      };
      return response.state?.qrUri ?? null;
    });
    expect(qrUri).toBeTruthy();

    mobilePeer = await SimulatedMobilePeer.pairWithQr(qrUri as string);
    await expect(popupPage.getByText('Pixel E2E Mobile', { exact: true })).toBeVisible({
      timeout: 10_000,
    });

    // Escenario 1: Login clásico con valores previos sucios
    const loginPage = await context.newPage();
    await loginPage.goto(`${sandboxBaseUrl}/login`);
    await loginPage.bringToFront();

    const loginTabId = await popupPage.evaluate(async (targetUrl: string) => {
      const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
      const tabs = await api.tabs.query({});
      const found = tabs.find((t) => t.url === targetUrl);
      if (found?.id === undefined) {
        throw new Error('No se encontró la pestaña de login en Chrome.');
      }
      await api.tabs.update(found.id, { active: true });
      const res = (await api.runtime.sendMessage({ action: 'DETECT_AND_PREPARE_TAB' })) as {
        ok?: boolean;
      };
      if (!res.ok) {
        throw new Error('DETECT_AND_PREPARE_TAB falló.');
      }
      return found.id;
    }, `${sandboxBaseUrl}/login`);
    expect(loginTabId).toBeGreaterThanOrEqual(0);

    await expect(loginPage.locator('#tapkeypass-highlight-overlay-host')).toBeAttached();

    const readyFrame = await mobilePeer.nextMessage();
    expect(readyFrame.type).toBe('encrypted_frame');
    const decryptedReady = mobilePeer.engine?.decryptFrame(readyFrame);
    expect(decryptedReady?.kind).toBe('ready_for_credential');

    const startedAt = performance.now();
    mobilePeer.sendEncrypted({
      kind: 'credential_inject',
      credentialId: randomUuid(),
      serviceName: 'TapKeyPass Sandbox',
      credentialDomain: '127.0.0.1',
      targetOrigin: sandboxBaseUrl,
      username: 'heri.e2e@tapkeypass.dev',
      password: 'QuantumInjected!2026',
      allowDomainOverride: false,
      sentAt: Date.now(),
    });

    await expect(loginPage.locator('#login-email')).toHaveValue('heri.e2e@tapkeypass.dev');
    await expect(loginPage.locator('#login-password')).toHaveValue('QuantumInjected!2026');
    const injectionElapsedMs = performance.now() - startedAt;
    expect(injectionElapsedMs).toBeLessThan(1_000);

    await expect(loginPage.locator('#event-log')).toContainText('login-email -> input');
    await expect(loginPage.locator('#event-log')).toContainText('login-password -> change');

    const ackLoginFrame = await mobilePeer.nextMessage();
    const ackLogin = mobilePeer.engine?.decryptFrame(ackLoginFrame);
    expect(ackLogin?.kind).toBe('injection_ack');
    if (ackLogin?.kind === 'injection_ack') {
      expect(ackLogin.status).toBe('injected');
    }

    // Escenario 2: Shadow DOM real en Chromium
    await loginPage.goto(`${sandboxBaseUrl}/shadow-dom`);
    await popupPage.evaluate(async () => {
      const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
      await api.runtime.sendMessage({ action: 'DETECT_AND_PREPARE_TAB' });
    });
    const shadowReadyFrame = await mobilePeer.nextMessage();
    const shadowReady = mobilePeer.engine?.decryptFrame(shadowReadyFrame);
    expect(shadowReady?.kind).toBe('ready_for_credential');
    if (shadowReady?.kind === 'ready_for_credential') {
      expect(shadowReady.fields.shadowDomUsed).toBe(true);
    }

    mobilePeer.sendEncrypted({
      kind: 'credential_inject',
      credentialId: randomUuid(),
      serviceName: 'Shadow Component',
      credentialDomain: '127.0.0.1',
      targetOrigin: sandboxBaseUrl,
      username: 'shadow.user@tapkeypass.dev',
      password: 'ShadowDomSecret!2026',
      allowDomainOverride: false,
      sentAt: Date.now(),
    });

    await expect(loginPage.locator('#shadow-email')).toHaveValue('shadow.user@tapkeypass.dev');
    await expect(loginPage.locator('#shadow-password')).toHaveValue('ShadowDomSecret!2026');
    await mobilePeer.nextMessage();

    // Escenario 3: Bloqueo Anti-Phishing real
    await loginPage.goto(`${sandboxBaseUrl}/phishing`);
    await popupPage.evaluate(async () => {
      const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
      await api.runtime.sendMessage({ action: 'DETECT_AND_PREPARE_TAB' });
    });
    await mobilePeer.nextMessage();

    mobilePeer.sendEncrypted({
      kind: 'credential_inject',
      credentialId: randomUuid(),
      serviceName: 'Facebook',
      credentialDomain: 'facebook.com',
      targetOrigin: 'https://facebook.com',
      username: 'victima@facebook.com',
      password: 'MustNeverBeInjected!2026',
      allowDomainOverride: false,
      sentAt: Date.now(),
    });

    const phishAckFrame = await mobilePeer.nextMessage();
    const phishAck = mobilePeer.engine?.decryptFrame(phishAckFrame);
    expect(phishAck?.kind).toBe('injection_ack');
    if (phishAck?.kind === 'injection_ack') {
      expect(phishAck.status).toBe('domain_mismatch_blocked');
    }

    await expect(loginPage.locator('#phish-email')).toHaveValue('');
    await expect(loginPage.locator('#phish-password')).toHaveValue('');

    await popupPage.bringToFront();
    await expect(popupPage.getByRole('alertdialog')).toBeVisible({ timeout: 5_000 });
    await expect(popupPage.getByText(/Advertencia Anti-Phishing/i)).toBeVisible();
    await popupPage.getByRole('button', { name: /Bloquear y cancelar/i }).click();
    await expect(popupPage.getByRole('alertdialog')).not.toBeVisible();
  });

  test('Fase 5: ofrece guardar en el teléfono un acceso escrito a mano y escribe el código 2FA solo en su sitio', async () => {
    const peer = mobilePeer;
    expect(peer, 'El test anterior debe dejar el teléfono emparejado.').not.toBeNull();
    if (!peer?.engine) {
      return;
    }
    const engine = peer.engine;
    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extensionId}/index.html`);

    // --- 1. Guardar un acceso escrito a mano ---
    const loginPage = await context.newPage();
    const loginUrl = `${sandboxBaseUrl}/login`;
    await loginPage.goto(loginUrl);
    await prepareTab(popupPage, loginUrl);
    const ready = engine.decryptFrame(await peer.nextMessage());
    expect(ready.kind).toBe('ready_for_credential');

    await loginPage.locator('#login-email').fill('nueva.cuenta@tapkeypass.dev');
    await loginPage.locator('#login-password').fill('EscritaAMano!2026');
    await loginPage.getByRole('button', { name: 'Iniciar sesión' }).click();

    // El aviso propio aparece en la página (shadow DOM cerrado: solo se ve su anfitrión).
    await expect(loginPage.locator('#tapkeypass-save-prompt-host')).toBeAttached({ timeout: 5_000 });

    // El usuario acepta desde la tarjeta del Popup (la otra vía, además del aviso de la página).
    await popupPage.bringToFront();
    const saveButton = popupPage.getByRole('button', { name: /Guardar en el teléfono/i });
    await expect(saveButton).toBeVisible({ timeout: 5_000 });
    await expect(popupPage.getByText(/nueva\.cuenta@tapkeypass\.dev/)).toBeVisible();
    await expect(popupPage.getByText('EscritaAMano!2026')).toHaveCount(0);
    await saveButton.click();

    const offer = engine.decryptFrame(await peer.nextMessage());
    expect(offer.kind).toBe('save_credential_offer');
    if (offer.kind !== 'save_credential_offer') {
      return;
    }
    expect(offer.username).toBe('nueva.cuenta@tapkeypass.dev');
    expect(offer.password).toBe('EscritaAMano!2026');
    expect(offer.tabOrigin).toBe(sandboxBaseUrl);
    expect(offer.formKind).toBe('login');
    await expect(popupPage.getByText(/Confírmalo en tu teléfono/i)).toBeVisible();

    // El teléfono confirma con biometría y responde solo con el resultado.
    peer.sendEncrypted({
      kind: 'save_credential_result',
      offerId: offer.offerId,
      status: 'saved',
      completedAt: Date.now(),
    });
    await expect(saveButton).toHaveCount(0);
    await expect(popupPage.getByText(/Confírmalo en tu teléfono/i)).toHaveCount(0);

    // --- 2. Código 2FA en su sitio ---
    const otpUrl = `${sandboxBaseUrl}/otp`;
    await loginPage.goto(otpUrl);
    await prepareTab(popupPage, otpUrl);
    const otpReady = engine.decryptFrame(await peer.nextMessage());
    expect(otpReady.kind).toBe('ready_for_credential');
    if (otpReady.kind === 'ready_for_credential') {
      expect(otpReady.fields.hasOtpField).toBe(true);
    }

    peer.sendEncrypted({
      kind: 'totp_inject',
      credentialId: randomUuid(),
      serviceName: 'TapKeyPass Sandbox',
      credentialDomain: '127.0.0.1',
      code: '481516',
      sentAt: Date.now(),
    });
    await expect(loginPage.locator('#otp-code')).toHaveValue('481516');
    const otpAck = engine.decryptFrame(await peer.nextMessage());
    expect(otpAck.kind).toBe('injection_ack');
    if (otpAck.kind === 'injection_ack') {
      expect(otpAck.status).toBe('injected');
    }

    // --- 3. Código 2FA de otro sitio: bloqueado siempre ---
    await loginPage.locator('#otp-code').fill('');
    peer.sendEncrypted({
      kind: 'totp_inject',
      credentialId: randomUuid(),
      serviceName: 'GitHub',
      credentialDomain: 'github.com',
      code: '999999',
      sentAt: Date.now(),
    });
    const blockedAck = engine.decryptFrame(await peer.nextMessage());
    expect(blockedAck.kind).toBe('injection_ack');
    if (blockedAck.kind === 'injection_ack') {
      expect(blockedAck.status).toBe('domain_mismatch_blocked');
    }
    await expect(loginPage.locator('#otp-code')).toHaveValue('');

    await loginPage.close();
    await popupPage.close();
  });

  test('Fase 5b: el teléfono crea y usa llaves de acceso que el sitio verifica, con respaldo al autenticador del navegador', async () => {
    const peer = mobilePeer;
    expect(peer, 'Los tests anteriores deben dejar el teléfono emparejado.').not.toBeNull();
    if (!peer?.engine) {
      return;
    }
    const engine = peer.engine;
    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extensionId}/index.html`);

    // Desactivado por defecto: el usuario lo activa en el Popup.
    const passkeySwitch = popupPage.getByRole('switch', { name: /Llaves de acceso con el teléfono/i });
    await expect(passkeySwitch).not.toBeChecked();
    await passkeySwitch.check();
    await expect.poll(() => registeredPasskeyScripts(popupPage), { timeout: 5_000 }).toBe(2);

    // WebAuthn no admite IP: el sitio de prueba se abre en localhost.
    const sitePage = await context.newPage();
    const port = new URL(sandboxBaseUrl).port;
    const siteOrigin = `http://localhost:${port}`;
    await sitePage.goto(`${siteOrigin}/passkey`);

    // --- 1. Crear la llave en el teléfono ---
    await sitePage.locator('#pk-register').click();
    const createRequest = await nextPasskeyRequest(peer, engine);
    expect(createRequest.operation).toBe('create');
    expect(createRequest.origin).toBe(siteOrigin);
    expect(createRequest.rpId).toBe('localhost');
    expect(createRequest.user?.name).toBe('ana@sandbox.test');
    const created = createPasskey({
      rpId: createRequest.rpId,
      origin: createRequest.origin,
      challenge: decodeBase64Url(createRequest.challengeB64),
    });
    peer.sendEncrypted({
      kind: 'passkey_response',
      requestId: createRequest.requestId,
      result: {
        outcome: 'created',
        credentialIdB64: encodeBase64Url(created.credentialId),
        clientDataJsonB64: encodeBase64Url(created.clientDataJson),
        attestationObjectB64: encodeBase64Url(created.attestationObject),
        authenticatorDataB64: encodeBase64Url(created.authenticatorData),
        publicKeySpkiB64: encodeBase64Url(created.publicKeySpki),
      },
      respondedAt: Date.now(),
    });
    await expect(sitePage.locator('#pk-status')).toHaveText('Registro verificado.');
    await expect(sitePage.locator('#pk-authenticator')).toHaveText('Autenticador: TapKeyPass (teléfono)');

    // --- 2. Entrar con la llave: el sitio verifica la firma con WebCrypto ---
    await sitePage.locator('#pk-login').click();
    const getRequest = await nextPasskeyRequest(peer, engine);
    expect(getRequest.operation).toBe('get');
    expect(getRequest.credentialIdsB64).toEqual([encodeBase64Url(created.credentialId)]);
    const assertion = signPasskeyAssertion({
      rpId: getRequest.rpId,
      origin: getRequest.origin,
      challenge: decodeBase64Url(getRequest.challengeB64),
      secretKey: created.secretKey,
    });
    peer.sendEncrypted({
      kind: 'passkey_response',
      requestId: getRequest.requestId,
      result: {
        outcome: 'asserted',
        credentialIdB64: encodeBase64Url(created.credentialId),
        clientDataJsonB64: encodeBase64Url(assertion.clientDataJson),
        authenticatorDataB64: encodeBase64Url(assertion.authenticatorData),
        signatureB64: encodeBase64Url(assertion.signature),
        userHandleB64: createRequest.user?.idB64 ?? 'AA',
      },
      respondedAt: Date.now(),
    });
    await expect(sitePage.locator('#pk-status')).toHaveText('Inicio de sesión verificado.');

    // --- 3. «Usar otro método»: responde el autenticador propio del navegador ---
    const cdp = await context.newCDPSession(sitePage);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await sitePage.locator('#pk-register').click();
    const fallbackRequest = await nextPasskeyRequest(peer, engine);
    peer.sendEncrypted({
      kind: 'passkey_response',
      requestId: fallbackRequest.requestId,
      result: { outcome: 'fallback' },
      respondedAt: Date.now(),
    });
    await expect(sitePage.locator('#pk-status')).toHaveText('Registro verificado.');
    await expect(sitePage.locator('#pk-authenticator')).toHaveText('Autenticador: otro autenticador');

    // --- 4. Cancelar en el teléfono: el sitio recibe NotAllowedError ---
    await sitePage.locator('#pk-login').click();
    const cancelRequest = await nextPasskeyRequest(peer, engine);
    peer.sendEncrypted({
      kind: 'passkey_response',
      requestId: cancelRequest.requestId,
      result: { outcome: 'cancelled' },
      respondedAt: Date.now(),
    });
    await expect(sitePage.locator('#pk-status')).toContainText('NotAllowedError');

    // Al apagar el ajuste, TapKeyPass deja de tocar navigator.credentials.
    await popupPage.bringToFront();
    await passkeySwitch.uncheck();
    await expect.poll(() => registeredPasskeyScripts(popupPage), { timeout: 5_000 }).toBe(0);

    await cdp.detach();
    await sitePage.close();
    await popupPage.close();
  });
});

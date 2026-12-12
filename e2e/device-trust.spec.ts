/**
 * E2E real de dispositivos de confianza (Fase 2): código de seguridad, reconexión sin QR tras
 * reiniciar el navegador, inyección por el canal firmado y revocación.
 * Autor: Ing. Heri Espinosa
 *
 * Usa la extensión MV3 compilada, el proceso real del relay y el Sandbox HTTP, igual que
 * `extension-mv3.spec.ts`. El teléfono se simula con las mismas primitivas de la app móvil.
 */

import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { computeSafetyCode, randomUuid } from '../packages/shared-crypto/dist/index.js';
import { DEFAULT_KEM_SUITE } from '../packages/shared-types/dist/index.js';
import { createSandboxServer } from '../tools/sandbox/server.mjs';
import { PhoneSimulator, createPhoneIdentity, type TrustedExtension } from './support/phone-simulator.js';

const EXTENSION_DIST_PATH = resolve(import.meta.dirname, '../apps/extension/dist');
const RELAY_DIST_ENTRY = resolve(import.meta.dirname, '../apps/relay-server/dist/main.js');
const PHONE_LABEL = 'Pixel Confianza';

interface ChromeBridgeGlobal {
  chrome: {
    runtime: { sendMessage: (msg: Record<string, unknown>) => Promise<Record<string, unknown>> };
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
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolvePort(port));
    });
  });
}

async function waitForRelayHealth(baseUrl: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) {
        return;
      }
    } catch {
      // El proceso del relay aún está arrancando.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`El relay no respondió en ${baseUrl}/health.`);
}

async function launchBrowser(userDataDir: string): Promise<{ context: BrowserContext; extensionId: string }> {
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXTENSION_DIST_PATH}`,
      `--load-extension=${EXTENSION_DIST_PATH}`,
      '--no-sandbox',
    ],
  });
  let [sw] = context.serviceWorkers();
  sw ??= await context.waitForEvent('serviceworker', { timeout: 15_000 });
  return { context, extensionId: new URL(sw.url()).host };
}

async function openPopup(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/index.html`);
  return popup;
}

test.describe('TapKeyPass E2E — Dispositivos de confianza y reconexión sin QR', () => {
  let relayProcess: ChildProcess;
  let relayWsUrl: string;
  let sandboxServer: ReturnType<typeof createSandboxServer>;
  let sandboxBaseUrl: string;
  let userDataDir: string;
  let context: BrowserContext;
  let extensionId: string;
  const phones: PhoneSimulator[] = [];

  test.beforeAll(async () => {
    const relayPort = await allocateFreePort();
    relayProcess = spawn(process.execPath, [RELAY_DIST_ENTRY], {
      env: { ...process.env, RELAY_HOST: '127.0.0.1', RELAY_PORT: String(relayPort), RELAY_LOG_LEVEL: 'silent' },
      stdio: 'ignore',
    });
    await waitForRelayHealth(`http://127.0.0.1:${relayPort}`);
    relayWsUrl = `ws://127.0.0.1:${relayPort}/ws`;

    sandboxServer = createSandboxServer();
    await new Promise<void>((r) => sandboxServer.listen(0, '127.0.0.1', () => r()));
    sandboxBaseUrl = `http://127.0.0.1:${(sandboxServer.address() as AddressInfo).port}`;

    userDataDir = mkdtempSync(resolve(tmpdir(), 'tapkeypass-trust-e2e-'));
    ({ context, extensionId } = await launchBrowser(userDataDir));
  });

  test.afterAll(async () => {
    phones.forEach((phone) => phone.close());
    await context.close();
    await new Promise<void>((r) => sandboxServer.close(() => r()));
    relayProcess.kill();
    rmSync(userDataDir, { recursive: true, force: true });
  });

  test('confirma el código de seguridad, reconecta sin QR tras reiniciar el navegador, inyecta y revoca', async () => {
    const phoneIdentity = createPhoneIdentity();

    // 1) Primer emparejamiento por QR
    let popup = await openPopup(context, extensionId);
    await popup.locator('#relay-url-input').fill(relayWsUrl);
    await popup.getByRole('button', { name: /Guardar relay/i }).click();
    await popup.getByRole('button', { name: /Vincular app móvil/i }).click();
    await expect(popup.getByText(/Esperando escaneo QR/i)).toBeVisible({ timeout: 10_000 });
    const qrUri = await popup.evaluate(async () => {
      const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
      const response = (await api.runtime.sendMessage({ action: 'GET_STATE' })) as { state?: { qrUri?: string } };
      return response.state?.qrUri ?? '';
    });
    const qrPhone = await test.step('teléfono escanea el QR', () => PhoneSimulator.pairWithQr(qrUri, PHONE_LABEL));
    phones.push(qrPhone);

    // 2) El teléfono anuncia su identidad; la extensión responde con la suya
    const channelId = randomUuid();
    qrPhone.sendEncrypted({
      kind: 'device_identity_announce',
      deviceId: phoneIdentity.deviceId,
      label: PHONE_LABEL,
      platform: 'mobile',
      identity: phoneIdentity.identity.publicIdentity,
      channelId,
      announcedAt: Date.now(),
    });
    const extensionAnnounce = await test.step('extensión responde con su identidad', () =>
      qrPhone.nextDecrypted('device_identity_announce'),
    );
    expect(extensionAnnounce.platform).toBe('browser_extension');
    expect(extensionAnnounce.channelId).toBe(channelId);

    // 3) Ambas pantallas muestran el mismo código de seguridad
    const safetyCode = computeSafetyCode(phoneIdentity.identity.publicIdentity, extensionAnnounce.identity);
    await expect(popup.getByText(/Verifica el código de seguridad/i)).toBeVisible();
    await expect(popup.getByText(safetyCode, { exact: true })).toBeVisible();

    // 4) El usuario confirma en el teléfono: ambos pasan al canal estable firmado
    qrPhone.sendEncrypted({ kind: 'device_trust_confirm', channelId, approved: true, confirmedAt: Date.now() });
    qrPhone.close();

    const trustedExtension: TrustedExtension = {
      deviceId: extensionAnnounce.deviceId,
      identity: extensionAnnounce.identity,
      channelId,
      suite: DEFAULT_KEM_SUITE,
    };
    const signedPhone = await test.step('handshake firmado en el canal estable', () => PhoneSimulator.joinTrusted({
      relayUrl: relayWsUrl,
      extension: trustedExtension,
      self: phoneIdentity,
      label: PHONE_LABEL,
    }));
    phones.push(signedPhone);
    await expect(popup.getByText(`Teléfono de confianza: ${PHONE_LABEL}`)).toBeVisible({ timeout: 10_000 });
    await expect(popup.getByText(/Emparejado/i).first()).toBeVisible();
    signedPhone.close();

    // 5) Reinicio completo del navegador: sin QR, la extensión vuelve a encontrar al teléfono
    await context.close();
    ({ context, extensionId } = await launchBrowser(userDataDir));
    const phoneAfterRestart = await test.step('reconexión sin QR tras reiniciar', () => PhoneSimulator.joinTrusted({
      relayUrl: relayWsUrl,
      extension: trustedExtension,
      self: phoneIdentity,
      label: PHONE_LABEL,
    }));
    phones.push(phoneAfterRestart);

    popup = await openPopup(context, extensionId);
    await expect(popup.getByText(`Teléfono de confianza: ${PHONE_LABEL}`)).toBeVisible({ timeout: 10_000 });

    // 6) La inyección funciona por el canal firmado
    const loginPage = await context.newPage();
    await loginPage.goto(`${sandboxBaseUrl}/login`);
    await popup.evaluate(async (targetUrl: string) => {
      const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
      const found = (await api.tabs.query({})).find((tab) => tab.url === targetUrl);
      if (found?.id === undefined) {
        throw new Error('No se encontró la pestaña de login.');
      }
      await api.tabs.update(found.id, { active: true });
      await api.runtime.sendMessage({ action: 'DETECT_AND_PREPARE_TAB' });
    }, `${sandboxBaseUrl}/login`);
    const ready = await test.step('aviso de pestaña lista', () => phoneAfterRestart.nextDecrypted('ready_for_credential'));
    expect(ready.tabHostname).toBe('127.0.0.1');

    phoneAfterRestart.sendEncrypted({
      kind: 'credential_inject',
      credentialId: randomUuid(),
      serviceName: 'TapKeyPass Sandbox',
      credentialDomain: '127.0.0.1',
      targetOrigin: sandboxBaseUrl,
      username: 'confianza@tapkeypass.dev',
      password: 'SinQrDespuesDeReiniciar!2026',
      allowDomainOverride: false,
      sentAt: Date.now(),
    });
    await expect(loginPage.locator('#login-email')).toHaveValue('confianza@tapkeypass.dev');
    await expect(loginPage.locator('#login-password')).toHaveValue('SinQrDespuesDeReiniciar!2026');
    expect((await phoneAfterRestart.nextDecrypted('injection_ack')).status).toBe('injected');

    // 7) Revocación desde la extensión: el teléfono recibe el aviso y el vínculo desaparece
    await popup.bringToFront();
    await popup.getByRole('button', { name: /Olvidar este teléfono/i }).click();
    const revoked = await test.step('aviso de revocación', () => phoneAfterRestart.nextDecrypted('device_revoked'));
    expect(revoked.deviceId).toBe(trustedExtension.deviceId);
    await expect(popup.getByRole('button', { name: /Vincular app móvil/i })).toBeVisible();

    // 8) Un teléfono que vuelva al canal ya no recibe ninguna oferta (el relay admite un solo
    //    móvil por sala, así que primero sale el teléfono anterior)
    phoneAfterRestart.close();
    const lateJoiner = await PhoneSimulator.joinSilently(relayWsUrl, channelId);
    phones.push(lateJoiner);
    const offerArrived = await lateJoiner.nextOfType('handshake_pq_offer', 2_000).then(
      () => true,
      () => false,
    );
    expect(offerArrived).toBe(false);
  });
});

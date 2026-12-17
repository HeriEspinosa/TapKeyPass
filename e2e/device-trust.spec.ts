/**
 * E2E real de dispositivos de confianza (Fase 2): código de seguridad, reconexión sin QR tras
 * reiniciar el navegador, inyección por el canal firmado y revocación.
 * Fase 4: revocación hecha desde el teléfono con el navegador cerrado, entregada por el buzón.
 * Fase 7b: el teléfono se une a una organización y suma su navegador con una atestación que
 * entrega por el canal cifrado; el relay registra el navegador como dispositivo de esa persona.
 * Autor: Ing. Heri Espinosa
 *
 * Usa la extensión MV3 compilada, el proceso real del relay y el Sandbox HTTP, igual que
 * `extension-mv3.spec.ts`. El teléfono se simula con las mismas primitivas de la app móvil.
 */

import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import {
  FetchMailboxApi,
  MailboxDeviceClient,
  OrganizationClient,
  computeSafetyCode,
  randomUuid,
  type HandshakeSigner,
  type StoredPrekeySeeds,
} from '../packages/shared-crypto/dist/index.js';
import { DEFAULT_KEM_SUITE, relayHttpOrigin } from '../packages/shared-types/dist/index.js';
import { createSandboxServer } from '../tools/sandbox/server.mjs';
import { PhoneSimulator, createPhoneIdentity, type TrustedExtension } from './support/phone-simulator.js';

const EXTENSION_DIST_PATH = resolve(import.meta.dirname, '../apps/extension/dist');
const RELAY_DIST_ENTRY = resolve(import.meta.dirname, '../apps/relay-server/dist/main.js');
const PHONE_LABEL = 'Pixel Confianza';
/** Token del operador del relay de prueba: el relay solo recibe su SHA-256. */
const ADMIN_TOKEN = randomBytes(32).toString('base64url');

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

/** Cliente del buzón del teléfono simulado (mismas piezas que la app móvil). */
function phoneMailbox(self: HandshakeSigner): MailboxDeviceClient {
  let stored: StoredPrekeySeeds | null = null;
  return new MailboxDeviceClient({
    api: new FetchMailboxApi(),
    seeds: {
      load: async () => stored,
      save: async (seeds) => {
        stored = seeds;
      },
    },
    signer: async () => self,
    platform: 'mobile',
  });
}

/** Reintenta mientras la extensión todavía no publicó su prekey en el relay. */
async function retryUntil(action: () => Promise<void>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await action();
      return;
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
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
      env: {
        ...process.env,
        RELAY_HOST: '127.0.0.1',
        RELAY_PORT: String(relayPort),
        RELAY_LOG_LEVEL: 'silent',
        RELAY_ADMIN_TOKEN_SHA256: createHash('sha256').update(ADMIN_TOKEN).digest('hex'),
      },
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

  test('una revocación hecha desde el teléfono con el navegador cerrado llega por el buzón', async () => {
    const phoneIdentity = createPhoneIdentity();
    const label = 'Pixel Buzón';
    const mailboxUserDir = mkdtempSync(resolve(tmpdir(), 'tapkeypass-mailbox-e2e-'));
    let browser = await launchBrowser(mailboxUserDir);

    try {
      // 1) Emparejamiento y confianza (igual que la primera prueba)
      let popup = await openPopup(browser.context, browser.extensionId);
      await popup.locator('#relay-url-input').fill(relayWsUrl);
      await popup.getByRole('button', { name: /Guardar relay/i }).click();
      await popup.getByRole('button', { name: /Vincular app móvil/i }).click();
      await expect(popup.getByText(/Esperando escaneo QR/i)).toBeVisible({ timeout: 10_000 });
      const qrUri = await popup.evaluate(async () => {
        const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
        const response = (await api.runtime.sendMessage({ action: 'GET_STATE' })) as { state?: { qrUri?: string } };
        return response.state?.qrUri ?? '';
      });
      const qrPhone = await PhoneSimulator.pairWithQr(qrUri, label);
      phones.push(qrPhone);
      const channelId = randomUuid();
      qrPhone.sendEncrypted({
        kind: 'device_identity_announce',
        deviceId: phoneIdentity.deviceId,
        label,
        platform: 'mobile',
        identity: phoneIdentity.identity.publicIdentity,
        channelId,
        announcedAt: Date.now(),
      });
      const extensionAnnounce = await qrPhone.nextDecrypted('device_identity_announce');
      qrPhone.sendEncrypted({ kind: 'device_trust_confirm', channelId, approved: true, confirmedAt: Date.now() });
      qrPhone.close();
      await expect(popup.getByText(`Teléfono de confianza: ${label}`)).toBeVisible({ timeout: 10_000 });

      // 2) Se cierra el navegador; el teléfono rompe el vínculo y deja un aviso sellado
      await browser.context.close();
      const mailbox = phoneMailbox(phoneIdentity);
      const origin = relayHttpOrigin(relayWsUrl);
      await test.step('el teléfono deposita la revocación sellada', () =>
        retryUntil(() =>
          mailbox.sendRevocation(origin, { deviceId: extensionAnnounce.deviceId, identity: extensionAnnounce.identity }),
        ),
      );

      // 3) Al reabrir, la extensión recoge el buzón y olvida al teléfono antes de reconectar
      browser = await launchBrowser(mailboxUserDir);
      popup = await openPopup(browser.context, browser.extensionId);
      await expect(popup.getByRole('button', { name: /Vincular app móvil/i })).toBeVisible({ timeout: 10_000 });
      await expect(popup.getByText(`Teléfono de confianza: ${label}`)).toHaveCount(0);
    } finally {
      await browser.context.close();
      rmSync(mailboxUserDir, { recursive: true, force: true });
    }
  });

  test('el teléfono suma este navegador a su organización por el canal cifrado', async () => {
    const phoneIdentity = createPhoneIdentity();
    const label = 'Pixel Organización';
    const origin = relayHttpOrigin(relayWsUrl);
    const operator = async (method: string, path: string, body?: unknown): Promise<unknown> => {
      const response = await fetch(`${origin}${path}`, {
        method,
        headers: { authorization: `Bearer ${ADMIN_TOKEN}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      expect(response.ok).toBe(true);
      return response.json();
    };
    const orgUserDir = mkdtempSync(resolve(tmpdir(), 'tapkeypass-org-e2e-'));
    const browser = await launchBrowser(orgUserDir);

    try {
      // 1) El operador crea la organización y una invitación de dueño; el teléfono se une con ella
      const { organization } = (await operator('POST', '/v1/admin/orgs', { name: 'Agencia Norte', plan: 'teams' })) as {
        organization: { orgId: string };
      };
      const { code } = (await operator('POST', `/v1/admin/orgs/${organization.orgId}/invites`, { role: 'owner' })) as { code: string };
      const organizations = new OrganizationClient({
        api: new FetchMailboxApi(),
        mailbox: phoneMailbox(phoneIdentity),
        signer: async () => phoneIdentity,
      });
      const membership = await test.step('el teléfono se une con el código', () => organizations.enroll(origin, code, 'Ana'));
      expect(membership.member.role).toBe('owner');

      // 2) Emparejamiento por QR y confirmación del código de seguridad
      const popup = await openPopup(browser.context, browser.extensionId);
      await popup.locator('#relay-url-input').fill(relayWsUrl);
      await popup.getByRole('button', { name: /Guardar relay/i }).click();
      await popup.getByRole('button', { name: /Vincular app móvil/i }).click();
      await expect(popup.getByText(/Esperando escaneo QR/i)).toBeVisible({ timeout: 10_000 });
      const qrUri = await popup.evaluate(async () => {
        const api = (globalThis as unknown as ChromeBridgeGlobal).chrome;
        const response = (await api.runtime.sendMessage({ action: 'GET_STATE' })) as { state?: { qrUri?: string } };
        return response.state?.qrUri ?? '';
      });
      const qrPhone = await PhoneSimulator.pairWithQr(qrUri, label);
      phones.push(qrPhone);
      const channelId = randomUuid();
      qrPhone.sendEncrypted({
        kind: 'device_identity_announce',
        deviceId: phoneIdentity.deviceId,
        label,
        platform: 'mobile',
        identity: phoneIdentity.identity.publicIdentity,
        channelId,
        announcedAt: Date.now(),
      });
      const extensionAnnounce = await qrPhone.nextDecrypted('device_identity_announce');
      qrPhone.sendEncrypted({ kind: 'device_trust_confirm', channelId, approved: true, confirmedAt: Date.now() });
      qrPhone.close();
      await expect(popup.getByText(`Teléfono de confianza: ${label}`)).toBeVisible({ timeout: 10_000 });

      // 3) Canal firmado: el teléfono entrega la atestación y el navegador se suma él mismo
      const signedPhone = await PhoneSimulator.joinTrusted({
        relayUrl: relayWsUrl,
        extension: { deviceId: extensionAnnounce.deviceId, identity: extensionAnnounce.identity, channelId, suite: DEFAULT_KEM_SUITE },
        self: phoneIdentity,
        label,
      });
      phones.push(signedPhone);
      signedPhone.sendEncrypted({
        kind: 'org_attestation',
        attestation: await organizations.issueAttestation(membership, extensionAnnounce.deviceId),
      });
      await expect(popup.getByText(/ya forma parte de Agencia Norte/i)).toBeVisible({ timeout: 10_000 });

      // 4) El relay lo cuenta como dispositivo de la misma persona
      const { members } = (await operator('GET', `/v1/admin/orgs/${organization.orgId}/members`)) as {
        members: { devices: { deviceId: string; platform: string }[] }[];
      };
      expect(members).toHaveLength(1);
      expect(members[0]?.devices.map((device) => device.deviceId).sort()).toEqual(
        [phoneIdentity.deviceId, extensionAnnounce.deviceId].sort(),
      );
      signedPhone.close();
    } finally {
      await browser.context.close();
      rmSync(orgUserDir, { recursive: true, force: true });
    }
  });
});

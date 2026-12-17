/**
 * E2E de la consola de administración con SSO (Fase 7c), con procesos reales:
 * relay compilado (`apps/relay-server/dist`), consola de producción (`next start`) y un proveedor
 * OIDC local que firma ID tokens ES256 (`support/mock-oidc-provider.ts`).
 * Autor: Ing. Heri Espinosa
 *
 * Requisito: `pnpm build`. Qué comprueba:
 * 1. Cabeceras: CSP con nonce y sin `unsafe-inline` en scripts, `no-store`, anti-marcos, y cierre
 *    de sesión rechazado si llega desde otro origen (CSRF).
 * 2. Administración (es): entrar por SSO → miembros → crear y anular una invitación → auditoría
 *    verificada por la consola → descargar un punto de control y comprobarlo → modo oscuro →
 *    cerrar sesión. Sin violaciones WCAG AA (axe) y sin ningún bloqueo de la CSP en la consola del
 *    navegador (prueba de que MUI/Emotion usan el nonce).
 * 3. Auditoría (en): un grupo del IdP da acceso de solo lectura: sin formulario de invitación.
 * 4. Una cuenta sin concesión vuelve a «Entrar» con el aviso de acceso denegado.
 * 5. En el relay: las entradas quedan en la cadena con referencia seudónima, sin correos.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { THEME } from '../packages/design-tokens/dist/index.js';
import { MockOidcProvider } from './support/mock-oidc-provider.js';

const CONSOLE_DIR = resolve(import.meta.dirname, '../apps/console');
const NEXT_BIN = resolve(CONSOLE_DIR, 'node_modules/next/dist/bin/next');
const RELAY_DIST_ENTRY = resolve(import.meta.dirname, '../apps/relay-server/dist/main.js');
const ADMIN_TOKEN = randomBytes(32).toString('base64url');
const CLIENT_ID = 'tapkeypass-console-e2e';
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

let relay: ChildProcess;
let consoleServer: ChildProcess;
let provider: MockOidcProvider;
let relayUrl: string;
let consoleUrl: string;
let orgId: string;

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

async function waitFor(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { redirect: 'manual' });
      if (response.status < 500) {
        return;
      }
    } catch {
      // El proceso todavía está arrancando.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No respondió ${url}.`);
}

async function operator(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${relayUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(response.ok, `${method} ${path} → ${response.status}`).toBe(true);
  return response.json();
}

/** `#RRGGBB` → `rgb(r, g, b)`, como lo devuelve `getComputedStyle`. */
function rgbOf(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`;
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map((violation) => ({
    id: violation.id,
    targets: violation.nodes.map((node) => node.target.join(' ')).slice(0, 5),
  }));
  expect(summary, `Violaciones WCAG en ${page.url()}`).toEqual([]);
}

/** Recoge cualquier bloqueo de la CSP que el navegador informe en la consola. */
function watchCsp(page: Page): string[] {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  return violations;
}

test.describe('Fase 7c · consola con SSO', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    test.skip(
      !existsSync(resolve(CONSOLE_DIR, '.next/BUILD_ID')) || !existsSync(RELAY_DIST_ENTRY),
      'Falta el build: ejecuta `pnpm build` antes.',
    );
    provider = await MockOidcProvider.start(CLIENT_ID);

    const relayPort = await allocateFreePort();
    relayUrl = `http://127.0.0.1:${relayPort}`;
    relay = spawn(process.execPath, [RELAY_DIST_ENTRY], {
      env: {
        ...process.env,
        RELAY_HOST: '127.0.0.1',
        RELAY_PORT: String(relayPort),
        RELAY_LOG_LEVEL: 'silent',
        RELAY_ADMIN_TOKEN_SHA256: createHash('sha256').update(ADMIN_TOKEN).digest('hex'),
      },
      stdio: 'ignore',
    });
    await waitFor(`${relayUrl}/health`);

    const created = (await operator('POST', '/v1/admin/orgs', { name: 'Agencia Norte', plan: 'teams' })) as { organization: { orgId: string } };
    orgId = created.organization.orgId;
    await operator('PUT', `/v1/admin/orgs/${orgId}/sso`, {
      issuer: provider.issuer,
      clientId: CLIENT_ID,
      grants: [
        { kind: 'email', value: 'ana@example.com', role: 'admin' },
        { kind: 'group', value: 'auditores', role: 'auditor' },
      ],
    });

    const consolePort = await allocateFreePort();
    consoleUrl = `http://127.0.0.1:${consolePort}`;
    consoleServer = spawn(process.execPath, [NEXT_BIN, 'start', '-p', String(consolePort), '-H', '127.0.0.1'], {
      cwd: CONSOLE_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        CONSOLE_PUBLIC_URL: consoleUrl,
        CONSOLE_RELAY_URL: relayUrl,
        CONSOLE_OIDC_ISSUER: provider.issuer,
        CONSOLE_OIDC_CLIENT_ID: CLIENT_ID,
      },
      stdio: 'ignore',
    });
    await waitFor(`${consoleUrl}/es/login`);
  });

  test.afterAll(async () => {
    consoleServer?.kill();
    relay?.kill();
    await provider?.stop();
  });

  test('cabeceras: CSP con nonce, sin caché y sin marcos', async ({ request }) => {
    const response = await request.get(`${consoleUrl}/es/login`);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    const csp = headers['content-security-policy'] ?? '';
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(headers['cache-control']).toContain('no-store');
    expect(headers['x-frame-options']).toBe('DENY');
    const second = await request.get(`${consoleUrl}/es/login`);
    expect(second.headers()['content-security-policy']).not.toBe(csp);
    // Cerrar sesión desde otro sitio (CSRF) se rechaza.
    const forged = await request.post(`${consoleUrl}/api/auth/logout`, { headers: { Origin: 'https://evil.example' }, form: { locale: 'es' }, maxRedirects: 0 });
    expect(forged.status()).toBe(403);
  });

  test('administración: entrar, invitar, verificar la auditoría con un punto de control y salir', async ({ page, context }) => {
    const cspViolations = watchCsp(page);
    provider.identity = { sub: 'ana-001', email: 'ana@example.com', emailVerified: true, groups: [] };

    await page.goto(`${consoleUrl}/es`);
    await expect(page).toHaveURL(/\/es\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Entra a la consola' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'Entrar con la cuenta de mi organización' }).click();
    await expect(page).toHaveURL(new RegExp(`/es/orgs/${orgId}/members$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Miembros' })).toBeVisible();
    await expect(page.getByText('ana@example.com')).toBeVisible();
    const session = (await context.cookies()).find((cookie) => cookie.name === 'tkp-console');
    expect(session?.httpOnly).toBe(true);
    expect(session?.sameSite).toBe('Lax');
    await expectNoAxeViolations(page);

    // Invitaciones: crear (el código se ve una vez) y anular.
    await page.getByRole('link', { name: 'Invitaciones' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Invitaciones' })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Crear invitación' }).click();
    const dialog = page.getByRole('dialog', { name: 'Código de invitación' });
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('invite-code')).toHaveText(/^[A-Za-z0-9_-]{22}$/);
    // axe mide el contraste con la opacidad actual: se espera a que termine la animación de entrada.
    await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByRole('table', { name: 'Invitaciones sin usar' }).getByRole('row')).toHaveCount(2);
    await page.getByRole('button', { name: /^Anular la invitación de rol Miembro/ }).click();
    await expect(page.getByText('Invitación anulada.')).toBeVisible();
    await expect(page.getByText('No hay invitaciones vigentes.')).toBeVisible();

    // Auditoría: verificación independiente, punto de control descargado y comprobado.
    await page.getByRole('link', { name: 'Auditoría' }).click();
    await expect(page.getByTestId('audit-status')).toContainText('Cadena íntegra');
    const events = page.getByRole('table', { name: /Eventos de auditoría/ });
    await expect(events.getByText('Entrada a la consola').first()).toBeVisible();
    await expect(events.getByText('Invitación anulada')).toBeVisible();
    await expect(events.getByText('Inicio de sesión único configurado')).toBeVisible();
    await expectNoAxeViolations(page);

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Descargar punto de control' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^tapkeypass-auditoria-[0-9a-f]{8}-\d+-\d{4}-\d{2}-\d{2}\.json$/);
    const checkpointPath = await download.path();
    const checkpoint = JSON.parse(readFileSync(checkpointPath, 'utf-8')) as { orgId: string; seq: number };
    expect(checkpoint.orgId).toBe(orgId);
    expect(checkpoint.seq).toBeGreaterThanOrEqual(4);

    await page.getByLabel('Archivo de punto de control').setInputFiles(checkpointPath);
    await page.getByRole('button', { name: 'Comprobar punto de control' }).click();
    await expect(page.getByTestId('checkpoint-result')).toContainText(`Coincide: la historia hasta el evento n.º ${checkpoint.seq} no cambió.`);

    await page.emulateMedia({ colorScheme: 'dark' });
    // Los botones de MUI cambian de color con una transición: se mide cuando ya tienen el color oscuro.
    await expect(page.getByRole('link', { name: 'Descargar punto de control' })).toHaveCSS('background-color', rgbOf(THEME.color.dark.brand));
    await expectNoAxeViolations(page);
    await page.emulateMedia({ colorScheme: 'light' });

    expect(cspViolations, 'Bloqueos de la CSP en el navegador').toEqual([]);

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/es\/login\?signedOut=1$/);
    await expect(page.getByText('Cerraste la sesión.')).toBeVisible();
    await page.goto(`${consoleUrl}/es/orgs/${orgId}/members`);
    await expect(page).toHaveURL(/\/es\/login/);
  });

  test('auditoría por grupo del proveedor (en inglés): solo lectura', async ({ page }) => {
    provider.identity = { sub: 'aud-002', email: 'leo@example.com', emailVerified: true, groups: ['auditores'] };
    await page.goto(`${consoleUrl}/en/login`);
    await page.getByRole('link', { name: 'Sign in with my organization account' }).click();
    await expect(page).toHaveURL(new RegExp(`/en/orgs/${orgId}/members$`));
    await expect(page.getByText('Your access is read only')).toBeVisible();
    await expect(page.getByText('Audit (read only)')).toBeVisible();
    await page.getByRole('link', { name: 'Invitations' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Invitations' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create invitation' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('una cuenta sin concesión vuelve a «Entrar» con acceso denegado', async ({ page }) => {
    provider.identity = { sub: 'eve-003', email: 'eve@example.com', emailVerified: true, groups: ['ventas'] };
    await page.goto(`${consoleUrl}/es/login`);
    await page.getByRole('link', { name: 'Entrar con la cuenta de mi organización' }).click();
    await expect(page).toHaveURL(/\/es\/login\?error=denied$/);
    await expect(page.getByRole('alert')).toContainText('Esa cuenta no tiene acceso a la consola');
  });

  test('el relay registró las entradas con referencia seudónima y sin correos', async () => {
    const audit = (await operator('GET', `/v1/admin/orgs/${orgId}/audit`)) as { events: { action: string; actor: { type: string } }[] };
    const signIns = audit.events.filter((event) => event.action === 'console_signed_in');
    expect(signIns).toHaveLength(2);
    expect(signIns.every((event) => event.actor.type === 'sso')).toBe(true);
    expect(JSON.stringify(audit)).not.toContain('@example.com');
    const verified = (await operator('GET', `/v1/admin/orgs/${orgId}/audit/verify`)) as { ok: boolean };
    expect(verified.ok).toBe(true);
  });
});

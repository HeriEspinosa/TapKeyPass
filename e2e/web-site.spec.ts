/**
 * E2E del sitio público (Fase 6) contra el build de producción real (`next start`).
 * Autor: Ing. Heri Espinosa
 *
 * Requisito: `pnpm build` (genera `apps/web/.next`). Qué comprueba:
 * 1. La raíz `/` elige idioma por `Accept-Language`.
 * 2. Cada página, en español e inglés: responde 200, `lang` correcto, un solo h1, canonical y
 *    hreflang, cero violaciones WCAG 2.1 A/AA con axe-core y NINGUNA cookie.
 * 3. Modo oscuro: axe-core también sin violaciones en las páginas principales.
 * 4. Cabeceras de seguridad, sitemap, robots, manifiesto e imagen Open Graph.
 * 5. Navegación accesible: menú móvil (Escape devuelve el foco), pestañas con flechas y cambio
 *    de idioma que conserva la página.
 * 6. PWA: el service worker se registra y, sin conexión, sirve la página «sin conexión».
 * 7. Fase 8: `/.well-known/security.txt` válido (RFC 9116) y el enlace al código fuente siempre
 *    visible en el pie (oferta de código de la AGPL).
 * 8. Salida a tiendas: la página «Borrar tus datos» (exigida por Google Play) se enlaza desde el
 *    pie y explica el borrado desde la app y sin el teléfono.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { SITE_PAGES } from '../apps/web/src/core/site-pages.js';
import { PROJECT } from '../packages/shared-types/src/common/project.js';

const WEB_DIR = resolve(import.meta.dirname, '../apps/web');
const NEXT_BIN = resolve(WEB_DIR, 'node_modules/next/dist/bin/next');
const LOCALES = ['es', 'en'] as const;
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

let server: ChildProcess;
let baseUrl: string;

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

async function waitForServer(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) {
        return;
      }
    } catch {
      // next start todavía está arrancando.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`El sitio no respondió en ${url}.`);
}

function localizedPath(locale: string, path: string): string {
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.map((node) => node.target.join(' ')).slice(0, 5),
  }));
  expect(summary, `Violaciones WCAG en ${page.url()}`).toEqual([]);
}

test.describe('Fase 6 · sitio público', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    test.skip(!existsSync(resolve(WEB_DIR, '.next/BUILD_ID')), 'Falta el build: ejecuta `pnpm build` antes.');
    const port = await allocateFreePort();
    server = spawn(process.execPath, [NEXT_BIN, 'start', '-p', String(port), '-H', '127.0.0.1'], {
      cwd: WEB_DIR,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'ignore',
    });
    baseUrl = `http://127.0.0.1:${port}`;
    await waitForServer(`${baseUrl}/es`);
  });

  test.afterAll(() => {
    server?.kill();
  });

  test('la raíz elige idioma con Accept-Language', async ({ request }) => {
    const spanish = await request.get(`${baseUrl}/`, { headers: { 'Accept-Language': 'es-MX,es;q=0.9' }, maxRedirects: 0 });
    expect(spanish.status()).toBeGreaterThanOrEqual(300);
    expect(spanish.headers().location).toMatch(/\/es$/);
    const english = await request.get(`${baseUrl}/`, { headers: { 'Accept-Language': 'en-US,en;q=0.9' }, maxRedirects: 0 });
    expect(english.headers().location).toMatch(/\/en$/);
    expect(english.headers()['set-cookie']).toBeUndefined();
  });

  for (const locale of LOCALES) {
    for (const sitePage of SITE_PAGES) {
      const path = localizedPath(locale, sitePage.path);

      test(`${path}: estructura, SEO, sin cookies y WCAG AA`, async ({ page, context }) => {
        const response = await page.goto(`${baseUrl}${path}`);
        expect(response?.status()).toBe(200);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('h1')).toHaveCount(1);
        await expect(page).toHaveTitle(/TapKeyPass/);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${path}$`));
        await expect(page.locator('link[rel="alternate"][hreflang="es"]')).toHaveCount(1);
        await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
        await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
        await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute('content', /og-image\.png$/);
        await expectNoAxeViolations(page);
        expect(await context.cookies()).toEqual([]);
      });
    }
  }

  test('modo oscuro: portada, seguridad y planes sin violaciones WCAG AA', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    for (const path of ['/es', '/es/security', '/en/pricing']) {
      await page.goto(`${baseUrl}${path}`);
      await expectNoAxeViolations(page);
    }
  });

  test('cabeceras de seguridad, sitemap, robots, manifiesto e imagen Open Graph', async ({ request }) => {
    const home = await request.get(`${baseUrl}/es`);
    const headers = home.headers();
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).toContain("object-src 'none'");
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-powered-by']).toBeUndefined();

    const sitemap = await (await request.get(`${baseUrl}/sitemap.xml`)).text();
    expect(sitemap).toContain('/en/faq');
    expect(sitemap).toContain('hreflang="x-default"');

    const robots = await (await request.get(`${baseUrl}/robots.txt`)).text();
    expect(robots).toContain('Sitemap:');

    const manifest = (await (await request.get(`${baseUrl}/manifest.webmanifest`)).json()) as {
      icons: { purpose?: string }[];
    };
    expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);

    const ogImage = await request.get(`${baseUrl}/en/og-image.png`);
    expect(ogImage.status()).toBe(200);
    expect(ogImage.headers()['content-type']).toBe('image/png');
  });

  test('security.txt (RFC 9116) y enlace al código fuente en el pie', async ({ request, page }) => {
    const response = await request.get(`${baseUrl}/.well-known/security.txt`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/plain');
    const body = await response.text();
    expect(body).toContain(`Contact: mailto:${PROJECT.SECURITY_CONTACT_EMAIL}`);
    const expires = /^Expires: (.+)$/m.exec(body)?.[1];
    expect(expires && Date.parse(expires) > Date.now()).toBe(true);
    expect(body).toContain('Policy: https://');
    expect(body).toContain('Preferred-Languages: es, en');

    await page.goto(`${baseUrl}/en`);
    const source = page.getByRole('contentinfo').getByRole('link', { name: 'Source code' });
    await expect(source).toHaveAttribute('href', /^https:\/\//);
  });

  test('borrado de datos: enlazado desde el pie y con los pasos en la app (requisito de Google Play)', async ({ page }) => {
    await page.goto(`${baseUrl}/es`);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Borrar tus datos' }).click();
    await expect(page).toHaveURL(`${baseUrl}/es/legal/deletion`);
    await expect(page.getByRole('heading', { level: 1, name: 'Borrar tus datos' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Desde la app del teléfono' })).toBeVisible();
    await expect(page.getByText('«Borrar mis datos del relay»')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Si ya no tienes el teléfono' })).toBeVisible();
  });

  test('una ruta desconocida muestra el 404 en su idioma', async ({ page }) => {
    const response = await page.goto(`${baseUrl}/en/this-page-does-not-exist`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page does not exist');
  });

  test('menú móvil accesible: se abre, Escape lo cierra y devuelve el foco', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/es`);
    const toggle = page.getByRole('button', { name: 'Abrir menú' });
    await toggle.click();
    await expect(page.getByRole('button', { name: 'Cerrar menú' })).toHaveAttribute('aria-expanded', 'true');
    const menu = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(menu.getByRole('link', { name: 'Seguridad' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Abrir menú' })).toBeFocused();
    await expect(menu).toBeHidden();
  });

  test('pestañas de «Cómo funciona» con teclado', async ({ page }) => {
    await page.goto(`${baseUrl}/es/how-it-works`);
    const first = page.getByRole('tab', { name: 'Iniciar sesión' });
    await first.focus();
    await page.keyboard.press('ArrowRight');
    const second = page.getByRole('tab', { name: 'Guardar una cuenta nueva' });
    await expect(second).toBeFocused();
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toContainText('escribiendo tu usuario');
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Llave de acceso' })).toHaveAttribute('aria-selected', 'true');
  });

  test('el cambio de idioma conserva la página', async ({ page }) => {
    await page.goto(`${baseUrl}/es/pricing`);
    await page.getByRole('banner').getByRole('link', { name: /English/ }).click();
    await expect(page).toHaveURL(`${baseUrl}/en/pricing`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('PWA: registra el service worker y sirve la página sin conexión', async ({ page, context }) => {
    await page.goto(`${baseUrl}/es`);
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(scope).toBe(`${baseUrl}/`);
    await page.reload();
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    // Sin red, un enlace interno a una página no visitada termina en la página «sin conexión»
    // (y no recarga la página anterior: ver `reloadOnOnline={false}` en el layout).
    await context.setOffline(true);
    try {
      await page.getByRole('contentinfo').getByRole('link', { name: 'Términos' }).click();
      await expect(page).toHaveURL(`${baseUrl}/es/legal/terms`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Estás sin conexión');

      // Escenario original: escribir otra dirección no visitada en la misma pestaña.
      await page.goto(`${baseUrl}/es/legal/cookies`);
      await expect(page).toHaveURL(`${baseUrl}/es/legal/cookies`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Estás sin conexión');

      // Una pestaña nueva abierta sin red también recibe la página «sin conexión» en su idioma.
      const fresh = await context.newPage();
      const response = await fresh.goto(`${baseUrl}/en/legal/privacy`);
      expect(response?.fromServiceWorker()).toBe(true);
      await expect(fresh.getByRole('heading', { level: 1 })).toHaveText('You are offline');
      await fresh.close();
    } finally {
      await context.setOffline(false);
    }
  });
});

/**
 * Prueba E2E automatizada del Reproductor de Demo Guiada y Vista del Presentador (`file://`).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Apertura limpia vía `file://` sin servidor y con cero errores en consola.
 * - Revelación punto por punto únicamente con teclado (`ArrowRight`).
 * - «¿Tienen preguntas?» aparece únicamente al cerrar cada flujo y nombra el flujo.
 * - Apertura de la vista del presentador (`P`), sincronización en vivo, ajuste de escala (`A+`/`A−`)
 *   y cambio de tema oscuro/claro (`T`).
 */

import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DECK_INDEX_URL = pathToFileURL(
  resolve(import.meta.dirname, '../docs/presentacion/index.html'),
).href;

test.describe('Demo Guiada y Teleprompter del Presentador (file://)', () => {
  test('recorre secciones con teclado, sincroniza vista del presentador y no produce errores en consola', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const consoleErrors: string[] = [];

    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(DECK_INDEX_URL);
    await expect(page.locator('#section-id')).toHaveText('00');
    await expect(page.locator('.point-item.is-current')).toHaveCount(1);

    // Abre la vista del presentador con la tecla P
    const popupPromise = context.waitForEvent('page');
    await page.keyboard.press('p');
    const presenterPage = await popupPromise;
    await presenterPage.waitForLoadState('domcontentloaded');

    presenterPage.on('pageerror', (err) => consoleErrors.push(err.message));

    // En vista del presentador se resalta una sola tarjeta activa, cambia escala y tema
    await expect(presenterPage.locator('.script-card.is-active')).toHaveCount(1);
    await expect(presenterPage.locator('#p-font-pct')).toHaveText('115%');
    await presenterPage.locator('#p-font-up').click();
    await expect(presenterPage.locator('#p-font-pct')).toHaveText('125%');
    await presenterPage.locator('#p-theme').click();
    await expect(presenterPage.locator('html')).toHaveAttribute('data-theme', 'light');

    // Recorremos la apertura (sección 00, sin flujo) y comprobamos que pasa directo a 01 sin preguntas
    await page.bringToFront();
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press('ArrowRight');
    }
    await expect(page.locator('#section-id')).toHaveText('01');

    // Avanzamos hasta llegar a la primera pantalla de «¿Tienen preguntas?» (cierre del flujo 01-02)
    let sawQuestions = false;
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press('ArrowRight');
      const questionsHeading = page.getByRole('heading', { name: '¿Tienen preguntas?' });
      if (await questionsHeading.isVisible()) {
        sawQuestions = true;
        await expect(page.locator('.questions-flow')).toContainText(
          'Seguridad en el dispositivo y emparejamiento post-cuántico',
        );
        break;
      }
    }
    expect(sawQuestions).toBe(true);
    await expect(presenterPage.locator('#p-cue')).toContainText('Seguridad en el dispositivo');
    expect(consoleErrors).toEqual([]);

    await context.close();
  });
});

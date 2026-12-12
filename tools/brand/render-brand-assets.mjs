/**
 * Renderiza los iconos PNG de TapKeyPass a partir de los SVG fuente de `design-app/logo/`.
 * Autor: Ing. Heri Espinosa
 *
 * Uso: `pnpm brand:assets` (desde la raíz del monorepo).
 *
 * Proceso:
 * 1. Lee cada SVG fuente (la única fuente de verdad del logo).
 * 2. Lo dibuja en Chromium headless de Playwright (ya es dependencia de desarrollo del
 *    monorepo para las pruebas E2E) a la resolución exacta de cada destino.
 * 3. Guarda el PNG con fondo transparente donde el destino lo admite.
 *
 * Así nadie edita PNG a mano: si cambia el logo, se cambia el SVG y se vuelve a ejecutar.
 */

import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const LOGO_DIR = join(ROOT, 'design-app', 'logo');

/** Destinos: SVG fuente → archivo PNG y tamaño en píxeles. */
const TARGETS = [
  { source: 'app-icon-redondeado.svg', output: 'apps/extension/public/icons/icon-16.png', size: 16 },
  { source: 'app-icon-redondeado.svg', output: 'apps/extension/public/icons/icon-32.png', size: 32 },
  { source: 'app-icon-redondeado.svg', output: 'apps/extension/public/icons/icon-48.png', size: 48 },
  { source: 'app-icon-redondeado.svg', output: 'apps/extension/public/icons/icon-128.png', size: 128 },
  { source: 'app-icon.svg', output: 'apps/mobile/assets/icon.png', size: 1024 },
  { source: 'adaptive-foreground.svg', output: 'apps/mobile/assets/adaptive-icon.png', size: 1024 },
  { source: 'isotipo-inverso.svg', output: 'apps/mobile/assets/splash-icon.png', size: 512 },
];

function pageFor(svg, size) {
  const sized = svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
  return `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block}</style></head><body>${sized}</body></html>`;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const target of TARGETS) {
    const svg = await readFile(join(LOGO_DIR, target.source), 'utf8');
    await page.setViewportSize({ width: target.size, height: target.size });
    await page.setContent(pageFor(svg, target.size));
    await page.screenshot({
      path: join(ROOT, target.output),
      omitBackground: true,
      clip: { x: 0, y: 0, width: target.size, height: target.size },
    });
    process.stdout.write(`✓ ${target.output} (${target.size}×${target.size})\n`);
  }
} finally {
  await browser.close();
}

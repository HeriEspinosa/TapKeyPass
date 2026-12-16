/**
 * Genera la versión para Firefox (`dist-firefox/`) a partir del build de Chrome (`dist/`).
 * Autor: Ing. Heri Espinosa
 *
 * El código es el mismo: Firefox (MV3) expone el espacio de nombres `chrome.*` con promesas,
 * así que no hace falta polyfill. Solo cambia el manifiesto:
 * 1. `background.service_worker` → `background.scripts` (Firefox ejecuta el fondo como página
 *    de eventos, no como Service Worker). Se conserva `type: module`.
 * 2. `browser_specific_settings.gecko`: identificador fijo de la extensión, versión mínima
 *    (142: la primera que admite la declaración de recogida de datos en escritorio y Android) y
 *    esa declaración, que exige AMO (`none`: TapKeyPass no recoge datos).
 *
 * Uso: `pnpm --filter @tapkeypass/extension build:firefox` (requiere `pnpm build` antes).
 */

import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const root = resolve(import.meta.dirname, '..');
const source = resolve(root, 'dist');
const target = resolve(root, 'dist-firefox');

/** Identificador estable de la extensión en Firefox (no cambiar tras publicar). */
const GECKO_ID = '{80f1e047-a96a-41e3-951c-4ecad6f9a9b9}';
const GECKO_MIN_VERSION = '142.0';

if (!existsSync(resolve(source, 'manifest.json'))) {
  process.stderr.write('Falta dist/manifest.json: ejecuta primero `pnpm build`.\n');
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });

const manifestPath = resolve(target, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const serviceWorker = manifest.background?.service_worker;
if (typeof serviceWorker !== 'string') {
  process.stderr.write('El manifiesto de Chrome no declara background.service_worker.\n');
  process.exit(1);
}

manifest.background = { scripts: [serviceWorker], type: 'module' };
manifest.browser_specific_settings = {
  gecko: {
    id: GECKO_ID,
    strict_min_version: GECKO_MIN_VERSION,
    data_collection_permissions: { required: ['none'] },
  },
};

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`Versión para Firefox generada en ${target}\n`);

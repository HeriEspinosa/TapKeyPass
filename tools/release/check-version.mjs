/**
 * Comprueba que todo el proyecto declara la misma versión (y que coincide con la etiqueta).
 * Autor: Ing. Heri Espinosa
 *
 * Hasta la salida a producción, todo es la versión 1.0.0. Fuentes que se comparan:
 * - `package.json` de la raíz, de cada app y de cada paquete.
 * - `apps/extension/public/manifest.json` (la versión que ven las tiendas de extensiones).
 * - `apps/mobile/app.config.ts` (la versión que ven Google Play y la App Store).
 *
 * Uso:
 *   pnpm release:version                 → solo compara las versiones
 *   pnpm release:version --tag v1.0.0     → además exige que la etiqueta corresponda
 * En el flujo de publicación (`.github/workflows/release.yml`) la etiqueta es la que se empujó.
 */
import console from 'node:console';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';
import { versionProblems } from './release-checks.mjs';

const ROOT = resolve(import.meta.dirname, '../..');

function packageVersions() {
  const manifests = [join(ROOT, 'package.json')];
  for (const group of ['apps', 'packages']) {
    for (const name of readdirSync(join(ROOT, group))) {
      const path = join(ROOT, group, name, 'package.json');
      if (existsSync(path)) {
        manifests.push(path);
      }
    }
  }
  return manifests.map((path) => ({ source: relative(ROOT, path), version: JSON.parse(readFileSync(path, 'utf8')).version }));
}

function mobileVersion() {
  const source = 'apps/mobile/app.config.ts';
  const match = /^\s*version:\s*'([^']+)'/m.exec(readFileSync(join(ROOT, source), 'utf8'));
  return { source, version: match ? match[1] : '(no encontrada)' };
}

const extensionManifest = 'apps/extension/public/manifest.json';
const versions = [
  ...packageVersions(),
  { source: extensionManifest, version: JSON.parse(readFileSync(join(ROOT, extensionManifest), 'utf8')).version },
  mobileVersion(),
];

const tagIndex = process.argv.indexOf('--tag');
const tag = tagIndex >= 0 ? (process.argv[tagIndex + 1] ?? '') : null;
const problems = versionProblems(versions, tag);
if (problems.length > 0) {
  console.error(`Versión inconsistente:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.warn(`Versión ${versions[0].version} en ${versions.length} piezas${tag ? ` · etiqueta ${tag}` : ''}.`);

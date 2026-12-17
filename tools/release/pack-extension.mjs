/**
 * Empaqueta la extensión para las tiendas de forma reproducible y publica sus SHA-256. Fase 8.
 * Autor: Ing. Heri Espinosa
 *
 * Uso (después de `pnpm build` y `pnpm --filter @tapkeypass/extension build:firefox`):
 *   pnpm release:extension            → release/extension/*.zip + SHA256SUMS
 *   pnpm release:extension --check    → vuelve a empaquetar y compara con SHA256SUMS guardado
 *   pnpm release:extension --release  → además exige el perfil de tienda: el build se hizo con
 *                                       `TKP_RELAY_URL` y el manifiesto no pide `localhost`
 *
 * Proceso para que cualquiera verifique un paquete publicado:
 *   1. Clonar el repositorio en la etiqueta de la versión (`git checkout vX.Y.Z`).
 *   2. `pnpm install --frozen-lockfile`, `pnpm build` y el build de Firefox, con la misma versión
 *      de Node que el CI (la de `.github/workflows/ci.yml`).
 *   3. `pnpm release:extension` y comparar el SHA-256 con el publicado en la versión.
 */
import console from 'node:console';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { releaseManifestProblem } from './release-checks.mjs';
import { createStoredZip } from './stored-zip.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT_DIR = join(ROOT, 'release', 'extension');
const SUMS = join(OUT_DIR, 'SHA256SUMS');
const TARGETS = [
  { id: 'chromium', dir: join(ROOT, 'apps/extension/dist') },
  { id: 'firefox', dir: join(ROOT, 'apps/extension/dist-firefox') },
];

function filesOf(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...filesOf(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function pack(requireRelease) {
  const lines = [];
  for (const target of TARGETS) {
    if (!existsSync(join(target.dir, 'manifest.json'))) {
      throw new Error(`Falta el build de ${target.id} en ${target.dir}.`);
    }
    const manifest = JSON.parse(readFileSync(join(target.dir, 'manifest.json'), 'utf8'));
    const problem = requireRelease ? releaseManifestProblem(manifest) : null;
    if (problem) {
      throw new Error(`El build de ${target.id} no es de tienda: ${problem}.`);
    }
    const { version } = manifest;
    const entries = filesOf(target.dir).map((file) => ({
      path: relative(target.dir, file).split(sep).join('/'),
      data: readFileSync(file),
    }));
    const zip = createStoredZip(entries);
    const name = `tapkeypass-extension-${target.id}-${version}.zip`;
    lines.push(`${createHash('sha256').update(zip).digest('hex')}  ${name}`);
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, name), zip);
  }
  return `${lines.join('\n')}\n`;
}

const check = process.argv.includes('--check');
const requireRelease = process.argv.includes('--release');
const previous = check && existsSync(SUMS) ? readFileSync(SUMS, 'utf8') : null;
const sums = pack(requireRelease);
if (check) {
  if (previous === null) {
    console.error('No hay SHA256SUMS anterior con el que comparar.');
    process.exit(1);
  }
  if (previous !== sums) {
    console.error(`El empaquetado NO es reproducible.\nAntes:\n${previous}Ahora:\n${sums}`);
    process.exit(1);
  }
  console.warn(`Empaquetado reproducible: los SHA-256 coinciden.\n${sums}`);
} else {
  writeFileSync(SUMS, sums);
  console.warn(`Paquetes en ${OUT_DIR}\n${sums}`);
}

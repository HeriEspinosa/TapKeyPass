/**
 * Genera el SBOM (lista de materiales de software) CycloneDX de cada aplicación y comprueba que
 * todas sus dependencias de producción tengan una licencia compatible con la AGPL. Fase 8.
 * Autor: Ing. Heri Espinosa
 *
 * Uso: `pnpm release:sbom` → `release/sbom/<app>-<versión>.cdx.json`. Termina con error si hay
 * alguna dependencia incompatible o sin licencia, y la nombra.
 *
 * Usa el comando `pnpm sbom` integrado (sin dependencias nuevas). Se llama una vez por paquete
 * con `--filter` en lugar de usar patrones `%s`. pnpm se ejecuta sin shell: su ruta la entrega
 * `npm_execpath` al correr como script. Puede ser un ejecutable nativo (pnpm.exe) o un archivo
 * JavaScript, que entonces se lanza con el mismo Node. Así ningún argumento pasa por el
 * intérprete de comandos del sistema.
 */
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { incompatibleComponents } from './licenses.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const PNPM_ENTRY = process.env.npm_execpath;
if (!PNPM_ENTRY) {
  console.error('Ejecuta este script con `pnpm release:sbom`.');
  process.exit(1);
}
const PNPM_IS_SCRIPT = /\.[cm]?js$/i.test(PNPM_ENTRY);
const PNPM_COMMAND = PNPM_IS_SCRIPT ? process.execPath : PNPM_ENTRY;
const PNPM_PREFIX = PNPM_IS_SCRIPT ? [PNPM_ENTRY] : [];
const OUT_DIR = join(ROOT, 'release', 'sbom');
/** Lo que se distribuye o se despliega (los paquetes internos ya van dentro de cada SBOM). */
const APPS = ['extension', 'mobile', 'relay-server', 'web', 'console'];

mkdirSync(OUT_DIR, { recursive: true });
const problems = [];
for (const app of APPS) {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'apps', app, 'package.json'), 'utf8'));
  const out = join(OUT_DIR, `${app}-${manifest.version}.cdx.json`);
  const result = spawnSync(
    PNPM_COMMAND,
    [
      ...PNPM_PREFIX,
      '--filter',
      manifest.name,
      'sbom',
      '--sbom-format',
      'cyclonedx',
      '--sbom-type',
      'application',
      '--prod',
      '--sbom-authors',
      'Ing. Heri Espinosa',
      '--out',
      out,
    ],
    { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  if (result.status !== 0) {
    console.error(`No se pudo generar el SBOM de ${app}.`);
    process.exit(1);
  }
  const bom = JSON.parse(readFileSync(out, 'utf8'));
  const bad = incompatibleComponents(bom);
  problems.push(...bad.map((entry) => `${app}: ${entry}`));
  console.warn(`SBOM ${app}: ${bom.components?.length ?? 0} componentes → ${out}`);
}

if (problems.length > 0) {
  console.error(`\nDependencias con licencia incompatible con la AGPL o sin licencia:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.warn('\nTodas las dependencias de producción tienen licencias compatibles con la AGPL-3.0-or-later.');

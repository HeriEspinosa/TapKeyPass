/**
 * Comprobaciones puras de una versión publicable (sin efectos: las usan los scripts y sus pruebas).
 * Autor: Ing. Heri Espinosa
 *
 * - `releaseManifestProblem`: una extensión de tienda no puede pedir los permisos del sandbox
 *   local (`localhost`, `127.0.0.1`); eso solo ocurre si se compiló sin `TKP_RELAY_URL`.
 * - `versionProblems`: todas las piezas declaran la MISMA versión y, si se publica desde una
 *   etiqueta, la etiqueta es `v<versión>` o un candidato `v<versión>-rc.<n>`.
 */

/** Patrones de permiso que solo tiene el perfil de desarrollo (sandbox local). */
const LOCAL_PATTERN = /localhost|127\.0\.0\.1|\[::1\]/;

const SEMVER = /^\d+\.\d+\.\d+$/;

/** Devuelve el motivo por el que el manifiesto no es de tienda, o `null`. */
export function releaseManifestProblem(manifest) {
  const hostPermissions = Array.isArray(manifest?.host_permissions) ? manifest.host_permissions : [];
  const local = hostPermissions.filter((pattern) => LOCAL_PATTERN.test(String(pattern)));
  return local.length > 0 ? `pide permisos de desarrollo (${local.join(', ')}); compila con TKP_RELAY_URL` : null;
}

/**
 * `versions`: lista de `{ source, version }` (cada package.json, el manifiesto y la app móvil).
 * `tag`: etiqueta de Git desde la que se publica, o `null`. Devuelve la lista de problemas.
 */
export function versionProblems(versions, tag = null) {
  const problems = [];
  for (const { source, version } of versions) {
    if (!SEMVER.test(String(version))) {
      problems.push(`${source}: versión no válida (${version})`);
    }
  }
  const distinct = [...new Set(versions.map((entry) => entry.version))];
  if (distinct.length > 1) {
    problems.push(`las versiones no coinciden: ${versions.map((entry) => `${entry.source}=${entry.version}`).join(', ')}`);
  }
  if (tag !== null && distinct.length === 1) {
    const version = distinct[0];
    const valid = tag === `v${version}` || new RegExp(`^v${version.replaceAll('.', '\\.')}-rc\\.\\d+$`).test(tag);
    if (!valid) {
      problems.push(`la etiqueta ${tag} no corresponde a la versión ${version} (usa v${version} o v${version}-rc.N)`);
    }
  }
  return problems;
}

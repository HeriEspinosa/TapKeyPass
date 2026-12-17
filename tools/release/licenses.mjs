/**
 * Compatibilidad de licencias con la AGPL-3.0-or-later de TapKeyPass (Fase 8).
 * Autor: Ing. Heri Espinosa
 *
 * TapKeyPass se distribuye bajo la GNU AGPL v3 o posterior. Sus dependencias deben tener una
 * licencia que se pueda combinar con ella. Este módulo evalúa expresiones SPDX sencillas:
 * - `A OR B`: basta con que una sea compatible (se elige esa).
 * - `A AND B`: todas deben ser compatibles.
 * - Sin licencia o con una desconocida: NO compatible (hay que revisarla a mano).
 * La lista se basa en la tabla de compatibilidad de la FSF con la GPLv3. Las licencias de
 * fuentes tipográficas (OFL) y de datos (CC-BY, CC0) se admiten porque acompañan al programa sin
 * mezclarse con su código.
 */

export const AGPL_COMPATIBLE_LICENSES = new Set([
  '0BSD',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC-BY-4.0',
  'CC0-1.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'LGPL-2.1-or-later',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'OFL-1.1',
  'Python-2.0',
  'Unlicense',
  'Zlib',
]);

/** ¿Es compatible una expresión SPDX (con OR, AND y paréntesis simples)? */
export function isCompatibleExpression(expression) {
  const text = String(expression ?? '').trim().replace(/^\((.*)\)$/, '$1').trim();
  if (text === '') {
    return false;
  }
  if (/\sOR\s/.test(text)) {
    return text.split(/\s+OR\s+/).some((part) => isCompatibleExpression(part));
  }
  if (/\sAND\s/.test(text)) {
    return text.split(/\s+AND\s+/).every((part) => isCompatibleExpression(part));
  }
  return AGPL_COMPATIBLE_LICENSES.has(text);
}

/** Expresión de licencia de un componente CycloneDX (o cadena vacía si no declara ninguna). */
export function componentLicense(component) {
  const parts = (component.licenses ?? [])
    .map((entry) => entry.expression ?? entry.license?.id ?? entry.license?.name)
    .filter(Boolean);
  return parts.length > 1 ? parts.map((part) => `(${part})`).join(' AND ') : (parts[0] ?? '');
}

/** Componentes incompatibles de un SBOM CycloneDX, como `nombre@versión: licencia`. */
export function incompatibleComponents(bom) {
  return (bom.components ?? [])
    .filter((component) => !isCompatibleExpression(componentLicense(component)))
    .map((component) => `${component.name}@${component.version}: ${componentLicense(component) || '(sin licencia)'}`);
}

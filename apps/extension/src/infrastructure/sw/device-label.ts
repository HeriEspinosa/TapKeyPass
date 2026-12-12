/**
 * Nombre legible de este navegador para mostrarlo en el teléfono («Chrome · Windows»).
 * Autor: Ing. Heri Espinosa
 *
 * Solo usa el `userAgent`: no envía datos a terceros ni identifica de forma única al usuario.
 */

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
];

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Android/, 'Android'],
  [/Linux/, 'Linux'],
];

function firstMatch(userAgent: string, table: readonly (readonly [RegExp, string])[], fallback: string): string {
  return table.find(([pattern]) => pattern.test(userAgent))?.[1] ?? fallback;
}

export function describeBrowser(userAgent: string): string {
  return `${firstMatch(userAgent, BROWSERS, 'Navegador')} · ${firstMatch(userAgent, SYSTEMS, 'Escritorio')}`;
}

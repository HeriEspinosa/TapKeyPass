/**
 * Serialización JSON canónica (claves ordenadas) para comparar documentos por contenido.
 * Autor: Ing. Heri Espinosa
 *
 * Se usa al verificar la migración v1 → v2: dos objetos con los mismos datos pero con las
 * claves en distinto orden producen exactamente la misma cadena. Igual que `JSON.stringify`,
 * omite las propiedades con valor `undefined`.
 */

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (value !== null && typeof value === 'object') {
    const entries: [string, unknown][] = Object.entries(value);
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const sorted: Record<string, unknown> = {};
    for (const [key, entryValue] of entries) {
      sorted[key] = sortValue(entryValue);
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

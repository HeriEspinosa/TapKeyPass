/**
 * Adaptador de sistema de archivos para las fuentes DTCG y los artefactos generados.
 *
 * Mantiene el acceso a disco fuera del núcleo: `core/` solo recibe objetos ya parseados,
 * lo que permite probar la construcción del tema sin tocar archivos.
 * Autor: Ing. Heri Espinosa
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Raíz del paquete, válida tanto desde `src/` (Vitest) como desde `dist/` (CLI compilada). */
export const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const TOKENS_DIR = join(PACKAGE_ROOT, 'tokens');
export const GENERATED_THEME_PATH = join(PACKAGE_ROOT, 'src', 'generated', 'theme.ts');
export const CSS_OUTPUT_PATH = join(PACKAGE_ROOT, 'dist', 'tokens.css');

/** Lee y parsea todos los `*.tokens.json` en orden alfabético (orden determinista). */
export function readDtcgSources(directory: string = TOKENS_DIR): unknown[] {
  return readdirSync(directory)
    .filter((file) => file.endsWith('.tokens.json'))
    .sort()
    .map((file) => {
      const raw = readFileSync(join(directory, file), 'utf8');
      try {
        return JSON.parse(raw) as unknown;
      } catch (error) {
        throw new Error(`JSON inválido en tokens/${file}.`, { cause: error });
      }
    });
}

/** Escribe un artefacto generado con saltos de línea LF, creando la carpeta si falta. */
export function writeGeneratedFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
}

/** Lee un archivo de texto normalizando CRLF → LF (checkouts de Windows con autocrlf). */
export function readTextFileNormalized(path: string): string {
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
}

/**
 * Salida de consola de las herramientas de línea de comandos de tokens.
 * Autor: Ing. Heri Espinosa
 */

import type { ContrastFinding } from '../core/contrast.js';

export function writeInfo(message: string): void {
  process.stdout.write(`${message}\n`);
}

/**
 * Imprime los pares que no cumplen contraste y devuelve `true` si todos pasan.
 */
export function reportContrast(findings: readonly ContrastFinding[]): boolean {
  const failures = findings.filter((finding) => !finding.passes);
  for (const failure of failures) {
    console.error(
      `✗ [${failure.scheme}] ${failure.foreground} sobre ${failure.background}: ` +
        `${failure.ratio.toFixed(2)}:1 (mínimo ${failure.minimum}:1)`,
    );
  }
  writeInfo(`Contraste WCAG AA: ${findings.length - failures.length}/${findings.length} pares cumplen.`);
  return failures.length === 0;
}

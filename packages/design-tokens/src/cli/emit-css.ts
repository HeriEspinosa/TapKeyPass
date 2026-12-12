/**
 * CLI: tema compilado → `dist/tokens.css`.
 *
 * Se ejecuta al final de `build`, sobre el tema ya generado y compilado, para que la hoja
 * de estilos y el módulo TypeScript salgan siempre de la misma fuente.
 * Autor: Ing. Heri Espinosa
 */

import { auditContrast } from '../core/contrast.js';
import { emitCss } from '../core/emitters.js';
import { THEME } from '../generated/theme.js';
import { CSS_OUTPUT_PATH, writeGeneratedFile } from '../infrastructure/token-source.js';
import { reportContrast, writeInfo } from './report.js';

if (reportContrast(auditContrast(THEME))) {
  writeGeneratedFile(CSS_OUTPUT_PATH, emitCss(THEME));
  writeInfo('Variables CSS generadas en dist/tokens.css');
} else {
  process.exitCode = 1;
}

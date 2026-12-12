/**
 * CLI: DTCG → `src/generated/theme.ts`.
 *
 * Uso: `pnpm --filter @tapkeypass/design-tokens generate`
 * 1. Lee `tokens/*.tokens.json`.
 * 2. Resuelve alias y valida el tema con Zod.
 * 3. Audita el contraste WCAG AA; si un par falla, termina con código 1 sin escribir nada.
 * 4. Escribe el módulo TypeScript que consumen el móvil, la extensión y la web.
 * Autor: Ing. Heri Espinosa
 */

import { buildThemeFromDtcg } from '../core/build-theme.js';
import { auditContrast } from '../core/contrast.js';
import { emitThemeModule } from '../core/emitters.js';
import {
  GENERATED_THEME_PATH,
  readDtcgSources,
  writeGeneratedFile,
} from '../infrastructure/token-source.js';
import { reportContrast, writeInfo } from './report.js';

const theme = buildThemeFromDtcg(readDtcgSources());

if (reportContrast(auditContrast(theme))) {
  writeGeneratedFile(GENERATED_THEME_PATH, emitThemeModule(theme));
  writeInfo('Tema generado en src/generated/theme.ts');
} else {
  process.exitCode = 1;
}

/**
 * Punto de exportación público de `@tapkeypass/design-tokens`.
 *
 * Las apps importan el tema (`THEME`), los nombres de tokens y las utilidades de contraste.
 * Los emisores y el lector DTCG son herramientas de build y no se exponen aquí.
 * Autor: Ing. Heri Espinosa
 */

export * from './core/token-names.js';
export type { SemanticColors, ThemeTokens } from './core/theme-schema.js';
export {
  auditContrast,
  contrastRatio,
  relativeLuminance,
  CONTRAST_REQUIREMENTS,
  WCAG_AA_NON_TEXT,
  WCAG_AA_TEXT,
  type ContrastFinding,
  type ContrastRequirement,
} from './core/contrast.js';
export { cssVariableName } from './core/emitters.js';
export { THEME } from './generated/theme.js';

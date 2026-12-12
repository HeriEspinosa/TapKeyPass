/**
 * Catálogo cerrado de nombres de tokens de TapKeyPass.
 *
 * Es el contrato público del sistema de diseño: las apps solo pueden pedir estos nombres,
 * de modo que un token mal escrito falla en compilación y no en pantalla. Agregar un nombre
 * aquí obliga a definirlo en ambos esquemas de color de `tokens/semantic.tokens.json`.
 * Autor: Ing. Heri Espinosa
 */

/** Esquemas de color soportados. La marca es nocturna por diseño, pero ambos cumplen WCAG AA. */
export const COLOR_SCHEMES = ['light', 'dark'] as const;
export type ColorScheme = (typeof COLOR_SCHEMES)[number];

/**
 * Colores semánticos. Convención de sufijos:
 * - sin sufijo: relleno sólido o indicador (puntos de estado, barras, bordes destacados).
 * - `Soft`: fondo tintado para chips, avisos y tarjetas.
 * - `Ink`: texto del mismo matiz, legible sobre `surface`, `panel`, `panelElevated` y su `Soft`.
 * - `on*`: texto sobre el relleno sólido correspondiente (botones).
 */
export const SEMANTIC_COLOR_NAMES = [
  'surface',
  'panel',
  'panelElevated',
  'border',
  'ink',
  'muted',
  'brand',
  'brandHover',
  'onBrand',
  'brandSoft',
  'brandInk',
  'signal',
  'info',
  'infoSoft',
  'infoInk',
  'success',
  'successSoft',
  'successInk',
  'warning',
  'warningSoft',
  'warningInk',
  'danger',
  'dangerHover',
  'onDanger',
  'dangerSoft',
  'dangerInk',
  'focus',
  'qrInk',
  'qrPaper',
] as const;
export type SemanticColorName = (typeof SEMANTIC_COLOR_NAMES)[number];

export const FONT_ROLE_NAMES = ['display', 'body', 'mono'] as const;
export type FontRoleName = (typeof FONT_ROLE_NAMES)[number];

export const FONT_WEIGHT_NAMES = ['regular', 'semibold', 'bold'] as const;
export type FontWeightName = (typeof FONT_WEIGHT_NAMES)[number];

export const FONT_SIZE_NAMES = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl', 'display'] as const;
export type FontSizeName = (typeof FONT_SIZE_NAMES)[number];

export const SPACE_NAMES = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'] as const;
export type SpaceName = (typeof SPACE_NAMES)[number];

export const RADIUS_NAMES = ['sm', 'md', 'lg', 'xl', 'full'] as const;
export type RadiusName = (typeof RADIUS_NAMES)[number];

export const DURATION_NAMES = ['fast', 'base', 'slow'] as const;
export type DurationName = (typeof DURATION_NAMES)[number];

export const EASING_NAMES = ['standard', 'emphasized'] as const;
export type EasingName = (typeof EASING_NAMES)[number];

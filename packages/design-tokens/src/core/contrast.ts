/**
 * Auditoría de contraste WCAG 2.2 para los tokens semánticos.
 *
 * `CONTRAST_REQUIREMENTS` declara qué combinaciones texto/fondo usa la interfaz y el mínimo
 * que deben cumplir en AMBOS esquemas de color:
 * - 4.5:1 para texto normal (criterio 1.4.3 AA).
 * - 3:1 para indicadores, bordes de foco y componentes de interfaz (criterio 1.4.11 AA).
 * El build de tokens falla si cualquier par queda por debajo, así un cambio de paleta
 * no puede romper la accesibilidad sin que nadie lo note.
 * Autor: Ing. Heri Espinosa
 */

import type { SemanticColors, ThemeTokens } from './theme-schema.js';
import { COLOR_SCHEMES, type ColorScheme, type SemanticColorName } from './token-names.js';

export const WCAG_AA_TEXT = 4.5;
export const WCAG_AA_NON_TEXT = 3;

export interface ContrastRequirement {
  readonly foreground: SemanticColorName;
  readonly background: SemanticColorName;
  readonly minimum: number;
}

export interface ContrastFinding extends ContrastRequirement {
  readonly scheme: ColorScheme;
  readonly ratio: number;
  readonly passes: boolean;
}

const READING_SURFACES = ['surface', 'panel', 'panelElevated'] as const satisfies readonly SemanticColorName[];
const TEXT_ROLES = [
  'ink',
  'muted',
  'brandInk',
  'infoInk',
  'successInk',
  'warningInk',
  'dangerInk',
] as const satisfies readonly SemanticColorName[];
const TINTED_PAIRS = [
  ['brandInk', 'brandSoft'],
  ['infoInk', 'infoSoft'],
  ['successInk', 'successSoft'],
  ['warningInk', 'warningSoft'],
  ['dangerInk', 'dangerSoft'],
  ['ink', 'brandSoft'],
  ['ink', 'infoSoft'],
  ['ink', 'successSoft'],
  ['ink', 'warningSoft'],
  ['ink', 'dangerSoft'],
] as const satisfies readonly (readonly [SemanticColorName, SemanticColorName])[];
const FILLED_PAIRS = [
  ['onBrand', 'brand'],
  ['onBrand', 'brandHover'],
  ['onDanger', 'danger'],
  ['onDanger', 'dangerHover'],
  ['qrInk', 'qrPaper'],
] as const satisfies readonly (readonly [SemanticColorName, SemanticColorName])[];
const INDICATORS = ['focus', 'brand', 'info', 'success', 'warning', 'danger'] as const satisfies readonly SemanticColorName[];

/** Combinaciones que la interfaz de TapKeyPass usa realmente. */
export const CONTRAST_REQUIREMENTS: readonly ContrastRequirement[] = [
  ...READING_SURFACES.flatMap((background) =>
    TEXT_ROLES.map((foreground) => ({ foreground, background, minimum: WCAG_AA_TEXT })),
  ),
  ...TINTED_PAIRS.map(([foreground, background]) => ({ foreground, background, minimum: WCAG_AA_TEXT })),
  ...FILLED_PAIRS.map(([foreground, background]) => ({ foreground, background, minimum: WCAG_AA_TEXT })),
  ...(['surface', 'panel'] as const).flatMap((background) =>
    INDICATORS.map((foreground) => ({ foreground, background, minimum: WCAG_AA_NON_TEXT })),
  ),
];

function channelToLinear(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** Luminancia relativa WCAG de un color `#RRGGBB`. */
export function relativeLuminance(hex: string): number {
  const match = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex);
  if (!match) {
    throw new Error(`Color inválido para contraste: "${hex}".`);
  }
  const [red, green, blue] = [match[1], match[2], match[3]].map((part) =>
    channelToLinear(Number.parseInt(part ?? '0', 16)),
  );
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
}

/** Razón de contraste WCAG entre dos colores (1 a 21). */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [lighter, darker] = a >= b ? [a, b] : [b, a];
  return (lighter + 0.05) / (darker + 0.05);
}

function auditScheme(scheme: ColorScheme, colors: SemanticColors): ContrastFinding[] {
  return CONTRAST_REQUIREMENTS.map((requirement) => {
    const ratio = contrastRatio(colors[requirement.foreground], colors[requirement.background]);
    return { ...requirement, scheme, ratio, passes: ratio >= requirement.minimum };
  });
}

/** Audita todas las combinaciones requeridas en ambos esquemas de color. */
export function auditContrast(theme: Pick<ThemeTokens, 'color'>): ContrastFinding[] {
  return COLOR_SCHEMES.flatMap((scheme) => auditScheme(scheme, theme.color[scheme]));
}

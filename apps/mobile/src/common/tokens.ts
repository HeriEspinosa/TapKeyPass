/**
 * Tema de TapKeyPass Mobile (marca Dirección B · Llave).
 * Autor: Ing. Heri Espinosa
 *
 * Los valores llegan de @tapkeypass/design-tokens (fuente DTCG auditada contra WCAG AA),
 * la misma fuente que alimenta la extensión y la web. Aquí solo se adaptan a React Native:
 * un objeto por esquema de color, precalculado una vez para que los componentes memoizados
 * reciban siempre la misma referencia mientras el esquema no cambie.
 */

import { THEME, type ColorScheme, type SemanticColors } from '@tapkeypass/design-tokens';

/**
 * Familias tipográficas de la marca tal como las registra `expo-font`. En React Native cada
 * peso es una familia distinta (no se sintetizan pesos), por eso hay una por variante.
 * Las claves coinciden con `BRAND_FONT_ASSETS` (infrastructure/brand-fonts.ts).
 */
export const MOBILE_FONT_FAMILIES = Object.freeze({
  display: 'SpaceGrotesk_700Bold',
  regular: 'IBMPlexSans_400Regular',
  semibold: 'IBMPlexSans_600SemiBold',
  bold: 'IBMPlexSans_700Bold',
  mono: 'IBMPlexMono_500Medium',
} as const);

export type MobileFontRole = keyof typeof MOBILE_FONT_FAMILIES;
export type MobileFontFamily = (typeof MOBILE_FONT_FAMILIES)[MobileFontRole];

export interface MobileTheme {
  readonly scheme: ColorScheme;
  readonly colors: SemanticColors;
  readonly spacing: typeof THEME.space;
  readonly radius: typeof THEME.radius;
  readonly fontSize: typeof THEME.fontSize;
  readonly fonts: typeof MOBILE_FONT_FAMILIES;
  /** Tamaño táctil mínimo de la marca (WCAG 2.5.8). */
  readonly touchTarget: number;
}

function createMobileTheme(scheme: ColorScheme): MobileTheme {
  return Object.freeze({
    scheme,
    colors: THEME.color[scheme],
    spacing: THEME.space,
    radius: THEME.radius,
    fontSize: THEME.fontSize,
    fonts: MOBILE_FONT_FAMILIES,
    touchTarget: THEME.touchTarget.min,
  });
}

export const MOBILE_THEMES: Readonly<Record<ColorScheme, MobileTheme>> = Object.freeze({
  light: createMobileTheme('light'),
  dark: createMobileTheme('dark'),
});

/**
 * Traduce el esquema que reporta el sistema al tema de la marca. La marca es nocturna:
 * si el sistema no informa preferencia, se usa el modo oscuro.
 */
export function resolveMobileTheme(systemScheme: string | null | undefined): MobileTheme {
  return systemScheme === 'light' ? MOBILE_THEMES.light : MOBILE_THEMES.dark;
}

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

export interface MobileTheme {
  readonly scheme: ColorScheme;
  readonly colors: SemanticColors;
  readonly spacing: typeof THEME.space;
  readonly radius: typeof THEME.radius;
  readonly fontSize: typeof THEME.fontSize;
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

/**
 * Pruebas del tema de TapKeyPass Mobile (marca Dirección B · Llave).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica que el móvil consume la misma fuente de tokens que la extensión y la web,
 * que sigue el modo claro u oscuro del sistema y que la marca es nocturna por defecto.
 */

import { contrastRatio, THEME } from '@tapkeypass/design-tokens';
import { describe, expect, it } from 'vitest';
import { MOBILE_FONT_FAMILIES, MOBILE_THEMES, resolveMobileTheme } from '../common/tokens.js';

describe('Tema móvil', () => {
  it('sigue el esquema del sistema y usa oscuro cuando no hay preferencia', () => {
    expect(resolveMobileTheme('light')).toBe(MOBILE_THEMES.light);
    expect(resolveMobileTheme('dark')).toBe(MOBILE_THEMES.dark);
    expect(resolveMobileTheme(null)).toBe(MOBILE_THEMES.dark);
    expect(resolveMobileTheme(undefined)).toBe(MOBILE_THEMES.dark);
    expect(resolveMobileTheme('unspecified')).toBe(MOBILE_THEMES.dark);
  });

  it('toma los colores de @tapkeypass/design-tokens sin copiarlos', () => {
    expect(MOBILE_THEMES.dark.colors).toBe(THEME.color.dark);
    expect(MOBILE_THEMES.light.colors).toBe(THEME.color.light);
    expect(MOBILE_THEMES.dark.spacing).toBe(THEME.space);
  });

  it('el texto de los botones es legible sobre su relleno en ambos esquemas', () => {
    for (const theme of Object.values(MOBILE_THEMES)) {
      expect(contrastRatio(theme.colors.onBrand, theme.colors.brand)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(theme.colors.onDanger, theme.colors.danger)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('respeta el tamaño táctil mínimo de la marca', () => {
    expect(MOBILE_THEMES.dark.touchTarget).toBeGreaterThanOrEqual(44);
  });

  it('usa las tipografías de la marca, una familia por peso', () => {
    expect(MOBILE_THEMES.dark.fonts).toBe(MOBILE_FONT_FAMILIES);
    expect(MOBILE_FONT_FAMILIES.display.startsWith('SpaceGrotesk')).toBe(true);
    expect(MOBILE_FONT_FAMILIES.regular.startsWith('IBMPlexSans')).toBe(true);
    expect(MOBILE_FONT_FAMILIES.mono.startsWith('IBMPlexMono')).toBe(true);
    expect(THEME.font.display[0]).toBe('Space Grotesk');
  });

  it('el tema es inmutable', () => {
    expect(Object.isFrozen(MOBILE_THEMES.dark)).toBe(true);
  });
});

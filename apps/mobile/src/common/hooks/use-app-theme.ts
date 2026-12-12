/**
 * Hooks de tema para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * - `useAppTheme()`: tema activo según el modo claro u oscuro del sistema; se actualiza solo
 *   cuando el usuario cambia la apariencia del teléfono.
 * - `useThemedStyles(createStyles)`: crea la hoja de estilos del componente a partir del tema
 *   y la memoiza; `createStyles` debe declararse fuera del componente (referencia estable).
 */

import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { resolveMobileTheme, type MobileTheme } from '../tokens.js';

export function useAppTheme(): MobileTheme {
  return resolveMobileTheme(useColorScheme());
}

export function useThemedStyles<T>(createStyles: (theme: MobileTheme) => T): T {
  const theme = useAppTheme();
  return useMemo(() => createStyles(theme), [createStyles, theme]);
}

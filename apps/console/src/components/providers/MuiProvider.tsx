'use client';
/**
 * Proveedor de tema de MUI (cliente). El caché de Emotion con el `nonce` de la CSP lo pone el
 * layout (`AppRouterCacheProvider`); aquí solo se aplica el tema de la marca.
 * Autor: Ing. Heri Espinosa
 */
import { ThemeProvider } from '@mui/material/styles';
import type { ReactNode } from 'react';
import { consoleTheme } from '../../common/theme/mui-theme';

export function MuiProvider({ children }: { readonly children: ReactNode }) {
  return <ThemeProvider theme={consoleTheme}>{children}</ThemeProvider>;
}

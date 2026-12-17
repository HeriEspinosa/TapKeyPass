/**
 * Tema de MUI de la consola, construido con los MISMOS tokens que Tailwind (@tapkeypass/design-tokens).
 * Autor: Ing. Heri Espinosa
 *
 * - Paletas clara y oscura a partir de `THEME.color.light` y `THEME.color.dark` (ya auditadas contra
 *   WCAG AA por el paquete de tokens), con variables CSS y cambio por `prefers-color-scheme`
 *   (`colorSchemeSelector: 'media'`): sin script previo y sin parpadeo.
 * - Tipografías de la marca, radio de los tokens y botones sin mayúsculas forzadas.
 * Lo usa solo el proveedor de cliente (`components/providers/MuiProvider.tsx`).
 */
import { createTheme } from '@mui/material/styles';
import { THEME, type SemanticColors } from '@tapkeypass/design-tokens';

/** Lista CSS de familias (entre comillas las que tienen espacios). */
function fontStack(families: readonly string[]): string {
  return families.map((family) => (family.includes(' ') ? `"${family}"` : family)).join(', ');
}

function paletteFor(color: SemanticColors) {
  return {
    primary: { main: color.brand, dark: color.brandHover, contrastText: color.onBrand },
    error: { main: color.danger, dark: color.dangerHover, contrastText: color.onDanger },
    warning: { main: color.warning },
    info: { main: color.info },
    success: { main: color.success },
    background: { default: color.surface, paper: color.panel },
    text: { primary: color.ink, secondary: color.muted },
    divider: color.border,
  };
}

const displayFont = fontStack(THEME.font.display);

export const consoleTheme = createTheme({
  cssVariables: { colorSchemeSelector: 'media' },
  colorSchemes: {
    light: { palette: paletteFor(THEME.color.light) },
    dark: { palette: paletteFor(THEME.color.dark) },
  },
  shape: { borderRadius: THEME.radius.md },
  typography: {
    fontFamily: fontStack(THEME.font.body),
    h1: { fontFamily: displayFont, fontWeight: 700 },
    h2: { fontFamily: displayFont, fontWeight: 700 },
    h3: { fontFamily: displayFont, fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
});

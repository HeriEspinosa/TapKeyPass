/**
 * Design Tokens compartidos para TapKeyPass Mobile (coherentes con la extensión MV3 y WCAG AA).
 * Autor: Ing. Heri Espinosa
 */

export const MOBILE_TOKENS = {
  colors: {
    surface: '#0B1120',
    panel: '#111C33',
    panelElevated: '#172542',
    border: '#253659',
    ink: '#F8FAFC',
    muted: '#94A3B8',
    brand: '#0D9488',
    brandSoft: '#134E4A',
    accent: '#2563EB',
    danger: '#DC2626',
    dangerSoft: '#450A0A',
    warning: '#D97706',
    success: '#059669',
    successSoft: '#064E3B',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 22,
    full: 999,
  },
} as const;

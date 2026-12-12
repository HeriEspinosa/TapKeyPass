/**
 * Emisores del tema: convierten el tema validado en los artefactos que consume cada app.
 *
 * - `emitCss`: variables CSS `--tkp-*` para la extensión (Tailwind v4 `@theme inline`) y la
 *   web (Tailwind + puente MUI). Modo claro por defecto; modo oscuro por
 *   `prefers-color-scheme` o forzado con `data-theme="dark"` en `<html>`.
 * - `emitThemeModule`: módulo TypeScript con el tema como constante para React Native.
 * Autor: Ing. Heri Espinosa
 */

import type { SemanticColors, ThemeTokens } from './theme-schema.js';

export const CSS_VARIABLE_PREFIX = '--tkp';

/** Convierte camelCase en kebab-case: `panelElevated` → `panel-elevated`. */
export function toKebabCase(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** Nombre de la variable CSS de un token, por ejemplo `cssVariableName('color', 'onBrand')`. */
export function cssVariableName(group: string, name: string): string {
  return `${CSS_VARIABLE_PREFIX}-${toKebabCase(group)}-${toKebabCase(name)}`;
}

function quoteFontFamily(family: string): string {
  return /^[a-z-]+$/i.test(family) ? family : `"${family}"`;
}

function colorDeclarations(colors: SemanticColors, indent: string): string[] {
  return Object.entries(colors).map(
    ([name, value]) => `${indent}${cssVariableName('color', name)}: ${value};`,
  );
}

function foundationDeclarations(theme: ThemeTokens, indent: string): string[] {
  const lines: string[] = [];
  for (const [role, stack] of Object.entries(theme.font)) {
    lines.push(`${indent}${cssVariableName('font', role)}: ${stack.map(quoteFontFamily).join(', ')};`);
  }
  for (const [name, weight] of Object.entries(theme.fontWeight)) {
    lines.push(`${indent}${cssVariableName('fontWeight', name)}: ${weight};`);
  }
  const pixelGroups = {
    fontSize: theme.fontSize,
    space: theme.space,
    radius: theme.radius,
    touchTarget: theme.touchTarget,
  } as const;
  for (const [group, values] of Object.entries(pixelGroups)) {
    for (const [name, pixels] of Object.entries(values)) {
      lines.push(`${indent}${cssVariableName(group, name)}: ${pixels}px;`);
    }
  }
  for (const [name, milliseconds] of Object.entries(theme.duration)) {
    lines.push(`${indent}${cssVariableName('duration', name)}: ${milliseconds}ms;`);
  }
  for (const [name, curve] of Object.entries(theme.easing)) {
    lines.push(`${indent}${cssVariableName('easing', name)}: cubic-bezier(${curve.join(', ')});`);
  }
  return lines;
}

const GENERATED_HEADER = [
  'ARCHIVO GENERADO por @tapkeypass/design-tokens a partir de tokens/*.tokens.json.',
  'No editar a mano: cambia la fuente DTCG y ejecuta `pnpm --filter @tapkeypass/design-tokens build`.',
  'Autor: Ing. Heri Espinosa',
];

/** Genera la hoja de variables CSS del tema. */
export function emitCss(theme: ThemeTokens): string {
  const zeroDurations = Object.keys(theme.duration).map(
    (name) => `    ${cssVariableName('duration', name)}: 0ms;`,
  );
  return [
    '/**',
    ...GENERATED_HEADER.map((line) => ` * ${line}`),
    ' */',
    ':root {',
    '  color-scheme: light;',
    ...colorDeclarations(theme.color.light, '  '),
    ...foundationDeclarations(theme, '  '),
    '}',
    '',
    '@media (prefers-color-scheme: dark) {',
    "  :root:not([data-theme='light']) {",
    '    color-scheme: dark;',
    ...colorDeclarations(theme.color.dark, '    '),
    '  }',
    '}',
    '',
    ":root[data-theme='dark'] {",
    '  color-scheme: dark;',
    ...colorDeclarations(theme.color.dark, '  '),
    '}',
    '',
    '@media (prefers-reduced-motion: reduce) {',
    '  :root {',
    ...zeroDurations,
    '  }',
    '}',
    '',
  ].join('\n');
}

/** Genera el módulo TypeScript con el tema como constante tipada. */
export function emitThemeModule(theme: ThemeTokens): string {
  return [
    '/**',
    ...GENERATED_HEADER.map((line) => ` * ${line}`),
    ' */',
    '',
    "import type { ThemeTokens } from '../core/theme-schema.js';",
    '',
    `export const THEME: Readonly<ThemeTokens> = ${JSON.stringify(theme, null, 2)};`,
    '',
  ].join('\n');
}

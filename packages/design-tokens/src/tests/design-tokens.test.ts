/**
 * Pruebas del sistema de tokens de TapKeyPass: lector DTCG, tema generado y accesibilidad.
 * Autor: Ing. Heri Espinosa
 */

import { describe, expect, it } from 'vitest';
import { buildThemeFromDtcg } from '../core/build-theme.js';
import { auditContrast, contrastRatio } from '../core/contrast.js';
import { flattenDtcgDocument, resolveDtcgAliases } from '../core/dtcg.js';
import { cssVariableName, emitCss, emitThemeModule } from '../core/emitters.js';
import { SEMANTIC_COLOR_NAMES } from '../core/token-names.js';
import { THEME } from '../generated/theme.js';
import {
  GENERATED_THEME_PATH,
  readDtcgSources,
  readTextFileNormalized,
} from '../infrastructure/token-source.js';

describe('Lector DTCG', () => {
  it('hereda $type del grupo y resuelve alias encadenados', () => {
    const flat = flattenDtcgDocument({
      palette: { $type: 'color', base: { $value: '#0E1F1B' } },
      color: { $type: 'color', ink: { $value: '{palette.base}' }, text: { $value: '{color.ink}' } },
    });
    const resolved = resolveDtcgAliases(flat);
    expect(resolved.get('color.text')?.value).toBe('#0E1F1B');
    expect(resolved.get('color.text')?.type).toBe('color');
  });

  it('rechaza alias inexistentes, ciclos y tipos incompatibles', () => {
    expect(() =>
      resolveDtcgAliases(flattenDtcgDocument({ c: { $type: 'color', a: { $value: '{c.zz}' } } })),
    ).toThrow(/no existe/);
    expect(() =>
      resolveDtcgAliases(
        flattenDtcgDocument({
          c: { $type: 'color', a: { $value: '{c.b}' }, b: { $value: '{c.a}' } },
        }),
      ),
    ).toThrow(/Ciclo/);
    expect(() =>
      resolveDtcgAliases(
        flattenDtcgDocument({
          c: { $type: 'color', a: { $value: '#FFFFFF' } },
          d: { $type: 'fontWeight', b: { $value: '{c.a}' } },
        }),
      ),
    ).toThrow(/otro tipo/);
  });

  it('exige $type en cada token', () => {
    expect(() => flattenDtcgDocument({ suelto: { $value: 1 } })).toThrow(/no tiene \$type/);
  });
});

describe('Tema generado', () => {
  const sources = readDtcgSources();

  it('el módulo generado está sincronizado con la fuente DTCG', () => {
    const theme = buildThemeFromDtcg(sources);
    expect(readTextFileNormalized(GENERATED_THEME_PATH)).toBe(emitThemeModule(theme));
    expect(THEME).toEqual(theme);
  });

  it('define todos los colores semánticos en ambos esquemas', () => {
    for (const name of SEMANTIC_COLOR_NAMES) {
      expect(THEME.color.light[name]).toMatch(/^#[0-9A-F]{6}$/);
      expect(THEME.color.dark[name]).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('rechaza un tema con un color semántico faltante', () => {
    const broken = structuredClone(sources);
    const semantic = broken.find(
      (doc): doc is { color: { dark: Record<string, unknown> } } =>
        typeof doc === 'object' && doc !== null && 'color' in doc,
    );
    expect(semantic).toBeDefined();
    if (semantic) {
      delete semantic.color.dark['onBrand'];
    }
    expect(() => buildThemeFromDtcg(broken)).toThrow();
  });

  it('conserva la identidad de la Dirección B · Llave', () => {
    expect(THEME.color.dark.surface).toBe('#0E1F1B');
    expect(THEME.color.dark.brand).toBe('#C8F03C');
    expect(THEME.color.light.brand).toBe('#1F6B4A');
    expect(THEME.font.display[0]).toBe('Space Grotesk');
    expect(THEME.font.body[0]).toBe('IBM Plex Sans');
    expect(THEME.font.mono[0]).toBe('IBM Plex Mono');
    expect(THEME.touchTarget.min).toBeGreaterThanOrEqual(44);
  });
});

describe('Accesibilidad WCAG AA', () => {
  it('calcula la razón de contraste según WCAG', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });

  it('todos los pares texto/fondo e indicadores cumplen en ambos esquemas', () => {
    const failures = auditContrast(THEME).filter((finding) => !finding.passes);
    expect(failures).toEqual([]);
  });

  it('detecta una paleta que rompe el contraste', () => {
    const lowContrast = structuredClone(THEME);
    lowContrast.color.dark.muted = '#2E4E45';
    const failures = auditContrast(lowContrast).filter((finding) => !finding.passes);
    expect(failures.some((f) => f.foreground === 'muted' && f.scheme === 'dark')).toBe(true);
  });
});

describe('Emisor CSS', () => {
  const css = emitCss(THEME);

  it('expone variables con prefijo --tkp en kebab-case', () => {
    expect(cssVariableName('color', 'panelElevated')).toBe('--tkp-color-panel-elevated');
    expect(css).toContain('--tkp-color-on-brand: #FFFFFF;');
    expect(css).toContain('--tkp-space-lg: 16px;');
    expect(css).toContain('--tkp-font-display: "Space Grotesk", ui-sans-serif');
  });

  it('respeta prefers-color-scheme, data-theme y movimiento reducido', () => {
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain(":root[data-theme='dark']");
    expect(css).toContain(":root:not([data-theme='light'])");
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('--tkp-duration-fast: 0ms;');
  });
});

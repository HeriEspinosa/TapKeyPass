/**
 * El isotipo que dibuja la consola coincide con la fuente de verdad `design-app/logo/isotipo.svg`
 * y con el que usan la extensión y el sitio público.
 * Autor: Ing. Heri Espinosa
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BRAND_MARK_DOT, BRAND_MARK_OUTLINE_PATH, BRAND_MARK_STROKE_WIDTH } from '../common/constants/brand-mark';

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');

describe('isotipo', () => {
  const source = read('design-app/logo/isotipo.svg');

  it('usa el mismo trazado y grosor que el SVG fuente', () => {
    expect(source).toContain(`d="${BRAND_MARK_OUTLINE_PATH}"`);
    expect(source).toContain(`stroke-width="${BRAND_MARK_STROKE_WIDTH}"`);
  });

  it('usa el mismo punto que el SVG fuente', () => {
    expect(source).toContain(`cx="${BRAND_MARK_DOT.cx}" cy="${BRAND_MARK_DOT.cy}" r="${BRAND_MARK_DOT.r}"`);
  });

  it('coincide con la constante de la extensión y la del sitio público', () => {
    expect(read('apps/web/src/common/constants/brand-mark.ts')).toContain(`'${BRAND_MARK_OUTLINE_PATH}'`);
    expect(read('apps/extension/src/common/brand-mark.ts')).toContain(`'${BRAND_MARK_OUTLINE_PATH}'`);
  });
});

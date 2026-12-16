/**
 * Afirmaciones verificables: cada ruta de evidencia existe en el repositorio y cada afirmación
 * incluye al menos una prueba automática (no solo código).
 * Autor: Ing. Heri Espinosa
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CLAIMS } from '../core/claims';

/** apps/web/src/tests → raíz del monorepo. */
const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

describe('afirmaciones verificables', () => {
  it('todas las rutas de evidencia existen en el repositorio', () => {
    for (const claim of CLAIMS) {
      for (const path of claim.evidence) {
        expect(existsSync(join(REPO_ROOT, path)), `${claim.id}: ${path}`).toBe(true);
      }
    }
  });

  it('cada afirmación se apoya en al menos una prueba automática', () => {
    for (const claim of CLAIMS) {
      expect(
        claim.evidence.some((path) => /\.(test|spec)\.ts$/.test(path)),
        claim.id,
      ).toBe(true);
    }
  });

  it('las rutas son relativas, sin «..» ni barras invertidas', () => {
    for (const claim of CLAIMS) {
      for (const path of claim.evidence) {
        expect(path.startsWith('/') || path.includes('..') || path.includes('\\'), path).toBe(false);
      }
    }
  });
});

/**
 * Vitest del sitio público: prueba el contenido tipado (`src/core`), la paridad de textos es/en,
 * la configuración validada con Zod y los utilitarios de SEO. Las páginas se prueban en
 * navegador real con Playwright (`e2e/web-site.spec.ts`).
 * Autor: Ing. Heri Espinosa
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
  },
});

/**
 * Vitest de la consola: prueba la lógica sin navegador (configuración validada con Zod, CSP,
 * permisos por rol, verificación independiente de la auditoría, cliente del relay con `fetch`
 * simulado y paridad de textos es/en). Las páginas se prueban en navegador real con Playwright
 * (`e2e/console.spec.ts`).
 * Autor: Ing. Heri Espinosa
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
  },
});

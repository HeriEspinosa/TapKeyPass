/**
 * Configuración Vitest con entorno `happy-dom` para probar detección DOM,
 * Shadow DOM, eventos nativos y protección anti-phishing del Content Script.
 * Autor: Ing. Heri Espinosa
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});

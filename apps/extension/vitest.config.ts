/**
 * Configuración Vitest con entorno `happy-dom` para probar detección DOM,
 * Shadow DOM, eventos nativos y protección anti-phishing del Content Script.
 * Autor: Ing. Heri Espinosa
 */
import { defineConfig } from 'vitest/config';
import { profileDefines, resolveBuildProfile } from './build-profile.js';

export default defineConfig({
  // Las pruebas usan siempre el perfil de desarrollo, sin depender del entorno.
  define: profileDefines(resolveBuildProfile({})),
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});

/**
 * Configuración Vite para empaquetar el Service Worker MV3 como módulo ES autónomo.
 * Autor: Ing. Heri Espinosa
 */
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { profileDefines, resolveBuildProfile } from './build-profile.js';

export default defineConfig({
  define: profileDefines(resolveBuildProfile(process.env)),
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    // `public/` ya lo copió el build del Popup (y ajustó el manifiesto al perfil): no se repite.
    copyPublicDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(import.meta.dirname, 'src/infrastructure/service-worker.ts'),
      formats: ['es'],
      fileName: () => 'service-worker.js',
    },
  },
});

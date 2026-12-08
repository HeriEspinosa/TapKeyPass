/**
 * Configuración Vite para empaquetar el Service Worker MV3 como módulo ES autónomo.
 * Autor: Ing. Heri Espinosa
 */
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(import.meta.dirname, 'src/infrastructure/service-worker.ts'),
      formats: ['es'],
      fileName: () => 'service-worker.js',
    },
  },
});

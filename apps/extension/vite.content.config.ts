/**
 * Configuración Vite para empaquetar el Content Script como IIFE autónomo
 * inyectable por `chrome.scripting.executeScript` sin dependencias externas.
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
      entry: resolve(import.meta.dirname, 'src/infrastructure/content-script.ts'),
      name: 'TapKeyPassContentScript',
      formats: ['iife'],
      fileName: () => 'content-script.js',
    },
    rollupOptions: {
      output: {
        extend: false,
      },
    },
  },
});

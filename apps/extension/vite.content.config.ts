/**
 * Configuración Vite para empaquetar el Content Script como IIFE autónomo
 * inyectable por `chrome.scripting.executeScript` sin dependencias externas.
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

/**
 * Configuración Vite para el Popup React + Tailwind v4 de la extensión MV3 TapKeyPass.
 * Autor: Ing. Heri Espinosa
 */
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        popup: resolve(import.meta.dirname, 'index.html'),
      },
    },
  },
});

/**
 * Configuración Vite para el Popup React + Tailwind v4 de la extensión MV3 TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Es la primera compilación de `pnpm build`: vacía `dist/`, copia `public/` (manifiesto e
 * iconos) y ajusta el manifiesto al perfil (desarrollo o tienda, ver `build-profile.ts`).
 */
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { manifestProfilePlugin, profileDefines, resolveBuildProfile } from './build-profile.js';

const profile = resolveBuildProfile(process.env);

export default defineConfig({
  plugins: [react(), tailwindcss(), manifestProfilePlugin(profile, resolve(import.meta.dirname, 'dist'))],
  define: profileDefines(profile),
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

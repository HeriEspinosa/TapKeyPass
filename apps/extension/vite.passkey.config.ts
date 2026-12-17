/**
 * Configuración Vite de los scripts de llaves de acceso (Fase 5b), como IIFE autónomos:
 * - `--mode main`   → `passkey-main.js` (mundo de la página, envuelve `navigator.credentials`).
 * - `--mode bridge` → `passkey-bridge.js` (mundo aislado, habla con el Service Worker).
 * Vite no admite varias entradas IIFE en una misma compilación, por eso se elige con `--mode`.
 * Autor: Ing. Heri Espinosa
 */
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { profileDefines, resolveBuildProfile } from './build-profile.js';

export default defineConfig(({ mode }) => {
  const entry = mode === 'bridge' ? 'passkey-bridge' : 'passkey-main';
  return {
    define: profileDefines(resolveBuildProfile(process.env)),
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      // `public/` ya lo copió el build del Popup (y ajustó el manifiesto al perfil): no se repite.
      copyPublicDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(import.meta.dirname, `src/infrastructure/${entry}.ts`),
        name: entry === 'passkey-bridge' ? 'TapKeyPassPasskeyBridge' : 'TapKeyPassPasskeyMain',
        formats: ['iife'],
        fileName: () => `${entry}.js`,
      },
      rollupOptions: {
        output: {
          extend: false,
        },
      },
    },
  };
});

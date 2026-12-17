/**
 * Perfil de compilación de la extensión: desarrollo o versión de tienda.
 * Autor: Ing. Heri Espinosa
 *
 * - **Desarrollo** (sin variable): relay local `ws://127.0.0.1:8787/ws` y permisos fijos hacia
 *   `localhost` y `127.0.0.1` para el sandbox y las pruebas e2e. Es lo que hace `pnpm build`.
 * - **Tienda** (`TKP_RELAY_URL=wss://relay.tu-dominio/ws pnpm build`): el relay por defecto es esa
 *   URL, que debe ser pública y con TLS (`releaseRelayUrlProblem`), y el manifiesto NO pide
 *   permisos de sitio fijos. La extensión habla con el relay por WebSocket (no necesita permiso
 *   de sitio) y por `fetch` con CORS (el relay responde a los orígenes `chrome-extension://` y
 *   `moz-extension://` de `RELAY_ALLOWED_ORIGINS`).
 *
 * El perfil llega al código como dos constantes de compilación (`define` de Vite), declaradas en
 * `src/build-env.d.ts` y leídas solo en `src/common/build-flags.ts`.
 */

import { releaseRelayUrlProblem } from '@tapkeypass/shared-types';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

export const RELAY_URL_ENV = 'TKP_RELAY_URL';
export const DEVELOPMENT_RELAY_URL = 'ws://127.0.0.1:8787/ws';
/** Permisos fijos del sandbox local: solo existen en el perfil de desarrollo. */
export const LOCAL_SANDBOX_HOST_PERMISSIONS: readonly string[] = ['http://127.0.0.1/*', 'http://localhost/*'];

export interface ExtensionBuildProfile {
  readonly kind: 'development' | 'release';
  readonly defaultRelayUrl: string;
  /** `true`: permisos y scripts del sandbox local (`localhost`). */
  readonly localSandbox: boolean;
}

/** Lee el perfil del entorno; detiene la compilación si la URL de tienda no es válida. */
export function resolveBuildProfile(env: Readonly<Record<string, string | undefined>>): ExtensionBuildProfile {
  const raw = env[RELAY_URL_ENV]?.trim();
  if (!raw) {
    return { kind: 'development', defaultRelayUrl: DEVELOPMENT_RELAY_URL, localSandbox: true };
  }
  const problem = releaseRelayUrlProblem(raw);
  if (problem) {
    throw new Error(`${RELAY_URL_ENV} no sirve para una versión de tienda (${problem}): use wss:// y un dominio público.`);
  }
  return { kind: 'release', defaultRelayUrl: raw, localSandbox: false };
}

/** Constantes de compilación para `define` de Vite (y de Vitest). */
export function profileDefines(profile: ExtensionBuildProfile): Record<string, string> {
  return {
    __TKP_DEFAULT_RELAY_URL__: JSON.stringify(profile.defaultRelayUrl),
    __TKP_LOCAL_SANDBOX__: JSON.stringify(profile.localSandbox),
  };
}

/** Manifiesto ajustado al perfil: en tienda desaparecen los permisos fijos del sandbox local. */
export function manifestForProfile(manifest: Readonly<Record<string, unknown>>, profile: ExtensionBuildProfile): Record<string, unknown> {
  if (profile.localSandbox) {
    return { ...manifest };
  }
  const { host_permissions: hostPermissions, ...rest } = manifest;
  const kept = Array.isArray(hostPermissions)
    ? hostPermissions.filter((pattern) => typeof pattern === 'string' && !LOCAL_SANDBOX_HOST_PERMISSIONS.includes(pattern))
    : [];
  return kept.length > 0 ? { ...rest, host_permissions: kept } : rest;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Plugin de Vite: reescribe `dist/manifest.json` (copiado de `public/`) según el perfil. */
export function manifestProfilePlugin(profile: ExtensionBuildProfile, outDir: string): Plugin {
  return {
    name: 'tapkeypass-manifest-profile',
    apply: 'build',
    closeBundle() {
      if (profile.localSandbox) {
        return;
      }
      const path = resolve(outDir, 'manifest.json');
      const manifest: unknown = JSON.parse(readFileSync(path, 'utf8'));
      if (!isJsonObject(manifest)) {
        throw new Error('dist/manifest.json no es un objeto JSON.');
      }
      writeFileSync(path, `${JSON.stringify(manifestForProfile(manifest, profile), null, 2)}\n`);
    },
  };
}

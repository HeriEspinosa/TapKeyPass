/**
 * Pruebas del perfil de compilación de la extensión (desarrollo o tienda).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica que:
 * - Sin `TKP_RELAY_URL` se compila para desarrollo: relay local y sandbox en `localhost`.
 * - Con una URL pública `wss://` se compila para tienda y el manifiesto pierde los permisos fijos
 *   hacia `localhost` y `127.0.0.1` sin tocar nada más.
 * - Una URL insegura o local detiene la compilación de tienda.
 * - Las pruebas reciben el perfil de desarrollo (constantes de `build-flags`).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEVELOPMENT_RELAY_URL,
  manifestForProfile,
  profileDefines,
  resolveBuildProfile,
} from '../../build-profile.js';
import { DEFAULT_RELAY_URL, LOCAL_SANDBOX_ENABLED } from '../common/build-flags.js';

const SOURCE_MANIFEST: Record<string, unknown> = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../public/manifest.json'), 'utf8'),
);

describe('perfil de compilación', () => {
  it('sin TKP_RELAY_URL compila para desarrollo con el relay local', () => {
    expect(resolveBuildProfile({})).toEqual({ kind: 'development', defaultRelayUrl: DEVELOPMENT_RELAY_URL, localSandbox: true });
    expect(resolveBuildProfile({ TKP_RELAY_URL: '  ' }).kind).toBe('development');
  });

  it('con un relay público wss:// compila para tienda', () => {
    expect(resolveBuildProfile({ TKP_RELAY_URL: 'wss://relay.ejemplo.com/ws' })).toEqual({
      kind: 'release',
      defaultRelayUrl: 'wss://relay.ejemplo.com/ws',
      localSandbox: false,
    });
  });

  it.each(['ws://relay.ejemplo.com/ws', 'wss://localhost:8787/ws', 'wss://192.168.1.25/ws', 'relay.ejemplo.com'])(
    'detiene la compilación de tienda con %s',
    (url) => {
      expect(() => resolveBuildProfile({ TKP_RELAY_URL: url })).toThrow('TKP_RELAY_URL');
    },
  );

  it('el manifiesto de tienda no pide permisos fijos hacia localhost; el de desarrollo queda igual', () => {
    const release = manifestForProfile(SOURCE_MANIFEST, resolveBuildProfile({ TKP_RELAY_URL: 'wss://relay.ejemplo.com/ws' }));
    expect(release).not.toHaveProperty('host_permissions');
    expect(JSON.stringify(release)).not.toMatch(/localhost|127\.0\.0\.1/);
    expect(release['optional_host_permissions']).toEqual(SOURCE_MANIFEST['optional_host_permissions']);
    expect(release['permissions']).toEqual(SOURCE_MANIFEST['permissions']);

    expect(manifestForProfile(SOURCE_MANIFEST, resolveBuildProfile({}))).toEqual(SOURCE_MANIFEST);
  });

  it('las constantes de compilación llegan al código con el perfil de desarrollo en las pruebas', () => {
    expect(profileDefines(resolveBuildProfile({}))).toEqual({
      __TKP_DEFAULT_RELAY_URL__: JSON.stringify(DEVELOPMENT_RELAY_URL),
      __TKP_LOCAL_SANDBOX__: 'true',
    });
    expect(DEFAULT_RELAY_URL).toBe(DEVELOPMENT_RELAY_URL);
    expect(LOCAL_SANDBOX_ENABLED).toBe(true);
  });
});

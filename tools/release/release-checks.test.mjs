/**
 * Pruebas de las comprobaciones de publicación (se ejecutan con `node --test`).
 * Autor: Ing. Heri Espinosa
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseManifestProblem, versionProblems } from './release-checks.mjs';

test('un manifiesto de tienda no pide permisos hacia localhost ni 127.0.0.1', () => {
  assert.equal(releaseManifestProblem({ permissions: ['storage'], optional_host_permissions: ['https://*/*'] }), null);
  assert.match(releaseManifestProblem({ host_permissions: ['http://127.0.0.1/*', 'http://localhost/*'] }), /TKP_RELAY_URL/);
  assert.match(releaseManifestProblem({ host_permissions: ['https://relay.ejemplo.com/*', 'http://localhost/*'] }), /localhost/);
});

test('todas las piezas deben declarar la misma versión semántica', () => {
  const same = [
    { source: 'package.json', version: '1.0.0' },
    { source: 'manifest.json', version: '1.0.0' },
  ];
  assert.deepEqual(versionProblems(same), []);
  assert.equal(versionProblems([...same, { source: 'app.config.ts', version: '1.0.1' }]).length, 1);
  assert.equal(versionProblems([{ source: 'x', version: '1.0' }]).length, 1);
});

test('la etiqueta debe ser v<versión> o un candidato v<versión>-rc.N', () => {
  const versions = [{ source: 'package.json', version: '1.0.0' }];
  assert.deepEqual(versionProblems(versions, 'v1.0.0'), []);
  assert.deepEqual(versionProblems(versions, 'v1.0.0-rc.3'), []);
  for (const tag of ['1.0.0', 'v1.0.1', 'v1.0.0-beta', 'v1x0x0', 'v1.0.0-rc.']) {
    assert.equal(versionProblems(versions, tag).length, 1, tag);
  }
});

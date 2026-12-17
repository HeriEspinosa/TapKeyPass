/**
 * Pruebas de la comprobación de licencias (se ejecutan con `node --test`, sin dependencias).
 * Autor: Ing. Heri Espinosa
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentLicense, incompatibleComponents, isCompatibleExpression } from './licenses.mjs';

test('admite licencias permisivas y copyleft compatibles con la AGPL', () => {
  for (const id of ['MIT', 'ISC', 'Apache-2.0', 'BSD-3-Clause', 'MPL-2.0', 'LGPL-3.0-or-later', 'AGPL-3.0-or-later']) {
    assert.equal(isCompatibleExpression(id), true, id);
  }
});

test('OR elige la compatible; AND exige todas', () => {
  assert.equal(isCompatibleExpression('(BSD-3-Clause OR GPL-2.0)'), true);
  assert.equal(isCompatibleExpression('Apache-2.0 AND MIT'), true);
  assert.equal(isCompatibleExpression('MIT AND GPL-2.0-only'), false);
});

test('rechaza licencias incompatibles, propietarias o ausentes', () => {
  for (const id of ['GPL-2.0-only', 'SSPL-1.0', 'BUSL-1.1', 'UNLICENSED', 'Commons-Clause', '']) {
    assert.equal(isCompatibleExpression(id), false, id || '(vacía)');
  }
});

test('lee las licencias de un SBOM CycloneDX', () => {
  const bom = {
    components: [
      { name: 'ok', version: '1.0.0', licenses: [{ license: { id: 'MIT' } }] },
      { name: 'doble', version: '1.0.0', licenses: [{ expression: '(MIT OR CC0-1.0)' }] },
      { name: 'mala', version: '2.0.0', licenses: [{ license: { id: 'SSPL-1.0' } }] },
      { name: 'sin', version: '0.1.0' },
    ],
  };
  assert.equal(componentLicense(bom.components[1]), '(MIT OR CC0-1.0)');
  assert.deepEqual(incompatibleComponents(bom), ['mala@2.0.0: SSPL-1.0', 'sin@0.1.0: (sin licencia)']);
});

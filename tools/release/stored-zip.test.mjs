/**
 * Pruebas del ZIP reproducible (`node --test`): mismos bytes con distinto orden de entrada,
 * CRC-32 estándar y un archivo que el descompresor del sistema puede leer.
 * Autor: Ing. Heri Espinosa
 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { crc32, createStoredZip } from './stored-zip.mjs';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('CRC-32 estándar (vector «123456789» → CBF43926)', () => {
  assert.equal(crc32(Buffer.from('123456789')).toString(16), 'cbf43926');
});

test('el mismo contenido da los mismos bytes aunque cambie el orden', () => {
  const a = { path: 'manifest.json', data: Buffer.from('{"v":1}') };
  const b = { path: 'assets/app.js', data: Buffer.from('console.log(1)') };
  assert.equal(sha(createStoredZip([a, b])), sha(createStoredZip([b, a])));
  assert.notEqual(sha(createStoredZip([a])), sha(createStoredZip([a, b])));
});

test('estructura ZIP válida: firmas, número de entradas y nombres', () => {
  const zip = createStoredZip([{ path: 'ñ/archivo.txt', data: Buffer.from('hola') }]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 1);
  assert.ok(zip.includes(Buffer.from('ñ/archivo.txt', 'utf8')));
  assert.throws(() => createStoredZip([{ path: '\\malo', data: Buffer.alloc(0) }]));
});

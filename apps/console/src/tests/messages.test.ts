/**
 * Paridad de los textos de la consola: español e inglés deben tener exactamente las mismas claves,
 * ningún texto vacío y los mismos marcadores ICU (`{date}`, `{days}`…) en cada clave.
 * Autor: Ing. Heri Espinosa
 */
import { describe, expect, it } from 'vitest';
import en from '../common/i18n/messages/en.json';
import es from '../common/i18n/messages/es.json';

interface Tree {
  readonly [key: string]: string | Tree;
}

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      entries.set(path, value);
    } else {
      for (const [childPath, childValue] of flatten(value, path)) {
        entries.set(childPath, childValue);
      }
    }
  }
  return entries;
}

/** Nombres de argumentos ICU de primer nivel: `{date}`, `{days, plural, …}` → date, days. */
function placeholders(message: string): string[] {
  return [...message.matchAll(/\{(\w+)(?:,|\})/g)].map((match) => match[1] ?? '').sort();
}

const spanish = flatten(es);
const english = flatten(en);

describe('textos de la consola (es/en)', () => {
  it('tienen exactamente las mismas claves', () => {
    expect([...english.keys()].sort()).toEqual([...spanish.keys()].sort());
  });

  it('no tienen textos vacíos', () => {
    for (const [key, value] of [...spanish, ...english]) {
      expect(value.trim(), key).not.toBe('');
    }
  });

  it('usan los mismos marcadores ICU en cada clave', () => {
    for (const [key, value] of spanish) {
      expect(placeholders(english.get(key) ?? ''), key).toEqual(placeholders(value));
    }
  });

  it('escriben siempre «TapKeyPass» con la grafía de la marca', () => {
    for (const [key, value] of [...spanish, ...english]) {
      expect(/tap\s?key\s?pass/i.test(value) ? /TapKeyPass/.test(value) : true, key).toBe(true);
    }
  });
});

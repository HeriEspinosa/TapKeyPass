/**
 * Lector mínimo del formato DTCG (Design Tokens Community Group).
 *
 * Proceso:
 * 1. `flattenDtcgDocument` recorre grupos y tokens; un token es cualquier nodo con `$value`
 *    y hereda el `$type` del grupo más cercano.
 * 2. `resolveDtcgAliases` sustituye referencias `{grupo.token}` por el valor final,
 *    detectando referencias inexistentes y ciclos.
 * Ambos pasos tratan la entrada como `unknown` y la validan con type guards y Zod.
 * Autor: Ing. Heri Espinosa
 */

import { z } from 'zod';

export const DTCG_TOKEN_TYPES = [
  'color',
  'dimension',
  'duration',
  'fontFamily',
  'fontWeight',
  'cubicBezier',
] as const;
export type DtcgTokenType = (typeof DTCG_TOKEN_TYPES)[number];

const DtcgTokenTypeSchema = z.enum(DTCG_TOKEN_TYPES);

export interface FlatDtcgToken {
  /** Ruta con puntos, por ejemplo `color.dark.surface`. */
  readonly path: string;
  readonly type: DtcgTokenType;
  readonly value: unknown;
  readonly description?: string;
}

const ALIAS_PATTERN = /^\{([^{}]+)\}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Aplana un documento DTCG en una lista de tokens con su ruta completa.
 * Lanza un error descriptivo si un token no tiene tipo resoluble.
 */
export function flattenDtcgDocument(document: unknown): FlatDtcgToken[] {
  if (!isRecord(document)) {
    throw new Error('El documento DTCG debe ser un objeto JSON.');
  }
  const tokens: FlatDtcgToken[] = [];
  walkGroup(document, [], undefined, tokens);
  return tokens;
}

function walkGroup(
  group: Record<string, unknown>,
  pathSegments: readonly string[],
  inheritedType: DtcgTokenType | undefined,
  out: FlatDtcgToken[],
): void {
  const ownType = group['$type'] === undefined ? inheritedType : DtcgTokenTypeSchema.parse(group['$type']);

  for (const [key, child] of Object.entries(group)) {
    if (key.startsWith('$')) {
      continue;
    }
    if (!isRecord(child)) {
      throw new Error(`Nodo DTCG inválido en "${[...pathSegments, key].join('.')}".`);
    }
    const childPath = [...pathSegments, key];

    if ('$value' in child) {
      const childType =
        child['$type'] === undefined ? ownType : DtcgTokenTypeSchema.parse(child['$type']);
      if (!childType) {
        throw new Error(`El token "${childPath.join('.')}" no tiene $type propio ni heredado.`);
      }
      const description = child['$description'];
      out.push({
        path: childPath.join('.'),
        type: childType,
        value: child['$value'],
        ...(typeof description === 'string' ? { description } : {}),
      });
    } else {
      walkGroup(child, childPath, ownType, out);
    }
  }
}

/**
 * Resuelve los alias `{ruta}` de una lista de tokens (posiblemente de varios archivos).
 * Devuelve un mapa ruta → token con el valor final.
 */
export function resolveDtcgAliases(tokens: readonly FlatDtcgToken[]): Map<string, FlatDtcgToken> {
  const byPath = new Map<string, FlatDtcgToken>();
  for (const token of tokens) {
    if (byPath.has(token.path)) {
      throw new Error(`Token DTCG duplicado: "${token.path}".`);
    }
    byPath.set(token.path, token);
  }

  const resolved = new Map<string, FlatDtcgToken>();

  const resolveValue = (token: FlatDtcgToken, visiting: readonly string[]): unknown => {
    const match = typeof token.value === 'string' ? ALIAS_PATTERN.exec(token.value) : null;
    if (!match?.[1]) {
      return token.value;
    }
    const targetPath = match[1];
    if (visiting.includes(targetPath)) {
      throw new Error(`Ciclo de alias DTCG: ${[...visiting, targetPath].join(' → ')}.`);
    }
    const target = byPath.get(targetPath);
    if (!target) {
      throw new Error(`El token "${token.path}" referencia "${targetPath}", que no existe.`);
    }
    if (target.type !== token.type) {
      throw new Error(
        `El token "${token.path}" (${token.type}) referencia "${targetPath}" de otro tipo (${target.type}).`,
      );
    }
    return resolveValue(target, [...visiting, targetPath]);
  };

  for (const token of tokens) {
    resolved.set(token.path, { ...token, value: resolveValue(token, [token.path]) });
  }
  return resolved;
}

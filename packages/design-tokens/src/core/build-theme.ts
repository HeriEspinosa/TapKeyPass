/**
 * Construcción del tema TapKeyPass a partir de documentos DTCG.
 *
 * Proceso:
 * 1. Aplana y resuelve alias de todos los documentos (`dtcg.ts`).
 * 2. Descarta el grupo `palette`: es materia prima y no forma parte del contrato público.
 * 3. Normaliza cada valor según su `$type` (dimensiones → número en px, duraciones → ms).
 * 4. Reconstruye el árbol y lo valida con `ThemeTokensSchema` (estricto).
 * Autor: Ing. Heri Espinosa
 */

import { z } from 'zod';
import { flattenDtcgDocument, resolveDtcgAliases, type FlatDtcgToken } from './dtcg.js';
import { ThemeTokensSchema, type ThemeTokens } from './theme-schema.js';

/** Grupos raíz que existen solo como materia prima para los alias. */
const PRIVATE_ROOT_GROUPS = new Set(['palette']);

const DimensionValueSchema = z.strictObject({ value: z.number(), unit: z.literal('px') });
const DurationValueSchema = z.strictObject({ value: z.number(), unit: z.literal('ms') });
const HexInputSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

function normalizeTokenValue(token: FlatDtcgToken): unknown {
  switch (token.type) {
    case 'color':
      return HexInputSchema.parse(token.value).toUpperCase();
    case 'dimension':
      return DimensionValueSchema.parse(token.value).value;
    case 'duration':
      return DurationValueSchema.parse(token.value).value;
    case 'fontFamily':
      return typeof token.value === 'string' ? [token.value] : z.array(z.string()).parse(token.value);
    case 'fontWeight':
      return z.number().int().parse(token.value);
    case 'cubicBezier':
      return z.tuple([z.number(), z.number(), z.number(), z.number()]).parse(token.value);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assignPath(target: Record<string, unknown>, segments: readonly string[], value: unknown): void {
  let cursor = target;
  segments.forEach((segment, index) => {
    if (index === segments.length - 1) {
      cursor[segment] = value;
      return;
    }
    const next = cursor[segment];
    if (isRecord(next)) {
      cursor = next;
    } else {
      const created: Record<string, unknown> = {};
      cursor[segment] = created;
      cursor = created;
    }
  });
}

/**
 * Construye y valida el tema a partir de uno o más documentos DTCG ya parseados.
 * Lanza un error con la ruta del token cuando un valor no cumple su tipo.
 */
export function buildThemeFromDtcg(documents: readonly unknown[]): ThemeTokens {
  const flat = documents.flatMap((document) => flattenDtcgDocument(document));
  const resolved = resolveDtcgAliases(flat);
  const tree: Record<string, unknown> = {};

  for (const token of resolved.values()) {
    const segments = token.path.split('.');
    if (PRIVATE_ROOT_GROUPS.has(segments[0] ?? '')) {
      continue;
    }
    try {
      assignPath(tree, segments, normalizeTokenValue(token));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Valor inválido en el token "${token.path}" (${token.type}): ${reason}`, {
        cause: error,
      });
    }
  }

  return ThemeTokensSchema.parse(tree);
}

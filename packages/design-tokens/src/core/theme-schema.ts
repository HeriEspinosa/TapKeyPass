/**
 * Esquema Zod del tema resuelto de TapKeyPass.
 *
 * El tema es el resultado de resolver los archivos DTCG (alias incluidos) y normalizar las
 * dimensiones a números en píxeles o milisegundos. Usa objetos estrictos: una clave de más
 * o de menos en la fuente DTCG rompe el build en vez de producir un tema incompleto.
 * Autor: Ing. Heri Espinosa
 */

import { z } from 'zod';
import {
  DURATION_NAMES,
  EASING_NAMES,
  FONT_ROLE_NAMES,
  FONT_SIZE_NAMES,
  FONT_WEIGHT_NAMES,
  RADIUS_NAMES,
  SEMANTIC_COLOR_NAMES,
  SPACE_NAMES,
} from './token-names.js';

/** Color sRGB en hexadecimal de 6 dígitos y mayúsculas (#RRGGBB). */
export const HexColorSchema = z.string().regex(/^#[0-9A-F]{6}$/, 'Color hex #RRGGBB en mayúsculas');

const PositiveNumberSchema = z.number().finite().nonnegative();

export const SemanticColorsSchema = z.record(z.enum(SEMANTIC_COLOR_NAMES), HexColorSchema);

export const ThemeTokensSchema = z.strictObject({
  color: z.strictObject({
    light: SemanticColorsSchema,
    dark: SemanticColorsSchema,
  }),
  font: z.record(z.enum(FONT_ROLE_NAMES), z.array(z.string().min(1)).min(2)),
  fontWeight: z.record(z.enum(FONT_WEIGHT_NAMES), z.number().int().min(100).max(900)),
  fontSize: z.record(z.enum(FONT_SIZE_NAMES), PositiveNumberSchema),
  space: z.record(z.enum(SPACE_NAMES), PositiveNumberSchema),
  radius: z.record(z.enum(RADIUS_NAMES), PositiveNumberSchema),
  duration: z.record(z.enum(DURATION_NAMES), PositiveNumberSchema),
  easing: z.record(
    z.enum(EASING_NAMES),
    z.tuple([z.number(), z.number(), z.number(), z.number()]),
  ),
  touchTarget: z.strictObject({ min: PositiveNumberSchema }),
});

export type SemanticColors = z.infer<typeof SemanticColorsSchema>;
export type ThemeTokens = z.infer<typeof ThemeTokensSchema>;

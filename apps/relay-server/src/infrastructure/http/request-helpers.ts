/**
 * Utilidades comunes de las rutas HTTP del relay (administración y organizaciones).
 * Autor: Ing. Heri Espinosa
 *
 * - `parseOrReject` valida con Zod y traduce cualquier fallo a `VALIDATION_ERROR` (HTTP 400) sin
 *   devolver el detalle del esquema.
 * - `bearerToken` extrae el token de `Authorization: Bearer <token>` (cadena vacía si no hay).
 */

import { TapKeyPassError } from '@tapkeypass/shared-types';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';

const BEARER_PREFIX = 'Bearer ';

export function parseOrReject<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new TapKeyPassError('VALIDATION_ERROR', 'La solicitud no cumple el contrato.');
  }
  return parsed.data;
}

export function bearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization;
  return header?.startsWith(BEARER_PREFIX) ? header.slice(BEARER_PREFIX.length).trim() : '';
}

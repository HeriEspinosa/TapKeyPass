/**
 * Configuración validada por Zod del servidor Relay WebSocket Zero-Knowledge.
 * Autor: Ing. Heri Espinosa
 *
 * Todas las opciones provienen de variables de entorno con valores seguros por defecto
 * para desarrollo local y validación estricta en el arranque (fail-fast).
 */

import { MAILBOX, SECURITY_LIMITS } from '@tapkeypass/shared-types';
import { z } from 'zod';

const RelayConfigSchema = z.object({
  host: z.string().min(1).default('127.0.0.1'),
  port: z.coerce.number().int().min(0).max(65_535).default(8787),
  allowedOrigins: z
    .string()
    .default('chrome-extension://*,http://localhost:5173,https://tapkeypass.local')
    .transform((raw) =>
      raw
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
    ),
  maxFrameBytes: z.coerce
    .number()
    .int()
    .min(4_096)
    .max(262_144)
    .default(SECURITY_LIMITS.MAX_RELAY_FRAME_BYTES),
  sessionTtlMs: z.coerce
    .number()
    .int()
    .min(30_000)
    .max(86_400_000)
    .default(SECURITY_LIMITS.DEFAULT_SESSION_TTL_MS),
  pairingTtlMs: z.coerce
    .number()
    .int()
    .min(15_000)
    .max(300_000)
    .default(SECURITY_LIMITS.PAIRING_QR_MAX_TTL_MS),
  rateLimitMax: z.coerce.number().int().min(10).max(5_000).default(120),
  rateLimitWindowMs: z.coerce.number().int().min(1_000).max(3_600_000).default(60_000),
  wsMaxMessagesPerWindow: z.coerce.number().int().min(10).max(1_000).default(90),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Cadena de conexión PostgreSQL del buzón. Sin ella, el buzón usa memoria (solo desarrollo). */
  databaseUrl: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL debe ser una URL postgres://')
    .optional(),
  mailboxItemTtlMs: z.coerce.number().int().min(3_600_000).max(30 * 86_400_000).default(MAILBOX.ITEM_TTL_MS),
  mailboxMaxPending: z.coerce.number().int().min(10).max(1_000).default(MAILBOX.MAX_PENDING_PER_DEVICE),
  mailboxPurgeIntervalMs: z.coerce.number().int().min(10_000).max(86_400_000).default(600_000),
  /** Avisos push sin contenido vía Expo. Desactivados por defecto en instalaciones propias. */
  pushEnabled: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  expoAccessToken: z.string().min(1).optional(),
});

export type RelayConfig = z.infer<typeof RelayConfigSchema>;

export function loadRelayConfig(env: NodeJS.ProcessEnv = process.env): RelayConfig {
  return RelayConfigSchema.parse({
    host: env['RELAY_HOST'],
    port: env['RELAY_PORT'],
    allowedOrigins: env['RELAY_ALLOWED_ORIGINS'],
    maxFrameBytes: env['RELAY_MAX_FRAME_BYTES'],
    sessionTtlMs: env['RELAY_SESSION_TTL_MS'],
    pairingTtlMs: env['RELAY_PAIRING_TTL_MS'],
    rateLimitMax: env['RELAY_RATE_LIMIT_MAX'],
    rateLimitWindowMs: env['RELAY_RATE_LIMIT_WINDOW_MS'],
    wsMaxMessagesPerWindow: env['RELAY_WS_MAX_MESSAGES_PER_WINDOW'],
    logLevel: env['RELAY_LOG_LEVEL'],
    databaseUrl: env['DATABASE_URL'] || undefined,
    mailboxItemTtlMs: env['RELAY_MAILBOX_ITEM_TTL_MS'],
    mailboxMaxPending: env['RELAY_MAILBOX_MAX_PENDING'],
    mailboxPurgeIntervalMs: env['RELAY_MAILBOX_PURGE_INTERVAL_MS'],
    pushEnabled: env['RELAY_PUSH_ENABLED'],
    expoAccessToken: env['EXPO_ACCESS_TOKEN'] || undefined,
  });
}

/**
 * Verifica si un encabezado HTTP `Origin` coincide con la lista blanca configurada.
 * Los clientes móviles nativos (React Native) normalmente no envían `Origin`, lo cual se permite;
 * los clientes navegador/extensión deben coincidir con un origen autorizado.
 */
export function isOriginAllowed(
  originHeader: string | undefined,
  allowedOrigins: readonly string[],
): boolean {
  if (!originHeader) {
    return true;
  }

  for (const pattern of allowedOrigins) {
    if (pattern === originHeader) {
      return true;
    }
    if (pattern.endsWith('*')) {
      const prefix = pattern.slice(0, -1);
      if (originHeader.startsWith(prefix)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Configuración validada por Zod del servidor Relay WebSocket Zero-Knowledge.
 * Autor: Ing. Heri Espinosa
 *
 * Todas las opciones provienen de variables de entorno con valores seguros por defecto
 * para desarrollo local y validación estricta en el arranque (fail-fast).
 *
 * Fase 7a: plan por defecto del relay, proxies de confianza y políticas de instalaciones propias
 * (`RELAY_POLICY_*`). Una política mal escrita detiene el arranque: nunca se ignora en silencio.
 */

import {
  MAILBOX,
  PlanIdSchema,
  RELAY_POLICY_LIMITS,
  SECURITY_LIMITS,
  WeekdaySchema,
  type AccessHours,
  PROJECT,
} from '@tapkeypass/shared-types';
import { isIP } from 'node:net';
import { z } from 'zod';

/** Lista separada por comas → elementos sin espacios ni vacíos. */
const commaList = z
  .string()
  .default('')
  .transform((raw) =>
    raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

const booleanFlag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

/** Red en notación CIDR (`10.0.0.0/8`, `2001:db8::/32`) o una IP suelta. */
export interface NetworkRange {
  readonly address: string;
  readonly prefix: number;
  readonly family: 'ipv4' | 'ipv6';
}

export function parseNetworkRange(raw: string): NetworkRange | null {
  const [address = '', prefixText] = raw.split('/');
  const version = isIP(address);
  if (version === 0) {
    return null;
  }
  const family = version === 4 ? 'ipv4' : 'ipv6';
  const maxPrefix = version === 4 ? 32 : 128;
  if (prefixText === undefined) {
    return { address, prefix: maxPrefix, family };
  }
  if (!/^\d{1,3}$/.test(prefixText)) {
    return null;
  }
  const prefix = Number(prefixText);
  return prefix <= maxPrefix ? { address, prefix, family } : null;
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const ACCESS_HOURS = /^(([01]\d|2[0-3]):[0-5]\d)-(([01]\d|2[0-3]):[0-5]\d)$/;

const RelayConfigSchema = z.object({
  host: z.string().min(1).default('127.0.0.1'),
  port: z.coerce.number().int().min(0).max(65_535).default(8787),
  allowedOrigins: z
    .string()
    .default('chrome-extension://*,moz-extension://*,http://localhost:5173,https://tapkeypass.local')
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
  /**
   * Proxies cuya cabecera X-Forwarded-For se acepta para conocer la IP real del cliente.
   * Por defecto solo redes locales (el Caddy del docker-compose); nunca «cualquiera», porque la
   * IP decide la lista de redes permitidas y el límite de tasa.
   */
  trustedProxies: commaList.transform((list) => (list.length > 0 ? list : ['loopback', 'linklocal', 'uniquelocal'])),
  /** Plan que el relay aplica a todos sus dispositivos (Fase 7a; por organización en la 7b). */
  defaultPlan: PlanIdSchema.default('enterprise'),
  policyAllowedNetworks: commaList.pipe(
    z.array(z.string().refine((value) => parseNetworkRange(value) !== null, 'Red CIDR no válida')),
  ),
  policyAccessHours: z
    .string()
    .regex(ACCESS_HOURS, 'Formato HH:MM-HH:MM')
    .refine((value) => value.slice(0, 5) !== value.slice(6), 'La franja no puede empezar y terminar a la misma hora')
    .optional(),
  policyAccessDays: commaList.pipe(z.array(WeekdaySchema)),
  policyTimeZone: z.string().default('UTC').refine(isValidTimeZone, 'Zona horaria IANA no válida'),
  policyDeviceApproval: booleanFlag,
  policyMaxDevices: z.coerce.number().int().min(1).max(10_000_000).optional(),
  policyRequireKem1024: booleanFlag,
  policyMaxAutoLockSeconds: z.coerce
    .number()
    .int()
    .min(RELAY_POLICY_LIMITS.MIN_AUTO_LOCK_MS / 1_000)
    .max(RELAY_POLICY_LIMITS.MAX_AUTO_LOCK_MS / 1_000)
    .optional(),
  /** SHA-256 (hex) del token de administración. Sin él, la API de administración no existe. */
  adminTokenSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/, 'RELAY_ADMIN_TOKEN_SHA256 debe ser un SHA-256 en hexadecimal')
    .optional(),
  /**
   * Código fuente de ESTA instalación (licencia AGPL, sección 13). Por defecto, el repositorio
   * oficial; quien despliegue una versión modificada debe poner aquí la dirección de su código.
   */
  sourceUrl: z.url({ protocol: /^https$/ }).default(PROJECT.SOURCE_URL),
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
    trustedProxies: env['RELAY_TRUSTED_PROXIES'],
    defaultPlan: env['RELAY_DEFAULT_PLAN'] || undefined,
    policyAllowedNetworks: env['RELAY_POLICY_ALLOWED_NETWORKS'],
    policyAccessHours: env['RELAY_POLICY_ACCESS_HOURS'] || undefined,
    policyAccessDays: env['RELAY_POLICY_ACCESS_DAYS'],
    policyTimeZone: env['RELAY_POLICY_TIMEZONE'] || undefined,
    policyDeviceApproval: env['RELAY_POLICY_DEVICE_APPROVAL'] || undefined,
    policyMaxDevices: env['RELAY_POLICY_MAX_DEVICES'] || undefined,
    policyRequireKem1024: env['RELAY_POLICY_REQUIRE_KEM1024'] || undefined,
    policyMaxAutoLockSeconds: env['RELAY_POLICY_MAX_AUTO_LOCK_SECONDS'] || undefined,
    adminTokenSha256: env['RELAY_ADMIN_TOKEN_SHA256']?.toLowerCase() || undefined,
    sourceUrl: env['RELAY_SOURCE_URL'] || undefined,
  });
}

/** Franja horaria configurada (`RELAY_POLICY_ACCESS_HOURS`), o `null` si no hay restricción. */
export function accessHoursFromConfig(config: RelayConfig): AccessHours | null {
  const match = config.policyAccessHours ? ACCESS_HOURS.exec(config.policyAccessHours) : null;
  if (!match?.[1] || !match[3]) {
    return null;
  }
  return {
    start: match[1],
    end: match[3],
    timeZone: config.policyTimeZone,
    days: config.policyAccessDays.length > 0 ? config.policyAccessDays : [...WeekdaySchema.options],
  };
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

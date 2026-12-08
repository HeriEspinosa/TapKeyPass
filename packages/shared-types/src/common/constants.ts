/**
 * Constantes globales del protocolo criptográfico y de sincronización de TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Centraliza límites de seguridad, ventanas temporales anti-replay y algoritmos soportados
 * para garantizar coherencia absoluta entre móvil, extensión MV3 y servidor relay.
 */

export const PROTOCOL_VERSION = 1 as const;

export const PAIRING_URI_PREFIX = 'tkp://pair?d=' as const;

export const VAULT_BACKUP_FORMAT = 'tapkeypass-vault-v1' as const;

export const CRYPTO_ALGORITHMS = {
  KEM_HYBRID: 'ML-KEM-768+X25519+HKDF-SHA256',
  AEAD_PRIMARY: 'XCHACHA20-POLY1305',
  AEAD_FALLBACK: 'AES-256-GCM',
  KDF_VAULT: 'ARGON2ID',
} as const;

export type AeadAlgorithm =
  | typeof CRYPTO_ALGORITHMS.AEAD_PRIMARY
  | typeof CRYPTO_ALGORITHMS.AEAD_FALLBACK;

export const SECURITY_LIMITS = {
  /** Duración máxima de validez de un código QR de emparejamiento (90 segundos). */
  PAIRING_QR_TTL_MS: 90_000,
  /** Límite absoluto permitido para un QR recibido desde el exterior (120 segundos). */
  PAIRING_QR_MAX_TTL_MS: 120_000,
  /** Ventana temporal máxima aceptada para mensajes E2EE antes de rechazarlos por anti-replay. */
  ANTI_REPLAY_WINDOW_MS: 30_000,
  /** Desfase futuro máximo tolerado por pequeñas diferencias de reloj entre dispositivos. */
  MAX_CLOCK_SKEW_MS: 5_000,
  /** Tamaño máximo en bytes de una trama recibida por el servidor relay. */
  MAX_RELAY_FRAME_BYTES: 65_536,
  /** Cantidad máxima de identificadores de mensaje retenidos en la caché anti-replay. */
  ANTI_REPLAY_CACHE_MAX_SIZE: 2_048,
  /** Tiempo de vida por defecto de una sesión activa en el relay (30 minutos). */
  DEFAULT_SESSION_TTL_MS: 1_800_000,
  /** Tiempo tras el cual el resaltado visual del content script se limpia automáticamente. */
  HIGHLIGHT_AUTO_CLEAR_MS: 30_000,
  /** Tiempo de bloqueo automático por inactividad de la bóveda móvil (2 minutos). */
  VAULT_AUTO_LOCK_MS: 120_000,
} as const;

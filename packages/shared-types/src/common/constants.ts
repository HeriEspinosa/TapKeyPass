/**
 * Constantes globales del protocolo criptográfico y de sincronización de TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Centraliza límites de seguridad, ventanas temporales anti-replay y algoritmos soportados
 * para garantizar coherencia absoluta entre móvil, extensión MV3 y servidor relay.
 */

/**
 * Versión 2 del protocolo: introduce agilidad criptográfica (suite KEM negociada y fijada
 * en el código QR, el transcript del handshake y la derivación HKDF).
 */
export const PROTOCOL_VERSION = 2 as const;

export const PAIRING_URI_PREFIX = 'tkp://pair?d=' as const;

export const VAULT_BACKUP_FORMAT = 'tapkeypass-vault-v1' as const;

/** Formato `.tkpv` de la bóveda v2 (espacios + tipos de elemento). Los respaldos v1 se siguen importando. */
export const VAULT_BACKUP_FORMAT_V2 = 'tapkeypass-vault-v2' as const;

export const VAULT_BACKUP_FORMATS = [VAULT_BACKUP_FORMAT, VAULT_BACKUP_FORMAT_V2] as const;

export type VaultBackupFormat = (typeof VAULT_BACKUP_FORMATS)[number];

/** Formato del sobre local de la bóveda v2 (jerarquía Clave Raíz → Claves de Espacio → elementos). */
export const SEALED_VAULT_V2_FORMAT = 'tapkeypass-sealed-vault-v2' as const;

/**
 * Límites de la bóveda v2. Acotan el tamaño del documento para que un archivo manipulado
 * no pueda provocar consumo excesivo de memoria al descifrarlo.
 */
export const VAULT_LIMITS = {
  MAX_WORKSPACES: 64,
  MAX_ITEMS: 10_000,
  WORKSPACE_KEY_BYTES: 32,
} as const;

/** Parámetros del panel de salud de la bóveda. */
export const VAULT_HEALTH = {
  /** Una contraseña sin cambios durante más días que este umbral se considera antigua. */
  STALE_PASSWORD_DAYS: 365,
  /** Puntuación zxcvbn (0–4) igual o inferior a este valor se considera débil. */
  WEAK_SCORE_MAX: 2,
} as const;

/**
 * Registro de suites de intercambio de claves híbrido post-cuántico (patrón Strategy).
 *
 * - `TKP-KEM1024-X25519`: ML-KEM-1024 (NIST FIPS 203, categoría 5) + X25519. Suite por defecto.
 * - `TKP-KEM768-X25519`: ML-KEM-768 (NIST FIPS 203, categoría 3) + X25519. Compatibilidad.
 *
 * Ambas combinan el secreto post-cuántico con X25519 dentro de HKDF-SHA256, por lo que el canal
 * permanece confidencial mientras al menos uno de los dos esquemas resista al atacante.
 */
export const KEM_SUITES = {
  HYBRID_1024: 'TKP-KEM1024-X25519',
  HYBRID_768: 'TKP-KEM768-X25519',
} as const;

export type KemSuiteId = (typeof KEM_SUITES)[keyof typeof KEM_SUITES];

export const KEM_SUITE_IDS = [KEM_SUITES.HYBRID_1024, KEM_SUITES.HYBRID_768] as const;

export const DEFAULT_KEM_SUITE: KemSuiteId = KEM_SUITES.HYBRID_1024;

export interface KemSuiteDescriptor {
  /** Nombre legible para mostrar en la interfaz (sin traducir: son nombres de estándares). */
  readonly displayName: string;
  /** Categoría de seguridad NIST del componente post-cuántico. */
  readonly nistCategory: 3 | 5;
  /** Tamaño exacto en bytes de la clave pública ML-KEM. */
  readonly mlKemPublicKeyBytes: number;
  /** Tamaño exacto en bytes del texto cifrado (encapsulación) ML-KEM. */
  readonly mlKemCiphertextBytes: number;
}

export const KEM_SUITE_DESCRIPTORS: Readonly<Record<KemSuiteId, KemSuiteDescriptor>> = {
  [KEM_SUITES.HYBRID_1024]: {
    displayName: 'ML-KEM-1024 + X25519',
    nistCategory: 5,
    mlKemPublicKeyBytes: 1_568,
    mlKemCiphertextBytes: 1_568,
  },
  [KEM_SUITES.HYBRID_768]: {
    displayName: 'ML-KEM-768 + X25519',
    nistCategory: 3,
    mlKemPublicKeyBytes: 1_184,
    mlKemCiphertextBytes: 1_088,
  },
};

/**
 * Longitud exacta en caracteres de un buffer codificado en Base64URL sin relleno.
 */
export function base64UrlLengthOf(byteLength: number): number {
  return Math.ceil((byteLength * 4) / 3);
}

/**
 * Identidad de largo plazo de cada dispositivo: firma híbrida ML-DSA-87 (NIST FIPS 204,
 * categoría 5) + Ed25519. Una firma solo es válida si AMBAS verifican.
 * Las dos claves se derivan de una única semilla de 32 bytes, que es lo único que se custodia.
 */
export const DEVICE_IDENTITY = {
  SIGNATURE_SUITE: 'TKP-SIG-MLDSA87-ED25519',
  SEED_BYTES: 32,
  ML_DSA_PUBLIC_KEY_BYTES: 2_592,
  ML_DSA_SIGNATURE_BYTES: 4_627,
  ED25519_PUBLIC_KEY_BYTES: 32,
  ED25519_SIGNATURE_BYTES: 64,
  /** El código de seguridad se muestra como 6 grupos de 5 dígitos (≈ 99 bits). */
  SAFETY_CODE_GROUPS: 6,
  SAFETY_CODE_GROUP_DIGITS: 5,
  /** Antigüedad máxima de una oferta firmada de reconexión sin QR. */
  RECONNECT_OFFER_MAX_AGE_MS: 120_000,
} as const;

export const CRYPTO_ALGORITHMS = {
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
  /** Tiempo tras el cual se borra del portapapeles una contraseña o código copiado (30 s). */
  CLIPBOARD_CLEAR_MS: 30_000,
} as const;

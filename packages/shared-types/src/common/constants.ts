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

/**
 * Buzón cifrado del relay (Fase 4). El relay guarda sobres opacos que no puede leer;
 * estos límites acotan su tamaño, su vida útil y la ventana de las credenciales temporales.
 */
export const MAILBOX = {
  /** Suite única de los sobres sellados y de las prekeys de largo plazo. */
  ENVELOPE_SUITE: 'TKP-KEM1024-X25519',
  /** Cada dispositivo publica una prekey KEM nueva al menos cada 30 días. */
  PREKEY_TTL_MS: 30 * 86_400_000,
  /** Un sobre sin recoger se borra a los 14 días. */
  ITEM_TTL_MS: 14 * 86_400_000,
  /** Tamaño máximo del texto cifrado de un sobre (256 KiB). */
  MAX_ENVELOPE_CIPHERTEXT_BYTES: 262_144,
  /** Sobres pendientes máximos por destinatario (cuota anti-abuso). */
  MAX_PENDING_PER_DEVICE: 200,
  /** Vida del reto de autenticación (un solo uso). */
  CHALLENGE_TTL_MS: 60_000,
  /** Vida del token opaco de acceso al buzón (se guarda como hash en el servidor). */
  TOKEN_TTL_MS: 15 * 60_000,
  /** Tamaño máximo del respaldo de recuperación (sobre de la bóveda + clave envuelta). */
  MAX_RECOVERY_BYTES: 8 * 1_048_576,
  /** Bytes del identificador de prekey (SHA-256 truncado). */
  PREKEY_ID_BYTES: 16,
  /** Bytes del identificador y de la clave de autorización del respaldo de recuperación. */
  RECOVERY_ID_BYTES: 16,
  RECOVERY_AUTH_KEY_BYTES: 32,
  /** Bytes del token opaco de acceso. */
  TOKEN_BYTES: 32,
} as const;

/**
 * Sincronía entre teléfonos y espacios compartidos (Fase 4b). Todo viaja en sobres sellados
 * del buzón; estos límites acotan las tarjetas de contacto, los miembros y los lotes de cambios.
 */
export const SYNC = {
  /** Vida de una tarjeta de contacto (QR para vincular un teléfono o recibir un espacio). */
  CONTACT_CARD_TTL_MS: 10 * 60_000,
  /** Bytes del código de un solo uso que viaja en el QR (nunca pasa por el relay). */
  CONTACT_CODE_BYTES: 16,
  /** Teléfonos vinculados a la misma bóveda, contando este. */
  MAX_LINKED_PHONES: 8,
  /** Dispositivos miembros de un espacio compartido. */
  MAX_WORKSPACE_MEMBERS: 32,
  /** Tamaño objetivo de un lote de cambios antes de cifrarlo (cabe holgado en un sobre de 256 KiB). */
  CHANGESET_TARGET_BYTES: 160 * 1_024,
  /** Elementos por lote (tope duro, además del tamaño). */
  MAX_CHANGESET_ITEMS: 2_000,
  /** Lápidas de borrado que se recuerdan para que un cambio viejo no resucite un elemento. */
  MAX_TOMBSTONES: 5_000,
  TOMBSTONE_TTL_MS: 30 * 86_400_000,
  /** La clave anterior de un espacio se conserva lo que dura un sobre sin recoger. */
  PREVIOUS_KEY_TTL_MS: 14 * 86_400_000,
} as const;

/**
 * Llaves de acceso (passkeys) con el teléfono como autenticador WebAuthn (Fase 5b).
 * El teléfono solo firma con ES256 (ECDSA P-256 + SHA-256), el algoritmo que acepta
 * prácticamente cualquier sitio. Los límites mantienen cada petición muy por debajo del tamaño
 * máximo de una trama cifrada del relay.
 */
export const WEBAUTHN = {
  /** Identificador COSE de ES256. */
  ALG_ES256: -7,
  /** AAGUID propio de TapKeyPass: permite al sitio mostrar qué gestor guarda la llave. */
  AAGUID: '876cf6f6-e489-4159-b0d7-7554415baa72',
  /** Bytes aleatorios del identificador de cada llave nueva. */
  CREDENTIAL_ID_BYTES: 32,
  MIN_CHALLENGE_BYTES: 16,
  MAX_CHALLENGE_BYTES: 256,
  MAX_USER_ID_BYTES: 64,
  /** Tamaño máximo aceptado de un identificador de llave ajeno (listas de permitidas/excluidas). */
  MAX_CREDENTIAL_ID_BYTES: 255,
  MAX_CREDENTIAL_IDS: 32,
  /** Ventana para que el usuario decida en el teléfono (acotada a lo que pidió el sitio). */
  MIN_TIMEOUT_MS: 30_000,
  MAX_TIMEOUT_MS: 120_000,
} as const;

/** Formato del respaldo de recuperación guardado (opcionalmente) en el buzón. */
export const RECOVERY_BACKUP_FORMAT = 'tapkeypass-recovery-v1' as const;

/** Listas de palabras BIP-39 admitidas para el código de recuperación de 24 palabras. */
export const RECOVERY_WORDLISTS = ['es', 'en'] as const;
export type RecoveryWordlist = (typeof RECOVERY_WORDLISTS)[number];


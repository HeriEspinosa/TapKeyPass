/**
 * Puertos (Clean Architecture) del buzón cifrado del relay.
 * Autor: Ing. Heri Espinosa
 *
 * El núcleo solo conoce estas interfaces; las implementaciones viven en `infrastructure/`
 * (PostgreSQL con Prisma en producción, memoria en desarrollo y pruebas).
 * Todos los instantes se expresan en milisegundos desde época (UTC).
 */

import type {
  DeviceApproval,
  DeviceIdentityPublic,
  DevicePlatform,
  MailboxItemKind,
  RecoveryBackup,
  SealedEnvelope,
  SignedKemPrekey,
} from '@tapkeypass/shared-types';

export interface DeviceRecord {
  readonly deviceId: string;
  readonly accountId: string;
  readonly platform: DevicePlatform;
  readonly identity: DeviceIdentityPublic;
  readonly prekey: SignedKemPrekey;
  readonly pushToken: string | null;
  readonly createdAt: number;
  readonly lastSeenAt: number;
  readonly revokedAt: number | null;
  /** Fase 7a: con la política de aprobación, un dispositivo nuevo queda `pending`. */
  readonly approval: DeviceApproval;
}

export interface DeviceListFilter {
  readonly approval?: DeviceApproval;
  readonly includeRevoked: boolean;
  readonly limit: number;
}

export interface DeviceRepository {
  findById: (deviceId: string) => Promise<DeviceRecord | null>;
  /** Varios dispositivos de una vez (los que no existen se omiten). Fase 7b: vistas de miembros. */
  findMany: (deviceIds: readonly string[]) => Promise<DeviceRecord[]>;
  /** Crea la cuenta anónima y su primer dispositivo. */
  create: (record: DeviceRecord) => Promise<void>;
  updatePrekey: (deviceId: string, prekey: SignedKemPrekey) => Promise<void>;
  updatePushToken: (deviceId: string, pushToken: string | null) => Promise<void>;
  touch: (deviceId: string, nowMs: number) => Promise<void>;
  markRevoked: (deviceId: string, nowMs: number) => Promise<void>;
  /**
   * Borra el dispositivo y su cuenta anónima (con sus sobres). Supresión voluntaria: a diferencia
   * de `markRevoked`, no queda ningún registro del dispositivo en el relay.
   */
  erase: (deviceId: string) => Promise<void>;
  /** Dispositivos no dados de baja (para `RELAY_POLICY_MAX_DEVICES`). */
  countActive: () => Promise<number>;
  /** Listado para la administración, del más reciente al más antiguo. */
  list: (filter: DeviceListFilter) => Promise<DeviceRecord[]>;
  setApproval: (deviceId: string, approval: DeviceApproval) => Promise<void>;
}

export interface ChallengeRecord {
  readonly challengeId: string;
  readonly deviceId: string;
  readonly nonceB64: string;
  readonly expiresAt: number;
}

export interface ChallengeRepository {
  save: (challenge: ChallengeRecord) => Promise<void>;
  /** Devuelve y borra el reto en una sola operación (un solo uso). */
  consume: (challengeId: string) => Promise<ChallengeRecord | null>;
  purgeExpired: (nowMs: number) => Promise<number>;
}

export interface AccessTokenRepository {
  save: (tokenHash: string, deviceId: string, expiresAt: number) => Promise<void>;
  /** Identificador del dispositivo dueño del token vigente, o `null`. */
  findDevice: (tokenHash: string, nowMs: number) => Promise<string | null>;
  revokeAllForDevice: (deviceId: string) => Promise<void>;
  purgeExpired: (nowMs: number) => Promise<number>;
}

export interface MailboxItemRecord {
  readonly id: string;
  readonly recipientDeviceId: string;
  readonly senderDeviceId: string;
  readonly kind: MailboxItemKind;
  readonly envelope: SealedEnvelope;
  readonly sizeBytes: number;
  readonly receivedAt: number;
  readonly expiresAt: number;
}

export interface MailboxRepository {
  countPending: (recipientDeviceId: string, nowMs: number) => Promise<number>;
  /** Guarda el sobre; devuelve `false` si ese `envelopeId` ya existía (entrega idempotente). */
  deposit: (item: MailboxItemRecord) => Promise<boolean>;
  listPending: (recipientDeviceId: string, nowMs: number, limit: number) => Promise<MailboxItemRecord[]>;
  /** Borra solo los sobres de ese destinatario; devuelve cuántos borró. */
  acknowledge: (recipientDeviceId: string, ids: readonly string[]) => Promise<number>;
  deleteAllFor: (recipientDeviceId: string) => Promise<void>;
  purgeExpired: (nowMs: number) => Promise<number>;
}

export interface StoredRecoveryBackup {
  readonly authKeyHash: string;
  readonly backup: RecoveryBackup;
}

export interface RecoveryRepository {
  find: (recoveryId: string) => Promise<StoredRecoveryBackup | null>;
  upsert: (recoveryId: string, authKeyHash: string, backup: RecoveryBackup, sizeBytes: number, nowMs: number) => Promise<void>;
  delete: (recoveryId: string) => Promise<void>;
}

/** Aviso push sin contenido: solo dice que hay algo pendiente en el buzón. */
export interface PushNotifierPort {
  notifyPending: (pushToken: string) => Promise<void>;
}

export interface MailboxRuntimePort {
  now: () => number;
  randomBytes: (length: number) => Uint8Array;
  randomUuid: () => string;
}

export interface MailboxRepositories {
  readonly devices: DeviceRepository;
  readonly challenges: ChallengeRepository;
  readonly tokens: AccessTokenRepository;
  readonly mailbox: MailboxRepository;
  readonly recovery: RecoveryRepository;
}

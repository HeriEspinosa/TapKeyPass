/**
 * Casos de uso del buzón cifrado zero-knowledge (núcleo del relay, sin Fastify ni Prisma).
 * Autor: Ing. Heri Espinosa
 *
 * Casos de uso:
 * - `registerDevice`: alta (o re-alta idempotente) con prueba de posesión de la identidad.
 * - `issueChallenge` / `authenticate`: reto de un solo uso firmado → token opaco de 15 minutos,
 *   guardado como hash SHA-256.
 * - `updatePrekey`, `lookupPrekey`, `setPushToken`.
 * - `depositItem`, `fetchPending`, `acknowledge`: sobres sellados con cuota por destinatario.
 * - `revokeSelf`: el dispositivo se da de baja y se borran sus sobres y tokens.
 * - `purgeExpired`: limpieza periódica de sobres, retos y tokens caducados.
 * - Respaldo de recuperación sin cuenta (`putRecovery`, `getRecovery`, `deleteRecovery`).
 *
 * Reglas de seguridad:
 * - El relay verifica firmas de identidad (registro, reto, prekey y sobre), pero nunca descifra.
 * - Un reto pedido para un dispositivo inexistente se responde igual (sin oráculo de existencia).
 * - Un respaldo inexistente y una clave de autorización incorrecta dan el mismo error.
 *
 * Fase 7a (políticas y planes):
 * - Con `deviceApproval`, un dispositivo nuevo queda `pending`: no obtiene token, no recibe
 *   sobres y nadie puede consultar su prekey hasta que un administrador lo apruebe.
 * - Con `maxDevices`, el alta se rechaza (`POLICY_DENIED`) al llegar al máximo.
 * - Los sobres y la subida del respaldo exigen la función de plan correspondiente
 *   (`PLAN_FEATURE_UNAVAILABLE`). Revocar, salir de un espacio, autenticarse, darse de baja y
 *   descargar o borrar el respaldo propio nunca dependen del plan.
 *
 * Salida a tiendas (derecho de supresión):
 * - `eraseSelf`: el dispositivo pide que el relay lo olvide. Sale de su organización, se borran
 *   sus sobres y sus tokens, y después su registro y su cuenta anónima. No queda nada suyo.
 * - La subida del respaldo admite el token del teléfono: así el plan es el de ESE teléfono
 *   (Plus individual) y no solo el plan por defecto del relay.
 *
 * Fase 7b (organizaciones):
 * - El plan sale de la organización del remitente (`PlanResolverPort`).
 * - Un lector (`viewer`) no puede depositar los tipos de sobre de `ORG_ROLE_BLOCKED_KINDS`
 *   (invitar a un espacio o entregar su clave): `ORG_PERMISSION_DENIED`.
 */

import {
  challengeSigningPayload,
  constantTimeEqual,
  decodeBase64Url,
  encodeBase64Url,
  hashSha256,
  identityFingerprint,
  registrationSigningPayload,
  utf8ToBytes,
  verifyEnvelopeSignature,
  verifyHybridSignature,
  verifyKemPrekey,
} from '@tapkeypass/shared-crypto';
import {
  MAILBOX,
  MAILBOX_KIND_FEATURE,
  ORG_ROLE_BLOCKED_KINDS,
  RECOVERY_UPLOAD_FEATURE,
  SECURITY_LIMITS,
  TapKeyPassError,
  planIncludes,
  type AuthenticateRequest,
  type AuthenticateResponse,
  type ChallengeResponse,
  type DeviceApproval,
  type DeviceRegistrationRequest,
  type PendingItem,
  type PrekeyLookupResponse,
  type RecoveryBackup,
  type RecoveryLocator,
  type SealedEnvelope,
  type PlanFeatureId,
  type SignedKemPrekey,
} from '@tapkeypass/shared-types';
import type { DeviceMembershipPort, PlanResolverPort } from '../policy/plan-resolver.js';
import type {
  DeviceRecord,
  MailboxRepositories,
  MailboxRuntimePort,
  PushNotifierPort,
} from './ports.js';

/** Margen para la fecha de una registración firmada o de un sobre recién creado. */
const FRESHNESS_WINDOW_MS = 5 * 60_000;

export interface MailboxServiceOptions {
  readonly itemTtlMs: number;
  readonly maxPendingPerDevice: number;
  /** Los dispositivos nuevos quedan pendientes hasta que un administrador los apruebe. */
  readonly deviceApproval: boolean;
  /** Máximo de dispositivos activos en el relay (`null`: sin límite). */
  readonly maxDevices: number | null;
}

export interface MailboxServiceDeps {
  readonly repositories: MailboxRepositories;
  readonly runtime: MailboxRuntimePort;
  readonly push: PushNotifierPort;
  readonly plans: PlanResolverPort;
  readonly membership: DeviceMembershipPort;
  readonly options: MailboxServiceOptions;
  /** Registro de errores no críticos (p. ej. un aviso push que falló). */
  readonly onBackgroundError?: (error: unknown) => void;
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

function sha256Hex(bytes: Uint8Array): string {
  return toHex(hashSha256(bytes));
}

function authFailed(message: string): TapKeyPassError {
  return new TapKeyPassError('MAILBOX_AUTH_FAILED', message);
}

/**
 * Baja de un dispositivo: deja de recibir sobres, se borran los pendientes y sus tokens dejan de
 * valer. La comparten la baja voluntaria y la de la administración.
 */
export async function revokeDeviceData(repositories: MailboxRepositories, deviceId: string, nowMs: number): Promise<void> {
  await repositories.devices.markRevoked(deviceId, nowMs);
  await repositories.mailbox.deleteAllFor(deviceId);
  await repositories.tokens.revokeAllForDevice(deviceId);
}

export class MailboxService {
  private readonly deps: MailboxServiceDeps;

  public constructor(deps: MailboxServiceDeps) {
    this.deps = deps;
  }

  private get repos(): MailboxRepositories {
    return this.deps.repositories;
  }

  private now(): number {
    return this.deps.runtime.now();
  }

  // ───────────────────────────── Dispositivos ─────────────────────────────

  /** Alta (o re-alta) del dispositivo; devuelve si queda aprobado o pendiente de aprobación. */
  public async registerDevice(request: DeviceRegistrationRequest): Promise<DeviceApproval> {
    const nowMs = this.now();
    if (Math.abs(nowMs - request.requestedAt) > FRESHNESS_WINDOW_MS) {
      throw new TapKeyPassError('VALIDATION_ERROR', 'La solicitud de registro está fuera de plazo.');
    }
    const { signature, ...unsigned } = request;
    if (!verifyHybridSignature(request.identity, 'mailbox-register', registrationSigningPayload(unsigned), signature)) {
      throw authFailed('La firma del registro no es válida.');
    }
    if (!verifyKemPrekey(request.prekey, request.identity, nowMs)) {
      throw authFailed('La prekey no está firmada por la identidad del dispositivo o caducó.');
    }

    const existing = await this.repos.devices.findById(request.deviceId);
    if (existing) {
      if (existing.revokedAt !== null) {
        throw new TapKeyPassError('DEVICE_NOT_TRUSTED', 'Este dispositivo fue dado de baja.');
      }
      if (identityFingerprint(existing.identity) !== identityFingerprint(request.identity)) {
        throw authFailed('Ese identificador ya pertenece a otra identidad.');
      }
      await this.repos.devices.updatePrekey(request.deviceId, request.prekey);
      await this.repos.devices.touch(request.deviceId, nowMs);
      return existing.approval;
    }

    const { maxDevices, deviceApproval } = this.deps.options;
    if (maxDevices !== null && (await this.repos.devices.countActive()) >= maxDevices) {
      throw new TapKeyPassError('POLICY_DENIED', 'El relay alcanzó el máximo de dispositivos.', { reason: 'device_limit' });
    }
    const approval: DeviceApproval = deviceApproval ? 'pending' : 'approved';
    await this.repos.devices.create({
      deviceId: request.deviceId,
      accountId: this.deps.runtime.randomUuid(),
      platform: request.platform,
      identity: request.identity,
      prekey: request.prekey,
      pushToken: null,
      createdAt: nowMs,
      lastSeenAt: nowMs,
      revokedAt: null,
      approval,
    });
    return approval;
  }

  public async issueChallenge(deviceId: string): Promise<ChallengeResponse> {
    const nowMs = this.now();
    const challenge = {
      challengeId: this.deps.runtime.randomUuid(),
      deviceId,
      nonceB64: encodeBase64Url(this.deps.runtime.randomBytes(32)),
      expiresAt: nowMs + MAILBOX.CHALLENGE_TTL_MS,
    };
    const device = await this.repos.devices.findById(deviceId);
    if (device && device.revokedAt === null) {
      await this.repos.challenges.save(challenge);
    }
    return { challengeId: challenge.challengeId, nonceB64: challenge.nonceB64, expiresAt: challenge.expiresAt };
  }

  public async authenticate(request: AuthenticateRequest): Promise<AuthenticateResponse> {
    const nowMs = this.now();
    const challenge = await this.repos.challenges.consume(request.challengeId);
    if (!challenge || challenge.deviceId !== request.deviceId || challenge.expiresAt <= nowMs) {
      throw authFailed('El reto no existe, ya se usó o caducó.');
    }
    const device = await this.requireActiveDevice(request.deviceId);
    const payload = challengeSigningPayload(challenge.challengeId, challenge.nonceB64, challenge.deviceId);
    if (!verifyHybridSignature(device.identity, 'mailbox-auth', payload, request.signature)) {
      throw authFailed('La firma del reto no es válida.');
    }
    // Solo después de verificar la firma: quien recibe este aviso ya demostró ser el dispositivo.
    if (device.approval !== 'approved') {
      throw new TapKeyPassError('DEVICE_PENDING_APPROVAL', 'Un administrador debe aprobar este dispositivo.');
    }

    const token = encodeBase64Url(this.deps.runtime.randomBytes(MAILBOX.TOKEN_BYTES));
    const expiresAt = nowMs + MAILBOX.TOKEN_TTL_MS;
    await this.repos.tokens.save(sha256Hex(utf8ToBytes(token)), device.deviceId, expiresAt);
    await this.repos.devices.touch(device.deviceId, nowMs);
    return { token, expiresAt };
  }

  /** Resuelve el dispositivo dueño de un token vigente o lanza `MAILBOX_AUTH_FAILED`. */
  public async resolveToken(token: string): Promise<string> {
    const deviceId = await this.repos.tokens.findDevice(sha256Hex(utf8ToBytes(token)), this.now());
    if (!deviceId) {
      throw authFailed('Token inválido o caducado.');
    }
    await this.requireActiveDevice(deviceId);
    return deviceId;
  }

  public async updatePrekey(deviceId: string, prekey: SignedKemPrekey): Promise<void> {
    const device = await this.requireActiveDevice(deviceId);
    if (!verifyKemPrekey(prekey, device.identity, this.now())) {
      throw authFailed('La prekey no está firmada por este dispositivo o caducó.');
    }
    await this.repos.devices.updatePrekey(deviceId, prekey);
  }

  public async lookupPrekey(deviceId: string): Promise<PrekeyLookupResponse> {
    const device = await this.repos.devices.findById(deviceId);
    if (!device || device.revokedAt !== null || device.approval !== 'approved' || device.prekey.expiresAt <= this.now()) {
      throw new TapKeyPassError('DEVICE_NOT_TRUSTED', 'El dispositivo no tiene una prekey vigente.');
    }
    return { deviceId: device.deviceId, identity: device.identity, prekey: device.prekey };
  }

  public async setPushToken(deviceId: string, pushToken: string | null): Promise<void> {
    await this.requireActiveDevice(deviceId);
    await this.repos.devices.updatePushToken(deviceId, pushToken);
  }

  /**
   * Supresión voluntaria: el relay olvida este dispositivo. Primero sale de su organización
   * (queda constancia en la auditoría, sin contenido), luego se borran sus sobres y tokens y por
   * último su registro y su cuenta anónima.
   */
  public async eraseSelf(deviceId: string): Promise<void> {
    await this.requireActiveDevice(deviceId);
    await this.deps.membership.forgetDevice(deviceId);
    await revokeDeviceData(this.repos, deviceId, this.now());
    await this.repos.devices.erase(deviceId);
  }

  // ─────────────────────────────── Buzón ───────────────────────────────

  public async depositItem(senderDeviceId: string, envelope: SealedEnvelope): Promise<{ readonly id: string }> {
    const nowMs = this.now();
    if (envelope.senderDeviceId !== senderDeviceId) {
      throw authFailed('El sobre dice venir de otro dispositivo.');
    }
    if (Math.abs(nowMs - envelope.createdAt) > FRESHNESS_WINDOW_MS + SECURITY_LIMITS.MAX_CLOCK_SKEW_MS) {
      throw new TapKeyPassError('ENVELOPE_INVALID', 'El sobre está fuera de plazo.');
    }
    const sender = await this.requireActiveDevice(senderDeviceId);
    if (!verifyEnvelopeSignature(envelope, sender.identity)) {
      throw new TapKeyPassError('ENVELOPE_INVALID', 'La firma del sobre no corresponde al remitente.');
    }
    await this.requirePlanFeature(senderDeviceId, MAILBOX_KIND_FEATURE[envelope.kind]);
    const role = await this.deps.plans.roleFor(senderDeviceId);
    if (role !== null && ORG_ROLE_BLOCKED_KINDS[role].includes(envelope.kind)) {
      throw new TapKeyPassError('ORG_PERMISSION_DENIED', 'Tu rol en la organización no permite este envío.', { role });
    }
    const recipient = await this.repos.devices.findById(envelope.recipientDeviceId);
    if (!recipient || recipient.revokedAt !== null || recipient.approval !== 'approved') {
      throw new TapKeyPassError('DEVICE_NOT_TRUSTED', 'El destinatario no existe o fue dado de baja.');
    }
    if ((await this.repos.mailbox.countPending(recipient.deviceId, nowMs)) >= this.deps.options.maxPendingPerDevice) {
      throw new TapKeyPassError('MAILBOX_QUOTA_EXCEEDED', 'El buzón del destinatario está lleno.');
    }

    const id = this.deps.runtime.randomUuid();
    const stored = await this.repos.mailbox.deposit({
      id,
      recipientDeviceId: recipient.deviceId,
      senderDeviceId,
      kind: envelope.kind,
      envelope,
      sizeBytes: Buffer.byteLength(JSON.stringify(envelope), 'utf-8'),
      receivedAt: nowMs,
      expiresAt: nowMs + this.deps.options.itemTtlMs,
    });
    if (stored && recipient.pushToken) {
      this.deps.push.notifyPending(recipient.pushToken).catch((error: unknown) => {
        this.deps.onBackgroundError?.(error);
      });
    }
    return { id };
  }

  public async fetchPending(deviceId: string): Promise<PendingItem[]> {
    await this.requireActiveDevice(deviceId);
    const items = await this.repos.mailbox.listPending(deviceId, this.now(), this.deps.options.maxPendingPerDevice);
    return items.map((item) => ({ id: item.id, envelope: item.envelope, receivedAt: item.receivedAt }));
  }

  public async acknowledge(deviceId: string, ids: readonly string[]): Promise<number> {
    await this.requireActiveDevice(deviceId);
    return this.repos.mailbox.acknowledge(deviceId, ids);
  }

  public async purgeExpired(): Promise<{ readonly items: number; readonly challenges: number; readonly tokens: number }> {
    const nowMs = this.now();
    return {
      items: await this.repos.mailbox.purgeExpired(nowMs),
      challenges: await this.repos.challenges.purgeExpired(nowMs),
      tokens: await this.repos.tokens.purgeExpired(nowMs),
    };
  }

  // ─────────────────────────── Recuperación ───────────────────────────

  /**
   * Guarda el respaldo cifrado. `deviceId` es el teléfono autenticado que lo sube, si presentó su
   * token: entonces cuenta el plan de ese teléfono; sin token, el plan por defecto del relay.
   */
  public async putRecovery(locator: RecoveryLocator, backup: RecoveryBackup, deviceId: string | null = null): Promise<void> {
    await this.requirePlanFeature(deviceId, RECOVERY_UPLOAD_FEATURE);
    const authKeyHash = sha256Hex(decodeBase64Url(locator.authKeyB64));
    const existing = await this.repos.recovery.find(locator.recoveryId);
    if (existing && !this.sameHash(existing.authKeyHash, authKeyHash)) {
      throw authFailed('La clave de autorización del respaldo no coincide.');
    }
    const sizeBytes = Buffer.byteLength(JSON.stringify(backup), 'utf-8');
    if (sizeBytes > MAILBOX.MAX_RECOVERY_BYTES) {
      throw new TapKeyPassError('MAILBOX_QUOTA_EXCEEDED', 'El respaldo supera el tamaño permitido.');
    }
    await this.repos.recovery.upsert(locator.recoveryId, authKeyHash, backup, sizeBytes, this.now());
  }

  public async getRecovery(locator: RecoveryLocator): Promise<RecoveryBackup> {
    const stored = await this.findAuthorizedRecovery(locator);
    return stored.backup;
  }

  public async deleteRecovery(locator: RecoveryLocator): Promise<void> {
    await this.findAuthorizedRecovery(locator);
    await this.repos.recovery.delete(locator.recoveryId);
  }

  // ─────────────────────────────── Internos ───────────────────────────────

  private async findAuthorizedRecovery(locator: RecoveryLocator): Promise<{ readonly backup: RecoveryBackup }> {
    const stored = await this.repos.recovery.find(locator.recoveryId);
    const authKeyHash = sha256Hex(decodeBase64Url(locator.authKeyB64));
    if (!stored || !this.sameHash(stored.authKeyHash, authKeyHash)) {
      throw new TapKeyPassError('RECOVERY_NOT_FOUND', 'No existe un respaldo para ese código.');
    }
    return stored;
  }

  /** Lanza `PLAN_FEATURE_UNAVAILABLE` si el plan no incluye la función (`null`: siempre permitido). */
  private async requirePlanFeature(deviceId: string | null, feature: PlanFeatureId | null): Promise<void> {
    if (feature === null) {
      return;
    }
    const plan = await this.deps.plans.planFor(deviceId);
    if (!planIncludes(plan, feature)) {
      throw new TapKeyPassError('PLAN_FEATURE_UNAVAILABLE', 'El plan de este relay no incluye esa función.', {
        feature,
        plan,
      });
    }
  }

  private sameHash(a: string, b: string): boolean {
    return constantTimeEqual(utf8ToBytes(a), utf8ToBytes(b));
  }

  private async requireActiveDevice(deviceId: string): Promise<DeviceRecord> {
    const device = await this.repos.devices.findById(deviceId);
    if (!device || device.revokedAt !== null) {
      throw authFailed('El dispositivo no existe o fue dado de baja.');
    }
    return device;
  }
}

/**
 * Casos de uso de administración de dispositivos (Fase 7a, núcleo sin Fastify).
 * Autor: Ing. Heri Espinosa
 *
 * - `listDevices`: listado sin secretos (huella de identidad, plataforma, fechas y estado).
 * - `approveDevice`: aprueba un dispositivo pendiente para que pueda usar el buzón.
 * - `revokeDevice`: da de baja un dispositivo (por ejemplo, un teléfono perdido de un empleado):
 *   se borran sus sobres pendientes y sus tokens dejan de valer.
 *
 * La administración nunca ve contenido: los sobres son opacos y aquí ni siquiera se listan.
 */

import { identityFingerprint } from '@tapkeypass/shared-crypto';
import {
  RELAY_POLICY_LIMITS,
  TapKeyPassError,
  type AdminDevice,
  type AdminDeviceFilter,
} from '@tapkeypass/shared-types';
import { revokeDeviceData } from '../mailbox/mailbox-service.js';
import type { DeviceRecord, MailboxRepositories } from '../mailbox/ports.js';

export interface DeviceAdminDeps {
  readonly repositories: MailboxRepositories;
  readonly now: () => number;
}

function toAdminDevice(record: DeviceRecord): AdminDevice {
  return {
    deviceId: record.deviceId,
    platform: record.platform,
    fingerprint: identityFingerprint(record.identity),
    approval: record.approval,
    createdAt: record.createdAt,
    lastSeenAt: record.lastSeenAt,
    revokedAt: record.revokedAt,
  };
}

export class DeviceAdminService {
  private readonly deps: DeviceAdminDeps;

  public constructor(deps: DeviceAdminDeps) {
    this.deps = deps;
  }

  public async listDevices(filter: AdminDeviceFilter): Promise<AdminDevice[]> {
    const records = await this.deps.repositories.devices.list({
      ...(filter.approval ? { approval: filter.approval } : {}),
      includeRevoked: filter.includeRevoked,
      limit: RELAY_POLICY_LIMITS.ADMIN_PAGE_SIZE,
    });
    return records.map(toAdminDevice);
  }

  public async approveDevice(deviceId: string): Promise<AdminDevice> {
    const device = await this.requireDevice(deviceId);
    if (device.revokedAt !== null) {
      throw new TapKeyPassError('DEVICE_NOT_TRUSTED', 'Un dispositivo dado de baja no se puede aprobar.');
    }
    await this.deps.repositories.devices.setApproval(deviceId, 'approved');
    return toAdminDevice({ ...device, approval: 'approved' });
  }

  public async revokeDevice(deviceId: string): Promise<AdminDevice> {
    const device = await this.requireDevice(deviceId);
    const nowMs = this.deps.now();
    if (device.revokedAt === null) {
      await revokeDeviceData(this.deps.repositories, deviceId, nowMs);
    }
    return toAdminDevice({ ...device, revokedAt: device.revokedAt ?? nowMs });
  }

  private async requireDevice(deviceId: string): Promise<DeviceRecord> {
    const device = await this.deps.repositories.devices.findById(deviceId);
    if (!device) {
      throw new TapKeyPassError('DEVICE_NOT_TRUSTED', 'El dispositivo no existe.');
    }
    return device;
  }
}

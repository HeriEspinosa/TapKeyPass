/**
 * Registro persistente de un dispositivo de confianza (lo guarda cada lado del vínculo).
 * Autor: Ing. Heri Espinosa
 *
 * Contiene solo material público: la identidad del otro dispositivo y el canal estable.
 * Nunca incluye claves secretas ni credenciales.
 */

import { z } from 'zod';
import { KemSuiteIdSchema } from '../protocol/pairing.js';
import {
  DeviceIdentityPublicSchema,
  DeviceLabelSchema,
  DevicePlatformSchema,
} from '../protocol/device-trust.js';

export const TrustedDeviceRecordSchema = z.object({
  /** Identificador del OTRO dispositivo. */
  deviceId: z.string().uuid(),
  label: DeviceLabelSchema,
  platform: DevicePlatformSchema,
  identity: DeviceIdentityPublicSchema,
  /** Sala estable del relay para reconectar sin QR. */
  channelId: z.string().uuid(),
  /** Relay donde se encuentran ambos dispositivos (`wss://` en producción). */
  relayUrl: z
    .string()
    .url()
    .refine((url) => url.startsWith('wss://') || url.startsWith('ws://')),
  /** Suite KEM acordada en el emparejamiento: la reconexión no acepta otra (anti-downgrade). */
  suite: KemSuiteIdSchema,
  /** Código de seguridad que el usuario confirmó (para mostrarlo de nuevo). */
  safetyCode: z.string().regex(/^\d{5}( \d{5}){5}$/),
  trustedAt: z.number().int().positive(),
  lastSeenAt: z.number().int().positive(),
});
export type TrustedDeviceRecord = z.infer<typeof TrustedDeviceRecordSchema>;

/** Documento con todos los dispositivos de confianza del teléfono (se guarda sellado). */
export const TrustedDeviceListSchema = z.object({
  version: z.literal(1),
  devices: z.array(TrustedDeviceRecordSchema).max(32),
});
export type TrustedDeviceList = z.infer<typeof TrustedDeviceListSchema>;

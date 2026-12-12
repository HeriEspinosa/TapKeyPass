/**
 * Contratos de identidad de dispositivo y confianza persistente entre navegador y teléfono.
 * Autor: Ing. Heri Espinosa
 *
 * Flujo (protocolo v2):
 * 1. Primer emparejamiento por QR (canal autenticado por el compromiso del QR).
 * 2. Dentro del canal cifrado, ambos envían `device_identity_announce` con su clave pública
 *    de identidad híbrida (ML-DSA-87 + Ed25519) y el `channelId` estable propuesto.
 * 3. Ambas pantallas muestran el mismo código de seguridad y el usuario lo confirma en el
 *    teléfono (`device_trust_confirm`). Desde ese momento los dos dispositivos se reconocen.
 * 4. Reconexión sin QR: la oferta y la respuesta del handshake van firmadas (`auth`), cada
 *    lado verifica con la clave guardada del otro y se negocian claves efímeras nuevas.
 */

import { z } from 'zod';
import { DEVICE_IDENTITY, base64UrlLengthOf } from '../common/constants.js';

export const DevicePlatformSchema = z.enum(['browser_extension', 'mobile']);
export type DevicePlatform = z.infer<typeof DevicePlatformSchema>;

/** Clave pública de identidad híbrida de un dispositivo (formato v1). */
export const DeviceIdentityPublicSchema = z.object({
  v: z.literal(1),
  mlDsa87B64: z.string().length(base64UrlLengthOf(DEVICE_IDENTITY.ML_DSA_PUBLIC_KEY_BYTES)),
  ed25519B64: z.string().length(base64UrlLengthOf(DEVICE_IDENTITY.ED25519_PUBLIC_KEY_BYTES)),
});
export type DeviceIdentityPublic = z.infer<typeof DeviceIdentityPublicSchema>;

/** Firma híbrida: ambas componentes son obligatorias. */
export const HybridSignatureSchema = z.object({
  mlDsa87B64: z.string().length(base64UrlLengthOf(DEVICE_IDENTITY.ML_DSA_SIGNATURE_BYTES)),
  ed25519B64: z.string().length(base64UrlLengthOf(DEVICE_IDENTITY.ED25519_SIGNATURE_BYTES)),
});
export type HybridSignature = z.infer<typeof HybridSignatureSchema>;

/** Autenticación por identidad adjunta a la oferta o respuesta de una reconexión sin QR. */
export const HandshakeIdentityAuthSchema = z.object({
  mode: z.literal('identity'),
  deviceId: z.string().uuid(),
  signature: HybridSignatureSchema,
});
export type HandshakeIdentityAuth = z.infer<typeof HandshakeIdentityAuthSchema>;

export const DeviceLabelSchema = z.string().trim().min(1).max(64);

/** Anuncio de identidad que cada dispositivo envía dentro del canal cifrado tras el QR. */
export const DeviceIdentityAnnounceSchema = z.object({
  kind: z.literal('device_identity_announce'),
  deviceId: z.string().uuid(),
  label: DeviceLabelSchema,
  platform: DevicePlatformSchema,
  identity: DeviceIdentityPublicSchema,
  /** Canal estable propuesto por la extensión; el móvil lo repite tal cual. */
  channelId: z.string().uuid(),
  announcedAt: z.number().int().positive(),
});
export type DeviceIdentityAnnounce = z.infer<typeof DeviceIdentityAnnounceSchema>;

/** Decisión del usuario en el teléfono tras comparar el código de seguridad. */
export const DeviceTrustConfirmSchema = z.object({
  kind: z.literal('device_trust_confirm'),
  channelId: z.string().uuid(),
  approved: z.boolean(),
  confirmedAt: z.number().int().positive(),
});
export type DeviceTrustConfirm = z.infer<typeof DeviceTrustConfirmSchema>;

/** Aviso de revocación: el emisor deja de confiar en el receptor y borra el vínculo. */
export const DeviceRevokedSchema = z.object({
  kind: z.literal('device_revoked'),
  deviceId: z.string().uuid(),
  revokedAt: z.number().int().positive(),
});
export type DeviceRevoked = z.infer<typeof DeviceRevokedSchema>;

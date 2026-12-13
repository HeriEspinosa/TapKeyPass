/**
 * Cargas firmadas del buzón: registro de dispositivo y respuesta al reto de autenticación.
 * Autor: Ing. Heri Espinosa
 *
 * El cliente (teléfono o extensión) y el relay construyen exactamente la misma carga canónica;
 * cada una se firma en su propio dominio para que no pueda reutilizarse en otro contexto.
 */

import type { DeviceRegistrationRequest, HybridSignature } from '@tapkeypass/shared-types';
import { utf8ToBytes } from '../core/bytes.js';
import type { DeviceIdentityKeyPair } from '../core/identity.js';

export type UnsignedRegistration = Omit<DeviceRegistrationRequest, 'signature'>;

/** Carga del registro: prueba que quien registra posee la identidad y la prekey anunciadas. */
export function registrationSigningPayload(request: UnsignedRegistration): Uint8Array {
  return utf8ToBytes(
    [
      'TAPKEYPASS-MAILBOX-REGISTER-V1',
      request.deviceId,
      request.platform,
      request.identity.mlDsa87B64,
      request.identity.ed25519B64,
      request.prekey.prekeyId,
      request.requestedAt,
    ].join('|'),
  );
}

export function signRegistration(request: UnsignedRegistration, identity: DeviceIdentityKeyPair): DeviceRegistrationRequest {
  return { ...request, signature: identity.sign('mailbox-register', registrationSigningPayload(request)) };
}

/** Carga de la respuesta al reto: liga el reto, su nonce y el dispositivo. */
export function challengeSigningPayload(challengeId: string, nonceB64: string, deviceId: string): Uint8Array {
  return utf8ToBytes(['TAPKEYPASS-MAILBOX-AUTH-V1', challengeId, nonceB64, deviceId].join('|'));
}

export function signChallenge(
  challengeId: string,
  nonceB64: string,
  deviceId: string,
  identity: DeviceIdentityKeyPair,
): HybridSignature {
  return identity.sign('mailbox-auth', challengeSigningPayload(challengeId, nonceB64, deviceId));
}

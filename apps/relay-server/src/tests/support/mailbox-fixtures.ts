/**
 * Utilidades de prueba del buzón: dispositivos con identidad y prekey reales, y un cliente
 * HTTP mínimo sobre `app.inject` (sin abrir puertos).
 * Autor: Ing. Heri Espinosa
 */

import {
  deriveDeviceIdentity,
  derivePrekeyMaterial,
  generateDeviceIdentitySeed,
  generatePrekeySeed,
  randomUuid,
  signChallenge,
  signKemPrekey,
  signRegistration,
  type DeviceIdentityKeyPair,
  type KemPrekeyMaterial,
} from '@tapkeypass/shared-crypto';
import {
  AuthenticateResponseSchema,
  ChallengeResponseSchema,
  type DevicePlatform,
  type SignedKemPrekey,
} from '@tapkeypass/shared-types';
import type { FastifyInstance } from 'fastify';

export interface TestDevice {
  readonly deviceId: string;
  readonly platform: DevicePlatform;
  readonly identity: DeviceIdentityKeyPair;
  readonly material: KemPrekeyMaterial;
  readonly prekey: SignedKemPrekey;
}

export function createTestDevice(platform: DevicePlatform, nowMs: number): TestDevice {
  const identity = deriveDeviceIdentity(generateDeviceIdentitySeed());
  const material = derivePrekeyMaterial(generatePrekeySeed());
  return { deviceId: randomUuid(), platform, identity, material, prekey: signKemPrekey(material, identity, nowMs) };
}

export function registrationFor(device: TestDevice, requestedAt: number) {
  return signRegistration(
    {
      deviceId: device.deviceId,
      platform: device.platform,
      identity: device.identity.publicIdentity,
      prekey: device.prekey,
      requestedAt,
    },
    device.identity,
  );
}

export interface InjectResult {
  readonly statusCode: number;
  readonly body: unknown;
}

export async function call(
  app: FastifyInstance,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'OPTIONS',
  url: string,
  options: { readonly body?: unknown; readonly token?: string; readonly origin?: string } = {},
): Promise<InjectResult & { readonly headers: Record<string, unknown> }> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers['authorization'] = `Bearer ${options.token}`;
  }
  if (options.origin) {
    headers['origin'] = options.origin;
  }
  const response = await app.inject({
    method,
    url,
    headers,
    ...(options.body === undefined ? {} : { payload: JSON.stringify(options.body), headers: { ...headers, 'content-type': 'application/json' } }),
  });
  const text = response.body;
  const body: unknown = text.length > 0 ? JSON.parse(text) : null;
  return { statusCode: response.statusCode, body, headers: response.headers };
}

/** Registra el dispositivo y devuelve un token de acceso válido. */
export async function registerAndLogin(app: FastifyInstance, device: TestDevice, nowMs: number): Promise<string> {
  const registered = await call(app, 'POST', '/v1/devices', { body: registrationFor(device, nowMs) });
  if (registered.statusCode !== 201) {
    throw new Error(`Registro rechazado: ${registered.statusCode}`);
  }
  return login(app, device);
}

export async function login(app: FastifyInstance, device: TestDevice): Promise<string> {
  const challengeResponse = await call(app, 'POST', '/v1/auth/challenge', { body: { deviceId: device.deviceId } });
  const challenge = ChallengeResponseSchema.parse(challengeResponse.body);
  const tokenResponse = await call(app, 'POST', '/v1/auth/token', {
    body: {
      deviceId: device.deviceId,
      challengeId: challenge.challengeId,
      signature: signChallenge(challenge.challengeId, challenge.nonceB64, device.deviceId, device.identity),
    },
  });
  return AuthenticateResponseSchema.parse(tokenResponse.body).token;
}

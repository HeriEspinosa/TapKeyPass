/**
 * Fase 7a: políticas de instalaciones propias y derechos de plan en el relay.
 * Autor: Ing. Heri Espinosa
 *
 * Cubre: franja horaria (con medianoche y zona horaria), redes permitidas (incluido el intento de
 * suplantar la IP con X-Forwarded-For), aprobación de dispositivos y API de administración,
 * máximo de dispositivos, plan del relay sobre los tipos de sobre y el respaldo, documento
 * público de políticas, suite KEM obligatoria y cierre del WebSocket por política.
 */

import { encodeBase64Url, randomBytes, sealEnvelope, signChallenge } from '@tapkeypass/shared-crypto';
import {
  AdminDeviceListResponseSchema,
  KEM_SUITES,
  PrekeyLookupResponseSchema,
  RECOVERY_BACKUP_FORMAT,
  RelayPolicyDocumentSchema,
  type HandshakePqOffer,
  type MailboxPayload,
  type RecoveryBackup,
  type RelayServerMessage,
} from '@tapkeypass/shared-types';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { loadRelayConfig } from '../common/config.js';
import { isWithinAccessHours } from '../core/policy/access-hours.js';
import { RelaySessionHub, type PeerSocketPort } from '../core/session-hub.js';
import { createMemoryMailboxRepositories } from '../infrastructure/mailbox/memory-repositories.js';
import { NetworkAllowlist } from '../infrastructure/policy/network-allowlist.js';
import { createRelayServer, type RelayServerHandle } from '../infrastructure/server.js';
import { call, createTestDevice, login, registrationFor, type TestDevice } from './support/mailbox-fixtures.js';

/** Miércoles 16 de diciembre de 2026, 12:00 UTC. */
const NOON_UTC = Date.UTC(2026, 11, 16, 12, 0);
const ADMIN_TOKEN = 'token-de-administracion-de-prueba-0123456789';
const ADMIN_TOKEN_SHA256 = createHash('sha256').update(ADMIN_TOKEN).digest('hex');

async function startRelay(env: Record<string, string>, startAt = NOON_UTC) {
  const clock = { now: startAt };
  const relay = await createRelayServer(loadRelayConfig({ RELAY_LOG_LEVEL: 'silent', ...env }), {
    mailboxRepositories: createMemoryMailboxRepositories(),
    now: () => clock.now,
    push: { notifyPending: async () => undefined },
  });
  return { relay, clock };
}

async function register(relay: RelayServerHandle, device: TestDevice, nowMs: number) {
  return call(relay.app, 'POST', '/v1/devices', { body: registrationFor(device, nowMs) });
}

async function tokenResponse(relay: RelayServerHandle, device: TestDevice) {
  const challenge = await call(relay.app, 'POST', '/v1/auth/challenge', { body: { deviceId: device.deviceId } });
  expect(challenge.statusCode).toBe(200);
  return login(relay.app, device).then(
    (token) => ({ ok: true as const, token }),
    () => ({ ok: false as const }),
  );
}

async function sealFor(relay: RelayServerHandle, token: string, from: TestDevice, to: TestDevice, payload: MailboxPayload, nowMs: number) {
  const lookup = PrekeyLookupResponseSchema.parse(
    (await call(relay.app, 'GET', `/v1/devices/${to.deviceId}/prekey`, { token })).body,
  );
  return sealEnvelope({
    kind: payload.kind,
    payload,
    senderDeviceId: from.deviceId,
    sender: from.identity,
    recipientDeviceId: to.deviceId,
    recipientIdentity: to.identity.publicIdentity,
    recipientPrekey: lookup.prekey,
    nowMs,
  });
}

function revocation(from: TestDevice, nowMs: number): MailboxPayload {
  return { kind: 'trust_revocation', revokedDeviceId: from.deviceId, revokedAt: nowMs };
}

function linkRequest(from: TestDevice): MailboxPayload {
  return {
    kind: 'device_link_request',
    label: 'Teléfono nuevo',
    identity: from.identity.publicIdentity,
    proofB64: encodeBase64Url(randomBytes(32)),
  };
}

describe('franja horaria', () => {
  const office = { start: '08:00', end: '18:00', timeZone: 'UTC', days: ['mon', 'tue', 'wed', 'thu', 'fri'] as const };

  it('permite dentro de la franja y de los días, y rechaza fuera', () => {
    expect(isWithinAccessHours(NOON_UTC, { ...office, days: [...office.days] })).toBe(true);
    expect(isWithinAccessHours(Date.UTC(2026, 11, 16, 18, 0), { ...office, days: [...office.days] })).toBe(false);
    // Sábado 19 de diciembre a mediodía.
    expect(isWithinAccessHours(Date.UTC(2026, 11, 19, 12, 0), { ...office, days: [...office.days] })).toBe(false);
  });

  it('admite franjas que cruzan la medianoche', () => {
    const night = { start: '22:00', end: '06:00', timeZone: 'UTC', days: ['wed' as const] };
    expect(isWithinAccessHours(Date.UTC(2026, 11, 16, 23, 30), night)).toBe(true);
    expect(isWithinAccessHours(Date.UTC(2026, 11, 16, 3, 0), night)).toBe(true);
    expect(isWithinAccessHours(NOON_UTC, night)).toBe(false);
  });

  it('evalúa la hora en la zona horaria configurada', () => {
    // 12:00 UTC son las 06:00 en Ciudad de México (UTC-6): fuera de 08:00–18:00 local.
    expect(isWithinAccessHours(NOON_UTC, { ...office, days: [...office.days], timeZone: 'America/Mexico_City' })).toBe(false);
    expect(isWithinAccessHours(NOON_UTC, { ...office, days: [...office.days], timeZone: 'Europe/Madrid' })).toBe(true);
  });
});

describe('redes permitidas', () => {
  it('sin redes no restringe; con redes compara IPv4, IPv6 e IPv4 mapeada', () => {
    expect(new NetworkAllowlist([]).allows('203.0.113.9')).toBe(true);
    const list = new NetworkAllowlist(['10.0.0.0/8', '2001:db8::/32', '192.0.2.7']);
    expect(list.allows('10.20.30.40')).toBe(true);
    expect(list.allows('::ffff:10.1.1.1')).toBe(true);
    expect(list.allows('2001:db8::1')).toBe(true);
    expect(list.allows('192.0.2.7')).toBe(true);
    expect(list.allows('192.0.2.8')).toBe(false);
    expect(list.allows('11.0.0.1')).toBe(false);
    expect(list.allows('no-es-una-ip')).toBe(false);
  });
});

describe('configuración de políticas', () => {
  it('rechaza al arrancar redes, zonas horarias, franjas o planes inválidos', () => {
    expect(() => loadRelayConfig({ RELAY_POLICY_ALLOWED_NETWORKS: '10.0.0.0/40' })).toThrow();
    expect(() => loadRelayConfig({ RELAY_POLICY_TIMEZONE: 'Marte/Olympus' })).toThrow();
    expect(() => loadRelayConfig({ RELAY_POLICY_ACCESS_HOURS: '09:00-09:00' })).toThrow();
    expect(() => loadRelayConfig({ RELAY_POLICY_ACCESS_HOURS: '9-17' })).toThrow();
    expect(() => loadRelayConfig({ RELAY_DEFAULT_PLAN: 'gold' })).toThrow();
    expect(() => loadRelayConfig({ RELAY_POLICY_MAX_AUTO_LOCK_SECONDS: '5' })).toThrow();
    expect(() => loadRelayConfig({ RELAY_ADMIN_TOKEN_SHA256: 'no-es-un-hash' })).toThrow();
  });

  it('por defecto: plan enterprise, sin políticas y proxies solo de redes locales', () => {
    const config = loadRelayConfig({});
    expect(config.defaultPlan).toBe('enterprise');
    expect(config.trustedProxies).toEqual(['loopback', 'linklocal', 'uniquelocal']);
    expect(config.policyAllowedNetworks).toEqual([]);
    expect(config.policyDeviceApproval).toBe(false);
  });
});

describe('documento público de políticas', () => {
  it('publica plan, funciones y políticas sin datos de usuarios ni de la red', async () => {
    const { relay } = await startRelay({
      RELAY_DEFAULT_PLAN: 'plus',
      RELAY_POLICY_REQUIRE_KEM1024: 'true',
      RELAY_POLICY_DEVICE_APPROVAL: 'true',
      RELAY_POLICY_ALLOWED_NETWORKS: '10.0.0.0/8',
      RELAY_POLICY_ACCESS_HOURS: '08:00-18:00',
      RELAY_POLICY_ACCESS_DAYS: 'mon,tue,wed,thu,fri',
      RELAY_POLICY_TIMEZONE: 'Europe/Madrid',
      RELAY_POLICY_MAX_AUTO_LOCK_SECONDS: '30',
    });
    // Público: se ve aunque la red de origen no esté permitida.
    const response = await call(relay.app, 'GET', '/v1/policy');
    expect(response.statusCode).toBe(200);
    const document = RelayPolicyDocumentSchema.parse(response.body);
    expect(document).toMatchObject({
      plan: 'plus',
      requireKem1024: true,
      deviceApproval: true,
      networkRestricted: true,
      maxAutoLockMs: 30_000,
      accessHours: { start: '08:00', end: '18:00', timeZone: 'Europe/Madrid', days: ['mon', 'tue', 'wed', 'thu', 'fri'] },
    });
    expect(document.features).toContain('phoneSync');
    expect(document.features).not.toContain('sharedWorkspaces');
    expect(JSON.stringify(response.body)).not.toContain('10.0.0.0');
    expect((await call(relay.app, 'GET', '/health')).statusCode).toBe(200);
    await relay.closeGracefully();
  });
});

describe('aprobación de dispositivos y administración', () => {
  it('deja pendiente al dispositivo nuevo hasta que un administrador lo aprueba', async () => {
    const { relay, clock } = await startRelay({
      RELAY_POLICY_DEVICE_APPROVAL: 'true',
      RELAY_ADMIN_TOKEN_SHA256: ADMIN_TOKEN_SHA256,
    });
    const phone = createTestDevice('mobile', clock.now);
    const peer = createTestDevice('mobile', clock.now);

    const registered = await register(relay, phone, clock.now);
    expect(registered.statusCode).toBe(201);
    expect(registered.body).toEqual({ ok: true, approval: 'pending' });

    // Sin aprobación no hay token: el relay responde con un código específico tras verificar la firma.
    const challenge = await call(relay.app, 'POST', '/v1/auth/challenge', { body: { deviceId: phone.deviceId } });
    const { challengeId, nonceB64 } = challenge.body as { challengeId: string; nonceB64: string };
    const denied = await call(relay.app, 'POST', '/v1/auth/token', {
      body: { deviceId: phone.deviceId, challengeId, signature: signChallenge(challengeId, nonceB64, phone.deviceId, phone.identity) },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.body).toEqual({ error: 'DEVICE_PENDING_APPROVAL' });

    // La administración exige el token correcto.
    expect((await call(relay.app, 'GET', '/v1/admin/devices')).statusCode).toBe(401);
    expect((await call(relay.app, 'GET', '/v1/admin/devices', { token: 'otro-token' })).statusCode).toBe(401);
    const pending = AdminDeviceListResponseSchema.parse(
      (await call(relay.app, 'GET', '/v1/admin/devices?approval=pending', { token: ADMIN_TOKEN })).body,
    );
    expect(pending.devices.map((device) => device.deviceId)).toEqual([phone.deviceId]);
    expect(pending.devices[0]?.fingerprint).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(pending)).not.toMatch(/prekey|pushToken|identity/);

    // Un dispositivo pendiente no recibe sobres ni publica su prekey.
    await register(relay, peer, clock.now);
    await call(relay.app, 'POST', `/v1/admin/devices/${peer.deviceId}/approve`, { token: ADMIN_TOKEN });
    const peerToken = await login(relay.app, peer);
    expect((await call(relay.app, 'GET', `/v1/devices/${phone.deviceId}/prekey`, { token: peerToken })).statusCode).toBe(404);

    const approved = await call(relay.app, 'POST', `/v1/admin/devices/${phone.deviceId}/approve`, { token: ADMIN_TOKEN });
    expect(approved.statusCode).toBe(200);
    expect((await tokenResponse(relay, phone)).ok).toBe(true);
    expect((await call(relay.app, 'GET', `/v1/devices/${phone.deviceId}/prekey`, { token: peerToken })).statusCode).toBe(200);

    // Baja desde la administración: deja de autenticarse y no se puede volver a aprobar.
    expect((await call(relay.app, 'POST', `/v1/admin/devices/${phone.deviceId}/revoke`, { token: ADMIN_TOKEN })).statusCode).toBe(200);
    expect((await tokenResponse(relay, phone)).ok).toBe(false);
    expect((await call(relay.app, 'POST', `/v1/admin/devices/${phone.deviceId}/approve`, { token: ADMIN_TOKEN })).statusCode).toBe(404);
    expect((await call(relay.app, 'POST', '/v1/admin/devices/no-es-uuid/approve', { token: ADMIN_TOKEN })).statusCode).toBe(400);
    await relay.closeGracefully();
  });

  it('sin RELAY_ADMIN_TOKEN_SHA256 la API de administración no existe', async () => {
    const { relay } = await startRelay({});
    expect((await call(relay.app, 'GET', '/v1/admin/devices', { token: ADMIN_TOKEN })).statusCode).toBe(404);
    await relay.closeGracefully();
  });

  it('aplica el máximo de dispositivos activos y libera la plaza al dar uno de baja', async () => {
    const { relay, clock } = await startRelay({ RELAY_POLICY_MAX_DEVICES: '1', RELAY_ADMIN_TOKEN_SHA256: ADMIN_TOKEN_SHA256 });
    const first = createTestDevice('mobile', clock.now);
    const second = createTestDevice('browser_extension', clock.now);
    expect((await register(relay, first, clock.now)).statusCode).toBe(201);
    // Re-registrar el mismo dispositivo no cuenta como uno nuevo.
    expect((await register(relay, first, clock.now)).statusCode).toBe(201);
    const full = await register(relay, second, clock.now);
    expect(full.statusCode).toBe(403);
    expect(full.body).toEqual({ error: 'POLICY_DENIED' });
    await call(relay.app, 'POST', `/v1/admin/devices/${first.deviceId}/revoke`, { token: ADMIN_TOKEN });
    expect((await register(relay, second, clock.now)).statusCode).toBe(201);
    await relay.closeGracefully();
  });
});

describe('plan del relay', () => {
  it('el plan Gratis bloquea sincronizar y subir el respaldo, pero nunca revocar, salir ni recuperar', async () => {
    const { relay, clock } = await startRelay({ RELAY_DEFAULT_PLAN: 'free' });
    const a = createTestDevice('mobile', clock.now);
    const b = createTestDevice('mobile', clock.now);
    await register(relay, a, clock.now);
    await register(relay, b, clock.now);
    const token = await login(relay.app, a);

    const link = await sealFor(relay, token, a, b, linkRequest(a), clock.now);
    const blocked = await call(relay.app, 'POST', '/v1/mailbox', { token, body: { envelope: link } });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.body).toEqual({ error: 'PLAN_FEATURE_UNAVAILABLE' });

    const revoke = await sealFor(relay, token, a, b, revocation(a, clock.now), clock.now);
    expect((await call(relay.app, 'POST', '/v1/mailbox', { token, body: { envelope: revoke } })).statusCode).toBe(202);
    const exit = await sealFor(relay, token, a, b, { kind: 'workspace_exit', workspaceId: crypto.randomUUID(), reason: 'left' }, clock.now);
    expect((await call(relay.app, 'POST', '/v1/mailbox', { token, body: { envelope: exit } })).statusCode).toBe(202);

    const locator = { recoveryId: encodeBase64Url(randomBytes(16)), authKeyB64: encodeBase64Url(randomBytes(32)) };
    const backup: RecoveryBackup = {
      format: RECOVERY_BACKUP_FORMAT,
      wordlist: 'es',
      kdf: 'ARGON2ID',
      kdfParams: { memoryKiB: 8_192, iterations: 2, parallelism: 1 },
      saltB64: encodeBase64Url(randomBytes(32)),
      wrappedRootKey: { nonceB64: encodeBase64Url(randomBytes(24)), ciphertextB64: encodeBase64Url(randomBytes(48)) },
      sealedVault: { format: 'opaque', revision: 1 },
      updatedAt: clock.now,
    };
    const upload = await call(relay.app, 'PUT', '/v1/recovery', { body: { ...locator, backup } });
    expect(upload.statusCode).toBe(403);
    expect(upload.body).toEqual({ error: 'PLAN_FEATURE_UNAVAILABLE' });
    // Descargar o borrar nunca depende del plan (aquí no existe: 404, no 403).
    expect((await call(relay.app, 'POST', '/v1/recovery/fetch', { body: locator })).statusCode).toBe(404);
    await relay.closeGracefully();
  });
});

describe('red y horario en HTTP', () => {
  it('solo acepta las redes permitidas y no se deja engañar por X-Forwarded-For', async () => {
    const { relay, clock } = await startRelay({ RELAY_POLICY_ALLOWED_NETWORKS: '10.0.0.0/8' });
    const body = JSON.stringify(registrationFor(createTestDevice('mobile', clock.now), clock.now));
    const inject = (remoteAddress: string, forwardedFor?: string) =>
      relay.app.inject({
        method: 'POST',
        url: '/v1/devices',
        remoteAddress,
        payload: body,
        headers: { 'content-type': 'application/json', ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}) },
      });

    const outside = await inject('203.0.113.5');
    expect(outside.statusCode).toBe(403);
    expect(JSON.parse(outside.body)).toEqual({ error: 'POLICY_DENIED' });
    // Un cliente externo no puede hacerse pasar por la red interna con una cabecera.
    expect((await inject('203.0.113.5', '10.0.0.1')).statusCode).toBe(403);
    // A través de un proxy de confianza (loopback), la IP real es la de X-Forwarded-For.
    expect((await inject('127.0.0.1', '10.0.0.1')).statusCode).toBe(201);
    expect((await relay.app.inject({ method: 'GET', url: '/health', remoteAddress: '203.0.113.5' })).statusCode).toBe(200);
    await relay.closeGracefully();
  });

  it('fuera de horario bloquea sincronizar y altas, pero permite autenticarse y revocar', async () => {
    const at = (hour: number, minute = 0) => Date.UTC(2026, 11, 16, hour, minute);
    const { relay, clock } = await startRelay({ RELAY_POLICY_ACCESS_HOURS: '08:00-09:00' }, at(8, 30));
    const a = createTestDevice('mobile', clock.now);
    const b = createTestDevice('mobile', clock.now);
    expect((await register(relay, a, clock.now)).statusCode).toBe(201);
    expect((await register(relay, b, clock.now)).statusCode).toBe(201);

    clock.now = at(12);
    const late = createTestDevice('mobile', clock.now);
    expect((await register(relay, late, clock.now)).statusCode).toBe(403);
    const token = await login(relay.app, a);
    expect((await call(relay.app, 'GET', '/v1/mailbox', { token })).statusCode).toBe(403);
    const revoke = await sealFor(relay, token, a, b, revocation(a, clock.now), clock.now);
    expect((await call(relay.app, 'POST', '/v1/mailbox', { token, body: { envelope: revoke } })).statusCode).toBe(202);
    const link = await sealFor(relay, token, a, b, linkRequest(a), clock.now);
    expect((await call(relay.app, 'POST', '/v1/mailbox', { token, body: { envelope: link } })).statusCode).toBe(403);
    expect((await call(relay.app, 'DELETE', '/v1/devices/me', { token })).statusCode).toBe(200);
    await relay.closeGracefully();
  });
});

describe('canal en vivo', () => {
  it('con la suite 1024 obligatoria rechaza ofertas ML-KEM-768', () => {
    const hub = new RelaySessionHub({
      sessionTtlMs: 60_000,
      pairingTtlMs: 60_000,
      wsMaxMessagesPerWindow: 100,
      rateLimitWindowMs: 60_000,
      requiredKemSuite: KEM_SUITES.HYBRID_1024,
    });
    const received: RelayServerMessage[] = [];
    const socket: PeerSocketPort = { id: 'ext', sendMessage: (message) => received.push(message), closeSocket: () => undefined };
    const sessionId = crypto.randomUUID();
    hub.handleClientMessage(socket, { type: 'join_session', sessionId, role: 'extension' });
    const offer: HandshakePqOffer = {
      type: 'handshake_pq_offer',
      sessionId,
      suite: KEM_SUITES.HYBRID_768,
      mlKemPublicKeyB64: 'A'.repeat(1_580),
      extensionX25519PublicKeyB64: 'B'.repeat(43),
      pairingNonceB64: 'C'.repeat(22),
      timestamp: NOON_UTC,
    };
    hub.handleClientMessage(socket, offer);
    expect(received.at(-1)).toMatchObject({ type: 'relay_error', code: 'POLICY_DENIED' });
  });

  it('cierra el WebSocket desde una red no permitida', async () => {
    const { relay } = await startRelay({ RELAY_POLICY_ALLOWED_NETWORKS: '10.0.0.0/8' });
    const address = await relay.app.listen({ host: '127.0.0.1', port: 0 });
    const socket = new WebSocket(`${address.replace('http://', 'ws://')}/ws`);
    const [message, closeCode] = await Promise.all([
      new Promise<string>((resolve) => socket.once('message', (raw) => resolve(raw.toString('utf-8')))),
      new Promise<number>((resolve) => socket.once('close', (code) => resolve(code))),
    ]);
    expect(JSON.parse(message)).toMatchObject({ type: 'relay_error', code: 'POLICY_DENIED' });
    expect(closeCode).toBe(1008);
    await relay.closeGracefully();
  });
});

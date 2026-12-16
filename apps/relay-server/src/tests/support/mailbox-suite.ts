/**
 * Batería de pruebas del buzón, compartida por el adaptador en memoria y el de PostgreSQL.
 * Autor: Ing. Heri Espinosa
 *
 * Recorre los casos de uso a través de la API HTTP real (`app.inject`), con un reloj controlado.
 */

import {
  encodeBase64Url,
  openEnvelope,
  randomBytes,
  randomUuid,
  sealEnvelope,
  sealWorkspaceChanges,
  signChallenge,
} from '@tapkeypass/shared-crypto';
import {
  ChallengeResponseSchema,
  MailboxPayloadSchema,
  PendingItemsResponseSchema,
  PrekeyLookupResponseSchema,
  RECOVERY_BACKUP_FORMAT,
  TrustRevocationPayloadSchema,
  type MailboxPayload,
  type RecoveryBackup,
  type RecoveryLocator,
} from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import { loadRelayConfig } from '../../common/config.js';
import type { MailboxRepositories } from '../../core/mailbox/ports.js';
import { createRelayServer, type RelayServerHandle } from '../../infrastructure/server.js';
import { call, createTestDevice, login, registerAndLogin, registrationFor, type TestDevice } from './mailbox-fixtures.js';

const ALLOWED_ORIGIN = 'chrome-extension://tapkeypass-test';

/** Localizador aleatorio (en producción sale del código de 24 palabras). */
function randomLocator(): RecoveryLocator {
  return { recoveryId: encodeBase64Url(randomBytes(16)), authKeyB64: encodeBase64Url(randomBytes(32)) };
}

interface Harness {
  readonly relay: RelayServerHandle;
  readonly clock: { now: number };
  readonly pushed: string[];
}

async function startHarness(makeRepositories: () => MailboxRepositories, maxPending = 200): Promise<Harness> {
  const clock = { now: Date.now() };
  const pushed: string[] = [];
  const config = loadRelayConfig({
    RELAY_LOG_LEVEL: 'silent',
    RELAY_ALLOWED_ORIGINS: ALLOWED_ORIGIN,
    RELAY_MAILBOX_MAX_PENDING: String(maxPending),
  });
  const relay = await createRelayServer(config, {
    mailboxRepositories: makeRepositories(),
    now: () => clock.now,
    push: {
      notifyPending: async (token) => {
        pushed.push(token);
      },
    },
  });
  return { relay, clock, pushed };
}

function revocationFrom(sender: TestDevice, recipient: TestDevice, nowMs: number) {
  return sealEnvelope({
    kind: 'trust_revocation',
    payload: { kind: 'trust_revocation', revokedDeviceId: sender.deviceId, revokedAt: nowMs },
    senderDeviceId: sender.deviceId,
    sender: sender.identity,
    recipientDeviceId: recipient.deviceId,
    recipientIdentity: recipient.identity.publicIdentity,
    recipientPrekey: recipient.prekey,
    nowMs,
  });
}

export function defineMailboxSuite(name: string, makeRepositories: () => MailboxRepositories): void {
  describe(`Buzón cifrado — ${name}`, () => {
    it('registra con prueba de posesión y rechaza firmas falsas, solicitudes viejas y robo de identificador', async () => {
      const { relay, clock } = await startHarness(makeRepositories);
      const app = relay.app;
      const phone = createTestDevice('mobile', clock.now);
      const impostor = createTestDevice('mobile', clock.now);

      expect((await call(app, 'POST', '/v1/devices', { body: registrationFor(phone, clock.now) })).statusCode).toBe(201);
      // Re-registro idempotente con la misma identidad
      expect((await call(app, 'POST', '/v1/devices', { body: registrationFor(phone, clock.now) })).statusCode).toBe(201);

      const stolenId = registrationFor({ ...impostor, deviceId: phone.deviceId }, clock.now);
      expect((await call(app, 'POST', '/v1/devices', { body: stolenId })).statusCode).toBe(401);

      const stale = registrationFor(createTestDevice('mobile', clock.now), clock.now - 10 * 60_000);
      expect((await call(app, 'POST', '/v1/devices', { body: stale })).statusCode).toBe(400);

      const forged = { ...registrationFor(createTestDevice('mobile', clock.now), clock.now), signature: registrationFor(impostor, clock.now).signature };
      expect((await call(app, 'POST', '/v1/devices', { body: forged })).statusCode).toBe(401);
      await relay.closeGracefully();
    });

    it('emite tokens solo con un reto firmado de un solo uso', async () => {
      const { relay, clock } = await startHarness(makeRepositories);
      const app = relay.app;
      const phone = createTestDevice('mobile', clock.now);
      const token = await registerAndLogin(app, phone, clock.now);
      expect(token.length).toBeGreaterThan(40);

      const challenge = await call(app, 'POST', '/v1/auth/challenge', { body: { deviceId: phone.deviceId } });
      const { challengeId, nonceB64 } = ChallengeResponseSchema.parse(challenge.body);
      const intruder = createTestDevice('mobile', clock.now);
      const wrong = await call(app, 'POST', '/v1/auth/token', {
        body: { deviceId: phone.deviceId, challengeId, signature: signChallenge(challengeId, nonceB64, phone.deviceId, intruder.identity) },
      });
      expect(wrong.statusCode).toBe(401);
      // El reto ya se consumió: ni siquiera la firma correcta lo reutiliza
      const replay = await call(app, 'POST', '/v1/auth/token', {
        body: { deviceId: phone.deviceId, challengeId, signature: signChallenge(challengeId, nonceB64, phone.deviceId, phone.identity) },
      });
      expect(replay.statusCode).toBe(401);

      // Un dispositivo desconocido recibe un reto (sin oráculo), pero no puede canjearlo
      const unknown = createTestDevice('mobile', clock.now);
      expect((await call(app, 'POST', '/v1/auth/challenge', { body: { deviceId: unknown.deviceId } })).statusCode).toBe(200);
      await expect(login(app, unknown)).rejects.toThrow();

      clock.now += 16 * 60_000;
      expect((await call(app, 'GET', '/v1/mailbox', { token })).statusCode).toBe(401);
      await relay.closeGracefully();
    });

    it('entrega una revocación sellada, avisa por push sin contenido y no deja confirmar sobres ajenos', async () => {
      const { relay, clock, pushed } = await startHarness(makeRepositories);
      const app = relay.app;
      const phone = createTestDevice('mobile', clock.now);
      const browser = createTestDevice('browser_extension', clock.now);
      const phoneToken = await registerAndLogin(app, phone, clock.now);
      const browserToken = await registerAndLogin(app, browser, clock.now);
      const pushToken = 'ExponentPushToken[abcdefghijklmnop]';
      expect((await call(app, 'PUT', '/v1/devices/me/push-token', { token: phoneToken, body: { token: pushToken } })).statusCode).toBe(200);

      const lookup = PrekeyLookupResponseSchema.parse(
        (await call(app, 'GET', `/v1/devices/${phone.deviceId}/prekey`, { token: browserToken })).body,
      );
      const envelope = sealEnvelope({
        kind: 'trust_revocation',
        payload: { kind: 'trust_revocation', revokedDeviceId: browser.deviceId, revokedAt: clock.now },
        senderDeviceId: browser.deviceId,
        sender: browser.identity,
        recipientDeviceId: phone.deviceId,
        // El navegador usa la identidad que conoce por la confianza, no la que diga el relay
        recipientIdentity: phone.identity.publicIdentity,
        recipientPrekey: lookup.prekey,
        nowMs: clock.now,
      });
      expect((await call(app, 'POST', '/v1/mailbox', { token: browserToken, body: { envelope } })).statusCode).toBe(202);
      // Entrega idempotente: el mismo sobre no se duplica
      expect((await call(app, 'POST', '/v1/mailbox', { token: browserToken, body: { envelope } })).statusCode).toBe(202);
      expect(pushed).toEqual([pushToken]);

      const pending = PendingItemsResponseSchema.parse((await call(app, 'GET', '/v1/mailbox', { token: phoneToken })).body);
      expect(pending.items).toHaveLength(1);
      const item = pending.items[0];
      if (!item) {
        throw new Error('Falta el sobre pendiente.');
      }
      const opened = openEnvelope({
        envelope: item.envelope,
        expectedRecipientDeviceId: phone.deviceId,
        senderIdentity: browser.identity.publicIdentity,
        findPrekeySecret: (id) => (id === phone.material.prekeyId ? phone.material.secret : null),
        payloadSchema: TrustRevocationPayloadSchema,
        nowMs: clock.now,
      });
      expect(opened.payload.revokedDeviceId).toBe(browser.deviceId);

      // El navegador no puede confirmar (borrar) sobres que no son suyos
      expect((await call(app, 'POST', '/v1/mailbox/ack', { token: browserToken, body: { ids: [item.id] } })).body).toEqual({ removed: 0 });
      expect((await call(app, 'POST', '/v1/mailbox/ack', { token: phoneToken, body: { ids: [item.id] } })).body).toEqual({ removed: 1 });
      expect(PendingItemsResponseSchema.parse((await call(app, 'GET', '/v1/mailbox', { token: phoneToken })).body).items).toHaveLength(0);
      await relay.closeGracefully();
    });

    it('guarda y entrega intactos los sobres de la sincronía entre teléfonos (Fase 4b)', async () => {
      const { relay, clock } = await startHarness(makeRepositories);
      const app = relay.app;
      const existing = createTestDevice('mobile', clock.now);
      const fresh = createTestDevice('mobile', clock.now);
      const existingToken = await registerAndLogin(app, existing, clock.now);
      const freshToken = await registerAndLogin(app, fresh, clock.now);
      const lookup = PrekeyLookupResponseSchema.parse(
        (await call(app, 'GET', `/v1/devices/${existing.deviceId}/prekey`, { token: freshToken })).body,
      );
      const workspaceId = randomUuid();
      const payloads: MailboxPayload[] = [
        {
          kind: 'device_link_request',
          label: 'Teléfono nuevo',
          identity: fresh.identity.publicIdentity,
          proofB64: encodeBase64Url(randomBytes(32)),
        },
        sealWorkspaceChanges(randomBytes(32), 1, {
          workspaceId,
          upserts: [],
          deletions: [{ itemId: randomUuid(), deletedAt: new Date(clock.now).toISOString() }],
        }),
        { kind: 'workspace_exit', workspaceId, reason: 'left' },
      ];
      for (const payload of payloads) {
        const envelope = sealEnvelope({
          kind: payload.kind,
          payload,
          senderDeviceId: fresh.deviceId,
          sender: fresh.identity,
          recipientDeviceId: existing.deviceId,
          recipientIdentity: existing.identity.publicIdentity,
          recipientPrekey: lookup.prekey,
          nowMs: clock.now,
        });
        expect((await call(app, 'POST', '/v1/mailbox', { token: freshToken, body: { envelope } })).statusCode).toBe(202);
      }
      const pending = PendingItemsResponseSchema.parse((await call(app, 'GET', '/v1/mailbox', { token: existingToken })).body);
      expect(pending.items.map((item) => item.envelope.kind).sort()).toEqual(
        ['device_link_request', 'workspace_exit', 'workspace_items'],
      );
      for (const item of pending.items) {
        const opened = openEnvelope({
          envelope: item.envelope,
          expectedRecipientDeviceId: existing.deviceId,
          senderIdentity: fresh.identity.publicIdentity,
          findPrekeySecret: (id) => (id === existing.material.prekeyId ? existing.material.secret : null),
          payloadSchema: MailboxPayloadSchema,
          nowMs: clock.now,
        });
        expect(opened.payload.kind).toBe(item.envelope.kind);
      }
      await relay.closeGracefully();
    });

    it('rechaza remitentes suplantados, firmas ajenas, buzones llenos y destinatarios dados de baja', async () => {
      const { relay, clock } = await startHarness(makeRepositories, 10);
      const app = relay.app;
      const phone = createTestDevice('mobile', clock.now);
      const browser = createTestDevice('browser_extension', clock.now);
      const attacker = createTestDevice('browser_extension', clock.now);
      const phoneToken = await registerAndLogin(app, phone, clock.now);
      await registerAndLogin(app, browser, clock.now);
      const attackerToken = await registerAndLogin(app, attacker, clock.now);

      // El atacante deposita un sobre que dice venir del navegador
      const spoofed = revocationFrom(browser, phone, clock.now);
      expect((await call(app, 'POST', '/v1/mailbox', { token: attackerToken, body: { envelope: spoofed } })).statusCode).toBe(401);
      // ...o uno con su propio identificador pero firmado por otra identidad
      const foreignSignature = { ...revocationFrom(attacker, phone, clock.now), signature: spoofed.signature };
      expect((await call(app, 'POST', '/v1/mailbox', { token: attackerToken, body: { envelope: foreignSignature } })).statusCode).toBe(400);

      for (let index = 0; index < 10; index += 1) {
        const envelope = revocationFrom(attacker, phone, clock.now);
        expect((await call(app, 'POST', '/v1/mailbox', { token: attackerToken, body: { envelope } })).statusCode).toBe(202);
      }
      const overflow = revocationFrom(attacker, phone, clock.now);
      expect((await call(app, 'POST', '/v1/mailbox', { token: attackerToken, body: { envelope: overflow } })).statusCode).toBe(429);

      // Baja voluntaria: el token deja de valer y nadie puede escribirle
      expect((await call(app, 'DELETE', '/v1/devices/me', { token: phoneToken })).statusCode).toBe(200);
      expect((await call(app, 'GET', '/v1/mailbox', { token: phoneToken })).statusCode).toBe(401);
      const afterRevoke = revocationFrom(attacker, phone, clock.now);
      expect((await call(app, 'POST', '/v1/mailbox', { token: attackerToken, body: { envelope: afterRevoke } })).statusCode).toBe(404);
      await relay.closeGracefully();
    });

    it('caduca los sobres a los 14 días y los purga', async () => {
      const { relay, clock } = await startHarness(makeRepositories);
      const app = relay.app;
      const phone = createTestDevice('mobile', clock.now);
      const browser = createTestDevice('browser_extension', clock.now);
      await registerAndLogin(app, phone, clock.now);
      const browserToken = await registerAndLogin(app, browser, clock.now);
      const envelope = revocationFrom(browser, phone, clock.now);
      expect((await call(app, 'POST', '/v1/mailbox', { token: browserToken, body: { envelope } })).statusCode).toBe(202);

      clock.now += 15 * 86_400_000;
      const purged = await relay.mailbox.purgeExpired();
      expect(purged.items).toBeGreaterThanOrEqual(1);
      await relay.closeGracefully();
    });

    it('guarda el respaldo de recuperación sin cuenta y no revela si existe ante una clave incorrecta', async () => {
      const { relay, clock } = await startHarness(makeRepositories);
      const app = relay.app;
      const locator = randomLocator();
      const backup: RecoveryBackup = {
        format: RECOVERY_BACKUP_FORMAT,
        wordlist: 'es',
        kdf: 'ARGON2ID',
        kdfParams: { memoryKiB: 8_192, iterations: 2, parallelism: 1 },
        saltB64: encodeBase64Url(randomBytes(32)),
        wrappedRootKey: { nonceB64: encodeBase64Url(randomBytes(24)), ciphertextB64: encodeBase64Url(randomBytes(48)) },
        sealedVault: { format: 'opaque', revision: 3 },
        updatedAt: clock.now,
      };
      expect((await call(app, 'PUT', '/v1/recovery', { body: { ...locator, backup } })).statusCode).toBe(200);
      const fetched = await call(app, 'POST', '/v1/recovery/fetch', { body: locator });
      expect(fetched.body).toEqual({ backup });

      const wrongKey = { ...locator, authKeyB64: randomLocator().authKeyB64 };
      expect((await call(app, 'POST', '/v1/recovery/fetch', { body: wrongKey })).statusCode).toBe(404);
      expect((await call(app, 'POST', '/v1/recovery/fetch', { body: randomLocator() })).statusCode).toBe(404);
      expect((await call(app, 'PUT', '/v1/recovery', { body: { ...wrongKey, backup } })).statusCode).toBe(401);

      expect((await call(app, 'POST', '/v1/recovery/delete', { body: locator })).statusCode).toBe(200);
      expect((await call(app, 'POST', '/v1/recovery/fetch', { body: locator })).statusCode).toBe(404);
      await relay.closeGracefully();
    });

    it('aplica CORS solo a los orígenes de la lista blanca', async () => {
      const { relay } = await startHarness(makeRepositories);
      const allowed = await call(relay.app, 'OPTIONS', '/v1/mailbox', { origin: ALLOWED_ORIGIN });
      expect(allowed.statusCode).toBe(204);
      expect(allowed.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
      const denied = await call(relay.app, 'OPTIONS', '/v1/mailbox', { origin: 'https://evil.example' });
      expect(denied.statusCode).toBe(403);
      await relay.closeGracefully();
    });
  });
}

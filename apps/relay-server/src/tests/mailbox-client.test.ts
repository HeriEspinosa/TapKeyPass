/**
 * Prueba de extremo a extremo del cliente compartido del buzón (`MailboxDeviceClient` +
 * `FetchMailboxApi`) contra el relay real escuchando en un puerto local.
 * Autor: Ing. Heri Espinosa
 *
 * Simula el caso que la Fase 2 dejaba abierto: el navegador revoca mientras el teléfono está
 * desconectado; al volver, el teléfono recoge el aviso sellado y rompe el vínculo.
 */

import {
  FetchMailboxApi,
  MailboxDeviceClient,
  createRecoveryBackup,
  deriveDeviceIdentity,
  deriveRecoveryLocator,
  generateDeviceIdentitySeed,
  generateRecoveryPhrase,
  openRecoveryBackup,
  randomBytes,
  randomUuid,
  resolveRecoveryPhrase,
  type HandshakeSigner,
  type StoredPrekeySeeds,
} from '@tapkeypass/shared-crypto';
import type { DevicePlatform } from '@tapkeypass/shared-types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadRelayConfig } from '../common/config.js';
import { createRelayServer, type RelayServerHandle } from '../infrastructure/server.js';
import { createMemoryMailboxRepositories } from '../infrastructure/mailbox/memory-repositories.js';

const clock = { now: Date.now() };
let relay: RelayServerHandle;
let origin = '';

function device(platform: DevicePlatform) {
  const signer: HandshakeSigner = { deviceId: randomUuid(), identity: deriveDeviceIdentity(generateDeviceIdentitySeed()) };
  let stored: StoredPrekeySeeds | null = null;
  const client = new MailboxDeviceClient({
    api: new FetchMailboxApi(),
    seeds: {
      load: async () => stored,
      save: async (seeds) => {
        stored = seeds;
      },
    },
    signer: async () => signer,
    platform,
    now: () => clock.now,
  });
  return { signer, client, peer: { deviceId: signer.deviceId, identity: signer.identity.publicIdentity }, seeds: () => stored };
}

beforeAll(async () => {
  relay = await createRelayServer(loadRelayConfig({ RELAY_LOG_LEVEL: 'silent' }), {
    mailboxRepositories: createMemoryMailboxRepositories(),
    now: () => clock.now,
  });
  await relay.app.listen({ host: '127.0.0.1', port: 0 });
  const address = relay.app.server.address();
  if (!address || typeof address === 'string') {
    throw new Error('El relay de prueba no expuso un puerto.');
  }
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await relay.closeGracefully();
});

describe('Cliente del buzón de extremo a extremo', () => {
  it('entrega una revocación hecha con el teléfono desconectado y descarta remitentes desconocidos', async () => {
    const phone = device('mobile');
    const browser = device('browser_extension');
    const stranger = device('browser_extension');
    await phone.client.ensureRegistered(origin);

    await browser.client.sendRevocation(origin, phone.peer);
    await stranger.client.sendRevocation(origin, phone.peer);

    const result = await phone.client.processInbox(origin, [browser.peer]);
    expect(result.revokedBy).toEqual([browser.signer.deviceId]);
    expect(result.discarded).toBe(1);

    // Todo quedó confirmado: el buzón está vacío
    expect(await phone.client.processInbox(origin, [browser.peer])).toEqual({ revokedBy: [], discarded: 0 });
  });

  it('rota la prekey antes de caducar y sigue abriendo sobres sellados a la anterior', async () => {
    const phone = device('mobile');
    const browser = device('browser_extension');
    await phone.client.ensureRegistered(origin);
    const firstSeed = phone.seeds()?.current.seedB64;

    // Día 22,9: el navegador sella hacia la prekey vigente (caduca el día 30)...
    clock.now += Math.round(22.9 * 86_400_000);
    await browser.client.sendRevocation(origin, phone.peer);
    // ...día 23,9: el teléfono rota (falta menos de una semana) y aun así abre el sobre
    clock.now += 86_400_000;
    const result = await phone.client.processInbox(origin, [browser.peer]);
    expect(phone.seeds()?.previous?.seedB64).toBe(firstSeed);
    expect(phone.seeds()?.current.seedB64).not.toBe(firstSeed);
    expect(result.revokedBy).toEqual([browser.signer.deviceId]);
  });

  it('guarda y recupera el respaldo de recuperación solo con el código correcto', async () => {
    const api = new FetchMailboxApi();
    const phrase = resolveRecoveryPhrase(generateRecoveryPhrase('en').join(' '));
    if (!phrase) {
      throw new Error('Código de prueba inválido.');
    }
    const rootKey = randomBytes(32);
    const { locator, backup } = createRecoveryBackup({
      phrase,
      rootKey,
      sealedVault: { format: 'tapkeypass-sealed-vault-v2', demo: true },
      nowMs: clock.now,
      kdfParams: { memoryKiB: 8_192, iterations: 2, parallelism: 1 },
    });
    await api.putRecovery(origin, locator, backup);

    const fetched = await api.fetchRecovery(origin, deriveRecoveryLocator(phrase));
    expect(openRecoveryBackup(phrase, fetched).rootKey).toEqual(rootKey);
    const otherPhrase = resolveRecoveryPhrase(generateRecoveryPhrase('en').join(' '));
    if (!otherPhrase) {
      throw new Error('Código de prueba inválido.');
    }
    const wrongLocator = { recoveryId: locator.recoveryId, authKeyB64: deriveRecoveryLocator(otherPhrase).authKeyB64 };
    await expect(api.fetchRecovery(origin, wrongLocator)).rejects.toMatchObject({ code: 'RECOVERY_NOT_FOUND' });
  });
});

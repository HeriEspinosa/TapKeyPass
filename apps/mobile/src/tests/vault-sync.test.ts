/**
 * Pruebas de la sincronía entre teléfonos y de los espacios compartidos (Fase 4b).
 * Autor: Ing. Heri Espinosa
 *
 * Usa la criptografía real (sobres sellados, firmas híbridas, Claves de Espacio) y un relay falso
 * en memoria que solo guarda y entrega sobres opacos. Verifica:
 * - Vincular un teléfono nuevo: código de seguridad igual en ambos, la bóveda llega completa,
 *   y desde ahí los cambios, borrados, movimientos y espacios nuevos viajan en ambos sentidos.
 * - Compartir un espacio con otra persona: invitación, aceptación, rol de lector que no puede
 *   escribir, editor que sí, y salida con rotación de la Clave de Espacio.
 * - Ataques: tarjeta con otra identidad (relay que miente), prueba falsa de la tarjeta y
 *   lotes escritos por quien no tiene permiso.
 * - Fase 7b: atestación de organización entregada a un teléfono vinculado (y no a otros).
 */

import {
  MailboxDeviceClient,
  deriveDeviceIdentity,
  encodeBase64Url,
  generateDeviceIdentitySeed,
  randomBytes,
  randomUuid,
  sealWorkspaceChanges,
  signOrgAttestation,
  type HandshakeSigner,
  type MailboxApi,
  type StoredPrekeySeeds,
} from '@tapkeypass/shared-crypto';
import {
  TapKeyPassError,
  type DeviceIdentityPublic,
  type PendingItem,
  type SignedKemPrekey,
} from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import type { EncryptedStoragePort, KeyringPort, SecretStorePort, StoredVaultEnvelope, TrustedDeviceStoragePort } from '../core/ports.js';
import { SyncStateRepository } from '../core/sync-state.js';
import { VaultService } from '../core/vault-service.js';
import { VaultSyncService } from '../core/vault-sync-service.js';

const ORIGIN = 'https://relay.example.com';

/** Relay falso: registra dispositivos, entrega prekeys y guarda sobres por destinatario (con cuota). */
function fakeRelay(maxPending = 200) {
  const devices = new Map<string, { identity: DeviceIdentityPublic; prekey: SignedKemPrekey }>();
  const tokens = new Map<string, string>();
  const queues = new Map<string, PendingItem[]>();
  /** Permite simular un relay que miente sobre la identidad de un dispositivo. */
  const identityOverrides = new Map<string, DeviceIdentityPublic>();
  const deviceOf = (token: string): string => {
    const deviceId = tokens.get(token);
    if (!deviceId) {
      throw new TapKeyPassError('MAILBOX_AUTH_FAILED', 'token');
    }
    return deviceId;
  };
  const unused = async (): Promise<never> => {
    throw new Error('No se usa en esta prueba.');
  };
  const api: MailboxApi = {
    register: async (_origin, request) => {
      devices.set(request.deviceId, { identity: request.identity, prekey: request.prekey });
    },
    challenge: async () => ({ challengeId: randomUuid(), nonceB64: encodeBase64Url(randomBytes(32)), expiresAt: Date.now() + 60_000 }),
    authenticate: async (_origin, request) => {
      const token = encodeBase64Url(randomBytes(32));
      tokens.set(token, request.deviceId);
      return { token, expiresAt: Date.now() + 900_000 };
    },
    lookupPrekey: async (_origin, token, deviceId) => {
      deviceOf(token);
      const device = devices.get(deviceId);
      if (!device) {
        throw new TapKeyPassError('DEVICE_NOT_TRUSTED', 'desconocido');
      }
      return { deviceId, identity: identityOverrides.get(deviceId) ?? device.identity, prekey: device.prekey };
    },
    deposit: async (_origin, token, envelope) => {
      deviceOf(token);
      const queue = queues.get(envelope.recipientDeviceId) ?? [];
      if (queue.length >= maxPending) {
        throw new TapKeyPassError('MAILBOX_QUOTA_EXCEEDED', 'lleno');
      }
      queue.push({ id: randomUuid(), envelope, receivedAt: Date.now() });
      queues.set(envelope.recipientDeviceId, queue);
    },
    fetchPending: async (_origin, token) => [...(queues.get(deviceOf(token)) ?? [])],
    acknowledge: async (_origin, token, ids) => {
      const deviceId = deviceOf(token);
      queues.set(deviceId, (queues.get(deviceId) ?? []).filter((item) => !ids.includes(item.id)));
    },
    setPushToken: unused,
    eraseDevice: unused,
    putRecovery: unused,
    fetchRecovery: unused,
    deleteRecovery: unused,
  };
  return { api, identityOverrides, pending: (deviceId: string) => queues.get(deviceId)?.length ?? 0 };
}

type Relay = ReturnType<typeof fakeRelay>;

async function phone(relay: Relay, label: string, sleep?: (ms: number) => Promise<void>) {
  let rootKey: Uint8Array | null = null;
  let sealed: StoredVaultEnvelope | null = null;
  let syncSealed: unknown = null;
  let seeds: StoredPrekeySeeds | null = null;
  const secrets = new Map<string, string>();
  const keyring: KeyringPort = {
    getVaultMasterKey: async () => (rootKey ? new Uint8Array(rootKey) : null),
    saveVaultMasterKey: async (key) => {
      rootKey = new Uint8Array(key);
    },
    deleteVaultMasterKey: async () => {
      rootKey = null;
    },
  };
  const storage: EncryptedStoragePort = {
    readSealedVault: async () => sealed,
    writeSealedVault: async (value) => {
      sealed = value;
    },
    readMigrationSnapshot: async () => null,
    writeMigrationSnapshot: async () => undefined,
    clearMigrationSnapshot: async () => undefined,
  };
  const secretStore: SecretStorePort = {
    getSecret: async (alias) => secrets.get(alias) ?? null,
    saveSecret: async (alias, value) => {
      secrets.set(alias, value);
    },
    deleteSecret: async (alias) => {
      secrets.delete(alias);
    },
  };
  const syncStorage: TrustedDeviceStoragePort = {
    readSealed: async () => syncSealed,
    writeSealed: async (value) => {
      syncSealed = value;
    },
  };
  const signer: HandshakeSigner = { deviceId: randomUuid(), identity: deriveDeviceIdentity(generateDeviceIdentitySeed()) };
  const vault = new VaultService({
    keyring,
    storage,
    biometrics: { isAvailable: async () => true, authenticate: async () => ({ authenticated: true, method: 'biometric' }) },
  });
  await vault.unlock('Desbloquear');
  const mailbox = new MailboxDeviceClient({
    api: relay.api,
    seeds: {
      load: async () => seeds,
      save: async (next) => {
        seeds = next;
      },
    },
    signer: async () => signer,
    platform: 'mobile',
  });
  const sync = new VaultSyncService({
    mailbox,
    vault,
    state: new SyncStateRepository({ secrets: secretStore, storage: syncStorage }),
    signer: async () => signer,
    origin: () => ORIGIN,
    label: () => label,
    sleep,
  });
  await mailbox.ensureRegistered(ORIGIN);
  await sync.publishLocalChanges();
  return { label, signer, vault, sync, mailbox };
}

type Phone = Awaited<ReturnType<typeof phone>>;

function titles(target: Phone): string[] {
  return target.vault
    .getVaultSnapshot()
    .items.map((item) =>
      item.type === 'secure_note'
        ? item.title
        : item.type === 'login'
          ? item.serviceName
          : item.type === 'api_secret'
            ? item.name
            : item.rpId,
    )
    .sort();
}

async function link(existing: Phone, fresh: Phone, overwrite = false): Promise<void> {
  const { uri } = await existing.sync.createCard('link');
  const shown = await fresh.sync.startLink(uri, overwrite);
  await existing.sync.processInbox();
  const request = (await existing.sync.overview()).linkRequests[0];
  expect(request?.safetyCode).toBe(shown.safetyCode);
  await existing.sync.answerLinkRequest(fresh.signer.deviceId, true);
  await fresh.sync.processInbox();
}

describe('Teléfonos vinculados', () => {
  it('el teléfono nuevo recibe la bóveda completa y los cambios viajan en ambos sentidos', async () => {
    const relay = fakeRelay();
    const ana = await phone(relay, 'Teléfono de Ana');
    const tablet = await phone(relay, 'Tableta de Ana');
    const acme = await ana.vault.createWorkspace({ name: 'Cliente Acme' });
    await ana.vault.addSecureNote({ title: 'Router', body: 'clave wifi' });
    const token = await ana.vault.addApiSecret({ name: 'Token Acme', secret: 'sk_live_1' }, acme.id);
    await ana.sync.publishLocalChanges();

    await link(ana, tablet);
    const tabletVault = tablet.vault.getVaultSnapshot();
    expect(tabletVault.workspaces.map((workspace) => workspace.name).sort()).toEqual(['Cliente Acme', 'Personal']);
    expect(titles(tablet)).toEqual(['Router', 'Token Acme']);
    expect((await tablet.sync.overview()).linkedPhones.map((p) => p.label)).toEqual(['Teléfono de Ana']);
    expect((await ana.sync.overview()).linkedPhones.map((p) => p.label)).toEqual(['Tableta de Ana']);

    // La tableta edita y crea; el teléfono lo recibe.
    await tablet.vault.updateApiSecret(token.id, { secret: 'sk_live_2' });
    await tablet.vault.addSecureNote({ title: 'Alarma', body: '1234' }, acme.id);
    await tablet.sync.publishLocalChanges();
    await ana.sync.processInbox();
    expect(titles(ana)).toEqual(['Alarma', 'Router', 'Token Acme']);
    const updated = ana.vault.getVaultSnapshot().items.find((item) => item.id === token.id);
    expect(updated?.type === 'api_secret' ? updated.secret : null).toBe('sk_live_2');

    // El teléfono borra, mueve y crea un espacio; la tableta lo refleja sin reenviar nada.
    const router = ana.vault.getVaultSnapshot().items.find((item) => item.type === 'secure_note' && item.title === 'Router');
    await ana.vault.deleteItem(token.id);
    await ana.vault.moveItem(router?.id ?? '', acme.id);
    const beta = await ana.vault.createWorkspace({ name: 'Cliente Beta' });
    await ana.vault.addSecureNote({ title: 'Beta VPN', body: 'vpn' }, beta.id);
    await ana.sync.publishLocalChanges();
    await tablet.sync.processInbox();
    expect(titles(tablet)).toEqual(['Alarma', 'Beta VPN', 'Router']);
    expect(tablet.vault.getVaultSnapshot().items.find((item) => item.id === router?.id)?.workspaceId).toBe(acme.id);
    await tablet.sync.publishLocalChanges();
    expect(relay.pending(ana.signer.deviceId)).toBe(0);
  });

  it('pide confirmación para reemplazar una bóveda con contenido y no se une con una tarjeta suplantada', async () => {
    const relay = fakeRelay();
    const ana = await phone(relay, 'Ana');
    const used = await phone(relay, 'Usado');
    await used.vault.addSecureNote({ title: 'Local', body: 'x' });
    const { uri } = await ana.sync.createCard('link');
    await expect(used.sync.startLink(uri, false)).rejects.toMatchObject({ code: 'LINK_OVERWRITE_REQUIRED' });

    // El relay miente: dice que el dueño de la tarjeta tiene otra identidad.
    const impostor = deriveDeviceIdentity(generateDeviceIdentitySeed());
    relay.identityOverrides.set(ana.signer.deviceId, impostor.publicIdentity);
    await expect(used.sync.startLink(uri, true)).rejects.toMatchObject({ code: 'CONTACT_CARD_INVALID' });
    relay.identityOverrides.clear();

    await link(ana, used, true);
    expect(titles(used)).toEqual([]);
  });

  it('si el buzón del teléfono nuevo se llena, espera a que lo vacíe y termina de enviar la bóveda', async () => {
    const relay = fakeRelay(4);
    let fresh: Phone | null = null;
    let waits = 0;
    // Mientras el teléfono con la bóveda espera, el nuevo recoge su buzón (como hace cada 3 s).
    const ana = await phone(relay, 'Ana', async () => {
      waits += 1;
      await fresh?.sync.processInbox();
    });
    fresh = await phone(relay, 'Nuevo');
    for (let index = 0; index < 3; index += 1) {
      const workspace = await ana.vault.createWorkspace({ name: `Cliente ${index}` });
      await ana.vault.addSecureNote({ title: `Nota ${index}`, body: 'x' }, workspace.id);
    }
    await link(ana, fresh);
    expect(waits).toBeGreaterThan(0);
    expect(titles(fresh)).toEqual(['Nota 0', 'Nota 1', 'Nota 2']);
  });

  it('ignora una solicitud de vínculo que no conoce el código del QR', async () => {
    const relay = fakeRelay();
    const ana = await phone(relay, 'Ana');
    const intruder = await phone(relay, 'Intruso');
    await ana.sync.createCard('link');
    await intruder.mailbox.sendSealed(
      ORIGIN,
      { deviceId: ana.signer.deviceId, identity: ana.signer.identity.publicIdentity },
      {
        kind: 'device_link_request',
        label: 'Intruso',
        identity: intruder.signer.identity.publicIdentity,
        proofB64: encodeBase64Url(randomBytes(32)),
      },
    );
    await ana.sync.processInbox();
    expect((await ana.sync.overview()).linkRequests).toHaveLength(0);
    expect(relay.pending(ana.signer.deviceId)).toBe(0);
  });
});

describe('Organizaciones entre teléfonos vinculados (Fase 7b)', () => {
  it('el teléfono vinculado recibe su atestación; un teléfono ajeno no puede colarle una', async () => {
    const relay = fakeRelay();
    const primary = await phone(relay, 'Principal');
    const secondary = await phone(relay, 'Secundario');
    const stranger = await phone(relay, 'Ajeno');
    await link(primary, secondary);
    const orgId = randomUuid();
    const memberId = randomUuid();
    const issue = async (deviceId: string) =>
      signOrgAttestation(
        { v: 1, orgId, memberId, deviceId, signerDeviceId: primary.signer.deviceId, issuedAt: Date.now() },
        primary.signer.identity,
      );

    expect(await primary.sync.shareOrgAttestation(issue)).toBe(1);
    // Un teléfono que no está vinculado firma una atestación para el secundario.
    await stranger.mailbox.sendSealed(ORIGIN, { deviceId: secondary.signer.deviceId, identity: secondary.signer.identity.publicIdentity }, {
      kind: 'org_attachment',
      attestation: signOrgAttestation(
        { v: 1, orgId, memberId, deviceId: secondary.signer.deviceId, signerDeviceId: stranger.signer.deviceId, issuedAt: Date.now() },
        stranger.signer.identity,
      ),
    });

    const result = await secondary.sync.processInbox();
    expect(result.orgAttestations).toHaveLength(1);
    expect(result.orgAttestations[0]).toMatchObject({ orgId, memberId, deviceId: secondary.signer.deviceId, signerDeviceId: primary.signer.deviceId });
  });
});

describe('Espacios compartidos con otra persona', () => {
  it('invitación aceptada, lector sin escritura, editor con escritura y salida con rotación de clave', async () => {
    const relay = fakeRelay();
    const owner = await phone(relay, 'Agencia');
    const viewer = await phone(relay, 'Contadora');
    const editor = await phone(relay, 'Desarrollador');
    const acme = await owner.vault.createWorkspace({ name: 'Cliente Acme' });
    await owner.vault.addApiSecret({ name: 'Stripe', secret: 'sk_live_9' }, acme.id);
    await owner.vault.addSecureNote({ title: 'Privada', body: 'solo mía' });
    await owner.sync.publishLocalChanges();

    // El espacio personal no se comparte.
    const card = await viewer.sync.createCard('share');
    const personal = owner.vault.defaultWorkspaceId();
    await expect(owner.sync.inviteToWorkspace(card.uri, personal, 'viewer')).rejects.toMatchObject({
      code: 'WORKSPACE_SHARE_DENIED',
    });

    const sent = await owner.sync.inviteToWorkspace(card.uri, acme.id, 'viewer');
    await viewer.sync.processInbox();
    const invite = (await viewer.sync.overview()).invitesIn[0];
    expect(invite).toMatchObject({ from: 'Agencia', role: 'viewer', workspaceName: 'Cliente Acme', safetyCode: sent.safetyCode });
    // Antes de aceptar no llegó ningún secreto.
    expect(titles(viewer)).toEqual([]);
    await viewer.sync.answerInvite(invite?.inviteId ?? '', true);
    await owner.sync.processInbox();
    await viewer.sync.processInbox();
    expect(titles(viewer)).toEqual(['Stripe']);
    expect((await viewer.sync.overview()).roles[acme.id]).toBe('viewer');

    // Editor invitado y aceptado.
    const editorCard = await editor.sync.createCard('share');
    await owner.sync.inviteToWorkspace(editorCard.uri, acme.id, 'editor');
    await editor.sync.processInbox();
    await editor.sync.answerInvite((await editor.sync.overview()).invitesIn[0]?.inviteId ?? '', true);
    await owner.sync.processInbox();
    await editor.sync.processInbox();
    await viewer.sync.processInbox();
    expect((await owner.sync.members(acme.id)).map((member) => member.role).sort()).toEqual(['editor', 'owner', 'viewer']);

    // El editor escribe: lo reciben el dueño y la lectora.
    await editor.vault.addSecureNote({ title: 'Acceso FTP', body: 'ftp' }, acme.id);
    await editor.sync.publishLocalChanges();
    await owner.sync.processInbox();
    await viewer.sync.processInbox();
    expect(titles(owner)).toEqual(['Acceso FTP', 'Privada', 'Stripe']);
    expect(titles(viewer)).toEqual(['Acceso FTP', 'Stripe']);

    // La lectora intenta escribir enviando un lote a mano: el dueño lo descarta.
    const forged = sealWorkspaceChanges(viewer.vault.exportWorkspaceKey(acme.id), 1, {
      workspaceId: acme.id,
      upserts: [
        {
          type: 'secure_note',
          id: randomUuid(),
          workspaceId: acme.id,
          title: 'Falsa',
          body: 'x',
          tags: [],
          favorite: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      deletions: [],
    });
    await viewer.mailbox.sendSealed(ORIGIN, { deviceId: owner.signer.deviceId, identity: owner.signer.identity.publicIdentity }, forged);
    await owner.sync.processInbox();
    expect(titles(owner)).not.toContain('Falsa');

    // El dueño saca a la lectora: la clave rota, ella pierde el espacio y no recibe cambios nuevos.
    const keyBefore = encodeBase64Url(owner.vault.exportWorkspaceKey(acme.id));
    await owner.sync.removeMember(acme.id, viewer.signer.deviceId);
    expect(encodeBase64Url(owner.vault.exportWorkspaceKey(acme.id))).not.toBe(keyBefore);
    await viewer.sync.processInbox();
    expect(viewer.vault.getVaultSnapshot().workspaces.some((workspace) => workspace.id === acme.id)).toBe(false);
    await editor.sync.processInbox();
    expect(encodeBase64Url(editor.vault.exportWorkspaceKey(acme.id))).toBe(
      encodeBase64Url(owner.vault.exportWorkspaceKey(acme.id)),
    );
    await owner.vault.addSecureNote({ title: 'Nueva', body: 'n' }, acme.id);
    await owner.sync.publishLocalChanges();
    expect(relay.pending(viewer.signer.deviceId)).toBe(0);
    await editor.sync.processInbox();
    expect(titles(editor)).toContain('Nueva');

    // El editor se va por su cuenta: desaparece del registro del dueño.
    await editor.sync.leaveWorkspace(acme.id);
    await owner.sync.processInbox();
    expect((await owner.sync.members(acme.id)).map((member) => member.label)).toEqual(['Agencia']);
  });
});

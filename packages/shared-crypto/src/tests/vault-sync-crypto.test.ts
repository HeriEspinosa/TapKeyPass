/**
 * Pruebas de la criptografía de la sincronía entre teléfonos y espacios compartidos (Fase 4b).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - Tarjeta de contacto: ida y vuelta por URI, caducidad, propósito, huella y prueba HMAC
 *   ligada a la identidad de quien escribe (otra identidad u otro código no sirven).
 * - Registro de miembros: firma de un dueño, rechazo de firmas de editores o desconocidos,
 *   versiones antiguas y presentaciones de quien no nos presentó.
 * - Lotes de cambios: ida y vuelta, rechazo con la clave de otra época o con el AAD cambiado,
 *   y reparto en lotes que caben en un sobre.
 */

import { SYNC, TapKeyPassError, type VaultItem, type WorkspaceRoster } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  cardMatchesIdentity,
  computeContactProof,
  createContactCard,
  deriveDeviceIdentity,
  evaluateIncomingRoster,
  formatContactUri,
  generateDeviceIdentitySeed,
  openWorkspaceChanges,
  parseContactUri,
  randomBytes,
  randomUuid,
  sealWorkspaceChanges,
  signWorkspaceRoster,
  splitChangeSet,
  verifyContactProof,
} from '../index.js';

const NOW = 1_800_000_000_000;
const ORIGIN = 'https://relay.example.com';

function device(label: string) {
  return { deviceId: randomUuid(), label, identity: deriveDeviceIdentity(generateDeviceIdentitySeed()) };
}

function note(workspaceId: string, body: string): VaultItem {
  const iso = new Date(NOW).toISOString();
  return {
    type: 'secure_note',
    id: randomUuid(),
    workspaceId,
    title: 'Nota',
    body,
    tags: [],
    favorite: false,
    createdAt: iso,
    updatedAt: iso,
  };
}

describe('Tarjeta de contacto', () => {
  it('viaja por URI, fija la huella y prueba que quien escribe vio el QR', () => {
    const owner = device('Teléfono de Ana');
    const scanner = device('Teléfono nuevo');
    const card = createContactCard({
      purpose: 'link',
      relayOrigin: ORIGIN,
      deviceId: owner.deviceId,
      identity: owner.identity.publicIdentity,
      label: owner.label,
      nowMs: NOW,
    });
    const parsed = parseContactUri(formatContactUri(card), NOW + 1_000, 'link');
    expect(parsed).toEqual(card);
    expect(cardMatchesIdentity(parsed, owner.identity.publicIdentity)).toBe(true);
    expect(cardMatchesIdentity(parsed, scanner.identity.publicIdentity)).toBe(false);

    const context = {
      purpose: 'link' as const,
      cardOwnerDeviceId: owner.deviceId,
      senderDeviceId: scanner.deviceId,
      senderIdentity: scanner.identity.publicIdentity,
    };
    const proof = computeContactProof(parsed.code, context);
    expect(verifyContactProof(card.code, context, proof)).toBe(true);
    // Otra identidad (relay que sustituye la clave) u otro código no pasan.
    const intruder = device('Intruso');
    expect(verifyContactProof(card.code, { ...context, senderIdentity: intruder.identity.publicIdentity }, proof)).toBe(false);
    expect(verifyContactProof(card.code, { ...context, purpose: 'share' }, proof)).toBe(false);
    const otherCode = createContactCard({ ...card, identity: owner.identity.publicIdentity, nowMs: NOW }).code;
    expect(verifyContactProof(otherCode, context, proof)).toBe(false);
  });

  it('rechaza tarjetas caducadas, de otro propósito o con forma alterada', () => {
    const owner = device('Ana');
    const uri = formatContactUri(
      createContactCard({
        purpose: 'share',
        relayOrigin: ORIGIN,
        deviceId: owner.deviceId,
        identity: owner.identity.publicIdentity,
        label: owner.label,
        nowMs: NOW,
      }),
    );
    expect(() => parseContactUri(uri, NOW + SYNC.CONTACT_CARD_TTL_MS + 1)).toThrow(TapKeyPassError);
    expect(() => parseContactUri(uri, NOW, 'link')).toThrow(TapKeyPassError);
    expect(() => parseContactUri(uri.replace('&f=', '&f=x'), NOW)).toThrow(TapKeyPassError);
    expect(() => parseContactUri('tkp://pair?x=1', NOW)).toThrow(TapKeyPassError);
  });
});

describe('Registro firmado de miembros', () => {
  const owner = device('Dueño');
  const editor = device('Editora');
  const stranger = device('Desconocido');
  const workspaceId = randomUuid();
  const base: WorkspaceRoster = {
    v: 1,
    workspaceId,
    version: 1,
    keyEpoch: 1,
    issuedAt: NOW,
    signerDeviceId: owner.deviceId,
    members: [
      { deviceId: owner.deviceId, label: owner.label, identity: owner.identity.publicIdentity, role: 'owner' },
      { deviceId: editor.deviceId, label: editor.label, identity: editor.identity.publicIdentity, role: 'editor' },
    ],
  };
  const introducer = { deviceId: owner.deviceId, identity: owner.identity.publicIdentity };

  it('acepta el primero solo si lo firma quien nos presentó, y después solo versiones más nuevas de un dueño', () => {
    const v1 = signWorkspaceRoster(base, owner.identity);
    expect(evaluateIncomingRoster({ current: null, incoming: v1, introducer })).toBe('accept');
    expect(evaluateIncomingRoster({ current: null, incoming: v1, introducer: null })).toBe('reject');
    expect(
      evaluateIncomingRoster({
        current: null,
        incoming: v1,
        introducer: { deviceId: owner.deviceId, identity: stranger.identity.publicIdentity },
      }),
    ).toBe('reject');

    const v2 = signWorkspaceRoster(
      { ...base, version: 2, keyEpoch: 2, members: base.members.filter((member) => member.role === 'owner') },
      owner.identity,
    );
    expect(evaluateIncomingRoster({ current: v1, incoming: v2 })).toBe('accept');
    expect(evaluateIncomingRoster({ current: v2, incoming: v1 })).toBe('stale');
    expect(evaluateIncomingRoster({ current: v2, incoming: v2 })).toBe('same');
  });

  it('rechaza registros firmados por un editor, alterados o que no cumplen el esquema', () => {
    const v1 = signWorkspaceRoster(base, owner.identity);
    // Un editor no puede ascenderse: aunque firme con su identidad, no es dueño en el vigente.
    const promoted = {
      ...base,
      version: 2,
      signerDeviceId: editor.deviceId,
      members: base.members.map((member) => ({ ...member, role: 'owner' as const })),
    };
    expect(evaluateIncomingRoster({ current: v1, incoming: signWorkspaceRoster(promoted, editor.identity) })).toBe('reject');
    // Cambiar un rol después de firmar rompe la firma.
    const tampered = { ...v1, members: v1.members.map((member) => ({ ...member, role: 'owner' as const })) };
    expect(evaluateIncomingRoster({ current: null, incoming: tampered, introducer })).toBe('reject');
    // El firmante debe ser dueño dentro del propio registro.
    expect(() => signWorkspaceRoster({ ...base, signerDeviceId: editor.deviceId }, editor.identity)).toThrow();
  });
});

describe('Lotes de cambios por espacio', () => {
  it('solo abren con la clave de su época y su AAD', () => {
    const workspaceId = randomUuid();
    const key = randomBytes(32);
    const payload = sealWorkspaceChanges(key, 3, {
      workspaceId,
      upserts: [note(workspaceId, 'secreto del cliente')],
      deletions: [{ itemId: randomUuid(), deletedAt: new Date(NOW).toISOString() }],
    });
    expect(payload.ciphertextB64).not.toContain('secreto');
    expect(openWorkspaceChanges(key, payload).upserts[0]).toMatchObject({ body: 'secreto del cliente' });
    expect(() => openWorkspaceChanges(randomBytes(32), payload)).toThrow(TapKeyPassError);
    expect(() => openWorkspaceChanges(key, { ...payload, keyEpoch: 4 })).toThrow(TapKeyPassError);
    expect(() => openWorkspaceChanges(key, { ...payload, workspaceId: randomUuid() })).toThrow(TapKeyPassError);
  });

  it('reparte un espacio grande en lotes que caben en un sobre', () => {
    const workspaceId = randomUuid();
    const upserts = Array.from({ length: 40 }, () => note(workspaceId, 'x'.repeat(19_000)));
    const deletions = Array.from({ length: 3_000 }, () => ({ itemId: randomUuid(), deletedAt: new Date(NOW).toISOString() }));
    const batches = splitChangeSet({ workspaceId, upserts, deletions });
    expect(batches.length).toBeGreaterThan(4);
    expect(batches.flatMap((batch) => batch.upserts)).toHaveLength(40);
    expect(batches.flatMap((batch) => batch.deletions)).toHaveLength(3_000);
    for (const batch of batches) {
      expect(JSON.stringify(batch).length).toBeLessThanOrEqual(SYNC.CHANGESET_TARGET_BYTES);
    }
    expect(splitChangeSet({ workspaceId, upserts: [], deletions: [] })).toEqual([]);
  });
});

/**
 * Pruebas de las firmas y del cliente de organizaciones (Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica:
 * - La atestación solo verifica con la identidad del teléfono que la firmó y con sus datos exactos.
 * - Las firmas de unirse, atestar y sumarse no se pueden intercambiar (dominios separados).
 * - Un nombre visible con `|` no vuelve ambigua la carga firmada.
 * - La petición de sumarse queda ligada a una atestación concreta.
 * - El cliente registra el dispositivo antes de unirse o sumarse, firma con su identidad y usa el
 *   token del buzón en las demás operaciones.
 */

import type { OrgAttestation, OrgMembership } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  OrganizationClient,
  deriveDeviceIdentity,
  generateDeviceIdentitySeed,
  orgAttachSigningPayload,
  orgAttestationSigningPayload,
  orgEnrollSigningPayload,
  randomUuid,
  signOrgAttestation,
  signOrgEnroll,
  verifyHybridSignature,
  verifyOrgAttestation,
  type OrganizationApi,
} from '../index.js';

const NOW = 1_800_000_000_000;

function newIdentity() {
  return deriveDeviceIdentity(generateDeviceIdentitySeed());
}

function attestationBy(identity: ReturnType<typeof newIdentity>, overrides: Partial<Omit<OrgAttestation, 'signature'>> = {}) {
  return signOrgAttestation(
    {
      v: 1,
      orgId: randomUuid(),
      memberId: randomUuid(),
      deviceId: randomUuid(),
      signerDeviceId: randomUuid(),
      issuedAt: NOW,
      ...overrides,
    },
    identity,
  );
}

describe('firmas de organización', () => {
  it('la atestación verifica solo con su teléfono y sus datos exactos', () => {
    const phone = newIdentity();
    const attestation = attestationBy(phone);
    expect(verifyOrgAttestation(attestation, phone.publicIdentity)).toBe(true);
    expect(verifyOrgAttestation(attestation, newIdentity().publicIdentity)).toBe(false);
    expect(verifyOrgAttestation({ ...attestation, deviceId: randomUuid() }, phone.publicIdentity)).toBe(false);
    expect(verifyOrgAttestation({ ...attestation, issuedAt: NOW + 1 }, phone.publicIdentity)).toBe(false);
  });

  it('una firma de unirse no sirve como atestación ni al revés', () => {
    const phone = newIdentity();
    const deviceId = randomUuid();
    const enroll = signOrgEnroll({ deviceId, code: 'A'.repeat(22), label: 'Ana', requestedAt: NOW }, phone);
    const { signature, ...unsignedEnroll } = enroll;
    expect(verifyHybridSignature(phone.publicIdentity, 'org-enroll', orgEnrollSigningPayload(unsignedEnroll), signature)).toBe(true);
    expect(verifyHybridSignature(phone.publicIdentity, 'org-attestation', orgEnrollSigningPayload(unsignedEnroll), signature)).toBe(false);

    const attestation = attestationBy(phone);
    const { signature: attestationSignature, ...unsignedAttestation } = attestation;
    expect(
      verifyHybridSignature(phone.publicIdentity, 'org-enroll', orgAttestationSigningPayload(unsignedAttestation), attestationSignature),
    ).toBe(false);
  });

  it('un nombre con «|» no produce la misma carga que otro reparto de campos', () => {
    const deviceId = randomUuid();
    const a = orgEnrollSigningPayload({ deviceId, code: 'A'.repeat(22), label: 'Ana|1800000000000', requestedAt: NOW });
    const b = orgEnrollSigningPayload({ deviceId, code: 'A'.repeat(22), label: 'Ana', requestedAt: NOW });
    expect(new TextDecoder().decode(a)).not.toBe(new TextDecoder().decode(b));
  });

  it('la petición de sumarse queda ligada a una atestación concreta', () => {
    const phone = newIdentity();
    const deviceId = randomUuid();
    const first = attestationBy(phone, { deviceId });
    const second = attestationBy(phone, { deviceId, issuedAt: NOW + 1_000 });
    const payloadA = orgAttachSigningPayload({ deviceId, attestation: first, requestedAt: NOW });
    const payloadB = orgAttachSigningPayload({ deviceId, attestation: second, requestedAt: NOW });
    expect(new TextDecoder().decode(payloadA)).not.toBe(new TextDecoder().decode(payloadB));
  });
});

describe('OrganizationClient', () => {
  const ORIGIN = 'https://relay.example.test';
  const MEMBERSHIP: OrgMembership = {
    organization: { orgId: randomUuid(), name: 'Agencia Norte', plan: 'teams', maxDevicesPerMember: null, createdAt: NOW, planExpiresAt: null },
    member: {
      memberId: randomUuid(),
      role: 'owner',
      label: 'Ana',
      primaryDeviceId: randomUuid(),
      joinedAt: NOW,
      removedAt: null,
      devices: [],
    },
  };

  function setup() {
    const identity = newIdentity();
    const deviceId = randomUuid();
    const calls: string[] = [];
    const unused = async (): Promise<never> => {
      throw new Error('No se usa en esta prueba.');
    };
    const api: OrganizationApi = {
      enroll: async (_origin, request) => {
        calls.push(`enroll:${request.deviceId}`);
        const { signature, ...unsigned } = request;
        expect(verifyHybridSignature(identity.publicIdentity, 'org-enroll', orgEnrollSigningPayload(unsigned), signature)).toBe(true);
        expect(request.code).toBe('B'.repeat(22));
        return MEMBERSHIP;
      },
      attach: async (_origin, request) => {
        calls.push(`attach:${request.attestation.deviceId}`);
        return MEMBERSHIP;
      },
      membership: async (_origin, token) => {
        calls.push(`membership:${token}`);
        return null;
      },
      leave: unused,
      renameOrganization: unused,
      createInvite: unused,
      listInvites: unused,
      revokeInvite: unused,
      listMembers: unused,
      setMemberRole: unused,
      removeMember: unused,
      auditLog: unused,
    };
    const client = new OrganizationClient({
      api,
      mailbox: {
        ensureRegistered: async () => {
          calls.push('register');
        },
        accessToken: async () => 'token-de-prueba',
      },
      signer: async () => ({ deviceId, identity }),
      now: () => NOW,
    });
    return { client, calls, deviceId, identity };
  }

  it('se registra antes de unirse y firma con su identidad (código recortado)', async () => {
    const { client, calls, deviceId } = setup();
    await client.enroll(ORIGIN, `  ${'B'.repeat(22)}  `, 'Ana');
    expect(calls).toEqual(['register', `enroll:${deviceId}`]);
  });

  it('firma atestaciones verificables para otro dispositivo', async () => {
    const { client, deviceId, identity } = setup();
    const target = randomUuid();
    const attestation = await client.issueAttestation(MEMBERSHIP, target);
    expect(attestation).toMatchObject({
      orgId: MEMBERSHIP.organization.orgId,
      memberId: MEMBERSHIP.member.memberId,
      deviceId: target,
      signerDeviceId: deviceId,
      issuedAt: NOW,
    });
    expect(verifyOrgAttestation(attestation, identity.publicIdentity)).toBe(true);
  });

  it('se registra antes de sumarse y usa el token del buzón para consultar', async () => {
    const { client, calls, deviceId } = setup();
    await client.attach(ORIGIN, attestationBy(newIdentity(), { deviceId }));
    await client.membership(ORIGIN);
    expect(calls).toEqual(['register', `attach:${deviceId}`, 'membership:token-de-prueba']);
  });
});

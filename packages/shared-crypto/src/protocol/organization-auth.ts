/**
 * Cargas firmadas de organizaciones (Fase 7b): unirse, atestación y sumar un dispositivo.
 * Autor: Ing. Heri Espinosa
 *
 * El cliente y el relay construyen exactamente la misma carga canónica. Cada una se firma en su
 * propio dominio (`org-enroll`, `org-attestation`, `org-attach`), así una firma nunca sirve en
 * otro contexto. Los textos libres (el nombre visible) se codifican en base64url para que un `|`
 * dentro del nombre no pueda hacer ambigua la carga.
 */

import type {
  DeviceIdentityPublic,
  OrgAttachRequest,
  OrgAttestation,
  OrgEnrollRequest,
} from '@tapkeypass/shared-types';
import { encodeBase64Url, utf8ToBytes } from '../core/bytes.js';
import { verifyHybridSignature, type DeviceIdentityKeyPair } from '../core/identity.js';

export type UnsignedOrgEnroll = Omit<OrgEnrollRequest, 'signature'>;
export type UnsignedOrgAttestation = Omit<OrgAttestation, 'signature'>;
export type UnsignedOrgAttach = Omit<OrgAttachRequest, 'signature'>;

/** Carga de «quiero unirme con este código»: liga el código, el nombre visible y el momento. */
export function orgEnrollSigningPayload(request: UnsignedOrgEnroll): Uint8Array {
  return utf8ToBytes(
    [
      'TAPKEYPASS-ORG-ENROLL-V1',
      request.deviceId,
      request.code,
      encodeBase64Url(utf8ToBytes(request.label)),
      request.requestedAt,
    ].join('|'),
  );
}

export function signOrgEnroll(request: UnsignedOrgEnroll, identity: DeviceIdentityKeyPair): OrgEnrollRequest {
  return { ...request, signature: identity.sign('org-enroll', orgEnrollSigningPayload(request)) };
}

/** Carga de la atestación: «el dispositivo X pertenece al miembro M de la organización O». */
export function orgAttestationSigningPayload(attestation: UnsignedOrgAttestation): Uint8Array {
  return utf8ToBytes(
    [
      'TAPKEYPASS-ORG-ATTEST-V1',
      attestation.v,
      attestation.orgId,
      attestation.memberId,
      attestation.deviceId,
      attestation.signerDeviceId,
      attestation.issuedAt,
    ].join('|'),
  );
}

export function signOrgAttestation(attestation: UnsignedOrgAttestation, identity: DeviceIdentityKeyPair): OrgAttestation {
  return { ...attestation, signature: identity.sign('org-attestation', orgAttestationSigningPayload(attestation)) };
}

/** Verifica la atestación con la identidad del teléfono que dice firmarla. Nunca lanza. */
export function verifyOrgAttestation(attestation: OrgAttestation, signerIdentity: DeviceIdentityPublic): boolean {
  const { signature, ...unsigned } = attestation;
  return verifyHybridSignature(signerIdentity, 'org-attestation', orgAttestationSigningPayload(unsigned), signature);
}

/**
 * Carga de «acepto sumarme»: la firma el dispositivo que se suma e incluye la atestación entera
 * (con su firma), así no se puede presentar con otra atestación.
 */
export function orgAttachSigningPayload(request: UnsignedOrgAttach): Uint8Array {
  const { attestation } = request;
  return utf8ToBytes(
    [
      'TAPKEYPASS-ORG-ATTACH-V1',
      request.deviceId,
      request.requestedAt,
      encodeBase64Url(orgAttestationSigningPayload(attestation)),
      attestation.signature.mlDsa87B64,
      attestation.signature.ed25519B64,
    ].join('|'),
  );
}

export function signOrgAttach(request: UnsignedOrgAttach, identity: DeviceIdentityKeyPair): OrgAttachRequest {
  return { ...request, signature: identity.sign('org-attach', orgAttachSigningPayload(request)) };
}

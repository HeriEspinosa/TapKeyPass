/**
 * Contratos de la sincronía entre teléfonos y de los espacios compartidos (Fase 4b).
 * Autor: Ing. Heri Espinosa
 *
 * Piezas:
 * - **Tarjeta de contacto (QR):** la muestra un teléfono para que otro lo encuentre en el relay.
 *   Lleva la huella de su identidad (el que escanea la fija) y un código de un solo uso que nunca
 *   pasa por el relay (prueba que quien escribe primero de verdad escaneó el QR).
 * - **Registro de miembros (roster):** lista firmada por un dueño del espacio con cada dispositivo
 *   miembro, su identidad y su rol (`owner`, `editor`, `viewer`), una versión creciente y la época
 *   de la Clave de Espacio vigente.
 * - **Lotes de cambios:** elementos nuevos o modificados y borrados de un espacio, cifrados con
 *   la Clave de Espacio de la época indicada y transportados dentro de un sobre sellado.
 *
 * Todo contenido viaja dentro de un sobre sellado (`SealedEnvelope`); el relay solo ve el tipo.
 */

import { z } from 'zod';
import { SYNC, base64UrlLengthOf } from '../common/constants.js';
import { VaultItemSchema, WorkspaceSchema } from '../core/vault-v2.js';
import {
  DeviceIdentityPublicSchema,
  DeviceLabelSchema,
  HybridSignatureSchema,
} from './device-trust.js';
import { TrustRevocationPayloadSchema } from './mailbox.js';
import { OrgAttestationSchema } from './organization.js';

const UUID = z.string().uuid();
/** Huella de identidad y prueba HMAC: 32 bytes en base64url. */
const B64_32 = z.string().length(base64UrlLengthOf(32));

// ───────────────────────────── Tarjeta de contacto ─────────────────────────────

/** `link`: unir otro teléfono a esta bóveda. `share`: recibir espacios compartidos. */
export const ContactPurposeSchema = z.enum(['link', 'share']);
export type ContactPurpose = z.infer<typeof ContactPurposeSchema>;

export const ContactCardSchema = z.object({
  v: z.literal(1),
  purpose: ContactPurposeSchema,
  /** Origen HTTP del relay donde está el buzón del dueño de la tarjeta. */
  relayOrigin: z
    .string()
    .url()
    .refine((url) => url.startsWith('https://') || url.startsWith('http://'), {
      message: 'El relay debe ser un origen http(s).',
    }),
  deviceId: UUID,
  /** Huella SHA-256 de la identidad del dueño de la tarjeta. */
  fingerprint: B64_32,
  /** Código de un solo uso (16 bytes): solo lo conoce quien ve el QR. */
  code: z.string().length(base64UrlLengthOf(SYNC.CONTACT_CODE_BYTES)),
  expiresAt: z.number().int().positive(),
  label: DeviceLabelSchema,
});
export type ContactCard = z.infer<typeof ContactCardSchema>;

// ───────────────────────────── Registro de miembros ─────────────────────────────

export const WorkspaceRoleSchema = z.enum(['owner', 'editor', 'viewer']);
export type WorkspaceRole = z.infer<typeof WorkspaceRoleSchema>;

/** Roles que se pueden conceder a otra persona al invitarla. */
export const InviteRoleSchema = z.enum(['editor', 'viewer']);
export type InviteRole = z.infer<typeof InviteRoleSchema>;

export const RosterMemberSchema = z.object({
  deviceId: UUID,
  label: DeviceLabelSchema,
  identity: DeviceIdentityPublicSchema,
  role: WorkspaceRoleSchema,
});
export type RosterMember = z.infer<typeof RosterMemberSchema>;

const rosterShape = {
  v: z.literal(1),
  workspaceId: UUID,
  /** Crece con cada cambio de miembros o de clave; gana siempre la versión más alta. */
  version: z.number().int().min(1),
  /** Época de la Clave de Espacio vigente; sube al sacar a un miembro. */
  keyEpoch: z.number().int().min(1),
  issuedAt: z.number().int().positive(),
  /** Dueño que firmó esta versión. */
  signerDeviceId: UUID,
  members: z.array(RosterMemberSchema).min(1).max(SYNC.MAX_WORKSPACE_MEMBERS),
};

type RosterShape = z.infer<z.ZodObject<typeof rosterShape>>;

function checkRoster(roster: RosterShape, ctx: z.RefinementCtx): void {
  const ids = new Set<string>();
  for (const member of roster.members) {
    if (ids.has(member.deviceId)) {
      ctx.addIssue({ code: 'custom', message: 'Miembro duplicado.', path: ['members'] });
    }
    ids.add(member.deviceId);
  }
  const signer = roster.members.find((member) => member.deviceId === roster.signerDeviceId);
  if (!signer || signer.role !== 'owner') {
    ctx.addIssue({ code: 'custom', message: 'Quien firma debe ser dueño del espacio.', path: ['signerDeviceId'] });
  }
}

/** Registro sin firmar (lo que se firma). */
export const WorkspaceRosterSchema = z.object(rosterShape).superRefine(checkRoster);
export type WorkspaceRoster = z.infer<typeof WorkspaceRosterSchema>;

export const SignedWorkspaceRosterSchema = z
  .object({ ...rosterShape, signature: HybridSignatureSchema })
  .superRefine(checkRoster);
export type SignedWorkspaceRoster = z.infer<typeof SignedWorkspaceRosterSchema>;

// ───────────────────────────── Lotes de cambios ─────────────────────────────

export const ItemDeletionSchema = z.object({
  itemId: UUID,
  deletedAt: z.string().datetime(),
});
export type ItemDeletion = z.infer<typeof ItemDeletionSchema>;

/** Contenido descifrado de un lote: cambios de UN espacio. */
export const WorkspaceChangeSetSchema = z
  .object({
    workspaceId: UUID,
    /** Metadatos del espacio (nombre, color, icono); solo los aplica quien recibe si firma un dueño. */
    workspace: WorkspaceSchema.optional(),
    upserts: z.array(VaultItemSchema).max(SYNC.MAX_CHANGESET_ITEMS),
    deletions: z.array(ItemDeletionSchema).max(SYNC.MAX_TOMBSTONES),
  })
  .superRefine((changes, ctx) => {
    if (changes.workspace && changes.workspace.id !== changes.workspaceId) {
      ctx.addIssue({ code: 'custom', message: 'Los metadatos son de otro espacio.', path: ['workspace'] });
    }
    if (changes.upserts.some((item) => item.workspaceId !== changes.workspaceId)) {
      ctx.addIssue({ code: 'custom', message: 'Un elemento pertenece a otro espacio.', path: ['upserts'] });
    }
  });
export type WorkspaceChangeSet = z.infer<typeof WorkspaceChangeSetSchema>;

// ───────────────────────────── Contenidos de los sobres ─────────────────────────────

export const LinkedPhoneSchema = z.object({
  deviceId: UUID,
  label: DeviceLabelSchema,
  identity: DeviceIdentityPublicSchema,
});
export type LinkedPhone = z.infer<typeof LinkedPhoneSchema>;

/** Teléfono nuevo → teléfono que mostró la tarjeta `link`: «quiero unirme a tu bóveda». */
export const DeviceLinkRequestPayloadSchema = z.object({
  kind: z.literal('device_link_request'),
  label: DeviceLabelSchema,
  identity: DeviceIdentityPublicSchema,
  /** HMAC con el código de la tarjeta: prueba que quien escribe escaneó el QR. */
  proofB64: B64_32,
});
export type DeviceLinkRequestPayload = z.infer<typeof DeviceLinkRequestPayloadSchema>;

/** Conjunto completo de teléfonos vinculados (incluye al remitente). Gana la versión más alta. */
export const LinkedPhonesPayloadSchema = z.object({
  kind: z.literal('linked_phones'),
  version: z.number().int().min(1),
  phones: z.array(LinkedPhoneSchema).min(1).max(SYNC.MAX_LINKED_PHONES),
});
export type LinkedPhonesPayload = z.infer<typeof LinkedPhonesPayloadSchema>;

/** Dueño → persona invitada (que mostró su tarjeta `share`). Aún no lleva claves ni elementos. */
export const WorkspaceInvitePayloadSchema = z.object({
  kind: z.literal('workspace_invite'),
  inviteId: UUID,
  label: DeviceLabelSchema,
  identity: DeviceIdentityPublicSchema,
  proofB64: B64_32,
  role: InviteRoleSchema,
  workspace: WorkspaceSchema.pick({ id: true, name: true, color: true, icon: true, kind: true }),
});
export type WorkspaceInvitePayload = z.infer<typeof WorkspaceInvitePayloadSchema>;

/** Persona invitada → dueño: acepta o rechaza. Solo tras aceptar recibe la clave y los elementos. */
export const WorkspaceInviteReplyPayloadSchema = z.object({
  kind: z.literal('workspace_invite_reply'),
  inviteId: UUID,
  workspaceId: UUID,
  accepted: z.boolean(),
  label: DeviceLabelSchema,
});
export type WorkspaceInviteReplyPayload = z.infer<typeof WorkspaceInviteReplyPayloadSchema>;

/** Dueño → miembro: registro firmado + Clave de Espacio vigente + metadatos del espacio. */
export const WorkspaceGrantPayloadSchema = z
  .object({
    kind: z.literal('workspace_grant'),
    roster: SignedWorkspaceRosterSchema,
    workspaceKeyB64: B64_32,
    workspace: WorkspaceSchema,
  })
  .superRefine((grant, ctx) => {
    if (grant.roster.workspaceId !== grant.workspace.id) {
      ctx.addIssue({ code: 'custom', message: 'El registro es de otro espacio.', path: ['roster'] });
    }
  });
export type WorkspaceGrantPayload = z.infer<typeof WorkspaceGrantPayloadSchema>;

/** Lote de cambios cifrado con la Clave de Espacio (`WorkspaceChangeSet` dentro). */
export const WorkspaceItemsPayloadSchema = z.object({
  kind: z.literal('workspace_items'),
  workspaceId: UUID,
  keyEpoch: z.number().int().min(1),
  batchId: UUID,
  nonceB64: z.string().length(base64UrlLengthOf(24)),
  ciphertextB64: z.string().min(24),
});
export type WorkspaceItemsPayload = z.infer<typeof WorkspaceItemsPayloadSchema>;

/**
 * Fin de la pertenencia a un espacio:
 * - `left`: un miembro avisa a los dueños de que se va.
 * - `removed`: un dueño avisa al miembro de que lo sacó.
 * - `deleted`: un dueño borró el espacio para todos.
 */
export const WorkspaceExitPayloadSchema = z.object({
  kind: z.literal('workspace_exit'),
  workspaceId: UUID,
  reason: z.enum(['left', 'removed', 'deleted']),
});
export type WorkspaceExitPayload = z.infer<typeof WorkspaceExitPayloadSchema>;

/** Fase 7b: atestación de organización que un teléfono entrega a otro dispositivo suyo. */
export const OrgAttachmentPayloadSchema = z.object({
  kind: z.literal('org_attachment'),
  attestation: OrgAttestationSchema,
});
export type OrgAttachmentPayload = z.infer<typeof OrgAttachmentPayloadSchema>;

/** Cualquier contenido de sobre, discriminado por `kind` (debe coincidir con el tipo del sobre). */
export const MailboxPayloadSchema = z.discriminatedUnion('kind', [
  TrustRevocationPayloadSchema,
  DeviceLinkRequestPayloadSchema,
  LinkedPhonesPayloadSchema,
  WorkspaceInvitePayloadSchema,
  WorkspaceInviteReplyPayloadSchema,
  WorkspaceGrantPayloadSchema,
  WorkspaceItemsPayloadSchema,
  WorkspaceExitPayloadSchema,
  OrgAttachmentPayloadSchema,
]);
export type MailboxPayload = z.infer<typeof MailboxPayloadSchema>;

/** Tipos de sobre que puede enviar un dispositivo todavía desconocido (con prueba de la tarjeta). */
export const INTRODUCTION_KINDS = ['device_link_request', 'workspace_invite'] as const;
export type IntroductionKind = (typeof INTRODUCTION_KINDS)[number];

export function isIntroductionKind(kind: string): kind is IntroductionKind {
  return (INTRODUCTION_KINDS as readonly string[]).includes(kind);
}

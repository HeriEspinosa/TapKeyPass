/**
 * Puertos (Clean Architecture) de organizaciones, miembros, invitaciones y auditoría (Fase 7b).
 * Autor: Ing. Heri Espinosa
 *
 * El núcleo solo conoce estas interfaces; las implementaciones viven en `infrastructure/`
 * (PostgreSQL con Prisma en producción, memoria en desarrollo y pruebas).
 * Todos los instantes se expresan en milisegundos desde época (UTC).
 */

import type { AuditEvent, OrgRole, Organization } from '@tapkeypass/shared-types';

export type OrganizationRecord = Organization;

export type OrganizationPatch = Partial<Pick<Organization, 'name' | 'plan' | 'maxDevicesPerMember' | 'planExpiresAt'>>;

export interface MemberRecord {
  readonly memberId: string;
  readonly orgId: string;
  readonly role: OrgRole;
  readonly label: string;
  /** Teléfono con el que la persona se unió. */
  readonly primaryDeviceId: string;
  readonly joinedAt: number;
  readonly removedAt: number | null;
}

export interface InviteRecord {
  readonly inviteId: string;
  readonly orgId: string;
  /** SHA-256 hexadecimal del código (el código nunca se guarda). */
  readonly codeHash: string;
  readonly role: OrgRole;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly usedAt: number | null;
  readonly revokedAt: number | null;
}

/** Último eslabón de la cadena de auditoría de una organización. */
export interface AuditTip {
  readonly seq: number;
  readonly hash: string;
}

export interface OrganizationRepository {
  create: (organization: OrganizationRecord) => Promise<void>;
  findById: (orgId: string) => Promise<OrganizationRecord | null>;
  /** Organizaciones del relay, de la más reciente a la más antigua. */
  list: (limit: number) => Promise<OrganizationRecord[]>;
  update: (orgId: string, patch: OrganizationPatch) => Promise<OrganizationRecord | null>;
}

export interface MemberRepository {
  create: (member: MemberRecord) => Promise<void>;
  findById: (memberId: string) => Promise<MemberRecord | null>;
  /** Miembros activos (sin `removedAt`), por fecha de alta. */
  listActive: (orgId: string) => Promise<MemberRecord[]>;
  countActiveOwners: (orgId: string) => Promise<number>;
  setRole: (memberId: string, role: OrgRole) => Promise<void>;
  markRemoved: (memberId: string, nowMs: number) => Promise<void>;
}

export interface OrgDeviceRepository {
  /** Asocia el dispositivo al miembro. Un dispositivo pertenece como mucho a un miembro. */
  attach: (deviceId: string, memberId: string, nowMs: number) => Promise<void>;
  memberOf: (deviceId: string) => Promise<string | null>;
  devicesOf: (memberId: string) => Promise<string[]>;
  /** Separa un solo dispositivo de su miembro (si pertenecía a alguno). */
  detach: (deviceId: string) => Promise<void>;
  detachAll: (memberId: string) => Promise<void>;
}

export interface InviteRepository {
  create: (invite: InviteRecord) => Promise<void>;
  /**
   * Gasta la invitación en una sola operación atómica: solo si existe, no se usó, no se revocó
   * y no caducó. Devuelve la invitación gastada o `null` (un solo uso, sin carreras).
   */
  consume: (codeHash: string, nowMs: number) => Promise<InviteRecord | null>;
  findById: (inviteId: string) => Promise<InviteRecord | null>;
  /** Invitaciones sin usar, sin revocar y vigentes de una organización. */
  listActive: (orgId: string, nowMs: number) => Promise<InviteRecord[]>;
  revoke: (inviteId: string, nowMs: number) => Promise<void>;
}

export interface AuditRepository {
  /**
   * Añade un evento al final de la cadena de la organización. `build` recibe el último eslabón
   * (o `null` si es el primero) y devuelve el evento ya encadenado. La implementación garantiza
   * que dos escrituras simultáneas no comparten número de secuencia.
   */
  append: (orgId: string, build: (previous: AuditTip | null) => AuditEvent) => Promise<AuditEvent>;
  /** Eventos con `seq > afterSeq`, en orden, como mucho `limit`. */
  list: (orgId: string, afterSeq: number, limit: number) => Promise<AuditEvent[]>;
}

export interface OrganizationRepositories {
  readonly organizations: OrganizationRepository;
  readonly members: MemberRepository;
  readonly orgDevices: OrgDeviceRepository;
  readonly invites: InviteRepository;
  readonly audit: AuditRepository;
}

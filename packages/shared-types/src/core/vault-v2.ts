/**
 * Modelo de dominio de la bóveda v2: espacios de trabajo y elementos tipados.
 * Autor: Ing. Heri Espinosa
 *
 * La bóveda v2 organiza los secretos en espacios (por ejemplo "Personal" o uno por cliente)
 * y admite tres tipos de elemento mediante una unión discriminada por `type`:
 * - `login`: credencial web (los campos de la v1 más el TOTP opcional).
 * - `secure_note`: nota protegida de texto libre.
 * - `api_secret`: token o clave de API pensada para equipos de desarrollo y agencias.
 * - `passkey` (Fase 5b): llave de acceso WebAuthn cuyo autenticador es el teléfono.
 *
 * Este archivo no contiene criptografía: solo describe y valida la forma del documento.
 * El sellado por espacio (Clave Raíz → Clave de Espacio → elemento) vive en `shared-crypto`.
 */

import { z } from 'zod';
import { VAULT_LIMITS } from '../common/constants.js';
import { CredentialEntrySchema, HEX_COLOR_REGEX, type VaultDocument } from './credential.js';

export const WorkspaceKindSchema = z.enum(['personal', 'client', 'team']);
export type WorkspaceKind = z.infer<typeof WorkspaceKindSchema>;

/** Iconos disponibles para un espacio; cada clave se traduce a un glifo en la interfaz. */
export const WORKSPACE_ICON_KEYS = [
  'person',
  'briefcase',
  'users',
  'code',
  'building',
  'home',
  'heart',
  'key',
] as const;

export const WorkspaceIconSchema = z.enum(WORKSPACE_ICON_KEYS);
export type WorkspaceIcon = z.infer<typeof WorkspaceIconSchema>;

/** Color por defecto del espacio personal: "Bosque" de la marca. */
export const DEFAULT_WORKSPACE_COLOR = '#1F6B4A';

export const WorkspaceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(HEX_COLOR_REGEX),
  icon: WorkspaceIconSchema,
  kind: WorkspaceKindSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type Workspace = z.infer<typeof WorkspaceSchema>;

/** Resultado de la última consulta de filtraciones de una contraseña (se guarda cifrado). */
export const BreachStatusSchema = z.object({
  count: z.number().int().nonnegative(),
  checkedAt: z.string().datetime(),
});

export type BreachStatus = z.infer<typeof BreachStatusSchema>;

const ItemBaseShape = {
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  favorite: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  lastUsedAt: z.string().datetime().optional(),
};

/**
 * Credencial web. Conserva todos los campos de la v1 para que la extensión y el canal cifrado
 * sigan recibiendo exactamente la misma forma (`CredentialEntry`).
 */
export const LoginItemSchema = CredentialEntrySchema.extend({
  type: z.literal('login'),
  workspaceId: z.string().uuid(),
  /** Momento del último cambio de contraseña; si falta, la salud usa `createdAt`. */
  passwordChangedAt: z.string().datetime().optional(),
  breach: BreachStatusSchema.optional(),
});

export type LoginItem = z.infer<typeof LoginItemSchema>;

export const SecureNoteItemSchema = z.object({
  type: z.literal('secure_note'),
  ...ItemBaseShape,
  title: z.string().trim().min(1).max(120),
  body: z.string().max(20_000),
});

export type SecureNoteItem = z.infer<typeof SecureNoteItemSchema>;

export const ApiSecretEnvironmentSchema = z.enum(['production', 'staging', 'development']);
export type ApiSecretEnvironment = z.infer<typeof ApiSecretEnvironmentSchema>;

const HttpsUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((url) => url.startsWith('https://'), {
    message: 'Solo se permiten endpoints HTTPS.',
  });

export const ApiSecretItemSchema = z.object({
  type: z.literal('api_secret'),
  ...ItemBaseShape,
  name: z.string().trim().min(1).max(120),
  secret: z.string().min(1).max(8_192),
  environment: ApiSecretEnvironmentSchema.optional(),
  endpoint: HttpsUrlSchema.optional(),
  expiresAt: z.string().datetime().optional(),
  notes: z.string().max(2_000).optional(),
});

export type ApiSecretItem = z.infer<typeof ApiSecretItemSchema>;

const Base64UrlSchema = z.string().regex(/^[A-Za-z0-9_-]+$/);

/**
 * Llave de acceso (passkey) creada por el teléfono para un sitio. La clave privada P-256 se
 * guarda aquí, cifrada como cualquier secreto con la Clave de Espacio, y nunca sale del teléfono:
 * solo viajan firmas. Al vivir en la bóveda se replica a los teléfonos vinculados, por eso la
 * llave se declara «respaldada» (flags BE y BS de WebAuthn).
 */
export const PasskeyItemSchema = z.object({
  type: z.literal('passkey'),
  ...ItemBaseShape,
  /** Identificador del sitio (WebAuthn `rpId`), por ejemplo `ejemplo.com`. */
  rpId: z.string().trim().min(1).max(253),
  rpName: z.string().max(255).optional(),
  /** Identificador de la llave (`credentialId`), aleatorio, en base64url. */
  credentialIdB64: Base64UrlSchema.max(512),
  /** Identificador del usuario en el sitio (`user.id`, hasta 64 bytes). */
  userHandleB64: Base64UrlSchema.max(128),
  userName: z.string().max(255),
  userDisplayName: z.string().max(255),
  /** Clave privada P-256 (32 bytes) en base64url. */
  privateKeyB64: Base64UrlSchema.length(43),
  /** Contador de firmas; las llaves sincronizadas usan 0, como permite WebAuthn. */
  signCount: z.number().int().nonnegative().default(0),
});

export type PasskeyItem = z.infer<typeof PasskeyItemSchema>;

export const VaultItemSchema = z.discriminatedUnion('type', [
  LoginItemSchema,
  SecureNoteItemSchema,
  ApiSecretItemSchema,
  PasskeyItemSchema,
]);

export type VaultItem = z.infer<typeof VaultItemSchema>;
export type VaultItemType = VaultItem['type'];

export const VAULT_ITEM_TYPES: readonly VaultItemType[] = ['login', 'secure_note', 'api_secret', 'passkey'];

/**
 * Documento completo de la bóveda v2 (solo existe descifrado en memoria).
 * Las reglas de integridad referencial se validan aquí para que ninguna capa
 * acepte un elemento huérfano o identificadores duplicados.
 */
export const VaultDocumentV2Schema = z
  .object({
    version: z.literal(2),
    vaultId: z.string().uuid(),
    revision: z.number().int().nonnegative(),
    updatedAt: z.string().datetime(),
    workspaces: z.array(WorkspaceSchema).min(1).max(VAULT_LIMITS.MAX_WORKSPACES),
    items: z.array(VaultItemSchema).max(VAULT_LIMITS.MAX_ITEMS),
  })
  .superRefine((vault, ctx) => {
    const workspaceIds = new Set<string>();
    for (const workspace of vault.workspaces) {
      if (workspaceIds.has(workspace.id)) {
        ctx.addIssue({ code: 'custom', message: 'Espacio duplicado.', path: ['workspaces'] });
      }
      workspaceIds.add(workspace.id);
    }
    const itemIds = new Set<string>();
    for (const item of vault.items) {
      if (itemIds.has(item.id)) {
        ctx.addIssue({ code: 'custom', message: 'Elemento duplicado.', path: ['items'] });
      }
      itemIds.add(item.id);
      if (!workspaceIds.has(item.workspaceId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'El elemento apunta a un espacio inexistente.',
          path: ['items'],
        });
      }
    }
  });

export type VaultDocumentV2 = z.infer<typeof VaultDocumentV2Schema>;

/** Cualquier versión de documento que puede venir dentro de un respaldo `.tkpv`. */
export type AnyVaultDocument = VaultDocument | VaultDocumentV2;

export const CreateWorkspaceInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(HEX_COLOR_REGEX).default(DEFAULT_WORKSPACE_COLOR),
  icon: WorkspaceIconSchema.default('briefcase'),
  kind: WorkspaceKindSchema.default('client'),
});

export type CreateWorkspaceInput = z.input<typeof CreateWorkspaceInputSchema>;

export const UpdateWorkspaceInputSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  color: z.string().regex(HEX_COLOR_REGEX).optional(),
  icon: WorkspaceIconSchema.optional(),
  kind: WorkspaceKindSchema.optional(),
});

export type UpdateWorkspaceInput = z.infer<typeof UpdateWorkspaceInputSchema>;

export const CreateSecureNoteInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().max(20_000),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  favorite: z.boolean().default(false),
});

export type CreateSecureNoteInput = z.input<typeof CreateSecureNoteInputSchema>;

export const CreateApiSecretInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  secret: z.string().min(1).max(8_192),
  environment: ApiSecretEnvironmentSchema.optional(),
  endpoint: HttpsUrlSchema.optional(),
  expiresAt: z.string().datetime().optional(),
  notes: z.string().max(2_000).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  favorite: z.boolean().default(false),
});

export type CreateApiSecretInput = z.input<typeof CreateApiSecretInputSchema>;

export const UpdateSecureNoteInputSchema = CreateSecureNoteInputSchema.partial();
export type UpdateSecureNoteInput = z.infer<typeof UpdateSecureNoteInputSchema>;

export const UpdateApiSecretInputSchema = CreateApiSecretInputSchema.partial();
export type UpdateApiSecretInput = z.infer<typeof UpdateApiSecretInputSchema>;

/** Guarda de tipo para trabajar solo con credenciales web. */
export function isLoginItem(item: VaultItem): item is LoginItem {
  return item.type === 'login';
}

/** Guarda de tipo para trabajar solo con llaves de acceso. */
export function isPasskeyItem(item: VaultItem): item is PasskeyItem {
  return item.type === 'passkey';
}

/** Datos con los que el teléfono guarda una llave recién creada. */
export const CreatePasskeyInputSchema = PasskeyItemSchema.pick({
  rpId: true,
  rpName: true,
  credentialIdB64: true,
  userHandleB64: true,
  userName: true,
  userDisplayName: true,
  privateKeyB64: true,
});

export type CreatePasskeyInput = z.infer<typeof CreatePasskeyInputSchema>;

export interface PersonalWorkspaceSeed {
  /** Identificador del espacio personal (UUID generado por el llamador con CSPRNG). */
  readonly workspaceId: string;
  /** Nombre ya traducido que verá el usuario, por ejemplo "Personal". */
  readonly workspaceName: string;
  readonly nowIso: string;
}

function buildPersonalWorkspace(seed: PersonalWorkspaceSeed): Workspace {
  return {
    id: seed.workspaceId,
    name: seed.workspaceName,
    color: DEFAULT_WORKSPACE_COLOR,
    icon: 'person',
    kind: 'personal',
    createdAt: seed.nowIso,
    updatedAt: seed.nowIso,
  };
}

/**
 * Crea una bóveda v2 vacía con un único espacio personal.
 */
export function createEmptyVaultV2(vaultId: string, seed: PersonalWorkspaceSeed): VaultDocumentV2 {
  return {
    version: 2,
    vaultId,
    revision: 0,
    updatedAt: seed.nowIso,
    workspaces: [buildPersonalWorkspace(seed)],
    items: [],
  };
}

/**
 * Convierte una entrada v1 en un elemento `login` del espacio indicado.
 * No inventa la fecha de cambio de contraseña: si no se conoce, la salud usará `createdAt`.
 */
export function credentialToLoginItem(
  entry: VaultDocument['entries'][number],
  workspaceId: string,
): LoginItem {
  return { ...entry, type: 'login', workspaceId };
}

/**
 * Migración pura v1 → v2: todas las credenciales pasan al espacio "Personal".
 * Conserva `vaultId`, identificadores y fechas para que los respaldos y la combinación
 * por `updatedAt` sigan funcionando entre versiones.
 */
export function migrateVaultV1ToV2(vault: VaultDocument, seed: PersonalWorkspaceSeed): VaultDocumentV2 {
  return {
    version: 2,
    vaultId: vault.vaultId,
    revision: vault.revision + 1,
    updatedAt: seed.nowIso,
    workspaces: [buildPersonalWorkspace(seed)],
    items: vault.entries.map((entry) => credentialToLoginItem(entry, seed.workspaceId)),
  };
}

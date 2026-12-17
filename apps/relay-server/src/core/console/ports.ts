/**
 * Puertos (Clean Architecture) de la consola con SSO: configuración por organización, sesiones
 * y verificación de ID tokens. Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * El núcleo no conoce Prisma, ni `jose`, ni HTTP: solo estas interfaces. Todos los instantes se
 * expresan en milisegundos desde época (UTC).
 */

import type { OrgSsoConfigView } from '@tapkeypass/shared-types';

export type SsoConfigRecord = OrgSsoConfigView;

export interface SsoConfigRepository {
  /** Crea o sustituye la configuración de la organización. */
  put: (record: SsoConfigRecord) => Promise<void>;
  find: (orgId: string) => Promise<SsoConfigRecord | null>;
  /** Devuelve `true` si había configuración y se quitó. */
  remove: (orgId: string) => Promise<boolean>;
  /** Configuraciones de un emisor (para saber con qué organizaciones encaja un ID token). */
  listByIssuer: (issuer: string) => Promise<SsoConfigRecord[]>;
}

export interface ConsoleSessionRecord {
  /** SHA-256 hexadecimal del token de sesión (el token nunca se guarda). */
  readonly tokenHash: string;
  /** SHA-256 hexadecimal del ID token canjeado (impide canjearlo dos veces). */
  readonly idTokenHash: string;
  readonly issuer: string;
  readonly clientId: string;
  readonly subject: string;
  readonly ref: string;
  /** Correo solo si el proveedor lo marcó como verificado. */
  readonly email: string | null;
  /** Grupos de la persona, por nombre de claim (los de las organizaciones candidatas). */
  readonly groups: Readonly<Record<string, readonly string[]>>;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly revokedAt: number | null;
}

export interface ConsoleSessionRepository {
  /** Crea la sesión. Devuelve `false` si ese ID token ya se había canjeado. */
  create: (record: ConsoleSessionRecord) => Promise<boolean>;
  find: (tokenHash: string) => Promise<ConsoleSessionRecord | null>;
  /**
   * Cierra la sesión sin borrarla: el registro sigue impidiendo que el mismo ID token se canjee
   * otra vez hasta que caduque.
   */
  revoke: (tokenHash: string, nowMs: number) => Promise<void>;
  /** Borra las sesiones caducadas; devuelve cuántas. */
  purgeExpired: (nowMs: number) => Promise<number>;
}

export interface ConsoleRepositories {
  readonly configs: SsoConfigRepository;
  readonly sessions: ConsoleSessionRepository;
}

/** Lo que el núcleo necesita saber de un ID token ya verificado. */
export interface VerifiedIdToken {
  readonly issuer: string;
  readonly subject: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  /** Todas las claims, para leer la de grupos que haya configurado cada organización. */
  readonly claims: Readonly<Record<string, unknown>>;
}

export interface IdTokenExpectation {
  readonly issuer: string;
  readonly clientId: string;
  readonly maxAgeMs: number;
  readonly nowMs: number;
}

export interface IdTokenVerifierPort {
  /**
   * Emisor y audiencias SIN verificar la firma. Solo sirve para elegir con qué configuración
   * verificar; nunca para decidir acceso. Devuelve `null` si el token no tiene forma de JWT.
   */
  peek: (idToken: string) => { readonly issuer: string; readonly audiences: readonly string[] } | null;
  /**
   * Verifica firma (claves públicas del emisor), emisor, audiencia, caducidad y antigüedad.
   * Lanza `SSO_TOKEN_INVALID` o `SSO_PROVIDER_UNAVAILABLE`.
   */
  verify: (idToken: string, expected: IdTokenExpectation) => Promise<VerifiedIdToken>;
}

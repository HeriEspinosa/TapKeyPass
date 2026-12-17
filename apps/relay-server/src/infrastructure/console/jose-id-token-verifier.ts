/**
 * Verificador de ID tokens OIDC con `jose` (adaptador del puerto `IdTokenVerifierPort`). Fase 7c.
 * Autor: Ing. Heri Espinosa
 *
 * Proceso de cada verificación:
 * 1. Descubrimiento: lee `<emisor>/.well-known/openid-configuration` SOLO para emisores que el
 *    operador configuró (el núcleo filtra antes). Sin seguir redirecciones, con tiempo máximo y
 *    tamaño máximo. El documento debe declarar exactamente el mismo emisor, y sus claves
 *    (`jwks_uri`) deben estar en `https` (o `http` hacia esta misma máquina).
 * 2. Claves públicas: `createRemoteJWKSet` las guarda en caché y respeta una espera mínima entre
 *    descargas, así un token con un `kid` inventado no provoca una descarga por petición.
 * 3. Firma y claims: solo algoritmos asimétricos (nunca `none` ni HMAC), emisor y audiencia
 *    exactos, `sub`/`iat`/`exp` obligatorios, antigüedad máxima y 60 s de tolerancia de reloj.
 *    Con varias audiencias, `azp` debe ser el `client_id` de la consola (regla de OIDC Core).
 *
 * Errores: firma o claims inválidos → `SSO_TOKEN_INVALID`; proveedor caído o mal configurado →
 * `SSO_PROVIDER_UNAVAILABLE`. Nunca se registra el token.
 */

import { isAllowedIdentityProviderUrl, TapKeyPassError } from '@tapkeypass/shared-types';
import { createRemoteJWKSet, decodeJwt, errors as joseErrors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { IdTokenExpectation, IdTokenVerifierPort, VerifiedIdToken } from '../../core/console/ports.js';

const ALLOWED_ALGORITHMS = ['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'ES512', 'EdDSA'];
const DISCOVERY_MAX_CHARS = 100_000;
const CLOCK_TOLERANCE_SECONDS = 60;
const SUBJECT_MAX_CHARS = 255;

const DiscoverySchema = z.object({ issuer: z.string(), jwks_uri: z.string() });

export interface JoseVerifierOptions {
  /** Tiempo máximo de cada petición al proveedor. */
  readonly timeoutMs?: number;
  /** Cuánto se reutiliza el documento de descubrimiento antes de volver a pedirlo. */
  readonly discoveryTtlMs?: number;
}

interface CachedKeySet {
  readonly keys: JWTVerifyGetKey;
  readonly loadedAt: number;
}

function unavailable(): TapKeyPassError {
  return new TapKeyPassError('SSO_PROVIDER_UNAVAILABLE', 'No se pudo consultar al proveedor de identidad.');
}

function invalid(): TapKeyPassError {
  return new TapKeyPassError('SSO_TOKEN_INVALID', 'El inicio de sesión no es válido o caducó.');
}

function audiencesOf(payload: JWTPayload): string[] {
  if (typeof payload.aud === 'string') {
    return [payload.aud];
  }
  return Array.isArray(payload.aud) ? payload.aud.filter((value): value is string => typeof value === 'string') : [];
}

export class JoseIdTokenVerifier implements IdTokenVerifierPort {
  private readonly keySets = new Map<string, CachedKeySet>();
  private readonly timeoutMs: number;
  private readonly discoveryTtlMs: number;

  public constructor(options: JoseVerifierOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.discoveryTtlMs = options.discoveryTtlMs ?? 60 * 60_000;
  }

  public peek(idToken: string): { issuer: string; audiences: string[] } | null {
    try {
      const payload = decodeJwt(idToken);
      const audiences = audiencesOf(payload);
      return typeof payload.iss === 'string' && audiences.length > 0 ? { issuer: payload.iss, audiences } : null;
    } catch {
      return null;
    }
  }

  public async verify(idToken: string, expected: IdTokenExpectation): Promise<VerifiedIdToken> {
    const keys = await this.keySetFor(expected.issuer);
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(idToken, keys, {
        issuer: expected.issuer,
        audience: expected.clientId,
        algorithms: ALLOWED_ALGORITHMS,
        requiredClaims: ['sub', 'iat', 'exp'],
        maxTokenAge: Math.floor(expected.maxAgeMs / 1_000),
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        currentDate: new Date(expected.nowMs),
      }));
    } catch (error) {
      throw error instanceof joseErrors.JWKSTimeout || !(error instanceof joseErrors.JOSEError) ? unavailable() : invalid();
    }
    const audiences = audiencesOf(payload);
    if (audiences.length > 1 && payload['azp'] !== expected.clientId) {
      throw invalid();
    }
    const subject = payload.sub;
    if (typeof subject !== 'string' || subject.length === 0 || subject.length > SUBJECT_MAX_CHARS) {
      throw invalid();
    }
    const email = payload['email'];
    return {
      issuer: expected.issuer,
      subject,
      email: typeof email === 'string' ? email : null,
      emailVerified: payload['email_verified'] === true,
      claims: payload,
    };
  }

  /** Claves del emisor (descubrimiento en caché durante `discoveryTtlMs`). */
  private async keySetFor(issuer: string): Promise<JWTVerifyGetKey> {
    const cached = this.keySets.get(issuer);
    if (cached && Date.now() - cached.loadedAt < this.discoveryTtlMs) {
      return cached.keys;
    }
    const discoveryUrl = `${issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`;
    let text: string;
    try {
      const response = await fetch(discoveryUrl, {
        redirect: 'error',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw unavailable();
      }
      text = await response.text();
    } catch {
      throw unavailable();
    }
    if (text.length > DISCOVERY_MAX_CHARS) {
      throw unavailable();
    }
    let document: z.infer<typeof DiscoverySchema>;
    try {
      document = DiscoverySchema.parse(JSON.parse(text));
    } catch {
      throw unavailable();
    }
    if (document.issuer !== issuer || !isAllowedIdentityProviderUrl(document.jwks_uri)) {
      throw unavailable();
    }
    const keys = createRemoteJWKSet(new URL(document.jwks_uri), {
      timeoutDuration: this.timeoutMs,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000,
    });
    this.keySets.set(issuer, { keys, loadedAt: Date.now() });
    return keys;
  }
}

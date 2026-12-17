/**
 * Fase 7c: verificador de ID tokens con `jose` contra un proveedor OIDC local de verdad.
 * Autor: Ing. Heri Espinosa
 *
 * El proveedor de prueba es un servidor HTTP en 127.0.0.1 que publica su documento de
 * descubrimiento y sus claves públicas (JWKS) y firma ID tokens ES256 con `jose`. Comprueba:
 * - Un token correcto se verifica y entrega sujeto, correo, verificación y claims.
 * - Se rechazan: audiencia u emisor distintos, caducado, demasiado antiguo, firmado con otra
 *   clave, HMAC (`HS256`) y varias audiencias sin `azp` de la consola.
 * - Proveedor que declara otro emisor, claves en `http` remoto o proveedor caído → no disponible.
 * - `peek` solo lee emisor y audiencias, y devuelve `null` si no es un JWT.
 */

import { TapKeyPassError } from '@tapkeypass/shared-types';
import { SignJWT, exportJWK, generateKeyPair, type CryptoKey, type JWK } from 'jose';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JoseIdTokenVerifier } from '../infrastructure/console/jose-id-token-verifier.js';

const CLIENT_ID = 'tapkeypass-console';
const MAX_AGE_MS = 5 * 60_000;

interface Provider {
  readonly server: Server;
  readonly issuer: string;
  readonly privateKey: CryptoKey;
}

/** Proveedor OIDC mínimo: descubrimiento + JWKS. `document` permite alterar el descubrimiento. */
async function startProvider(document?: (issuer: string) => Record<string, unknown>): Promise<Provider> {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'clave-1', alg: 'ES256', use: 'sig' };
  let issuer = '';
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/.well-known/openid-configuration') {
      response.end(JSON.stringify(document ? document(issuer) : { issuer, jwks_uri: `${issuer}/jwks` }));
      return;
    }
    if (request.url === '/jwks') {
      response.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    response.statusCode = 404;
    response.end('{}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { server, issuer, privateKey };
}

async function stop(server: Server): Promise<void> {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function sign(provider: Provider, claims: Record<string, unknown>, nowMs: number, key: CryptoKey = provider.privateKey) {
  return new SignJWT({ email: 'ana@example.com', email_verified: true, groups: ['TI'], ...claims })
    .setProtectedHeader({ alg: 'ES256', kid: 'clave-1' })
    .setIssuer(typeof claims['iss'] === 'string' ? claims['iss'] : provider.issuer)
    .setAudience((claims['aud'] as string | string[] | undefined) ?? CLIENT_ID)
    .setSubject('persona-123')
    .setIssuedAt(Math.floor(nowMs / 1_000))
    .setExpirationTime(Math.floor(nowMs / 1_000) + 600)
    .sign(key);
}

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  await expect(promise).rejects.toSatisfy((error: unknown) => error instanceof TapKeyPassError && error.code === code);
}

describe('verificador de ID tokens con jose', () => {
  let provider: Provider;
  const verifier = new JoseIdTokenVerifier({ timeoutMs: 2_000 });

  beforeAll(async () => {
    provider = await startProvider();
  });

  afterAll(async () => {
    await stop(provider.server);
  });

  const expectation = (nowMs: number, overrides: Partial<{ issuer: string; clientId: string }> = {}) => ({
    issuer: provider.issuer,
    clientId: CLIENT_ID,
    maxAgeMs: MAX_AGE_MS,
    nowMs,
    ...overrides,
  });

  it('verifica un ID token correcto y entrega sus claims', async () => {
    const now = Date.now();
    const verified = await verifier.verify(await sign(provider, {}, now), expectation(now));
    expect(verified).toMatchObject({ issuer: provider.issuer, subject: 'persona-123', email: 'ana@example.com', emailVerified: true });
    expect(verified.claims['groups']).toEqual(['TI']);
  });

  it('rechaza audiencia o emisor distintos, caducado y demasiado antiguo', async () => {
    const now = Date.now();
    const token = await sign(provider, {}, now);
    await expectCode(verifier.verify(token, expectation(now, { clientId: 'otra-app' })), 'SSO_TOKEN_INVALID');
    await expectCode(verifier.verify(await sign(provider, { iss: 'https://otro.example.test' }, now), expectation(now)), 'SSO_TOKEN_INVALID');
    await expectCode(verifier.verify(token, expectation(now + 20 * 60_000)), 'SSO_TOKEN_INVALID');
    await expectCode(verifier.verify(token, expectation(now + 7 * 60_000)), 'SSO_TOKEN_INVALID');
  });

  it('rechaza otra clave, HMAC y varias audiencias sin azp de la consola', async () => {
    const now = Date.now();
    const stranger = await generateKeyPair('ES256');
    await expectCode(verifier.verify(await sign(provider, {}, now, stranger.privateKey), expectation(now)), 'SSO_TOKEN_INVALID');

    const hmac = await new SignJWT({ sub: 'persona-123' })
      .setProtectedHeader({ alg: 'HS256', kid: 'clave-1' })
      .setIssuer(provider.issuer)
      .setAudience(CLIENT_ID)
      .setIssuedAt(Math.floor(now / 1_000))
      .setExpirationTime(Math.floor(now / 1_000) + 600)
      .sign(new TextEncoder().encode('secreto-compartido-de-32-bytes!!'));
    await expectCode(verifier.verify(hmac, expectation(now)), 'SSO_TOKEN_INVALID');

    const multi = await sign(provider, { aud: [CLIENT_ID, 'otra-app'] }, now);
    await expectCode(verifier.verify(multi, expectation(now)), 'SSO_TOKEN_INVALID');
    const withAzp = await sign(provider, { aud: [CLIENT_ID, 'otra-app'], azp: CLIENT_ID }, now);
    expect((await verifier.verify(withAzp, expectation(now))).subject).toBe('persona-123');
  });

  it('peek lee emisor y audiencias sin verificar, y nada si no es un JWT', async () => {
    const token = await sign(provider, { aud: [CLIENT_ID, 'otra-app'] }, Date.now());
    expect(verifier.peek(token)).toEqual({ issuer: provider.issuer, audiences: [CLIENT_ID, 'otra-app'] });
    expect(verifier.peek('a.b.c')).toBeNull();
  });
});

describe('proveedor mal configurado o caído', () => {
  it('rechaza un descubrimiento con otro emisor o con claves en http remoto', async () => {
    const lying = await startProvider(() => ({ issuer: 'https://otro.example.test', jwks_uri: 'https://otro.example.test/jwks' }));
    const insecure = await startProvider((issuer) => ({ issuer, jwks_uri: 'http://claves.example.test/jwks' }));
    try {
      for (const provider of [lying, insecure]) {
        const now = Date.now();
        await expectCode(
          new JoseIdTokenVerifier().verify(await sign(provider, {}, now), { issuer: provider.issuer, clientId: CLIENT_ID, maxAgeMs: MAX_AGE_MS, nowMs: now }),
          'SSO_PROVIDER_UNAVAILABLE',
        );
      }
    } finally {
      await stop(lying.server);
      await stop(insecure.server);
    }
  });

  it('un proveedor apagado da «no disponible», no «token inválido»', async () => {
    const provider = await startProvider();
    const now = Date.now();
    const token = await sign(provider, {}, now);
    await stop(provider.server);
    await expectCode(
      new JoseIdTokenVerifier({ timeoutMs: 1_000 }).verify(token, { issuer: provider.issuer, clientId: CLIENT_ID, maxAgeMs: MAX_AGE_MS, nowMs: now }),
      'SSO_PROVIDER_UNAVAILABLE',
    );
  });
});

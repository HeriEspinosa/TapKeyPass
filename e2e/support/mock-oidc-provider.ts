/**
 * Proveedor de identidad OIDC de prueba para el e2e de la consola (Fase 7c), solo con `node:crypto`.
 * Autor: Ing. Heri Espinosa
 *
 * Implementa lo mínimo del flujo de código con PKCE, de forma estricta:
 * - `/.well-known/openid-configuration` y `/jwks` (clave ES256 nueva en cada arranque).
 * - `/authorize`: aprueba al instante a la identidad configurada (`identity`) y vuelve a la consola
 *   con un código de un solo uso, guardando `nonce` y el reto PKCE.
 * - `/token`: exige el mismo `client_id` y `redirect_uri`, y que el verificador PKCE corresponda al
 *   reto (S256). Devuelve un ID token ES256 firmado con `nonce`, correo, verificación y grupos.
 * Escucha en 127.0.0.1 (http permitido solo hacia esta máquina en la consola y el relay).
 */
import { createHash, createSign, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MockIdentity {
  readonly sub: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly groups: readonly string[];
}

interface PendingCode {
  readonly redirectUri: string;
  readonly challenge: string;
  readonly nonce: string;
  readonly identity: MockIdentity;
}

const base64Url = (value: Buffer | string): string => Buffer.from(value).toString('base64url');

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
  });
}

export class MockOidcProvider {
  public identity: MockIdentity = { sub: 'ana-001', email: 'ana@example.com', emailVerified: true, groups: [] };
  public readonly clientId: string;
  private readonly server: Server;
  private readonly privateKey: KeyObject;
  private readonly publicJwk: Record<string, unknown>;
  private readonly codes = new Map<string, PendingCode>();
  private issuerUrl = '';

  private constructor(clientId: string) {
    this.clientId = clientId;
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    this.privateKey = privateKey;
    this.publicJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'mock-1', alg: 'ES256', use: 'sig' };
    this.server = createServer((request, response) => {
      void this.handle(request, response);
    });
  }

  public static async start(clientId: string): Promise<MockOidcProvider> {
    const provider = new MockOidcProvider(clientId);
    await new Promise<void>((resolve) => provider.server.listen(0, '127.0.0.1', resolve));
    provider.issuerUrl = `http://127.0.0.1:${(provider.server.address() as AddressInfo).port}`;
    return provider;
  }

  public get issuer(): string {
    return this.issuerUrl;
  }

  public async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private json(response: ServerResponse, status: number, body: unknown): void {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  }

  private signIdToken(claims: Record<string, unknown>): string {
    const header = base64Url(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: 'mock-1' }));
    const payload = base64Url(JSON.stringify(claims));
    const signature = createSign('SHA256')
      .update(`${header}.${payload}`)
      .sign({ key: this.privateKey, dsaEncoding: 'ieee-p1363' });
    return `${header}.${payload}.${base64Url(signature)}`;
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', this.issuerUrl);
    if (url.pathname === '/.well-known/openid-configuration') {
      this.json(response, 200, {
        issuer: this.issuerUrl,
        authorization_endpoint: `${this.issuerUrl}/authorize`,
        token_endpoint: `${this.issuerUrl}/token`,
        jwks_uri: `${this.issuerUrl}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['ES256'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
      });
      return;
    }
    if (url.pathname === '/jwks') {
      this.json(response, 200, { keys: [this.publicJwk] });
      return;
    }
    if (url.pathname === '/authorize') {
      const params = url.searchParams;
      const redirectUri = params.get('redirect_uri') ?? '';
      if (
        params.get('client_id') !== this.clientId ||
        params.get('response_type') !== 'code' ||
        params.get('code_challenge_method') !== 'S256' ||
        !params.get('code_challenge') ||
        !params.get('nonce') ||
        !redirectUri
      ) {
        this.json(response, 400, { error: 'invalid_request' });
        return;
      }
      const code = randomBytes(24).toString('base64url');
      this.codes.set(code, {
        redirectUri,
        challenge: params.get('code_challenge') ?? '',
        nonce: params.get('nonce') ?? '',
        identity: this.identity,
      });
      const back = new URL(redirectUri);
      back.searchParams.set('code', code);
      back.searchParams.set('state', params.get('state') ?? '');
      response.writeHead(302, { Location: back.toString() });
      response.end();
      return;
    }
    if (url.pathname === '/token' && request.method === 'POST') {
      const form = new URLSearchParams(await readBody(request));
      const code = form.get('code') ?? '';
      const pending = this.codes.get(code);
      this.codes.delete(code);
      const verifier = form.get('code_verifier') ?? '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (
        !pending ||
        form.get('grant_type') !== 'authorization_code' ||
        form.get('client_id') !== this.clientId ||
        form.get('redirect_uri') !== pending.redirectUri ||
        challenge !== pending.challenge
      ) {
        this.json(response, 400, { error: 'invalid_grant' });
        return;
      }
      const now = Math.floor(Date.now() / 1_000);
      const idToken = this.signIdToken({
        iss: this.issuerUrl,
        aud: this.clientId,
        sub: pending.identity.sub,
        iat: now,
        exp: now + 300,
        nonce: pending.nonce,
        email: pending.identity.email,
        email_verified: pending.identity.emailVerified,
        groups: pending.identity.groups,
      });
      this.json(response, 200, { access_token: randomBytes(16).toString('base64url'), token_type: 'Bearer', expires_in: 300, id_token: idToken });
      return;
    }
    this.json(response, 404, { error: 'not_found' });
  }
}

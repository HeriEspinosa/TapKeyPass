/**
 * Inicio de sesión OIDC de la consola con `oauth4webapi` (flujo de código + PKCE + nonce + state).
 * Autor: Ing. Heri Espinosa
 *
 * Proceso:
 * 1. `beginLogin`: descubre el proveedor (`/.well-known/openid-configuration`), genera `state`,
 *    `nonce` y el verificador PKCE, y construye la URL de autorización. La transacción viaja en
 *    una cookie `HttpOnly` de 10 minutos limitada a `/api/auth`.
 * 2. `completeLogin`: en la vuelta comprueba el `state` (contra CSRF de inicio de sesión), canjea
 *    el código con el verificador PKCE y valida el ID token (emisor, audiencia, caducidad y
 *    `nonce`). Devuelve el ID token, que el servidor entrega UNA vez al relay.
 *
 * Con `CONSOLE_OIDC_CLIENT_SECRET` la consola se autentica como cliente confidencial
 * (`client_secret_basic`); sin él es un cliente público y PKCE es su única prueba.
 * `http` solo se admite si el emisor está en esta misma máquina (la configuración ya lo exige).
 */
import * as oauth from 'oauth4webapi';
import { z } from 'zod';
import type { ConsoleConfig } from '../common/config/console-config';
import { routing, type AppLocale } from '../common/i18n/routing';

const PROVIDER_TIMEOUT_MS = 5_000;
const DISCOVERY_TTL_MS = 10 * 60_000;

export const OidcTransactionSchema = z.object({
  state: z.string().min(16).max(128),
  nonce: z.string().min(16).max(128),
  codeVerifier: z.string().min(43).max(128),
  locale: z.enum(routing.locales),
});
export type OidcTransaction = z.infer<typeof OidcTransactionSchema>;

let discovery: { readonly issuer: string; readonly server: oauth.AuthorizationServer; readonly loadedAt: number } | null = null;

function insecureAllowed(config: ConsoleConfig): boolean {
  return new URL(config.oidc.issuer).protocol === 'http:';
}

async function authorizationServer(config: ConsoleConfig): Promise<oauth.AuthorizationServer> {
  if (discovery && discovery.issuer === config.oidc.issuer && Date.now() - discovery.loadedAt < DISCOVERY_TTL_MS) {
    return discovery.server;
  }
  const issuer = new URL(config.oidc.issuer);
  const response = await oauth.discoveryRequest(issuer, {
    algorithm: 'oidc',
    signal: () => AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    [oauth.allowInsecureRequests]: insecureAllowed(config),
  });
  const server = await oauth.processDiscoveryResponse(issuer, response);
  discovery = { issuer: config.oidc.issuer, server, loadedAt: Date.now() };
  return server;
}

export async function beginLogin(config: ConsoleConfig, locale: AppLocale): Promise<{ url: URL; transaction: OidcTransaction }> {
  const server = await authorizationServer(config);
  if (!server.authorization_endpoint) {
    throw new Error('El proveedor no publica un endpoint de autorización.');
  }
  const codeVerifier = oauth.generateRandomCodeVerifier();
  const transaction: OidcTransaction = {
    state: oauth.generateRandomState(),
    nonce: oauth.generateRandomNonce(),
    codeVerifier,
    locale,
  };
  const url = new URL(server.authorization_endpoint);
  url.searchParams.set('client_id', config.oidc.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', config.oidc.scopes);
  url.searchParams.set('code_challenge', await oauth.calculatePKCECodeChallenge(codeVerifier));
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', transaction.state);
  url.searchParams.set('nonce', transaction.nonce);
  return { url, transaction };
}

export async function completeLogin(config: ConsoleConfig, callbackUrl: URL, transaction: OidcTransaction): Promise<string> {
  const server = await authorizationServer(config);
  const client: oauth.Client = { client_id: config.oidc.clientId };
  const clientAuth = config.oidc.clientSecret ? oauth.ClientSecretBasic(config.oidc.clientSecret) : oauth.None();
  const parameters = oauth.validateAuthResponse(server, client, callbackUrl, transaction.state);
  const response = await oauth.authorizationCodeGrantRequest(
    server,
    client,
    clientAuth,
    parameters,
    config.redirectUri,
    transaction.codeVerifier,
    { signal: () => AbortSignal.timeout(PROVIDER_TIMEOUT_MS), [oauth.allowInsecureRequests]: insecureAllowed(config) },
  );
  const result = await oauth.processAuthorizationCodeResponse(server, client, response, {
    expectedNonce: transaction.nonce,
    requireIdToken: true,
  });
  if (!result.id_token) {
    throw new Error('El proveedor no devolvió un ID token.');
  }
  return result.id_token;
}

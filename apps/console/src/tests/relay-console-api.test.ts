/**
 * Cliente de la API de consola del relay con `fetch` simulado.
 * Autor: Ing. Heri Espinosa
 *
 * - Envía el token como `Authorization: Bearer`, sin caché y sin seguir redirecciones.
 * - Valida las respuestas con Zod: una respuesta con forma inesperada no llega a la consola.
 * - Traduce errores del relay a su código y la red caída a `RELAY_UNAVAILABLE`.
 * - Rechaza identificadores que no son UUID antes de construir la ruta (sin inyección de rutas).
 */
import { describe, expect, it } from 'vitest';
import { RelayConsoleApi, RelayConsoleError, type RelayFetch } from '../infrastructure/relay-console-api';

const ORG_ID = '7f3a1a3e-4b9e-4d5c-9a63-2b7c1d9e8f10';
const TOKEN = 'A'.repeat(43);

function fakeFetch(status: number, body: unknown, seen: { url: string; init: RequestInit }[] = []): RelayFetch {
  return async (url, init) => {
    seen.push({ url, init });
    return new Response(body === undefined ? '' : JSON.stringify(body), { status });
  };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'sin error';
  } catch (error) {
    return error instanceof RelayConsoleError ? error.code : 'otro error';
  }
}

describe('cliente de la API de consola', () => {
  it('envía el token y valida la respuesta', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const api = new RelayConsoleApi('https://relay.example.com/ignorado', fakeFetch(200, { invites: [] }, seen));
    expect(await api.listInvites(TOKEN, ORG_ID)).toEqual([]);
    expect(seen[0]?.url).toBe(`https://relay.example.com/v1/console/orgs/${ORG_ID}/invites`);
    expect(seen[0]?.init).toMatchObject({ method: 'GET', cache: 'no-store', redirect: 'error' });
    expect((seen[0]?.init.headers as Record<string, string>)['Authorization']).toBe(`Bearer ${TOKEN}`);
  });

  it('una respuesta con forma inesperada se rechaza', async () => {
    const api = new RelayConsoleApi('https://relay.example.com', fakeFetch(200, { invites: [{ inviteId: 'x' }] }));
    expect(await codeOf(api.listInvites(TOKEN, ORG_ID))).toBe('INVALID_RESPONSE');
  });

  it('traduce errores del relay y la red caída', async () => {
    expect(await codeOf(new RelayConsoleApi('https://r.example.com', fakeFetch(403, { error: 'ORG_PERMISSION_DENIED' })).listMembers(TOKEN, ORG_ID))).toBe('ORG_PERMISSION_DENIED');
    expect(await codeOf(new RelayConsoleApi('https://r.example.com', fakeFetch(502, undefined)).session(TOKEN))).toBe('RELAY_UNAVAILABLE');
    const offline: RelayFetch = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await codeOf(new RelayConsoleApi('https://r.example.com', offline).session(TOKEN))).toBe('RELAY_UNAVAILABLE');
  });

  it('rechaza identificadores que no son UUID antes de llamar', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const api = new RelayConsoleApi('https://relay.example.com', fakeFetch(200, { ok: true }, seen));
    await expect(api.removeMember(TOKEN, ORG_ID, '../../admin/orgs')).rejects.toThrow();
    await expect(api.listMembers(TOKEN, 'x/../../v1/admin')).rejects.toThrow();
    expect(seen).toHaveLength(0);
  });
});

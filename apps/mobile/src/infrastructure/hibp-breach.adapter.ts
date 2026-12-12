/**
 * Adaptador de consulta de filtraciones por rango (anonimato k) contra el servicio público
 * "Pwned Passwords".
 * Autor: Ing. Heri Espinosa
 *
 * Qué sale del teléfono: solo los 5 primeros caracteres hexadecimales del SHA-1 de la contraseña.
 * La cabecera `Add-Padding: true` pide al servicio que rellene la respuesta con entradas falsas,
 * para que ni siquiera el tamaño de la respuesta revele algo. La comparación del sufijo es local.
 * La URL es una constante: no se acepta ningún destino proporcionado por datos externos (SSRF).
 */

import { buildPasswordRangeQuery, countBreachesInRange } from '@tapkeypass/shared-crypto';
import { TapKeyPassError } from '@tapkeypass/shared-types';
import type { BreachCheckPort } from '../core/ports.js';

const PWNED_PASSWORDS_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const REQUEST_TIMEOUT_MS = 10_000;

/** Subconjunto mínimo de `fetch` que usa el adaptador (permite pruebas sin red). */
export type RangeFetch = (
  url: string,
  init: { readonly method: 'GET'; readonly headers: Readonly<Record<string, string>>; readonly signal: AbortSignal },
) => Promise<{ readonly ok: boolean; readonly status: number; text: () => Promise<string> }>;

export class HibpRangeBreachAdapter implements BreachCheckPort {
  private readonly fetchRange: RangeFetch;

  public constructor(fetchRange: RangeFetch = (url, init) => fetch(url, init)) {
    this.fetchRange = fetchRange;
  }

  public async countBreaches(password: string): Promise<number> {
    const { prefix, suffix } = buildPasswordRangeQuery(password);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetchRange(`${PWNED_PASSWORDS_RANGE_URL}${prefix}`, {
        method: 'GET',
        headers: { 'Add-Padding': 'true' },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new TapKeyPassError('BREACH_CHECK_FAILED', 'El servicio de filtraciones no respondió.', {
          status: response.status,
        });
      }
      return countBreachesInRange(await response.text(), suffix);
    } catch (error) {
      if (error instanceof TapKeyPassError) {
        throw error;
      }
      throw new TapKeyPassError('BREACH_CHECK_FAILED', 'No se pudo consultar el servicio de filtraciones.');
    } finally {
      clearTimeout(timer);
    }
  }
}

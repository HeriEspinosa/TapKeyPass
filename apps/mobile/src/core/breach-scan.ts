/**
 * Caso de uso: consultar filtraciones de todas las credenciales (opcional, lo inicia el usuario).
 * Autor: Ing. Heri Espinosa
 *
 * - Las contraseñas repetidas se consultan una sola vez (se agrupan por hash en memoria).
 * - Las consultas van una tras otra, para no disparar ráfagas contra el servicio externo.
 * - Si una consulta falla, se detiene el escaneo y se devuelve lo obtenido hasta ese momento,
 *   junto con el error, para que la interfaz pueda guardarlo y avisar.
 */

import { encodeBase64Url, hashSha256, utf8ToBytes, zeroize } from '@tapkeypass/shared-crypto';
import type { LoginItem } from '@tapkeypass/shared-types';
import type { BreachCheckPort } from './ports.js';

export interface BreachScanResult {
  /** Cantidad de apariciones por identificador de credencial (0 = no aparece). */
  readonly counts: ReadonlyMap<string, number>;
  readonly failed: unknown;
}

export async function scanLoginsForBreaches(
  logins: readonly LoginItem[],
  breachCheck: BreachCheckPort,
  onProgress?: (done: number, total: number) => void,
): Promise<BreachScanResult> {
  const groups = new Map<string, { password: string; ids: string[] }>();
  for (const login of logins) {
    const bytes = utf8ToBytes(login.password);
    const digest = hashSha256(bytes);
    const key = encodeBase64Url(digest);
    zeroize(bytes, digest);
    const group = groups.get(key);
    if (group) {
      group.ids.push(login.id);
    } else {
      groups.set(key, { password: login.password, ids: [login.id] });
    }
  }

  const counts = new Map<string, number>();
  let done = 0;
  for (const group of groups.values()) {
    try {
      const count = await breachCheck.countBreaches(group.password);
      for (const id of group.ids) {
        counts.set(id, count);
      }
    } catch (error) {
      return { counts, failed: error };
    }
    done += 1;
    onProgress?.(done, groups.size);
  }
  return { counts, failed: null };
}

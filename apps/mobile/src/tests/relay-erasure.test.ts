/**
 * Pruebas del borrado de los datos del teléfono en el relay (derecho de supresión).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica el orden de los pasos, que cada relay se borra una sola vez, que un fallo del
 * respaldo detiene todo antes de tocar nada, y que el estado local solo se olvida si todos los
 * relays confirmaron el borrado.
 */

import { describe, expect, it } from 'vitest';
import { eraseRelayData, type RelayErasurePort } from '../core/relay-erasure.js';

const A = 'https://relay-a.example.test';
const B = 'https://relay-b.example.test';

function recordingPort(steps: string[], overrides: Partial<RelayErasurePort> = {}): RelayErasurePort {
  return {
    origins: () => [A, B, A],
    disableOnlineBackup: async () => {
      steps.push('backup');
    },
    revokeBrowsers: async () => {
      steps.push('browsers');
    },
    unlinkPhones: async () => {
      steps.push('phones');
    },
    eraseDevice: async (origin) => {
      steps.push(`erase:${origin}`);
    },
    forgetLocalRelayState: async () => {
      steps.push('forget');
    },
    ...overrides,
  };
}

describe('eraseRelayData', () => {
  it('borra respaldo, vínculos y el registro en cada relay (una vez), y después el estado local', async () => {
    const steps: string[] = [];
    const result = await eraseRelayData(recordingPort(steps));
    expect(steps).toEqual(['backup', 'browsers', 'phones', `erase:${A}`, `erase:${B}`, 'forget']);
    expect(result).toEqual({ erased: [A, B], failed: [] });
  });

  it('si no se puede borrar el respaldo, no revoca ni borra nada más', async () => {
    const steps: string[] = [];
    const port = recordingPort(steps, {
      disableOnlineBackup: async () => {
        throw new Error('sin red');
      },
    });
    await expect(eraseRelayData(port)).rejects.toThrow('sin red');
    expect(steps).toEqual([]);
  });

  it('si un relay falla, informa cuál y conserva el estado local para reintentar', async () => {
    const steps: string[] = [];
    const port = recordingPort(steps, {
      eraseDevice: async (origin) => {
        if (origin === B) {
          throw new Error('caído');
        }
        steps.push(`erase:${origin}`);
      },
    });
    const result = await eraseRelayData(port);
    expect(result).toEqual({ erased: [A], failed: [B] });
    expect(steps).not.toContain('forget');
  });
});

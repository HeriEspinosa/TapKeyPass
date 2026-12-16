/**
 * Lista de redes permitidas (`RELAY_POLICY_ALLOWED_NETWORKS`) sobre `node:net.BlockList`.
 * Autor: Ing. Heri Espinosa
 *
 * - Sin redes configuradas, no hay restricción (`restricted = false`).
 * - Las IPv4 que llegan mapeadas en IPv6 (`::ffff:10.0.0.5`) se comparan como IPv4.
 * - Una IP vacía o ilegible se trata como no permitida (falla cerrado).
 */

import { BlockList, isIP } from 'node:net';
import { parseNetworkRange } from '../../common/config.js';
import type { NetworkPolicyPort } from '../../core/policy/policy-gate.js';

const IPV4_MAPPED_PREFIX = '::ffff:';

function normalize(ip: string): { readonly address: string; readonly family: 'ipv4' | 'ipv6' } | null {
  const candidate = ip.toLowerCase().startsWith(IPV4_MAPPED_PREFIX) ? ip.slice(IPV4_MAPPED_PREFIX.length) : ip;
  const version = isIP(candidate);
  if (version === 4) {
    return { address: candidate, family: 'ipv4' };
  }
  if (version === 6) {
    return { address: candidate, family: 'ipv6' };
  }
  return null;
}

export class NetworkAllowlist implements NetworkPolicyPort {
  public readonly restricted: boolean;
  private readonly list = new BlockList();

  public constructor(ranges: readonly string[]) {
    this.restricted = ranges.length > 0;
    for (const raw of ranges) {
      const range = parseNetworkRange(raw);
      if (!range) {
        throw new Error(`Red no válida en la política: ${raw}`);
      }
      this.list.addSubnet(range.address, range.prefix, range.family);
    }
  }

  public allows(ip: string): boolean {
    if (!this.restricted) {
      return true;
    }
    const normalized = normalize(ip);
    return normalized !== null && this.list.check(normalized.address, normalized.family);
  }
}

/**
 * Puerta de políticas del relay (núcleo, sin Fastify): decide si una operación se permite según
 * la red de origen y la franja horaria, y publica el documento de políticas.
 * Autor: Ing. Heri Espinosa
 *
 * Clasificación de operaciones y qué política aplica a cada una:
 *
 * | Operación      | Ejemplos                                        | Red | Horario |
 * | :------------- | :---------------------------------------------- | :-: | :-----: |
 * | `public`       | `/health`, `/v1/policy`                         |  —  |    —    |
 * | `live-channel` | WebSocket navegador ↔ teléfono                  |  ✓  |    ✓    |
 * | `register`     | alta de un dispositivo nuevo                    |  ✓  |    ✓    |
 * | `sync`         | depositar y recoger sobres                      |  ✓  |    ✓    |
 * | `security`     | autenticarse, darse de baja, revocar un vínculo |  ✓  |    —    |
 * | `recovery`     | subir, descargar o borrar el respaldo           |  ✓  |    —    |
 * | `admin`        | API de administración                           |  ✓  |    —    |
 *
 * Las operaciones de seguridad y de recuperación no se limitan por horario: revocar un teléfono
 * perdido o recuperar la bóveda propia nunca debe esperar al horario laboral.
 */

import {
  featuresForPlan,
  TapKeyPassError,
  type AccessHours,
  type PlanId,
  type RelayPolicyDocument,
} from '@tapkeypass/shared-types';
import { isWithinAccessHours } from './access-hours.js';

export type RelayOperation = 'public' | 'live-channel' | 'register' | 'sync' | 'security' | 'recovery' | 'admin';

const HOURS_RESTRICTED: ReadonlySet<RelayOperation> = new Set(['live-channel', 'register', 'sync']);

/** Puerto de la lista de redes permitidas (la implementación usa `node:net`). */
export interface NetworkPolicyPort {
  readonly restricted: boolean;
  allows: (ip: string) => boolean;
}

export interface RelayPolicy {
  readonly defaultPlan: PlanId;
  readonly requireKem1024: boolean;
  readonly deviceApproval: boolean;
  readonly maxDevices: number | null;
  readonly maxAutoLockMs: number | null;
  readonly accessHours: AccessHours | null;
}

export type PolicyDenial = 'network' | 'hours';

export class PolicyGate {
  private readonly policy: RelayPolicy;
  private readonly network: NetworkPolicyPort;

  public constructor(policy: RelayPolicy, network: NetworkPolicyPort) {
    this.policy = policy;
    this.network = network;
  }

  public get settings(): RelayPolicy {
    return this.policy;
  }

  /** Motivo por el que se deniega la operación, o `null` si se permite. */
  public evaluate(operation: RelayOperation, ip: string, nowMs: number): PolicyDenial | null {
    if (operation === 'public') {
      return null;
    }
    if (this.network.restricted && !this.network.allows(ip)) {
      return 'network';
    }
    if (this.policy.accessHours && HOURS_RESTRICTED.has(operation) && !isWithinAccessHours(nowMs, this.policy.accessHours)) {
      return 'hours';
    }
    return null;
  }

  /** Igual que `evaluate`, pero lanza `POLICY_DENIED` si la operación no se permite. */
  public assert(operation: RelayOperation, ip: string, nowMs: number): void {
    const denial = this.evaluate(operation, ip, nowMs);
    if (denial) {
      throw new TapKeyPassError(
        'POLICY_DENIED',
        denial === 'network' ? 'La red de origen no está permitida.' : 'Fuera del horario permitido.',
        { reason: denial },
      );
    }
  }

  /** Documento público de políticas (`GET /v1/policy`): sin datos de usuarios ni de la red. */
  public document(): RelayPolicyDocument {
    return {
      plan: this.policy.defaultPlan,
      features: [...featuresForPlan(this.policy.defaultPlan)],
      requireKem1024: this.policy.requireKem1024,
      deviceApproval: this.policy.deviceApproval,
      networkRestricted: this.network.restricted,
      accessHours: this.policy.accessHours,
      maxAutoLockMs: this.policy.maxAutoLockMs,
    };
  }
}

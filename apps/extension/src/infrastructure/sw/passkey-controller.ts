/**
 * Controlador de llaves de acceso del Service Worker (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Recibe del puente de la página una llamada a `navigator.credentials.create/get` y:
 * 1. Responde `fallback` (el navegador usa su propio método) si el ajuste está desactivado, si
 *    no hay canal con el teléfono o si la petición supera lo que admite el teléfono.
 * 2. Toma el ORIGEN de la pestaña real (`sender.url`) y aplica la regla de WebAuthn al `rpId`.
 *    Si no corresponde, también `fallback`: el navegador rechazará la llamada con su propio error.
 * 3. Envía `passkey_request` al teléfono por el canal PQ-E2EE y espera `passkey_response`
 *    durante el tiempo que pidió el sitio (entre 30 s y 2 min). Si vence, `cancelled`.
 * Solo hay una petición a la vez: una nueva cancela la anterior.
 *
 * Este controlador nunca ve claves privadas: solo reenvía retos y firmas.
 */

import { randomUuid } from '@tapkeypass/shared-crypto';
import {
  PasskeyRequestSchema,
  WEBAUTHN,
  isValidWebAuthnRpId,
  type DecryptedChannelMessage,
  type PasskeyResult,
} from '@tapkeypass/shared-types';
import type { ContentToSwMessage, ExtensionEventCode } from '../../core/internal-messages.js';
import { createEvent, type ExtensionStateRepository } from './state-repository.js';

type PageRequest = Extract<ContentToSwMessage, { type: 'CONTENT_PASSKEY_REQUEST' }>['request'];
type PasskeyResponseMessage = Extract<DecryptedChannelMessage, { kind: 'passkey_response' }>;

/** Pestaña de origen tal como la ve el navegador. */
export interface PasskeySource {
  readonly url: string;
  readonly title: string;
}

export interface PasskeyControllerDeps {
  readonly repository: ExtensionStateRepository;
  readonly sendToMobile: (message: DecryptedChannelMessage) => void;
  readonly hasActiveSession: () => boolean;
  readonly isEnabled: () => Promise<boolean>;
}

interface PendingPasskey {
  readonly requestId: string;
  readonly rpId: string;
  readonly resolve: (result: PasskeyResult) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

const FALLBACK: PasskeyResult = { outcome: 'fallback' };
const CANCELLED: PasskeyResult = { outcome: 'cancelled' };

const EVENT_BY_OUTCOME: Record<PasskeyResult['outcome'], ExtensionEventCode> = {
  created: 'passkey.created',
  asserted: 'passkey.asserted',
  cancelled: 'passkey.cancelled',
  fallback: 'passkey.fallback',
  excluded: 'passkey.excluded',
};

/** Ventana de espera: la que pidió el sitio, acotada a lo que admite el teléfono. */
export function clampPasskeyTimeout(requested: number | undefined): number {
  const value = requested && Number.isFinite(requested) ? Math.round(requested) : WEBAUTHN.MAX_TIMEOUT_MS;
  return Math.min(WEBAUTHN.MAX_TIMEOUT_MS, Math.max(WEBAUTHN.MIN_TIMEOUT_MS, value));
}

export class PasskeyController {
  private readonly deps: PasskeyControllerDeps;
  private pending: PendingPasskey | null = null;

  public constructor(deps: PasskeyControllerDeps) {
    this.deps = deps;
  }

  /** Atiende una llamada de la página y resuelve con lo que debe hacer el interceptor. */
  public async handleRequest(source: PasskeySource, request: PageRequest): Promise<PasskeyResult> {
    if (!(await this.deps.isEnabled()) || !this.deps.hasActiveSession()) {
      return FALLBACK;
    }
    let origin: URL;
    try {
      origin = new URL(source.url);
    } catch {
      return FALLBACK;
    }
    const rpId = (request.rpId ?? origin.hostname).toLowerCase();
    if (!isValidWebAuthnRpId(rpId, origin.origin)) {
      return FALLBACK;
    }

    const message = PasskeyRequestSchema.safeParse({
      kind: 'passkey_request',
      requestId: randomUuid(),
      operation: request.operation,
      origin: origin.origin,
      rpId,
      rpName: request.rpName?.slice(0, 255),
      tabTitle: source.title.slice(0, 255),
      challengeB64: request.challengeB64,
      user: request.operation === 'create' ? request.user : undefined,
      credentialIdsB64: request.credentialIdsB64,
      timeoutMs: clampPasskeyTimeout(request.timeoutMs),
      requestedAt: Date.now(),
    });
    // Reto, usuario o listas fuera de los límites del teléfono: mejor el método del navegador.
    if (!message.success) {
      return FALLBACK;
    }

    this.cancelPending();
    const result = new Promise<PasskeyResult>((resolve) => {
      const timer = setTimeout(() => this.settle(message.data.requestId, CANCELLED), message.data.timeoutMs);
      this.pending = { requestId: message.data.requestId, rpId, resolve, timer };
    });
    this.deps.sendToMobile(message.data);
    await this.publishEvent('passkey.requested', rpId);
    return result;
  }

  /** Respuesta del teléfono. Se ignora si no corresponde a la petición en curso. */
  public async handleResponse(message: PasskeyResponseMessage): Promise<void> {
    const pending = this.pending;
    if (!pending || pending.requestId !== message.requestId) {
      return;
    }
    this.settle(pending.requestId, message.result);
    await this.publishEvent(EVENT_BY_OUTCOME[message.result.outcome], pending.rpId);
  }

  /** Se perdió la sesión con el teléfono: la petición en curso no puede completarse. */
  public cancelPending(): void {
    if (this.pending) {
      this.settle(this.pending.requestId, CANCELLED);
    }
  }

  private settle(requestId: string, result: PasskeyResult): void {
    const pending = this.pending;
    if (!pending || pending.requestId !== requestId) {
      return;
    }
    clearTimeout(pending.timer);
    this.pending = null;
    pending.resolve(result);
  }

  private async publishEvent(code: ExtensionEventCode, site: string): Promise<void> {
    this.deps.repository.update({ lastEvent: createEvent(code, { site }) });
    await this.deps.repository.publish();
  }
}

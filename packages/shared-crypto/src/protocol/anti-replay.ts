/**
 * Guardia Anti-Replay y validación estricta de frescura temporal.
 * Autor: Ing. Heri Espinosa
 *
 * Protege el canal E2EE contra ataques de repetición o inyección retardada de tramas:
 * - Rechaza cualquier mensaje fuera de la ventana temporal permitida (por defecto 30 s).
 * - Rechaza cualquier `msgId` ya observado dentro de la ventana activa.
 * - Mantiene memoria acotada mediante poda automática para evitar fugas en sesiones largas.
 */

import { ReplayAttackError, SECURITY_LIMITS } from '@tapkeypass/shared-types';

export interface AntiReplayOptions {
  readonly windowMs?: number;
  readonly maxFutureSkewMs?: number;
  readonly maxEntries?: number;
}

export class AntiReplayGuard {
  private readonly windowMs: number;
  private readonly maxFutureSkewMs: number;
  private readonly maxEntries: number;
  private readonly seenMessages = new Map<string, number>();

  public constructor(options: AntiReplayOptions = {}) {
    this.windowMs = options.windowMs ?? SECURITY_LIMITS.ANTI_REPLAY_WINDOW_MS;
    this.maxFutureSkewMs = options.maxFutureSkewMs ?? SECURITY_LIMITS.MAX_CLOCK_SKEW_MS;
    this.maxEntries = options.maxEntries ?? SECURITY_LIMITS.ANTI_REPLAY_CACHE_MAX_SIZE;
  }

  /**
   * Valida frescura temporal y unicidad de `msgId`. Registra el mensaje como consumido
   * únicamente si supera ambas verificaciones.
   */
  public verifyAndConsume(msgId: string, timestampMs: number, nowMs: number = Date.now()): void {
    const ageMs = nowMs - timestampMs;
    if (ageMs > this.windowMs) {
      throw new ReplayAttackError(
        'TIMESTAMP_OUT_OF_WINDOW',
        `Mensaje expirado: antigüedad de ${ageMs} ms supera la ventana máxima de ${this.windowMs} ms.`,
        { ageMs, windowMs: this.windowMs },
      );
    }

    if (timestampMs - nowMs > this.maxFutureSkewMs) {
      throw new ReplayAttackError(
        'TIMESTAMP_OUT_OF_WINDOW',
        'Marca temporal del mensaje demasiado adelantada respecto al reloj local.',
        { futureSkewMs: timestampMs - nowMs, maxFutureSkewMs: this.maxFutureSkewMs },
      );
    }

    this.pruneExpired(nowMs);

    if (this.seenMessages.has(msgId)) {
      throw new ReplayAttackError(
        'REPLAY_DETECTED',
        `Ataque de repetición detectado: el identificador ${msgId} ya fue procesado.`,
      );
    }

    if (this.seenMessages.size >= this.maxEntries) {
      const oldestKey = this.seenMessages.keys().next().value;
      if (oldestKey !== undefined) {
        this.seenMessages.delete(oldestKey);
      }
    }

    this.seenMessages.set(msgId, timestampMs);
  }

  /**
   * Exporta los identificadores activos para sobrevivir suspensiones del Service Worker MV3.
   */
  public exportState(): readonly [string, number][] {
    return Array.from(this.seenMessages.entries());
  }

  /**
   * Restaura identificadores previos tras reactivar el Service Worker MV3.
   */
  public restoreState(entries: readonly [string, number][], nowMs: number = Date.now()): void {
    this.seenMessages.clear();
    for (const [id, ts] of entries) {
      if (nowMs - ts <= this.windowMs) {
        this.seenMessages.set(id, ts);
      }
    }
  }

  private pruneExpired(nowMs: number): void {
    for (const [id, ts] of this.seenMessages.entries()) {
      if (nowMs - ts > this.windowMs) {
        this.seenMessages.delete(id);
      }
    }
  }
}

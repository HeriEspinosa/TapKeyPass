/**
 * Copia de secretos al portapapeles con borrado automático (núcleo puro).
 * Autor: Ing. Heri Espinosa
 *
 * Tras `clearAfterMs` (30 s por defecto) se borra el portapapeles SOLO si todavía contiene el
 * secreto copiado: si el usuario copió otra cosa después, no se le toca.
 */

import { SECURITY_LIMITS } from '@tapkeypass/shared-types';
import type { ClipboardPort, TimerPort } from './ports.js';

export class SecureClipboard {
  private readonly clipboard: ClipboardPort;
  private readonly timers: TimerPort;
  private readonly clearAfterMs: number;

  public constructor(
    clipboard: ClipboardPort,
    timers: TimerPort,
    clearAfterMs: number = SECURITY_LIMITS.CLIPBOARD_CLEAR_MS,
  ) {
    this.clipboard = clipboard;
    this.timers = timers;
    this.clearAfterMs = clearAfterMs;
  }

  /** Copia el secreto y programa su borrado. Devuelve los milisegundos hasta el borrado. */
  public async copySecret(secret: string): Promise<number> {
    await this.clipboard.setText(secret);
    this.timers.setTimeout(() => {
      void this.clearIfUnchanged(secret);
    }, this.clearAfterMs);
    return this.clearAfterMs;
  }

  private async clearIfUnchanged(secret: string): Promise<void> {
    try {
      if ((await this.clipboard.getText()) === secret) {
        await this.clipboard.setText('');
      }
    } catch {
      // Si el sistema no permite leer el portapapeles en segundo plano, no hay nada más que hacer.
    }
  }
}

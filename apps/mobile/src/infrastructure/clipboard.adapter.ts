/**
 * Adaptador del portapapeles del sistema (expo-clipboard).
 * Autor: Ing. Heri Espinosa
 */

import * as Clipboard from 'expo-clipboard';
import type { ClipboardPort, TimerPort } from '../core/ports.js';

export class ExpoClipboardAdapter implements ClipboardPort {
  public async setText(text: string): Promise<void> {
    await Clipboard.setStringAsync(text);
  }

  public async getText(): Promise<string> {
    return Clipboard.getStringAsync();
  }
}

export const systemTimers: TimerPort = {
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
};

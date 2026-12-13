/**
 * Avisos push del buzón (sin contenido).
 * Autor: Ing. Heri Espinosa
 *
 * El aviso solo dice que hay algo nuevo: nunca incluye remitente, tipo ni datos del sobre.
 * - `ExpoPushNotifier`: usa el servicio de Expo Push (URL fija, sin destinos variables → sin SSRF).
 * - `DisabledPushNotifier`: para instalaciones propias que no quieren depender de terceros.
 */

import type { PushNotifierPort } from '../../core/mailbox/ports.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const PUSH_TIMEOUT_MS = 5_000;

/** Texto neutro y bilingüe: el relay no conoce el idioma del usuario ni el contenido. */
const NEUTRAL_BODY = 'Nuevo aviso cifrado · New encrypted notice';

export class ExpoPushNotifier implements PushNotifierPort {
  private readonly accessToken: string | undefined;

  public constructor(accessToken?: string) {
    this.accessToken = accessToken;
  }

  public async notifyPending(pushToken: string): Promise<void> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (this.accessToken) {
      headers['Authorization'] = `Bearer ${this.accessToken}`;
    }
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: pushToken,
        title: 'TapKeyPass',
        body: NEUTRAL_BODY,
        data: { kind: 'mailbox' },
        priority: 'high',
      }),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Expo Push respondió ${response.status}.`);
    }
  }
}

export class DisabledPushNotifier implements PushNotifierPort {
  public async notifyPending(): Promise<void> {
    // Avisos push desactivados por configuración: los dispositivos consultan el buzón al abrirse.
  }
}

/**
 * Repositorio de estado del Service Worker MV3 (patrón Repository sobre `chrome.storage`).
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades:
 * - Mantener en memoria el estado público (`ExtensionPublicState`) que consume el Popup.
 * - Publicarlo: persistirlo en `chrome.storage.session` (RAM del navegador, nunca disco) y
 *   difundirlo al Popup abierto mediante el mensaje `STATE_UPDATED`.
 * - Guardar y recuperar el estado criptográfico de la sesión para sobrevivir a la hibernación.
 * - Guardar la URL del relay (dato no sensible) en `chrome.storage.local`.
 *
 * Todo lo que se lee desde `chrome.storage` se trata como dato externo (`unknown`) y se valida
 * con Zod antes de usarse.
 */

import {
  SerializedSessionStateSchema,
  type SerializedSessionState,
} from '@tapkeypass/shared-crypto';
import {
  ExtensionPublicStateSchema,
  type ExtensionEvent,
  type ExtensionEventCode,
  type ExtensionPublicState,
} from '../../core/internal-messages.js';
import { DEFAULT_RELAY_URL as PROFILE_RELAY_URL } from '../../common/build-flags.js';

const STORAGE_LOCAL_RELAY_KEY = 'tapkeypass:relayUrl';
const STORAGE_SESSION_CRYPTO_KEY = 'tapkeypass:sessionCrypto';
const STORAGE_SESSION_PUBLIC_KEY = 'tapkeypass:publicState';

/** Relay por defecto del perfil de compilación (local en desarrollo, público en tienda). */
export const DEFAULT_RELAY_URL = PROFILE_RELAY_URL;

/**
 * Construye un evento visible tipado para que el Popup lo traduzca.
 */
export function createEvent(
  code: ExtensionEventCode,
  params?: Readonly<Record<string, string | number>>,
): ExtensionEvent {
  return params ? { code, params: { ...params } } : { code };
}

/**
 * Estado público inicial (sin sesión) para una URL de relay dada.
 */
export function createDisconnectedState(
  relayUrl: string,
  lastEvent: ExtensionEvent | null = null,
): ExtensionPublicState {
  return {
    status: 'disconnected',
    relayUrl,
    sessionId: null,
    qrUri: null,
    qrExpiresAt: null,
    pairedDeviceLabel: null,
    pairedSuite: null,
    peerOnline: false,
    trustStatus: 'none',
    safetyCode: null,
    lastPreparedTab: null,
    lastEvent,
    pendingPhishingAlert: null,
    pendingSaveOffer: null,
  };
}

export interface StoredSessionSnapshot {
  readonly publicState: ExtensionPublicState | null;
  readonly sessionCrypto: SerializedSessionState | null;
}

export class ExtensionStateRepository {
  private state: ExtensionPublicState = createDisconnectedState(DEFAULT_RELAY_URL);

  /** Estado público vigente en memoria. */
  public get current(): ExtensionPublicState {
    return this.state;
  }

  /** Aplica un cambio parcial inmutable y devuelve el nuevo estado (sin publicarlo). */
  public update(patch: Partial<ExtensionPublicState>): ExtensionPublicState {
    this.state = { ...this.state, ...patch };
    return this.state;
  }

  /** Reemplaza el estado completo (sin publicarlo). */
  public replace(next: ExtensionPublicState): ExtensionPublicState {
    this.state = next;
    return this.state;
  }

  /**
   * Persiste el estado en `chrome.storage.session` y lo difunde al Popup si está abierto.
   */
  public async publish(): Promise<ExtensionPublicState> {
    try {
      await chrome.storage.session.set({ [STORAGE_SESSION_PUBLIC_KEY]: this.state });
    } catch {
      // En entornos donde storage.session no esté habilitado, el estado permanece en RAM.
    }

    try {
      await chrome.runtime.sendMessage({ type: 'STATE_UPDATED', state: this.state });
    } catch {
      // Es normal que no haya ningún Popup abierto escuchando en este momento.
    }
    return this.state;
  }

  /** Lee la URL del relay guardada por el usuario (o `null` si no existe o es inválida). */
  public async loadRelayUrl(): Promise<string | null> {
    const data = await chrome.storage.local.get(STORAGE_LOCAL_RELAY_KEY);
    const stored: unknown = data[STORAGE_LOCAL_RELAY_KEY];
    return typeof stored === 'string' && stored.length > 0 ? stored : null;
  }

  public async saveRelayUrl(relayUrl: string): Promise<void> {
    await chrome.storage.local.set({ [STORAGE_LOCAL_RELAY_KEY]: relayUrl });
  }

  /**
   * Recupera el estado público y criptográfico guardados en memoria de sesión del navegador,
   * descartando cualquier valor que no supere la validación de esquema.
   */
  public async loadSessionSnapshot(): Promise<StoredSessionSnapshot> {
    const data = await chrome.storage.session.get([
      STORAGE_SESSION_PUBLIC_KEY,
      STORAGE_SESSION_CRYPTO_KEY,
    ]);

    const parsedPublic = ExtensionPublicStateSchema.safeParse(data[STORAGE_SESSION_PUBLIC_KEY]);
    const parsedCrypto = SerializedSessionStateSchema.safeParse(data[STORAGE_SESSION_CRYPTO_KEY]);

    return {
      publicState: parsedPublic.success ? parsedPublic.data : null,
      sessionCrypto: parsedCrypto.success ? parsedCrypto.data : null,
    };
  }

  /** Guarda (o elimina si es `null`) el estado criptográfico serializado de la sesión. */
  public async saveSessionCrypto(sessionCrypto: SerializedSessionState | null): Promise<void> {
    if (!sessionCrypto) {
      await chrome.storage.session.remove(STORAGE_SESSION_CRYPTO_KEY);
      return;
    }
    await chrome.storage.session.set({ [STORAGE_SESSION_CRYPTO_KEY]: sessionCrypto });
  }

  /** Borra todo el estado de sesión (público y criptográfico) de la memoria del navegador. */
  public async clearSession(): Promise<void> {
    await chrome.storage.session.remove([STORAGE_SESSION_CRYPTO_KEY, STORAGE_SESSION_PUBLIC_KEY]);
  }
}

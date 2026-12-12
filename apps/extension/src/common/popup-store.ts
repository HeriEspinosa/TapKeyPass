/**
 * Store Zustand para el Popup de la extensión TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Actúa como adaptador reactivo limpio hacia el Service Worker MV3 sin almacenar secretos.
 * Los errores se guardan como códigos (`PopupErrorCode`) que la interfaz traduce con i18n.
 */

import { create } from 'zustand';
import type { ExtensionPublicState, PopupToSwMessage } from '../core/internal-messages.js';

/** Errores de la interfaz del Popup, traducidos en `errors.<código>`. */
export type PopupErrorCode =
  | 'loadFailed'
  | 'swUnavailable'
  | 'pairingFailed'
  | 'relayInvalid'
  | 'detectFailed';

interface PopupStoreState {
  state: ExtensionPublicState | null;
  busy: boolean;
  error: PopupErrorCode | null;
  hydrate: () => Promise<void>;
  startPairing: (relayUrl?: string) => Promise<void>;
  unpair: () => Promise<void>;
  updateRelayUrl: (relayUrl: string) => Promise<void>;
  detectAndPrepareTab: () => Promise<void>;
  clearHighlights: () => Promise<void>;
  resolvePhishingAlert: (alertId: string, decision: 'cancel' | 'override_inject') => Promise<void>;
  applyPushedState: (nextState: ExtensionPublicState) => void;
}

async function sendSwCommand(
  command: PopupToSwMessage,
): Promise<{ ok: boolean; state?: ExtensionPublicState; error?: string }> {
  return (await chrome.runtime.sendMessage(command)) as {
    ok: boolean;
    state?: ExtensionPublicState;
    error?: string;
  };
}

export const usePopupStore = create<PopupStoreState>((set) => ({
  state: null,
  busy: false,
  error: null,

  hydrate: async () => {
    set({ busy: true, error: null });
    try {
      const response = await sendSwCommand({ action: 'GET_STATE' });
      if (response.ok && response.state) {
        set({ state: response.state, busy: false });
      } else {
        set({ error: 'loadFailed', busy: false });
      }
    } catch {
      set({ error: 'swUnavailable', busy: false });
    }
  },

  startPairing: async (relayUrl?: string) => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({ action: 'START_PAIRING', relayUrl });
    set({
      state: response.state ?? null,
      error: response.ok ? null : 'pairingFailed',
      busy: false,
    });
  },

  unpair: async () => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({ action: 'UNPAIR_SESSION' });
    set({ state: response.state ?? null, busy: false });
  },

  updateRelayUrl: async (relayUrl: string) => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({ action: 'UPDATE_RELAY_URL', relayUrl });
    set({
      state: response.state ?? null,
      error: response.ok ? null : 'relayInvalid',
      busy: false,
    });
  },

  detectAndPrepareTab: async () => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({ action: 'DETECT_AND_PREPARE_TAB' });
    set({
      state: response.state ?? null,
      error: response.ok ? null : 'detectFailed',
      busy: false,
    });
  },

  clearHighlights: async () => {
    set({ busy: true });
    const response = await sendSwCommand({ action: 'CLEAR_TAB_HIGHLIGHTS' });
    set({ state: response.state ?? null, busy: false });
  },

  resolvePhishingAlert: async (alertId: string, decision: 'cancel' | 'override_inject') => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({
      action: 'RESOLVE_PHISHING_ALERT',
      alertId,
      decision,
    });
    set({ state: response.state ?? null, busy: false });
  },

  applyPushedState: (nextState: ExtensionPublicState) => {
    set({ state: nextState });
  },
}));

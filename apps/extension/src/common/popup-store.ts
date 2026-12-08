/**
 * Store Zustand para el Popup de la extensión TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Actúa como adaptador reactivo limpio hacia el Service Worker MV3 sin almacenar secretos.
 */

import { create } from 'zustand';
import type { ExtensionPublicState, PopupToSwMessage } from '../core/internal-messages.js';

interface PopupStoreState {
  state: ExtensionPublicState | null;
  busy: boolean;
  error: string | null;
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
        set({ error: response.error ?? 'No se pudo cargar el estado.', busy: false });
      }
    } catch (err: unknown) {
      set({
        error: err instanceof Error ? err.message : 'Error de comunicación con el Service Worker.',
        busy: false,
      });
    }
  },

  startPairing: async (relayUrl?: string) => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({ action: 'START_PAIRING', relayUrl });
    set({
      state: response.state ?? null,
      error: response.ok ? null : (response.error ?? 'Error al generar QR.'),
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
      error: response.ok ? null : (response.error ?? 'URL de relay inválida.'),
      busy: false,
    });
  },

  detectAndPrepareTab: async () => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({ action: 'DETECT_AND_PREPARE_TAB' });
    set({
      state: response.state ?? null,
      error: response.ok ? null : (response.error ?? 'No se pudieron detectar campos.'),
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

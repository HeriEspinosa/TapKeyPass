/**
 * Store Zustand para el Popup de la extensión TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Actúa como adaptador reactivo limpio hacia el Service Worker MV3 sin almacenar secretos.
 * Los errores se guardan como códigos (`PopupErrorCode`) que la interfaz traduce con i18n.
 */

import { create } from 'zustand';
import { loadPasskeysEnabled, savePasskeysEnabled } from './passkey-settings.js';
import type { ExtensionPublicState, PopupToSwMessage } from '../core/internal-messages.js';

/** Errores de la interfaz del Popup, traducidos en `errors.<código>`. */
export type PopupErrorCode =
  | 'loadFailed'
  | 'swUnavailable'
  | 'pairingFailed'
  | 'relayInvalid'
  | 'detectFailed'
  | 'siteAccessFailed'
  | 'passkeysFailed';

/** Estado del permiso de TapKeyPass para el sitio de la pestaña activa (Fase 5). */
export interface SiteAccessState {
  /** Origen HTTPS de la pestaña, o `null` si no es un sitio HTTPS. */
  readonly origin: string | null;
  readonly hostname: string | null;
  readonly enabled: boolean;
}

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
  resolveSaveOffer: (captureId: string, decision: 'save' | 'dismiss') => Promise<void>;
  siteAccess: SiteAccessState | null;
  loadSiteAccess: () => Promise<void>;
  /** Pide (o retira) el permiso del sitio. Debe llamarse desde un clic del usuario. */
  setSiteAccess: (enabled: boolean) => Promise<void>;
  /** Ajuste «Llaves de acceso con el teléfono» (Fase 5b); `null` mientras se lee. */
  passkeysEnabled: boolean | null;
  loadPasskeys: () => Promise<void>;
  setPasskeysEnabled: (enabled: boolean) => Promise<void>;
  applyPushedState: (nextState: ExtensionPublicState) => void;
}

function sitePattern(origin: string): string {
  return `${origin}/*`;
}

/** Origen HTTPS de la pestaña activa (el Popup tiene `activeTab` sobre ella al abrirse). */
async function activeHttpsOrigin(): Promise<{ origin: string; hostname: string } | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) {
    return null;
  }
  try {
    const url = new URL(tab.url);
    return url.protocol === 'https:' ? { origin: url.origin, hostname: url.hostname } : null;
  } catch {
    return null;
  }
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

export const usePopupStore = create<PopupStoreState>((set, get) => ({
  state: null,
  busy: false,
  error: null,
  siteAccess: null,
  passkeysEnabled: null,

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

  resolveSaveOffer: async (captureId, decision) => {
    set({ busy: true, error: null });
    const response = await sendSwCommand({ action: 'RESOLVE_SAVE_OFFER', captureId, decision });
    set({ state: response.state ?? null, busy: false });
  },

  loadSiteAccess: async () => {
    const site = await activeHttpsOrigin();
    if (!site) {
      set({ siteAccess: { origin: null, hostname: null, enabled: false } });
      return;
    }
    const enabled = await chrome.permissions.contains({ origins: [sitePattern(site.origin)] });
    set({ siteAccess: { ...site, enabled } });
  },

  setSiteAccess: async (enabled) => {
    const site = get().siteAccess;
    if (!site?.origin) {
      return;
    }
    try {
      const origins = [sitePattern(site.origin)];
      const changed = enabled
        ? await chrome.permissions.request({ origins })
        : await chrome.permissions.remove({ origins });
      if (changed && enabled) {
        await sendSwCommand({ action: 'ACTIVATE_SITE_TAB' });
      }
      set({ siteAccess: { ...site, enabled: changed ? enabled : site.enabled }, error: null });
    } catch {
      set({ error: 'siteAccessFailed' });
    }
  },

  loadPasskeys: async () => {
    set({ passkeysEnabled: await loadPasskeysEnabled() });
  },

  setPasskeysEnabled: async (enabled) => {
    try {
      // El Service Worker escucha este cambio y registra o retira los scripts de llaves.
      await savePasskeysEnabled(enabled);
      set({ passkeysEnabled: enabled, error: null });
    } catch {
      set({ error: 'passkeysFailed' });
    }
  },

  applyPushedState: (nextState: ExtensionPublicState) => {
    set({ state: nextState });
  },
}));

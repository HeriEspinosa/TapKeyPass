/**
 * Pasarela hacia las pestañas del navegador y el Content Script (adaptador de `chrome.tabs`).
 * Autor: Ing. Heri Espinosa
 *
 * Aísla las APIs `chrome.tabs` y `chrome.scripting` detrás de un puerto (`TabGateway`) para que
 * los controladores del Service Worker dependan de una abstracción y puedan probarse aislados.
 * El Content Script se inyecta bajo demanda (privilegio mínimo: sin `<all_urls>`).
 */

import type { SwToContentMessage } from '../../core/internal-messages.js';

export interface TabGateway {
  /** Pestaña activa de la última ventana enfocada (o `null`). */
  getActiveTab: () => Promise<chrome.tabs.Tab | null>;
  /** Pestaña por identificador. */
  getTab: (tabId: number) => Promise<chrome.tabs.Tab>;
  /** Envía un comando al Content Script, inyectándolo si aún no está presente. */
  sendToContentScript: <TResponse>(tabId: number, payload: SwToContentMessage) => Promise<TResponse>;
}

export class ChromeTabGateway implements TabGateway {
  public async getActiveTab(): Promise<chrome.tabs.Tab | null> {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return tabs[0] ?? null;
  }

  public async getTab(tabId: number): Promise<chrome.tabs.Tab> {
    return chrome.tabs.get(tabId);
  }

  public async sendToContentScript<TResponse>(
    tabId: number,
    payload: SwToContentMessage,
  ): Promise<TResponse> {
    try {
      return (await chrome.tabs.sendMessage(tabId, payload)) as TResponse;
    } catch {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content-script.js'],
      });
      return (await chrome.tabs.sendMessage(tabId, payload)) as TResponse;
    }
  }
}

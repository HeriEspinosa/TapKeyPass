/**
 * Ajuste «Llaves de acceso con el teléfono» (Fase 5b), compartido por el Popup y el Service Worker.
 * Autor: Ing. Heri Espinosa
 *
 * Vive en `chrome.storage.local` (no es un secreto). El Popup lo escribe y el Service Worker
 * reacciona con `chrome.storage.onChanged` registrando o retirando los scripts de llaves.
 * Desactivado por defecto: sin él, TapKeyPass nunca toca `navigator.credentials`.
 */

export const PASSKEYS_ENABLED_KEY = 'tapkeypass:passkeysEnabled';

export async function loadPasskeysEnabled(): Promise<boolean> {
  const data = await chrome.storage.local.get(PASSKEYS_ENABLED_KEY);
  return data[PASSKEYS_ENABLED_KEY] === true;
}

export async function savePasskeysEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [PASSKEYS_ENABLED_KEY]: enabled });
}

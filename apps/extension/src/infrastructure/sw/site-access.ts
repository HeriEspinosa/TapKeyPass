/**
 * Activación permanente de TapKeyPass por sitio (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Por defecto la extensión no lee ninguna página: el Content Script entra solo cuando el usuario
 * lo pide (`activeTab`). Si el usuario activa un sitio desde el Popup, el navegador le pide
 * permiso para ESE origen (`optional_host_permissions`) y aquí se registra el Content Script
 * solo para los orígenes concedidos. Quitar el permiso lo desregistra.
 */

/** Identificador del registro dinámico del Content Script. */
const AUTO_SCRIPT_ID = 'tapkeypass-auto';

/** Permisos fijos del manifiesto (sandbox local): no cuentan como sitios activados. */
const STATIC_ORIGINS = new Set(['http://127.0.0.1/*', 'http://localhost/*']);

/** Patrón de permiso de un origen, por ejemplo `https://ejemplo.com/*`. */
export function originPattern(origin: string): string {
  return `${origin}/*`;
}

/** Orígenes HTTPS que el usuario activó. */
export async function grantedSiteOrigins(): Promise<string[]> {
  const granted = await chrome.permissions.getAll();
  return (granted.origins ?? []).filter((origin) => origin.startsWith('https://') && !STATIC_ORIGINS.has(origin));
}

/** Alinea el registro del Content Script con los sitios concedidos. */
export async function syncAutoContentScripts(): Promise<void> {
  const origins = await grantedSiteOrigins();
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [AUTO_SCRIPT_ID] });
  if (origins.length === 0) {
    if (existing.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: [AUTO_SCRIPT_ID] });
    }
    return;
  }
  const script: chrome.scripting.RegisteredContentScript = {
    id: AUTO_SCRIPT_ID,
    matches: origins,
    js: ['content-script.js'],
    runAt: 'document_idle',
    allFrames: false,
    persistAcrossSessions: true,
  };
  if (existing.length > 0) {
    await chrome.scripting.updateContentScripts([script]);
  } else {
    await chrome.scripting.registerContentScripts([script]);
  }
}

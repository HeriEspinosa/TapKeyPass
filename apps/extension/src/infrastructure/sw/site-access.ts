/**
 * Activación permanente de TapKeyPass por sitio (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Por defecto la extensión no lee ninguna página: el Content Script entra solo cuando el usuario
 * lo pide (`activeTab`). Si el usuario activa un sitio desde el Popup, el navegador le pide
 * permiso para ESE origen (`optional_host_permissions`) y aquí se registra el Content Script
 * solo para los orígenes concedidos. Quitar el permiso lo desregistra.
 *
 * Fase 5b: en esos mismos sitios, y solo si el usuario activa «Llaves de acceso con el teléfono»,
 * se registran también los scripts que envuelven `navigator.credentials`.
 */

import { LOCAL_SANDBOX_ENABLED } from '../../common/build-flags.js';

/** Identificador del registro dinámico del Content Script. */
const AUTO_SCRIPT_ID = 'tapkeypass-auto';

/** Permisos fijos del manifiesto de desarrollo (sandbox local): no cuentan como sitios activados. */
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

/** Identificadores de los scripts de llaves de acceso (Fase 5b). */
const PASSKEY_MAIN_ID = 'tapkeypass-passkey-main';
const PASSKEY_BRIDGE_ID = 'tapkeypass-passkey-bridge';

/**
 * Orígenes donde se envuelve `navigator.credentials`: los sitios HTTPS activados por el usuario
 * y, solo en el perfil de desarrollo, `localhost` (sandbox, permitido en ese manifiesto). La
 * versión de tienda no pide permisos hacia `localhost`. WebAuthn no admite direcciones IP, así
 * que `127.0.0.1` no se incluye.
 */
export async function passkeyOrigins(): Promise<string[]> {
  return [...(await grantedSiteOrigins()), ...(LOCAL_SANDBOX_ENABLED ? ['http://localhost/*'] : [])];
}

/**
 * Alinea los scripts de llaves de acceso con el ajuste del usuario y los sitios activados.
 * Ambos entran en `document_start` para envolver `navigator.credentials` antes que la página:
 * el interceptor en el mundo de la página y el puente en el mundo aislado de la extensión.
 */
export async function syncPasskeyScripts(enabled: boolean): Promise<void> {
  const ids = [PASSKEY_MAIN_ID, PASSKEY_BRIDGE_ID];
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids });
  if (existing.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: existing.map((script) => script.id) });
  }
  if (!enabled) {
    return;
  }
  const matches = await passkeyOrigins();
  await chrome.scripting.registerContentScripts([
    {
      id: PASSKEY_BRIDGE_ID,
      matches,
      js: ['passkey-bridge.js'],
      runAt: 'document_start',
      allFrames: false,
      persistAcrossSessions: true,
    },
    {
      id: PASSKEY_MAIN_ID,
      matches,
      js: ['passkey-main.js'],
      runAt: 'document_start',
      world: 'MAIN',
      allFrames: false,
      persistAcrossSessions: true,
    },
  ]);
}

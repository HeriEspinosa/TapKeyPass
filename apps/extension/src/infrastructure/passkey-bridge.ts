/**
 * Puente de llaves de acceso en el mundo AISLADO de la extensión (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * El script de la página no puede hablar con el Service Worker. Este puente:
 * 1. Escucha `tapkeypass:passkey-request` en `window` (texto JSON).
 * 2. Lo reenvía al Service Worker como `CONTENT_PASSKEY_REQUEST`. El SW valida todo con Zod y
 *    toma el origen de la pestaña real, nunca del mensaje.
 * 3. Devuelve la respuesta a la página con `tapkeypass:passkey-response`. Si algo falla, responde
 *    `fallback` para que el navegador use su propio método y la página nunca se quede colgada.
 *
 * No importa Zod ni nada pesado: se carga en `document_start` en cada página de los sitios activados.
 */

import { PASSKEY_REQUEST_EVENT, PASSKEY_RESPONSE_EVENT } from '../core/passkey-page-protocol.js';

function requestId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const id = (value as { id?: unknown }).id;
  return typeof id === 'string' && id.length <= 64 ? id : null;
}

function reply(id: string, result: unknown): void {
  window.dispatchEvent(new CustomEvent(PASSKEY_RESPONSE_EVENT, { detail: JSON.stringify({ id, result }) }));
}

function isResult(value: unknown): boolean {
  return typeof value === 'object' && value !== null && typeof (value as { outcome?: unknown }).outcome === 'string';
}

window.addEventListener(PASSKEY_REQUEST_EVENT, (event) => {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  if (typeof detail !== 'string' || detail.length > 65_536) {
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(detail);
  } catch {
    return;
  }
  const id = requestId(parsed);
  if (!id) {
    return;
  }
  chrome.runtime
    .sendMessage({ type: 'CONTENT_PASSKEY_REQUEST', request: parsed })
    .then((response: unknown) => reply(id, isResult(response) ? response : { outcome: 'fallback' }))
    .catch(() => reply(id, { outcome: 'fallback' }));
});

/**
 * Content Script aislado de TapKeyPass (Manifest V3).
 * Autor: Ing. Heri Espinosa
 *
 * Se inyecta bajo demanda en la pestaña activa mediante `chrome.scripting.executeScript`
 * (principio de privilegio mínimo: no requiere `<all_urls>`). Incluye guarda de idempotencia
 * para evitar múltiples listeners al re-invocar la detección en la misma pestaña.
 */

import { clearFieldHighlights, executeSafeCredentialInjection, highlightDetectedFields } from '../core/dom-injector.js';
import {
  SwToContentMessageSchema,
  type ContentHighlightResponse,
  type ContentInjectResponse,
} from '../core/internal-messages.js';

declare global {
  interface Window {
    __TAPKEYPASS_CONTENT_SCRIPT_READY__?: boolean;
  }
}

if (!window.__TAPKEYPASS_CONTENT_SCRIPT_READY__) {
  window.__TAPKEYPASS_CONTENT_SCRIPT_READY__ = true;

  chrome.runtime.onMessage.addListener(
    (
      rawMessage: unknown,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response: ContentHighlightResponse | ContentInjectResponse | { ok: boolean }) => void,
    ) => {
      const parsed = SwToContentMessageSchema.safeParse(rawMessage);
      if (!parsed.success) {
        return false;
      }

      const msg = parsed.data;

      if (msg.action === 'HIGHLIGHT_FIELDS') {
        const { summary } = highlightDetectedFields(document);
        sendResponse({
          ok: true,
          origin: window.location.origin,
          hostname: window.location.hostname,
          title: document.title,
          fields: summary,
        });
        return false;
      }

      if (msg.action === 'CLEAR_HIGHLIGHTS') {
        clearFieldHighlights(document);
        sendResponse({ ok: true });
        return false;
      }

      if (msg.action === 'INJECT_CREDENTIAL') {
        const result = executeSafeCredentialInjection({
          credentialDomain: msg.credentialDomain,
          username: msg.username,
          password: msg.password,
          allowDomainOverride: msg.allowDomainOverride,
          doc: document,
          currentUrl: window.location.href,
        });
        sendResponse(result);
        return false;
      }

      return false;
    },
  );
}

/**
 * Content Script aislado de TapKeyPass (Manifest V3).
 * Autor: Ing. Heri Espinosa
 *
 * Se inyecta solo donde el usuario lo pidió (principio de privilegio mínimo: sin `<all_urls>`):
 * - bajo demanda, al pulsar «Detectar», el atajo de teclado o el menú contextual (`activeTab`);
 * - en los sitios donde el usuario activó TapKeyPass de forma permanente (permiso opcional).
 * Incluye guarda de idempotencia para no duplicar escuchas al reinyectarse.
 *
 * Fase 5, mientras está presente:
 * - Dibuja el botón de TapKeyPass dentro de los campos de usuario, contraseña y código 2FA.
 * - Al enviar un formulario con una contraseña escrita a mano, pregunta si guardarla en el
 *   teléfono. Nada sale de la página sin un clic real en «Guardar en el teléfono».
 * - Escribe el código 2FA que calcula el teléfono, con verificación de dominio sin excepciones.
 */

import '../common/zod-jitless.js';
import { z } from 'zod';
import { detectCredentialFields, detectOtpFields } from '../core/dom-detector.js';
import {
  clearFieldHighlights,
  executeSafeCredentialInjection,
  executeSafeTotpInjection,
  highlightDetectedFields,
} from '../core/dom-injector.js';
import {
  SwToContentMessageSchema,
  type ContentHighlightResponse,
  type ContentInjectResponse,
  type ContentToSwMessage,
} from '../core/internal-messages.js';
import { captureTypedLogin } from '../core/login-capture.js';
import { renderFieldButtons, showSavePrompt, type SavePromptHandle } from '../core/page-prompts.js';
import { pageText } from '../core/page-text.js';

declare global {
  interface Window {
    __TAPKEYPASS_CONTENT_SCRIPT_READY__?: boolean;
  }
}

/** Espera tras cambios del DOM antes de volver a buscar campos (SPA que re-renderizan). */
const RESCAN_DEBOUNCE_MS = 500;
/** Un mismo envío dispara clic + `submit` + Enter: se toma una sola captura. */
const CAPTURE_DEDUP_MS = 3_000;

const CaptureResponseSchema = z.object({ captureId: z.string().uuid().nullable(), hostname: z.string() });
const DecisionResponseSchema = z.object({ status: z.enum(['sent', 'queued', 'dismissed']) });

let savePrompt: { readonly captureId: string; readonly handle: SavePromptHandle } | null = null;
let lastCaptureAt = 0;

function sendToServiceWorker(message: ContentToSwMessage): Promise<unknown> {
  return chrome.runtime.sendMessage(message);
}

function statusText(status: 'sent' | 'queued'): string {
  return pageText(status === 'sent' ? 'saveSent' : 'saveQueued');
}

function openSavePrompt(captureId: string, hostname: string, username: string): void {
  const handle = showSavePrompt(document, { hostname, username }, (decision) => {
    void sendToServiceWorker({ type: 'CONTENT_SAVE_DECISION', captureId, decision }).then((raw) => {
      const parsed = DecisionResponseSchema.safeParse(raw);
      if (parsed.success && parsed.data.status !== 'dismissed') {
        handle?.showStatus(statusText(parsed.data.status));
      }
    });
  });
  savePrompt = handle ? { captureId, handle } : null;
}

/** Lee lo escrito al enviar y, si hay algo que guardar, lo deja en el SW y muestra el aviso. */
function captureOnSubmit(event: Event): void {
  if (!event.isTrusted || Date.now() - lastCaptureAt < CAPTURE_DEDUP_MS) {
    return;
  }
  const captured = captureTypedLogin(document);
  if (!captured) {
    return;
  }
  lastCaptureAt = Date.now();
  void sendToServiceWorker({ type: 'CONTENT_LOGIN_CAPTURED', ...captured }).then((raw) => {
    const parsed = CaptureResponseSchema.safeParse(raw);
    if (parsed.success && parsed.data.captureId) {
      openSavePrompt(parsed.data.captureId, parsed.data.hostname, captured.username);
    }
  });
}

function isSubmitControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  const control = target.closest('button, input[type="submit"]');
  if (!control) {
    return false;
  }
  if (control instanceof HTMLInputElement) {
    return true;
  }
  const type = (control.getAttribute('type') ?? 'submit').toLowerCase();
  return type === 'submit' && control.closest('form') !== null;
}

function startPassiveFeatures(): void {
  const requestFill = (): void => {
    void sendToServiceWorker({ type: 'CONTENT_FILL_REQUEST' });
  };
  const decorate = (): void => {
    const detected = detectCredentialFields(document);
    const otp = detectOtpFields(document);
    const inputs = [detected.usernameInput, detected.passwordInput, otp.inputs[0] ?? null].filter(
      (input): input is HTMLInputElement => input !== null,
    );
    renderFieldButtons(document, inputs, requestFill);
  };

  let rescanTimer: ReturnType<typeof setTimeout> | null = null;
  const observer = new MutationObserver(() => {
    if (rescanTimer) {
      clearTimeout(rescanTimer);
    }
    rescanTimer = setTimeout(() => {
      rescanTimer = null;
      decorate();
    }, RESCAN_DEBOUNCE_MS);
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
  decorate();

  document.addEventListener('submit', captureOnSubmit, true);
  document.addEventListener(
    'click',
    (event) => {
      if (isSubmitControl(event.target)) {
        captureOnSubmit(event);
      }
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        captureOnSubmit(event);
      }
    },
    true,
  );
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
      switch (msg.action) {
        case 'HIGHLIGHT_FIELDS': {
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
        case 'CLEAR_HIGHLIGHTS':
          clearFieldHighlights(document);
          sendResponse({ ok: true });
          return false;
        case 'INJECT_CREDENTIAL':
          sendResponse(
            executeSafeCredentialInjection({
              credentialDomain: msg.credentialDomain,
              username: msg.username,
              password: msg.password,
              allowDomainOverride: msg.allowDomainOverride,
              doc: document,
              currentUrl: window.location.href,
            }),
          );
          return false;
        case 'INJECT_TOTP':
          sendResponse(
            executeSafeTotpInjection({
              credentialDomain: msg.credentialDomain,
              code: msg.code,
              doc: document,
              currentUrl: window.location.href,
            }),
          );
          return false;
        case 'SHOW_SAVE_PROMPT':
          if (savePrompt?.captureId !== msg.captureId) {
            openSavePrompt(msg.captureId, msg.hostname, msg.username);
          }
          sendResponse({ ok: true });
          return false;
        case 'SAVE_PROMPT_STATUS':
          if (savePrompt?.captureId === msg.captureId) {
            if (msg.status === 'closed') {
              savePrompt.handle.close();
              savePrompt = null;
            } else {
              savePrompt.handle.showStatus(statusText(msg.status));
            }
          }
          sendResponse({ ok: true });
          return false;
      }
      return false;
    },
  );

  startPassiveFeatures();
}

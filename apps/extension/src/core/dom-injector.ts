/**
 * Motor de resaltado visual no intrusivo e inyección segura de credenciales en el DOM.
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades críticas:
 * 1) Resaltar temporalmente los campos detectados mediante un overlay aislado (Shadow DOM)
 *    y bordes sutiles sin contaminar los estilos ni el DOM funcional de la aplicación objetivo.
 * 2) Validar protección anti-phishing de dominio justo antes de escribir cualquier carácter.
 * 3) Limpiar cualquier valor previo en los campos e inyectar el nuevo valor usando el descriptor
 *    nativo `HTMLInputElement.prototype.value`, reiniciando `_valueTracker` (React) y disparando
 *    la cadena completa de eventos nativos (`focus`, `input`, `change`, `keyup`, `blur`).
 * 4) (Fase 5) Escribir el código 2FA en su campo o en las cajitas de un dígito, con la misma
 *    verificación de dominio y SIN posibilidad de forzarla.
 * 5) (Fase 5) Recordar qué contraseña escribió TapKeyPass en cada campo para no ofrecer
 *    «guardar» algo que ya viene de la bóveda.
 */

import { THEME } from '@tapkeypass/design-tokens';
import {
  SECURITY_LIMITS,
  evaluateDomainMatch,
  type DetectedFieldsSummary,
} from '@tapkeypass/shared-types';
import { detectCredentialFields, detectOtpFields, type DetectedCredentialFields } from './dom-detector.js';
import type { ContentInjectResponse } from './internal-messages.js';
import { pageText } from './page-text.js';

interface ReactTrackedInput extends HTMLInputElement {
  _valueTracker?: {
    getValue: () => string;
    setValue: (value: string) => void;
  };
}

const OVERLAY_HOST_ID = 'tapkeypass-highlight-overlay-host';

/**
 * Colores de los resaltados dentro de la página visitada. Se toman del esquema claro de la
 * marca porque deben leerse igual sobre cualquier sitio, sin depender del tema del sistema.
 * Todos superan 4.5:1 con texto blanco (`onBrand`), verificado en las pruebas de tokens.
 */
const PAGE_HIGHLIGHT = {
  username: THEME.color.light.brand,
  password: THEME.color.light.infoInk,
  confirmPassword: THEME.color.light.warningInk,
  text: THEME.color.light.onBrand,
  shadow: THEME.color.light.ink,
  fontFamily: THEME.font.body.map((family) => (family.includes(' ') ? `"${family}"` : family)).join(', '),
} as const;
const HIGHLIGHT_ATTR = 'data-tapkeypass-highlighted';

/**
 * Último valor que TapKeyPass escribió en cada campo de contraseña. Solo sirve para comparar:
 * la página ya tiene ese valor en su propio campo, y la referencia muere con el elemento.
 */
const injectedPasswords = new WeakMap<HTMLInputElement, string>();

/** `true` si el campo conserva exactamente el valor que inyectó TapKeyPass. */
export function holdsInjectedValue(input: HTMLInputElement): boolean {
  const injected = injectedPasswords.get(input);
  return injected !== undefined && injected === input.value;
}

let autoClearTimer: ReturnType<typeof setTimeout> | null = null;
const highlightedElements = new Map<HTMLInputElement, { outline: string; outlineOffset: string }>();

/**
 * Elimina cualquier badge o resaltado visual activo creado por TapKeyPass.
 */
export function clearFieldHighlights(doc: Document = document): void {
  if (autoClearTimer !== null) {
    clearTimeout(autoClearTimer);
    autoClearTimer = null;
  }

  for (const [el, prev] of highlightedElements.entries()) {
    el.style.outline = prev.outline;
    el.style.outlineOffset = prev.outlineOffset;
    el.removeAttribute(HIGHLIGHT_ATTR);
  }
  highlightedElements.clear();

  const existingHost = doc.getElementById(OVERLAY_HOST_ID);
  if (existingHost) {
    existingHost.remove();
  }
}

/**
 * Crea un badge flotante en Shadow DOM cerrado a estilos externos que identifica qué campo
 * recibirá el correo/usuario y cuál recibirá la contraseña.
 */
function renderHighlightBadges(
  doc: Document,
  targets: readonly { element: HTMLInputElement; label: string; accent: string }[],
): void {
  if (targets.length === 0 || !doc.body) {
    return;
  }

  const host = doc.createElement('div');
  host.id = OVERLAY_HOST_ID;
  host.dataset['tapkeypassOverlay'] = 'true';
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '2147483647';

  const shadow = host.attachShadow({ mode: 'open' });
  const styleEl = doc.createElement('style');
  styleEl.textContent = `
    .tkp-badge {
      position: fixed;
      font-family: ${PAGE_HIGHLIGHT.fontFamily};
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: ${PAGE_HIGHLIGHT.text};
      padding: 3px 8px;
      border-radius: 9999px;
      box-shadow: 0 4px 12px color-mix(in srgb, ${PAGE_HIGHLIGHT.shadow} 35%, transparent);
      pointer-events: none;
      white-space: nowrap;
      line-height: 1.2;
    }
  `;
  shadow.appendChild(styleEl);

  for (const item of targets) {
    const rect = item.element.getBoundingClientRect();
    const badge = doc.createElement('div');
    badge.className = 'tkp-badge';
    badge.textContent = item.label;
    badge.style.backgroundColor = item.accent;
    badge.style.top = `${Math.max(4, rect.top - 22)}px`;
    badge.style.left = `${Math.max(4, rect.left)}px`;
    shadow.appendChild(badge);
  }

  doc.body.appendChild(host);
}

/**
 * Detecta y resalta visualmente los campos de inicio de sesión o registro en la pestaña actual.
 */
export function highlightDetectedFields(doc: Document = document): {
  readonly detected: DetectedCredentialFields;
  readonly summary: DetectedFieldsSummary;
} {
  clearFieldHighlights(doc);
  const detected = detectCredentialFields(doc);

  const targets: { element: HTMLInputElement; label: string; accent: string }[] = [];

  if (detected.usernameInput) {
    targets.push({
      element: detected.usernameInput,
      label: pageText('badgeUsername'),
      accent: PAGE_HIGHLIGHT.username,
    });
  }
  if (detected.passwordInput) {
    targets.push({
      element: detected.passwordInput,
      label: pageText('badgePassword'),
      accent: PAGE_HIGHLIGHT.password,
    });
  }
  if (detected.confirmPasswordInput && detected.summary.isRegistrationForm) {
    targets.push({
      element: detected.confirmPasswordInput,
      label: pageText('badgeConfirm'),
      accent: PAGE_HIGHLIGHT.confirmPassword,
    });
  }
  const otp = detectOtpFields(doc);
  const firstOtp = otp.inputs[0];
  if (firstOtp) {
    targets.push({ element: firstOtp, label: pageText('badgeOtp'), accent: PAGE_HIGHLIGHT.password });
  }

  for (const target of targets) {
    highlightedElements.set(target.element, {
      outline: target.element.style.outline,
      outlineOffset: target.element.style.outlineOffset,
    });
    target.element.style.outline = `2px solid ${target.accent}`;
    target.element.style.outlineOffset = '2px';
    target.element.setAttribute(HIGHLIGHT_ATTR, 'true');
  }

  renderHighlightBadges(doc, targets);

  if (targets.length > 0) {
    autoClearTimer = setTimeout(() => {
      clearFieldHighlights(doc);
    }, SECURITY_LIMITS.HIGHLIGHT_AUTO_CLEAR_MS);
  }

  return { detected, summary: detected.summary };
}

/**
 * Asigna el valor sobre un `<input>` limpiando primero cualquier contenido previo y
 * utilizando el setter nativo del prototipo para compatibilidad total con React, Vue,
 * Angular y Web Components.
 */
export function clearAndSetNativeInputValue(input: HTMLInputElement, nextValue: string): void {
  const nativeDescriptor = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  );
  const nativeSetter = nativeDescriptor?.set;
  const trackedInput = input as ReactTrackedInput;

  input.focus();
  input.dispatchEvent(new FocusEvent('focus', { bubbles: false, composed: true }));
  input.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));

  // Paso 1: Limpiar explícitamente cualquier texto previo que existiera en el campo
  const previousValue = input.value;
  if (previousValue.length > 0) {
    if (nativeSetter) {
      nativeSetter.call(input, '');
    } else {
      input.value = '';
    }
    trackedInput._valueTracker?.setValue(previousValue);
    input.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'deleteContentBackward',
        data: null,
      }),
    );
  }

  // Paso 2: Inyectar el nuevo valor a través del setter nativo de HTMLInputElement
  const valueBeforeInject = input.value;
  if (nativeSetter) {
    nativeSetter.call(input, nextValue);
  } else {
    input.value = nextValue;
  }

  // Reinicia el rastreador interno de React para garantizar que dispare `onChange`
  trackedInput._valueTracker?.setValue(valueBeforeInject);

  // Paso 3: Emitir la secuencia completa de eventos esperados por frameworks SPA y validadores nativos
  input.dispatchEvent(
    new InputEvent('beforeinput', {
      bubbles: true,
      composed: true,
      cancelable: true,
      inputType: 'insertText',
      data: nextValue,
    }),
  );
  input.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      inputType: 'insertText',
      data: nextValue,
    }),
  );
  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, composed: true, key: 'Unidentified' }));
  input.dispatchEvent(new FocusEvent('blur', { bubbles: false, composed: true }));
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
}

export interface SafeInjectionParams {
  readonly credentialDomain: string;
  readonly username: string;
  readonly password: string;
  readonly allowDomainOverride: boolean;
  readonly doc?: Document;
  readonly currentUrl?: string;
}

/**
 * Ejecuta la inyección completa verificando protección anti-phishing de dominio antes
 * de escribir cualquier dato y limpiando el resaltado visual al terminar.
 */
export function executeSafeCredentialInjection(
  params: SafeInjectionParams,
): ContentInjectResponse {
  const doc = params.doc ?? document;
  const activeUrl = params.currentUrl ?? window.location.href;
  const domainCheck = evaluateDomainMatch(params.credentialDomain, activeUrl);
  const activeHostname = domainCheck.activeHost ?? window.location.hostname;

  if (!domainCheck.isSafeForAutoInject && !params.allowDomainOverride) {
    return {
      ok: false,
      status: 'domain_mismatch_blocked',
      activeHostname,
      expectedDomain: params.credentialDomain,
      message: `Inyección bloqueada por protección anti-phishing: la credencial pertenece a "${params.credentialDomain}", pero esta pestaña es "${activeHostname}".`,
    };
  }

  const detected = detectCredentialFields(doc);
  if (!detected.usernameInput && !detected.passwordInput) {
    return {
      ok: false,
      status: 'no_fields_found',
      activeHostname,
      message: 'No se encontraron campos visibles de correo/usuario ni contraseña en la página actual.',
    };
  }

  // Contenedor mutable efímero para borrar referencias sensibles de memoria en el bloque finally.
  const secretBuffer: { username: string | null; password: string | null } = {
    username: params.username,
    password: params.password,
  };

  try {
    if (detected.usernameInput && secretBuffer.username) {
      clearAndSetNativeInputValue(detected.usernameInput, secretBuffer.username);
    }

    if (detected.passwordInput && secretBuffer.password) {
      clearAndSetNativeInputValue(detected.passwordInput, secretBuffer.password);
      injectedPasswords.set(detected.passwordInput, secretBuffer.password);
    }

    if (detected.confirmPasswordInput && detected.summary.isRegistrationForm && secretBuffer.password) {
      clearAndSetNativeInputValue(detected.confirmPasswordInput, secretBuffer.password);
      injectedPasswords.set(detected.confirmPasswordInput, secretBuffer.password);
    }

    clearFieldHighlights(doc);

    return {
      ok: true,
      status: 'injected',
      activeHostname,
      message: 'Credencial inyectada de forma segura y limpiada de memoria.',
    };
  } finally {
    // Eliminamos referencias a los secretos inmediatamente tras la inyección.
    secretBuffer.username = null;
    secretBuffer.password = null;
  }
}

export interface SafeTotpInjectionParams {
  readonly credentialDomain: string;
  /** Código de 6 a 8 dígitos calculado en el teléfono. */
  readonly code: string;
  readonly doc?: Document;
  readonly currentUrl?: string;
}

/**
 * Escribe el código 2FA en el campo de código de la página. A diferencia de la contraseña, una
 * discrepancia de dominio NO se puede forzar: un código válido en el sitio equivocado es
 * exactamente lo que busca un phishing en tiempo real.
 */
export function executeSafeTotpInjection(params: SafeTotpInjectionParams): ContentInjectResponse {
  const doc = params.doc ?? document;
  const activeUrl = params.currentUrl ?? window.location.href;
  const domainCheck = evaluateDomainMatch(params.credentialDomain, activeUrl);
  const activeHostname = domainCheck.activeHost ?? window.location.hostname;

  if (!domainCheck.isSafeForAutoInject) {
    return {
      ok: false,
      status: 'domain_mismatch_blocked',
      activeHostname,
      expectedDomain: params.credentialDomain,
      message: `Código 2FA bloqueado: pertenece a "${params.credentialDomain}", pero esta pestaña es "${activeHostname}".`,
    };
  }
  if (!/^\d{6,8}$/.test(params.code)) {
    return { ok: false, status: 'error', activeHostname, message: 'Código 2FA con formato inválido.' };
  }

  const otp = detectOtpFields(doc);
  const first = otp.inputs[0];
  if (!first) {
    return {
      ok: false,
      status: 'no_fields_found',
      activeHostname,
      message: 'No se encontró un campo de código de verificación en la página actual.',
    };
  }

  if (otp.split) {
    otp.inputs.forEach((input, index) => {
      const digit = params.code[index];
      if (digit !== undefined) {
        clearAndSetNativeInputValue(input, digit);
      }
    });
  } else {
    clearAndSetNativeInputValue(first, params.code);
  }
  clearFieldHighlights(doc);
  return { ok: true, status: 'injected', activeHostname, message: 'Código 2FA escrito en la página.' };
}

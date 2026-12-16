/**
 * Detector inteligente de campos de correo/usuario y contraseña en DOM y Shadow DOM.
 * Autor: Ing. Heri Espinosa
 *
 * Recorre de forma recursiva el documento principal y los Shadow Roots abiertos para localizar
 * formularios de inicio de sesión o registro modernos (React, Angular, Vue, Web Components),
 * evitando inputs deshabilitados, de solo lectura o decorativos ocultos.
 *
 * Fase 5: también localiza el campo del código de un solo uso (2FA), sea un único campo o una
 * fila de cajitas de un dígito, y lo excluye de los candidatos a usuario.
 */

import type { DetectedFieldsSummary } from '@tapkeypass/shared-types';

export interface DetectedOtpFields {
  /** Campo único, o las cajitas de un dígito en orden. */
  readonly inputs: readonly HTMLInputElement[];
  /** `true` si el código se reparte en varias cajitas de un dígito. */
  readonly split: boolean;
}

export interface DetectedCredentialFields {
  readonly usernameInput: HTMLInputElement | null;
  readonly passwordInput: HTMLInputElement | null;
  readonly confirmPasswordInput: HTMLInputElement | null;
  readonly formElement: HTMLFormElement | null;
  readonly summary: DetectedFieldsSummary;
}

const USERNAME_KEYWORDS =
  /\b(email|e-mail|correo|user|username|usuario|login|account|cuenta|identifier|identificador|handle|phone|tel)\b/i;

const PASSWORD_KEYWORDS = /\b(pass|password|passwd|contrase|clave|secret|pwd)\b/i;

const SIGNUP_KEYWORDS = /\b(register|signup|sign-up|create|registro|crear|new-password)\b/i;

const OTP_KEYWORDS = /(otp|one[-_ ]?time|2fa|mfa|totp|verif|c[oó]digo|code|token)/i;

/** Tipos de campo admitidos para un código de un solo uso. */
const OTP_INPUT_TYPES = new Set<string>(['text', 'tel', 'number']);

/** Puntuación mínima para tratar un campo único como código 2FA. */
const OTP_MIN_SCORE = 60;

const EXCLUDED_INPUT_TYPES = new Set<string>([
  'hidden',
  'submit',
  'button',
  'checkbox',
  'radio',
  'file',
  'image',
  'reset',
  'range',
  'color',
  'date',
  'datetime-local',
  'month',
  'week',
  'time',
  'search',
]);

interface CollectedInput {
  readonly element: HTMLInputElement;
  readonly inShadowDom: boolean;
  readonly orderIndex: number;
}

/**
 * Recolecta todos los `<input>` del árbol DOM incluyendo Shadow Roots abiertos
 * respetando un límite máximo de profundidad para prevenir ciclos o costos excesivos.
 */
function collectInputsRecursively(
  root: Document | ShadowRoot | Element,
  inShadowDom: boolean,
  acc: CollectedInput[],
  depth = 0,
): void {
  if (depth > 8) {
    return;
  }

  const children = root.querySelectorAll('*');
  for (const node of Array.from(children)) {
    if (node instanceof HTMLInputElement) {
      acc.push({
        element: node,
        inShadowDom,
        orderIndex: acc.length,
      });
    }

    if (node instanceof HTMLElement && node.shadowRoot) {
      // Ignoramos nuestro propio host de superposición visual para no autorreferenciarnos.
      if (node.dataset['tapkeypassOverlay'] === 'true') {
        continue;
      }
      collectInputsRecursively(node.shadowRoot, true, acc, depth + 1);
    }
  }
}

function isFillableInput(input: HTMLInputElement): boolean {
  if (input.disabled || input.readOnly) {
    return false;
  }

  const type = (input.getAttribute('type') ?? 'text').toLowerCase();
  if (EXCLUDED_INPUT_TYPES.has(type)) {
    return false;
  }

  if (input.getAttribute('aria-hidden') === 'true') {
    return false;
  }

  // En entornos reales de navegador verificamos visibilidad CSS sin rechazar nodos en entornos DOM headless.
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(input);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
  }

  return true;
}

function getInputSignalText(input: HTMLInputElement): string {
  const id = input.id ?? '';
  const name = input.name ?? '';
  const placeholder = input.placeholder ?? '';
  const ariaLabel = input.getAttribute('aria-label') ?? '';
  const autocomplete = input.getAttribute('autocomplete') ?? '';
  let labelText = '';

  if (id && input.ownerDocument) {
    const label = input.ownerDocument.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (label?.textContent) {
      labelText = label.textContent;
    }
  }

  return `${id} ${name} ${placeholder} ${ariaLabel} ${autocomplete} ${labelText}`;
}

function scorePasswordCandidate(input: HTMLInputElement): number {
  const type = (input.getAttribute('type') ?? '').toLowerCase();
  const autocomplete = (input.getAttribute('autocomplete') ?? '').toLowerCase();
  const signalText = getInputSignalText(input);

  let score = 0;
  if (type === 'password') {
    score += 100;
  }
  if (autocomplete.includes('current-password')) {
    score += 40;
  } else if (autocomplete.includes('new-password')) {
    score += 35;
  }
  if (PASSWORD_KEYWORDS.test(signalText)) {
    score += 20;
  }

  return score;
}

function scoreUsernameCandidate(
  input: HTMLInputElement,
  passwordCandidate: CollectedInput | null,
  candidateOrder: number,
): number {
  const type = (input.getAttribute('type') ?? 'text').toLowerCase();
  if (type === 'password') {
    return -1;
  }

  const autocomplete = (input.getAttribute('autocomplete') ?? '').toLowerCase();
  const inputMode = (input.getAttribute('inputmode') ?? '').toLowerCase();
  const signalText = getInputSignalText(input);

  let score = 0;
  if (type === 'email') {
    score += 90;
  } else if (type === 'text' || type === 'tel') {
    score += 25;
  }

  if (autocomplete.includes('username') || autocomplete.includes('email')) {
    score += 65;
  }
  if (inputMode === 'email') {
    score += 35;
  }
  if (USERNAME_KEYWORDS.test(signalText)) {
    score += 45;
  }

  if (passwordCandidate) {
    // Mismo formulario HTML otorga fuerte afinidad
    if (input.form && passwordCandidate.element.form && input.form === passwordCandidate.element.form) {
      score += 50;
    }
    // Estar inmediatamente antes del campo de contraseña en el orden DOM es la convención estándar
    const distance = passwordCandidate.orderIndex - candidateOrder;
    if (distance > 0 && distance <= 4) {
      score += 40 - distance * 5;
    }
  }

  return score;
}

function inputType(input: HTMLInputElement): string {
  return (input.getAttribute('type') ?? 'text').toLowerCase();
}

function scoreOtpCandidate(input: HTMLInputElement): number {
  if (!OTP_INPUT_TYPES.has(inputType(input))) {
    return -1;
  }
  let score = 0;
  if ((input.getAttribute('autocomplete') ?? '').toLowerCase().includes('one-time-code')) {
    score += 100;
  }
  if (OTP_KEYWORDS.test(getInputSignalText(input))) {
    score += 40;
  }
  if ((input.getAttribute('inputmode') ?? '').toLowerCase() === 'numeric') {
    score += 20;
  }
  if (input.maxLength >= 6 && input.maxLength <= 8) {
    score += 20;
  }
  return score;
}

/**
 * Busca una fila de 4 a 8 cajitas consecutivas de un dígito (`maxlength=1`), el patrón habitual
 * de las pantallas de verificación.
 */
function findSplitOtp(fillable: readonly CollectedInput[]): HTMLInputElement[] | null {
  let run: HTMLInputElement[] = [];
  const flush = (): HTMLInputElement[] | null => (run.length >= 4 && run.length <= 8 ? run : null);
  for (const item of fillable) {
    const input = item.element;
    if (input.maxLength === 1 && OTP_INPUT_TYPES.has(inputType(input))) {
      run.push(input);
      continue;
    }
    const found = flush();
    if (found) {
      return found;
    }
    run = [];
  }
  return flush();
}

function findOtp(fillable: readonly CollectedInput[]): DetectedOtpFields {
  const split = findSplitOtp(fillable);
  if (split) {
    return { inputs: split, split: true };
  }
  const best = fillable
    .map((item) => ({ item, score: scoreOtpCandidate(item.element) }))
    .filter((entry) => entry.score >= OTP_MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.item.orderIndex - b.item.orderIndex)[0];
  return best ? { inputs: [best.item.element], split: false } : { inputs: [], split: false };
}

function collectFillable(doc: Document): CollectedInput[] {
  const allInputs: CollectedInput[] = [];
  collectInputsRecursively(doc, false, allInputs);
  return allInputs.filter((item) => isFillableInput(item.element));
}

/** Detecta el campo (o las cajitas) del código de un solo uso de la página. */
export function detectOtpFields(doc: Document = document): DetectedOtpFields {
  return findOtp(collectFillable(doc));
}

/**
 * Detecta los campos principales de autenticación (usuario/correo, contraseña y confirmación
 * en formularios de registro) dentro del documento activo.
 */
export function detectCredentialFields(doc: Document = document): DetectedCredentialFields {
  const fillable = collectFillable(doc);
  const otp = findOtp(fillable);
  const otpInputs = new Set<HTMLInputElement>(otp.inputs);

  const passwordCandidates = fillable
    .map((item) => ({ item, score: scorePasswordCandidate(item.element) }))
    .filter((entry) => entry.score >= 50)
    .sort((a, b) => b.score - a.score || a.item.orderIndex - b.item.orderIndex);

  const primaryPassword = passwordCandidates[0]?.item ?? null;
  const confirmPassword =
    passwordCandidates.length >= 2 ? (passwordCandidates[1]?.item ?? null) : null;

  const usernameCandidates = fillable
    .filter(
      (item) =>
        item.element !== primaryPassword?.element &&
        item.element !== confirmPassword?.element &&
        !otpInputs.has(item.element),
    )
    .map((item) => ({
      item,
      score: scoreUsernameCandidate(item.element, primaryPassword, item.orderIndex),
    }))
    .filter((entry) => entry.score >= 45)
    .sort((a, b) => b.score - a.score || a.item.orderIndex - b.item.orderIndex);

  const primaryUsername = usernameCandidates[0]?.item ?? null;

  const formElement = primaryPassword?.element.form ?? primaryUsername?.element.form ?? null;
  const isRegistrationForm =
    confirmPassword !== null ||
    (primaryPassword !== null &&
      SIGNUP_KEYWORDS.test(getInputSignalText(primaryPassword.element))) ||
    (formElement !== null && SIGNUP_KEYWORDS.test(`${formElement.id} ${formElement.action}`));

  const shadowDomUsed = Boolean(
    primaryUsername?.inShadowDom ||
      primaryPassword?.inShadowDom ||
      confirmPassword?.inShadowDom,
  );

  const fieldCount =
    (primaryUsername ? 1 : 0) + (primaryPassword ? 1 : 0) + (confirmPassword ? 1 : 0);

  return {
    usernameInput: primaryUsername?.element ?? null,
    passwordInput: primaryPassword?.element ?? null,
    confirmPasswordInput: confirmPassword?.element ?? null,
    formElement,
    summary: {
      hasUsernameField: primaryUsername !== null,
      hasPasswordField: primaryPassword !== null,
      isRegistrationForm,
      shadowDomUsed,
      fieldCount,
      hasOtpField: otp.inputs.length > 0,
    },
  };
}

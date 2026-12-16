/**
 * Captura del inicio de sesión que el usuario escribió a mano, al enviar el formulario (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Solo lee los campos que ya detecta TapKeyPass (usuario y contraseña) y descarta:
 * - formularios sin contraseña escrita o con una contraseña fuera de límites;
 * - la contraseña que escribió TapKeyPass (ya está en la bóveda);
 * - registros donde la confirmación no coincide (el sitio rechazará el envío).
 * El resultado nunca sale de la página sin que el usuario pulse «Guardar en el teléfono».
 */

import { detectCredentialFields } from './dom-detector.js';
import { holdsInjectedValue } from './dom-injector.js';

export const MAX_CAPTURED_PASSWORD_LENGTH = 512;
const MAX_CAPTURED_USERNAME_LENGTH = 255;

export interface CapturedLogin {
  readonly username: string;
  readonly password: string;
  readonly formKind: 'login' | 'signup';
}

/** Lee el usuario y la contraseña escritos a mano, o `null` si no hay nada que ofrecer guardar. */
export function captureTypedLogin(doc: Document = document): CapturedLogin | null {
  const detected = detectCredentialFields(doc);
  const passwordInput = detected.passwordInput;
  const password = passwordInput?.value ?? '';
  if (!passwordInput || password.length === 0 || password.length > MAX_CAPTURED_PASSWORD_LENGTH) {
    return null;
  }
  if (holdsInjectedValue(passwordInput)) {
    return null;
  }
  const confirmation = detected.confirmPasswordInput?.value ?? '';
  if (detected.summary.isRegistrationForm && confirmation.length > 0 && confirmation !== password) {
    return null;
  }
  return {
    username: (detected.usernameInput?.value ?? '').trim().slice(0, MAX_CAPTURED_USERNAME_LENGTH),
    password,
    formKind: detected.summary.isRegistrationForm ? 'signup' : 'login',
  };
}

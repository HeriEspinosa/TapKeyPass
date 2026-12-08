/**
 * Pruebas automatizadas del detector DOM/Shadow DOM, resaltado visual,
 * inyección compatible con React/Vue/Angular y bloqueo anti-phishing.
 * Autor: Ing. Heri Espinosa
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { detectCredentialFields } from '../core/dom-detector.js';
import {
  clearFieldHighlights,
  executeSafeCredentialInjection,
  highlightDetectedFields,
} from '../core/dom-injector.js';

describe('Extensión MV3 — Detección DOM, Inyección Nativa y Anti-Phishing', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    clearFieldHighlights(document);
  });

  it('limpia texto previo, inyecta usando setter nativo y dispara focus/input/change/blur', () => {
    document.body.innerHTML = `
      <form id="login-form">
        <label for="user-email">Correo</label>
        <input id="user-email" name="email" type="email" value="viejo@correo.com" />
        <label for="user-pass">Contraseña</label>
        <input id="user-pass" name="password" type="password" value="vieja-clave-123" />
        <button type="submit">Entrar</button>
      </form>
    `;

    const emailInput = document.getElementById('user-email') as HTMLInputElement;
    const passInput = document.getElementById('user-pass') as HTMLInputElement;

    const eventsEmail: string[] = [];
    const eventsPass: string[] = [];
    for (const evt of ['focus', 'input', 'change', 'blur']) {
      emailInput.addEventListener(evt, () => eventsEmail.push(evt));
      passInput.addEventListener(evt, () => eventsPass.push(evt));
    }

    // Resaltado visual temporal
    const highlighted = highlightDetectedFields(document);
    expect(highlighted.summary.hasUsernameField).toBe(true);
    expect(highlighted.summary.hasPasswordField).toBe(true);
    expect(document.getElementById('tapkeypass-highlight-overlay-host')).not.toBeNull();

    // Inyección sobre dominio coincidente
    const result = executeSafeCredentialInjection({
      credentialDomain: 'github.com',
      username: 'heri@tapkeypass.dev',
      password: 'NewQuantumPassword!2026',
      allowDomainOverride: false,
      doc: document,
      currentUrl: 'https://github.com/login',
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('injected');
    expect(emailInput.value).toBe('heri@tapkeypass.dev');
    expect(passInput.value).toBe('NewQuantumPassword!2026');
    expect(eventsEmail).toEqual(expect.arrayContaining(['focus', 'input', 'change', 'blur']));
    expect(eventsPass).toEqual(expect.arrayContaining(['focus', 'input', 'change', 'blur']));
    // El resaltado se elimina automáticamente tras inyectar
    expect(document.getElementById('tapkeypass-highlight-overlay-host')).toBeNull();
  });

  it('detecta e inyecta formularios encapsulados dentro de Shadow DOM', () => {
    const customHost = document.createElement('div');
    const shadow = customHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <form>
        <input type="text" autocomplete="username" placeholder="Usuario" />
        <input type="password" autocomplete="current-password" placeholder="Contraseña" />
      </form>
    `;
    document.body.appendChild(customHost);

    const detected = detectCredentialFields(document);
    expect(detected.summary.shadowDomUsed).toBe(true);
    expect(detected.summary.hasUsernameField).toBe(true);
    expect(detected.summary.hasPasswordField).toBe(true);

    const res = executeSafeCredentialInjection({
      credentialDomain: 'aws.amazon.com',
      username: 'cloud-admin@tapkeypass.dev',
      password: 'ShadowDomPassword!2026',
      allowDomainOverride: false,
      doc: document,
      currentUrl: 'https://signin.aws.amazon.com/oauth',
    });

    expect(res.ok).toBe(true);
    expect(detected.usernameInput?.value).toBe('cloud-admin@tapkeypass.dev');
    expect(detected.passwordInput?.value).toBe('ShadowDomPassword!2026');
  });

  it('rellena también el campo de confirmación en formularios de registro', () => {
    document.body.innerHTML = `
      <form id="register-form">
        <input type="email" name="email" />
        <input type="password" name="password" autocomplete="new-password" />
        <input type="password" name="confirmPassword" autocomplete="new-password" />
      </form>
    `;

    const res = executeSafeCredentialInjection({
      credentialDomain: 'outlook.live.com',
      username: 'nuevo@outlook.com',
      password: 'SignupPassword#2026',
      allowDomainOverride: false,
      doc: document,
      currentUrl: 'https://outlook.live.com/signup',
    });

    expect(res.ok).toBe(true);
    const passwords = document.querySelectorAll<HTMLInputElement>('input[type="password"]');
    expect(passwords[0]?.value).toBe('SignupPassword#2026');
    expect(passwords[1]?.value).toBe('SignupPassword#2026');
  });

  it('bloquea la inyección ante un sitio clonado (anti-phishing) sin modificar los inputs', () => {
    document.body.innerHTML = `
      <form>
        <input id="email" type="email" value="" />
        <input id="pass" type="password" value="" />
      </form>
    `;

    const result = executeSafeCredentialInjection({
      credentialDomain: 'facebook.com',
      username: 'victima@facebook.com',
      password: 'NeverLeakThisPassword!',
      allowDomainOverride: false,
      doc: document,
      currentUrl: 'https://facebook.com.evil-phish.site/login',
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('domain_mismatch_blocked');
    expect((document.getElementById('email') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('pass') as HTMLInputElement).value).toBe('');
  });
});

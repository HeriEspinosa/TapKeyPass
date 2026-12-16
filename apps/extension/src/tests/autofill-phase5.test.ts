/**
 * Pruebas del autocompletado avanzado de la Fase 5 en la extensión.
 * Autor: Ing. Heri Espinosa
 *
 * Cubre:
 * - Detección del campo de código 2FA (campo único y cajitas de un dígito) e inyección segura,
 *   bloqueada siempre si el sitio no coincide.
 * - Captura de lo escrito a mano al enviar un formulario, ignorando lo que escribió TapKeyPass
 *   y los registros con confirmación distinta.
 * - El aviso de guardar en la página: shadow DOM cerrado e insensible a clics sintéticos.
 * - El controlador de ofertas del Service Worker: solo HTTPS (o el equipo local), la contraseña
 *   viaja una sola vez, espera en memoria si el teléfono no está conectado y caduca a los 120 s.
 */

import type { DecryptedChannelMessage } from '@tapkeypass/shared-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectCredentialFields, detectOtpFields } from '../core/dom-detector.js';
import { executeSafeCredentialInjection, executeSafeTotpInjection } from '../core/dom-injector.js';
import type { SwToContentMessage } from '../core/internal-messages.js';
import { captureTypedLogin } from '../core/login-capture.js';
import { closeSavePrompt, showSavePrompt } from '../core/page-prompts.js';
import {
  SAVE_OFFER_TTL_MS,
  SaveOfferController,
  type BadgePort,
} from '../infrastructure/sw/save-offer-controller.js';
import { ExtensionStateRepository } from '../infrastructure/sw/state-repository.js';
import type { TabGateway } from '../infrastructure/sw/tab-gateway.js';

function typeInto(id: string, value: string): void {
  const input = document.getElementById(id) as HTMLInputElement;
  input.value = value;
}

describe('Fase 5 — código 2FA en la página', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('detecta un campo único con autocomplete="one-time-code" y lo marca en el resumen', () => {
    document.body.innerHTML = `
      <form>
        <label for="code">Código de verificación</label>
        <input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" />
      </form>
    `;
    const otp = detectOtpFields(document);
    expect(otp.split).toBe(false);
    expect(otp.inputs).toHaveLength(1);
    expect(detectCredentialFields(document).summary.hasOtpField).toBe(true);
    // El campo de código no se confunde con el de usuario.
    expect(detectCredentialFields(document).usernameInput).toBeNull();
  });

  it('escribe el código en un campo único cuando el sitio coincide', () => {
    document.body.innerHTML = `<input id="code" type="text" autocomplete="one-time-code" maxlength="6" />`;
    const result = executeSafeTotpInjection({
      credentialDomain: 'github.com',
      code: '123456',
      doc: document,
      currentUrl: 'https://github.com/sessions/two-factor',
    });
    expect(result.status).toBe('injected');
    expect((document.getElementById('code') as HTMLInputElement).value).toBe('123456');
  });

  it('reparte el código en cajitas de un dígito', () => {
    document.body.innerHTML = `
      <div aria-label="Código 2FA">
        ${[0, 1, 2, 3, 4, 5].map((i) => `<input id="d${i}" type="text" inputmode="numeric" maxlength="1" />`).join('')}
      </div>
    `;
    const otp = detectOtpFields(document);
    expect(otp.split).toBe(true);
    const result = executeSafeTotpInjection({
      credentialDomain: 'example.com',
      code: '908172',
      doc: document,
      currentUrl: 'https://login.example.com/mfa',
    });
    expect(result.status).toBe('injected');
    const digits = [0, 1, 2, 3, 4, 5].map((i) => (document.getElementById(`d${i}`) as HTMLInputElement).value);
    expect(digits.join('')).toBe('908172');
  });

  it('bloquea el código si la pestaña es de otro sitio, sin escribir nada', () => {
    document.body.innerHTML = `<input id="code" type="text" autocomplete="one-time-code" maxlength="6" />`;
    const result = executeSafeTotpInjection({
      credentialDomain: 'github.com',
      code: '123456',
      doc: document,
      currentUrl: 'https://github-login.example/two-factor',
    });
    expect(result.status).toBe('domain_mismatch_blocked');
    expect((document.getElementById('code') as HTMLInputElement).value).toBe('');
  });

  it('rechaza códigos con formato inválido', () => {
    document.body.innerHTML = `<input id="code" type="text" autocomplete="one-time-code" maxlength="6" />`;
    const result = executeSafeTotpInjection({
      credentialDomain: 'github.com',
      code: '12ab56',
      doc: document,
      currentUrl: 'https://github.com/',
    });
    expect(result.status).toBe('error');
  });
});

describe('Fase 5 — captura de lo escrito a mano', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <form>
        <input id="user" name="email" type="email" />
        <input id="pass" name="password" type="password" autocomplete="current-password" />
      </form>
    `;
  });

  it('captura usuario y contraseña escritos por el usuario', () => {
    typeInto('user', '  ana@example.com ');
    typeInto('pass', 'Escrita#2026');
    expect(captureTypedLogin(document)).toEqual({
      username: 'ana@example.com',
      password: 'Escrita#2026',
      formKind: 'login',
    });
  });

  it('no ofrece guardar lo que escribió TapKeyPass', () => {
    executeSafeCredentialInjection({
      credentialDomain: 'example.com',
      username: 'ana@example.com',
      password: 'DeLaBoveda#2026',
      allowDomainOverride: false,
      doc: document,
      currentUrl: 'https://example.com/login',
    });
    expect(captureTypedLogin(document)).toBeNull();
  });

  it('vuelve a capturar si el usuario cambia a mano la contraseña inyectada', () => {
    executeSafeCredentialInjection({
      credentialDomain: 'example.com',
      username: 'ana@example.com',
      password: 'DeLaBoveda#2026',
      allowDomainOverride: false,
      doc: document,
      currentUrl: 'https://example.com/login',
    });
    typeInto('pass', 'OtraDistinta#2026');
    expect(captureTypedLogin(document)?.password).toBe('OtraDistinta#2026');
  });

  it('no captura si la contraseña está vacía', () => {
    typeInto('user', 'ana@example.com');
    expect(captureTypedLogin(document)).toBeNull();
  });

  it('en un registro, descarta si la confirmación no coincide', () => {
    document.body.innerHTML = `
      <form>
        <input id="user" name="email" type="email" />
        <input id="pass" name="new-password" type="password" autocomplete="new-password" />
        <input id="confirm" name="confirm-password" type="password" autocomplete="new-password" />
      </form>
    `;
    typeInto('user', 'ana@example.com');
    typeInto('pass', 'Nueva#2026');
    typeInto('confirm', 'Distinta#2026');
    expect(captureTypedLogin(document)).toBeNull();
    typeInto('confirm', 'Nueva#2026');
    expect(captureTypedLogin(document)?.formKind).toBe('signup');
  });
});

describe('Fase 5 — aviso de guardar en la página', () => {
  afterEach(() => {
    closeSavePrompt();
    vi.restoreAllMocks();
  });

  it('usa un shadow DOM cerrado e ignora clics y teclas sintéticos de la página', () => {
    const roots: ShadowRoot[] = [];
    const original = Element.prototype.attachShadow;
    vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (
      this: Element,
      init: ShadowRootInit,
    ) {
      const root = original.call(this, init);
      roots.push(root);
      return root;
    });

    const onDecision = vi.fn();
    showSavePrompt(document, { hostname: 'example.com', username: 'ana@example.com' }, onDecision);

    const host = document.getElementById('tapkeypass-save-prompt-host');
    expect(host).not.toBeNull();
    // La página no puede alcanzar el interior del aviso.
    expect(host?.shadowRoot).toBeNull();

    const root = roots.at(-1);
    expect(root).toBeDefined();
    const buttons = Array.from(root?.querySelectorAll('button') ?? []);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      button.click();
    }
    root?.querySelector('section')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onDecision).not.toHaveBeenCalled();
    expect(document.getElementById('tapkeypass-save-prompt-host')).not.toBeNull();
  });
});

describe('Fase 5 — controlador de ofertas de guardado (Service Worker)', () => {
  const TAB_ID = 7;
  let sent: DecryptedChannelMessage[];
  let notified: SwToContentMessage[];
  let badgeShown: number[];
  let badgeCleared: number[];
  let sessionActive: boolean;
  let repository: ExtensionStateRepository;
  let controller: SaveOfferController;

  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    notified = [];
    badgeShown = [];
    badgeCleared = [];
    sessionActive = true;
    repository = new ExtensionStateRepository();
    vi.spyOn(repository, 'publish').mockImplementation(() => Promise.resolve(repository.current));
    const tabs: TabGateway = {
      getActiveTab: () => Promise.resolve(null),
      getTab: () => Promise.reject(new Error('sin pestañas en la prueba')),
      sendToContentScript: () => Promise.reject(new Error('sin content script en la prueba')),
      notifyContentScript: (_tabId, payload) => {
        notified.push(payload);
        return Promise.resolve(true);
      },
      injectContentScript: () => Promise.resolve(),
    };
    const badge: BadgePort = {
      show: (tabId) => {
        badgeShown.push(tabId);
        return Promise.resolve();
      },
      clear: (tabId) => {
        badgeCleared.push(tabId);
        return Promise.resolve();
      },
    };
    controller = new SaveOfferController({
      repository,
      tabs,
      badge,
      sendToMobile: (message) => sent.push(message),
      hasActiveSession: () => sessionActive,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const source = { tabId: TAB_ID, url: 'https://example.com/login', title: 'Entrar' };
  const captured = { username: 'ana@example.com', password: 'Escrita#2026', formKind: 'login' as const };

  it('rechaza páginas HTTP que no sean del propio equipo', async () => {
    const response = await controller.capture({ ...source, url: 'http://example.com/login' }, captured);
    expect(response.captureId).toBeNull();
    expect(repository.current.pendingSaveOffer).toBeNull();
  });

  it('el estado público nunca contiene la contraseña', async () => {
    await controller.capture(source, captured);
    expect(JSON.stringify(repository.current)).not.toContain(captured.password);
    expect(repository.current.pendingSaveOffer?.hostname).toBe('example.com');
    expect(badgeShown).toEqual([TAB_ID]);
  });

  it('envía la oferta una sola vez y con el origen de la pestaña', async () => {
    const { captureId } = await controller.capture(source, captured);
    expect(captureId).not.toBeNull();
    await expect(controller.decide(captureId ?? '', 'save', false)).resolves.toBe('sent');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      kind: 'save_credential_offer',
      tabOrigin: 'https://example.com',
      tabHostname: 'example.com',
      password: captured.password,
    });
    // Una segunda decisión no reenvía nada.
    await controller.decide(captureId ?? '', 'save', false);
    expect(sent).toHaveLength(1);

    await controller.handleResult({
      kind: 'save_credential_result',
      offerId: captureId ?? '',
      status: 'saved',
      completedAt: Date.now(),
    });
    expect(repository.current.pendingSaveOffer).toBeNull();
    expect(repository.current.lastEvent?.code).toBe('save.saved');
    expect(badgeCleared).toContain(TAB_ID);
  });

  it('espera en memoria si el teléfono no está conectado y la envía al conectarse', async () => {
    sessionActive = false;
    const { captureId } = await controller.capture(source, captured);
    await expect(controller.decide(captureId ?? '', 'save', true)).resolves.toBe('queued');
    expect(sent).toHaveLength(0);
    expect(notified.at(-1)).toMatchObject({ action: 'SAVE_PROMPT_STATUS', status: 'queued' });

    sessionActive = true;
    await controller.flushQueued();
    expect(sent).toHaveLength(1);
    expect(notified.at(-1)).toMatchObject({ action: 'SAVE_PROMPT_STATUS', status: 'sent' });
  });

  it('descartar borra la oferta sin enviar nada', async () => {
    const { captureId } = await controller.capture(source, captured);
    await expect(controller.decide(captureId ?? '', 'dismiss', false)).resolves.toBe('dismissed');
    expect(sent).toHaveLength(0);
    expect(repository.current.pendingSaveOffer).toBeNull();
  });

  it('caduca a los 120 s y ya no puede enviarse', async () => {
    sessionActive = false;
    const { captureId } = await controller.capture(source, captured);
    await controller.decide(captureId ?? '', 'save', false);
    await vi.advanceTimersByTimeAsync(SAVE_OFFER_TTL_MS + 1);
    expect(repository.current.pendingSaveOffer).toBeNull();
    expect(repository.current.lastEvent?.code).toBe('save.expired');
    expect(notified.at(-1)).toMatchObject({ action: 'SAVE_PROMPT_STATUS', status: 'closed' });

    sessionActive = true;
    await controller.flushQueued();
    expect(sent).toHaveLength(0);
  });
});

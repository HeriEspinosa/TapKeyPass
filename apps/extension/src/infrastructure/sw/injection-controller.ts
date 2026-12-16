/**
 * Controlador de detección de campos e inyección segura de credenciales del Service Worker MV3.
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades:
 * 1) Detectar y resaltar los campos de la pestaña activa y avisar al móvil (`ready_for_credential`).
 * 2) Recibir `credential_inject`, aplicar la verificación anti-phishing (capa 1: Service Worker)
 *    y despachar al Content Script, que repite la verificación (capa 2) antes de escribir.
 * 3) Retener, como máximo 60 s y solo en memoria, una credencial bloqueada por discrepancia de
 *    dominio hasta que el usuario decida en el Popup; luego se borra siempre.
 * 4) Confirmar al móvil el resultado (`injection_ack`).
 * 5) (Fase 5) Escribir el código 2FA que llega en `totp_inject`, con verificación de dominio en
 *    las dos capas y SIN posibilidad de forzarla, y entregar `save_credential_result` al
 *    controlador de ofertas de guardado.
 */

import { randomUuid } from '@tapkeypass/shared-crypto';
import { evaluateDomainMatch, type DecryptedChannelMessage } from '@tapkeypass/shared-types';
import type {
  ContentHighlightResponse,
  ContentInjectResponse,
  ExtensionPublicState,
  PendingPhishingAlert,
} from '../../core/internal-messages.js';
import { createEvent, type ExtensionStateRepository } from './state-repository.js';
import type { TabGateway } from './tab-gateway.js';

const PHISHING_ALERT_TTL_MS = 60_000;
const UNKNOWN_HOST_PLACEHOLDER = '—';

type CredentialInjectMessage = Extract<DecryptedChannelMessage, { kind: 'credential_inject' }>;
type TotpInjectMessage = Extract<DecryptedChannelMessage, { kind: 'totp_inject' }>;
type SaveResultMessage = Extract<DecryptedChannelMessage, { kind: 'save_credential_result' }>;
type PasskeyResponseMessage = Extract<DecryptedChannelMessage, { kind: 'passkey_response' }>;

interface PendingSensitiveOverride {
  readonly alert: PendingPhishingAlert;
  username: string | null;
  password: string | null;
  readonly requestId?: string;
}

interface InjectionDispatch {
  readonly tabId: number;
  readonly credentialId: string;
  readonly serviceName: string;
  readonly credentialDomain: string;
  readonly username: string;
  readonly password: string;
  readonly allowDomainOverride: boolean;
  readonly requestId?: string;
}

export interface InjectionControllerDeps {
  readonly repository: ExtensionStateRepository;
  readonly tabs: TabGateway;
  /** Cifra y envía un mensaje al móvil por el canal PQ-E2EE. */
  readonly sendToMobile: (message: DecryptedChannelMessage) => void;
  /** Indica si hay un canal PQ-E2EE establecido con el móvil. */
  readonly hasActiveSession: () => boolean;
  /** Entrega la respuesta del teléfono a una oferta de guardado. */
  readonly onSaveResult?: (message: SaveResultMessage) => Promise<void>;
  /** Entrega la respuesta del teléfono a una petición de llave de acceso (Fase 5b). */
  readonly onPasskeyResponse?: (message: PasskeyResponseMessage) => Promise<void>;
}

export class InjectionController {
  private readonly deps: InjectionControllerDeps;
  private pendingOverride: PendingSensitiveOverride | null = null;

  public constructor(deps: InjectionControllerDeps) {
    this.deps = deps;
  }

  /**
   * Procesa los mensajes descifrados del móvil relevantes para la pestaña (`ping`, `credential_inject`).
   */
  public async handleMobileMessage(message: DecryptedChannelMessage): Promise<void> {
    if (message.kind === 'ping') {
      this.deps.sendToMobile({ kind: 'pong', echoedSentAt: message.sentAt, respondedAt: Date.now() });
      return;
    }
    if (message.kind === 'credential_inject') {
      await this.handleCredentialInject(message);
      return;
    }
    if (message.kind === 'totp_inject') {
      await this.handleTotpInject(message);
      return;
    }
    if (message.kind === 'save_credential_result') {
      await this.deps.onSaveResult?.(message);
      return;
    }
    if (message.kind === 'passkey_response') {
      await this.deps.onPasskeyResponse?.(message);
    }
  }

  /**
   * Detecta y resalta los campos de login de la pestaña activa y avisa al móvil si hay campos.
   */
  public async detectAndPrepareActiveTab(): Promise<ExtensionPublicState> {
    return this.detectAndPrepareTab(null);
  }

  /**
   * Igual que `detectAndPrepareActiveTab`, pero para una pestaña concreta: la del botón dentro del
   * campo, la del atajo de teclado o la del menú contextual.
   */
  public async detectAndPrepareTab(tabId: number | null): Promise<ExtensionPublicState> {
    const { repository, tabs } = this.deps;
    const tab = tabId === null ? await tabs.getActiveTab() : await tabs.getTab(tabId).catch(() => null);
    if (!tab?.id || !tab.url || (!tab.url.startsWith('https://') && !tab.url.startsWith('http://'))) {
      repository.update({ lastEvent: createEvent('tab.notWeb') });
      return repository.publish();
    }

    const response = await tabs.sendToContentScript<ContentHighlightResponse>(tab.id, {
      action: 'HIGHLIGHT_FIELDS',
    });

    const preparedAt = Date.now();
    const hasFields = response.fields.fieldCount > 0 || response.fields.hasOtpField;
    repository.update({
      lastPreparedTab: {
        tabId: tab.id,
        origin: response.origin,
        hostname: response.hostname,
        title: response.title,
        fields: response.fields,
        preparedAt,
      },
      lastEvent: createEvent(hasFields ? 'tab.prepared' : 'tab.noFields', {
        host: response.hostname,
      }),
    });
    await repository.publish();

    if (this.deps.hasActiveSession() && hasFields) {
      this.deps.sendToMobile({
        kind: 'ready_for_credential',
        requestId: randomUuid(),
        tabOrigin: response.origin,
        tabHostname: response.hostname,
        tabTitle: response.title,
        fields: response.fields,
        requestedAt: preparedAt,
      });
    }

    return repository.current;
  }

  /** Quita el resaltado visual de la pestaña activa. */
  public async clearActiveTabHighlights(): Promise<ExtensionPublicState> {
    const tab = await this.deps.tabs.getActiveTab();
    if (tab?.id !== undefined) {
      await this.deps.tabs.sendToContentScript(tab.id, { action: 'CLEAR_HIGHLIGHTS' });
    }
    return this.deps.repository.current;
  }

  /**
   * Resuelve la alerta anti-phishing: cancelar borra la credencial retenida; confiar la inyecta.
   */
  public async resolvePhishingAlert(
    alertId: string,
    decision: 'cancel' | 'override_inject',
  ): Promise<ExtensionPublicState> {
    const { repository } = this.deps;
    const pending = this.pendingOverride;

    if (!pending || pending.alert.alertId !== alertId) {
      this.clearPendingOverride();
      return repository.publish();
    }

    if (decision === 'cancel' || Date.now() > pending.alert.expiresAt) {
      this.clearPendingOverride();
      repository.update({ lastEvent: createEvent('phishing.cancelled') });
      return repository.publish();
    }

    const { alert, username, password, requestId } = pending;
    this.clearPendingOverride();

    if (username && password) {
      await this.dispatchInjectionToTab({
        tabId: alert.activeTabId,
        credentialId: alert.credentialId,
        serviceName: alert.serviceName,
        credentialDomain: alert.credentialDomain,
        username,
        password,
        allowDomainOverride: true,
        requestId,
      });
    }

    return repository.current;
  }

  /** Borra de memoria cualquier credencial retenida y la alerta asociada. */
  public clearPendingOverride(): void {
    if (this.pendingOverride) {
      this.pendingOverride.username = null;
      this.pendingOverride.password = null;
      this.pendingOverride = null;
    }
    this.deps.repository.update({ pendingPhishingAlert: null });
  }

  private async handleCredentialInject(message: CredentialInjectMessage): Promise<void> {
    const { repository, tabs } = this.deps;
    const preparedTab = repository.current.lastPreparedTab;
    const targetTabId = preparedTab?.tabId ?? (await tabs.getActiveTab())?.id;

    if (targetTabId === undefined) {
      this.deps.sendToMobile({
        kind: 'injection_ack',
        requestId: message.requestId,
        credentialId: message.credentialId,
        status: 'error',
        completedAt: Date.now(),
      });
      return;
    }

    const tab = await tabs.getTab(targetTabId);
    const tabUrl =
      tab.url && tab.url.length > 0
        ? tab.url
        : preparedTab?.tabId === targetTabId
          ? preparedTab.origin
          : '';
    const domainCheck = evaluateDomainMatch(message.credentialDomain, tabUrl);
    const activeHostname = domainCheck.activeHost ?? UNKNOWN_HOST_PLACEHOLDER;

    // Protección anti-phishing en doble capa (Service Worker + Content Script).
    if (!domainCheck.isSafeForAutoInject && !message.allowDomainOverride) {
      await this.holdForPhishingDecision(message, targetTabId, activeHostname);
      return;
    }

    await this.dispatchInjectionToTab({
      tabId: targetTabId,
      credentialId: message.credentialId,
      serviceName: message.serviceName,
      credentialDomain: message.credentialDomain,
      username: message.username,
      password: message.password,
      allowDomainOverride: message.allowDomainOverride,
      requestId: message.requestId,
    });
  }

  /**
   * Código 2FA: misma verificación de dominio que la contraseña, pero una discrepancia se
   * bloquea siempre (no hay alerta para forzarla).
   */
  private async handleTotpInject(message: TotpInjectMessage): Promise<void> {
    const { repository, tabs } = this.deps;
    const preparedTab = repository.current.lastPreparedTab;
    const targetTabId = preparedTab?.tabId ?? (await tabs.getActiveTab())?.id;
    const ack = (status: ContentInjectResponse['status'], activeHostname?: string): void => {
      this.deps.sendToMobile({
        kind: 'injection_ack',
        requestId: message.requestId,
        credentialId: message.credentialId,
        status,
        activeHostname,
        completedAt: Date.now(),
      });
    };
    if (targetTabId === undefined) {
      ack('error');
      return;
    }
    const tab = await tabs.getTab(targetTabId);
    const domainCheck = evaluateDomainMatch(message.credentialDomain, tab.url ?? '');
    const activeHostname = domainCheck.activeHost ?? UNKNOWN_HOST_PLACEHOLDER;
    let result: ContentInjectResponse;
    if (!domainCheck.isSafeForAutoInject) {
      result = { ok: false, status: 'domain_mismatch_blocked', activeHostname, message: 'totp_domain_mismatch' };
    } else {
      try {
        result = await tabs.sendToContentScript<ContentInjectResponse>(targetTabId, {
          action: 'INJECT_TOTP',
          credentialDomain: message.credentialDomain,
          code: message.code,
        });
      } catch {
        result = { ok: false, status: 'error', activeHostname, message: 'tab_unreachable' };
      }
    }
    ack(result.status, result.activeHostname);
    repository.update({
      lastEvent: createEvent(`injection.${result.status}`, {
        service: message.serviceName,
        host: result.activeHostname || UNKNOWN_HOST_PLACEHOLDER,
      }),
    });
    await repository.publish();
  }

  private async holdForPhishingDecision(
    message: CredentialInjectMessage,
    targetTabId: number,
    activeHostname: string,
  ): Promise<void> {
    const { repository } = this.deps;
    const alert: PendingPhishingAlert = {
      alertId: randomUuid(),
      credentialId: message.credentialId,
      serviceName: message.serviceName,
      credentialDomain: message.credentialDomain,
      activeHostname,
      activeTabId: targetTabId,
      expiresAt: Date.now() + PHISHING_ALERT_TTL_MS,
    };

    this.pendingOverride = {
      alert,
      username: message.username,
      password: message.password,
      requestId: message.requestId,
    };

    // Expira y limpia los secretos en memoria automáticamente si el usuario no responde.
    setTimeout(() => {
      if (this.pendingOverride?.alert.alertId === alert.alertId) {
        this.clearPendingOverride();
        void repository.publish();
      }
    }, PHISHING_ALERT_TTL_MS);

    repository.update({
      pendingPhishingAlert: alert,
      lastEvent: createEvent('phishing.blocked', {
        expected: message.credentialDomain,
        active: activeHostname,
      }),
    });
    await repository.publish();

    this.deps.sendToMobile({
      kind: 'injection_ack',
      requestId: message.requestId,
      credentialId: message.credentialId,
      status: 'domain_mismatch_blocked',
      activeHostname,
      completedAt: Date.now(),
    });
  }

  private async dispatchInjectionToTab(params: InjectionDispatch): Promise<ContentInjectResponse> {
    const { repository, tabs } = this.deps;
    let result: ContentInjectResponse;
    try {
      result = await tabs.sendToContentScript<ContentInjectResponse>(params.tabId, {
        action: 'INJECT_CREDENTIAL',
        credentialId: params.credentialId,
        serviceName: params.serviceName,
        credentialDomain: params.credentialDomain,
        username: params.username,
        password: params.password,
        allowDomainOverride: params.allowDomainOverride,
      });
    } catch {
      // Páginas restringidas por el navegador (chrome://, Web Store, etc.).
      result = { ok: false, status: 'error', activeHostname: '', message: 'tab_unreachable' };
    }

    this.deps.sendToMobile({
      kind: 'injection_ack',
      requestId: params.requestId,
      credentialId: params.credentialId,
      status: result.status,
      activeHostname: result.activeHostname,
      message: result.message,
      completedAt: Date.now(),
    });

    repository.update({
      lastEvent: createEvent(`injection.${result.status}`, {
        service: params.serviceName,
        host: result.activeHostname || UNKNOWN_HOST_PLACEHOLDER,
      }),
    });
    await repository.publish();

    return result;
  }
}

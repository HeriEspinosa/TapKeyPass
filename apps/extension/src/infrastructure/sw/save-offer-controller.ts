/**
 * Controlador «Guardar este acceso en el teléfono» del Service Worker (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Ciclo de una oferta:
 * 1. El Content Script envía lo escrito al enviar un formulario (`capture`). El SW toma el
 *    origen de la pestaña (`sender.tab`), no del mensaje, y solo acepta HTTPS o el equipo local.
 * 2. La contraseña queda SOLO en la memoria de este controlador, como máximo 2 minutos.
 *    El estado público (Popup) lleva el sitio y el usuario, nunca la contraseña.
 * 3. El usuario decide en la página o en el Popup. Si acepta, viaja cifrada al teléfono por el
 *    canal PQ-E2EE; si el teléfono no está conectado, espera en memoria hasta que se conecte.
 * 4. El teléfono pide biometría, guarda (o actualiza) y responde `save_credential_result`.
 * Tras enviarla, o al descartar o caducar, la contraseña se borra de la memoria.
 *
 * Límite: si el navegador suspende el Service Worker (unos 30 s sin actividad), una oferta en
 * espera se pierde. Es preferible a guardar la contraseña en cualquier almacenamiento.
 */

import { randomUuid } from '@tapkeypass/shared-crypto';
import type { DecryptedChannelMessage } from '@tapkeypass/shared-types';
import type { ContentCaptureResponse, ExtensionPublicState, PendingSaveOffer } from '../../core/internal-messages.js';
import type { CapturedLogin } from '../../core/login-capture.js';
import { createEvent, type ExtensionStateRepository } from './state-repository.js';
import type { TabGateway } from './tab-gateway.js';

export const SAVE_OFFER_TTL_MS = 120_000;

/** HTTP sin cifrar solo se acepta en el propio equipo (desarrollo y sandbox). */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

type SaveResultMessage = Extract<DecryptedChannelMessage, { kind: 'save_credential_result' }>;

/** Indicador del icono de la extensión por pestaña (adaptador de `chrome.action`). */
export interface BadgePort {
  readonly show: (tabId: number) => Promise<void>;
  readonly clear: (tabId: number) => Promise<void>;
}

export interface SaveOfferControllerDeps {
  readonly repository: ExtensionStateRepository;
  readonly tabs: TabGateway;
  readonly badge: BadgePort;
  readonly sendToMobile: (message: DecryptedChannelMessage) => void;
  readonly hasActiveSession: () => boolean;
  readonly now?: () => number;
}

/** Pestaña de origen tal como la ve el navegador (no lo que diga la página). */
export interface CaptureSource {
  readonly tabId: number;
  readonly url: string;
  readonly title: string;
}

interface HeldOffer {
  readonly view: PendingSaveOffer;
  readonly tabId: number;
  readonly origin: string;
  readonly title: string;
  password: string | null;
}

export class SaveOfferController {
  private readonly deps: SaveOfferControllerDeps;
  private held: HeldOffer | null = null;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  public constructor(deps: SaveOfferControllerDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** Guarda en memoria lo escrito y devuelve el identificador para mostrar el aviso. */
  public async capture(source: CaptureSource, captured: CapturedLogin): Promise<ContentCaptureResponse> {
    let url: URL;
    try {
      url = new URL(source.url);
    } catch {
      return { captureId: null, hostname: '' };
    }
    const secureOrigin = url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
    if (!secureOrigin) {
      return { captureId: null, hostname: url.hostname };
    }

    await this.discard();
    const view: PendingSaveOffer = {
      captureId: randomUuid(),
      hostname: url.hostname,
      username: captured.username,
      formKind: captured.formKind,
      status: 'awaiting',
      expiresAt: this.now() + SAVE_OFFER_TTL_MS,
    };
    this.held = { view, tabId: source.tabId, origin: url.origin, title: source.title.slice(0, 255), password: captured.password };
    this.expiryTimer = setTimeout(() => void this.expire(view.captureId), SAVE_OFFER_TTL_MS);

    await this.deps.badge.show(source.tabId);
    this.deps.repository.update({
      pendingSaveOffer: view,
      lastEvent: createEvent('save.offered', { host: view.hostname }),
    });
    await this.deps.repository.publish();
    return { captureId: view.captureId, hostname: view.hostname };
  }

  /**
   * Decisión del usuario. `fromPopup` indica que hay que actualizar también el aviso de la página.
   */
  public async decide(
    captureId: string,
    decision: 'save' | 'dismiss',
    fromPopup: boolean,
  ): Promise<'sent' | 'queued' | 'dismissed'> {
    const held = this.held;
    if (!held || held.view.captureId !== captureId || held.view.status !== 'awaiting') {
      return 'dismissed';
    }
    if (decision === 'dismiss') {
      await this.discard();
      if (fromPopup) {
        await this.notifyTab(held.tabId, captureId, 'closed');
      }
      await this.deps.repository.publish();
      return 'dismissed';
    }

    const status = this.deps.hasActiveSession() ? 'sent' : 'queued';
    if (status === 'sent') {
      this.sendOffer(held);
    }
    this.setStatus(status);
    if (fromPopup) {
      await this.notifyTab(held.tabId, captureId, status);
    }
    await this.deps.repository.publish();
    return status;
  }

  /** El canal con el teléfono quedó listo: envía la oferta que esperaba. */
  public async flushQueued(): Promise<void> {
    const held = this.held;
    if (!held || held.view.status !== 'queued' || !this.deps.hasActiveSession()) {
      return;
    }
    this.sendOffer(held);
    this.setStatus('sent');
    await this.notifyTab(held.tabId, held.view.captureId, 'sent');
    await this.deps.repository.publish();
  }

  /** Respuesta del teléfono: guardada, actualizada o descartada allí. */
  public async handleResult(message: SaveResultMessage): Promise<void> {
    const held = this.held;
    if (!held || held.view.captureId !== message.offerId) {
      return;
    }
    const hostname = held.view.hostname;
    await this.discard();
    this.deps.repository.update({ lastEvent: createEvent(`save.${message.status}`, { host: hostname }) });
    await this.deps.repository.publish();
  }

  /** Tras navegar (envío clásico de formulario), vuelve a mostrar el aviso si el script está presente. */
  public async handleTabLoaded(tabId: number): Promise<void> {
    const held = this.held;
    if (!held || held.tabId !== tabId || held.view.status !== 'awaiting') {
      return;
    }
    await this.deps.tabs.notifyContentScript(tabId, {
      action: 'SHOW_SAVE_PROMPT',
      captureId: held.view.captureId,
      hostname: held.view.hostname,
      username: held.view.username,
    });
  }

  /** Borra la oferta (y la contraseña) de la memoria. */
  public async discard(): Promise<ExtensionPublicState> {
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
    const held = this.held;
    if (held) {
      held.password = null;
      this.held = null;
      await this.deps.badge.clear(held.tabId);
    }
    return this.deps.repository.update({ pendingSaveOffer: null });
  }

  private async expire(captureId: string): Promise<void> {
    if (this.held?.view.captureId !== captureId) {
      return;
    }
    const { view, tabId } = this.held;
    await this.discard();
    await this.notifyTab(tabId, captureId, 'closed');
    if (view.status === 'queued') {
      this.deps.repository.update({ lastEvent: createEvent('save.expired', { host: view.hostname }) });
    }
    await this.deps.repository.publish();
  }

  private sendOffer(held: HeldOffer): void {
    if (!held.password) {
      return;
    }
    this.deps.sendToMobile({
      kind: 'save_credential_offer',
      offerId: held.view.captureId,
      tabOrigin: held.origin,
      tabHostname: held.view.hostname,
      tabTitle: held.title,
      username: held.view.username,
      password: held.password,
      formKind: held.view.formKind,
      capturedAt: this.now(),
    });
    // Ya viajó cifrada: no se conserva en memoria esperando la respuesta.
    held.password = null;
  }

  private setStatus(status: PendingSaveOffer['status']): void {
    if (!this.held) {
      return;
    }
    const view = { ...this.held.view, status };
    this.held = { ...this.held, view };
    this.deps.repository.update({
      pendingSaveOffer: view,
      lastEvent: createEvent(status === 'sent' ? 'save.sent' : 'save.queued', { host: view.hostname }),
    });
  }

  private async notifyTab(tabId: number, captureId: string, status: 'sent' | 'queued' | 'closed'): Promise<void> {
    await this.deps.tabs.notifyContentScript(tabId, { action: 'SAVE_PROMPT_STATUS', captureId, status });
  }
}

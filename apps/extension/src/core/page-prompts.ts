/**
 * Elementos propios de TapKeyPass dentro de la página visitada (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * - **Botón en el campo:** isotipo de la marca en el borde derecho de los campos detectados.
 *   Al pulsarlo, el Service Worker prepara la pestaña y avisa al teléfono.
 * - **Aviso «¿Guardar este acceso?»:** tarjeta en la esquina superior derecha tras enviar un
 *   formulario con una contraseña escrita a mano.
 *
 * Seguridad:
 * - Todo vive en un Shadow DOM **cerrado**: los scripts de la página no pueden leer ni cambiar
 *   el contenido (por ejemplo, el usuario que se muestra) ni obtener referencias a los botones.
 * - Solo se aceptan clics y teclas **reales** (`event.isTrusted`): una página no puede «pulsar»
 *   por el usuario «Guardar» ni el botón del campo.
 * - Colores del esquema claro de la marca: deben leerse igual sobre cualquier sitio.
 */

import { THEME } from '@tapkeypass/design-tokens';
import { BRAND_MARK_DOT, BRAND_MARK_OUTLINE_PATH } from '../common/brand-mark.js';
import { pageText } from './page-text.js';

const FIELD_BUTTONS_HOST_ID = 'tapkeypass-field-buttons-host';
const SAVE_PROMPT_HOST_ID = 'tapkeypass-save-prompt-host';
const SVG_NS = 'http://www.w3.org/2000/svg';
/** Tamaño mínimo de objetivo táctil de WCAG 2.2 (2.5.8, nivel AA). */
const FIELD_BUTTON_SIZE = 24;
const FIELD_BUTTON_INSET = 6;
/** El aviso de guardar se retira solo si el usuario no decide. */
const SAVE_PROMPT_TTL_MS = 60_000;

const LIGHT = THEME.color.light;
const FONT_FAMILY = THEME.font.body.map((family) => (family.includes(' ') ? `"${family}"` : family)).join(', ');

function createHost(doc: Document, id: string): { readonly host: HTMLDivElement; readonly shadow: ShadowRoot } {
  doc.getElementById(id)?.remove();
  const host = doc.createElement('div');
  host.id = id;
  host.dataset['tapkeypassOverlay'] = 'true';
  host.style.position = 'fixed';
  host.style.zIndex = '2147483647';
  const shadow = host.attachShadow({ mode: 'closed' });
  return { host, shadow };
}

function brandMarkSvg(doc: Document, size: number): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const outline = doc.createElementNS(SVG_NS, 'path');
  outline.setAttribute('d', BRAND_MARK_OUTLINE_PATH);
  outline.setAttribute('fill', 'none');
  outline.setAttribute('stroke', LIGHT.ink);
  outline.setAttribute('stroke-width', '5');
  outline.setAttribute('stroke-linejoin', 'round');
  const dot = doc.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', String(BRAND_MARK_DOT.cx));
  dot.setAttribute('cy', String(BRAND_MARK_DOT.cy));
  dot.setAttribute('r', String(BRAND_MARK_DOT.r));
  dot.setAttribute('fill', LIGHT.brand);
  svg.append(outline, dot);
  return svg;
}

// ───────────────────────────── Botones en los campos ─────────────────────────────

let removeFieldButtons: (() => void) | null = null;

/** Quita los botones de los campos y sus escuchas de desplazamiento. */
export function clearFieldButtons(): void {
  removeFieldButtons?.();
  removeFieldButtons = null;
}

/**
 * Dibuja un botón con el isotipo dentro de cada campo indicado. `onActivate` solo se llama con
 * un clic o una tecla reales del usuario.
 */
export function renderFieldButtons(
  doc: Document,
  inputs: readonly HTMLInputElement[],
  onActivate: () => void,
): void {
  clearFieldButtons();
  const view = doc.defaultView;
  if (!doc.body || !view || inputs.length === 0) {
    return;
  }
  const { host, shadow } = createHost(doc, FIELD_BUTTONS_HOST_ID);
  host.style.inset = '0';
  host.style.pointerEvents = 'none';

  const style = doc.createElement('style');
  style.textContent = `
    button {
      position: fixed;
      width: ${FIELD_BUTTON_SIZE}px;
      height: ${FIELD_BUTTON_SIZE}px;
      padding: 2px;
      border: 1px solid ${LIGHT.border};
      border-radius: ${THEME.radius.full}px;
      background: ${LIGHT.panel};
      cursor: pointer;
      pointer-events: auto;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    button:focus-visible { outline: 2px solid ${LIGHT.brand}; outline-offset: 2px; }
    button[hidden] { display: none; }
  `;
  shadow.append(style);

  const placed = inputs.map((input) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', pageText('fieldButton'));
    button.title = pageText('fieldButton');
    button.append(brandMarkSvg(doc, FIELD_BUTTON_SIZE - 6));
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.isTrusted) {
        onActivate();
      }
    });
    shadow.append(button);
    return { input, button };
  });

  const position = (): void => {
    for (const { input, button } of placed) {
      const rect = input.getBoundingClientRect();
      const visible = rect.width > FIELD_BUTTON_SIZE * 2 && rect.height > 0 && input.isConnected;
      button.hidden = !visible;
      button.style.left = `${rect.right - FIELD_BUTTON_SIZE - FIELD_BUTTON_INSET}px`;
      button.style.top = `${rect.top + (rect.height - FIELD_BUTTON_SIZE) / 2}px`;
    }
  };
  position();
  view.addEventListener('scroll', position, { capture: true, passive: true });
  view.addEventListener('resize', position, { passive: true });
  doc.body.append(host);

  removeFieldButtons = () => {
    view.removeEventListener('scroll', position, { capture: true });
    view.removeEventListener('resize', position);
    host.remove();
  };
}

// ───────────────────────────── Aviso «¿Guardar este acceso?» ─────────────────────────────

export type SavePromptDecision = 'save' | 'dismiss';

export interface SavePromptHandle {
  /** Sustituye los botones por un mensaje de estado y retira el aviso unos segundos después. */
  readonly showStatus: (text: string) => void;
  readonly close: () => void;
}

let activeSavePrompt: SavePromptHandle | null = null;

export function closeSavePrompt(): void {
  activeSavePrompt?.close();
  activeSavePrompt = null;
}

/** Muestra el aviso de guardar. `onDecision` solo se llama por una acción real del usuario. */
export function showSavePrompt(
  doc: Document,
  view: { readonly hostname: string; readonly username: string },
  onDecision: (decision: SavePromptDecision) => void,
): SavePromptHandle | null {
  closeSavePrompt();
  if (!doc.body) {
    return null;
  }
  const { host, shadow } = createHost(doc, SAVE_PROMPT_HOST_ID);
  host.style.top = `${THEME.space.lg}px`;
  host.style.right = `${THEME.space.lg}px`;
  host.style.width = '340px';
  host.style.maxWidth = 'calc(100vw - 32px)';

  const style = doc.createElement('style');
  style.textContent = `
    section {
      box-sizing: border-box;
      font-family: ${FONT_FAMILY};
      color: ${LIGHT.ink};
      background: ${LIGHT.panel};
      border: 1px solid ${LIGHT.border};
      border-radius: ${THEME.radius.xl}px;
      padding: ${THEME.space.lg}px;
      box-shadow: 0 12px 32px color-mix(in srgb, ${LIGHT.ink} 25%, transparent);
      display: grid;
      gap: ${THEME.space.sm}px;
    }
    header { display: flex; align-items: center; gap: ${THEME.space.sm}px; }
    h2 { margin: 0; font-size: ${THEME.fontSize.md}px; line-height: 1.3; }
    p { margin: 0; font-size: ${THEME.fontSize.sm}px; color: ${LIGHT.muted}; line-height: 1.4; overflow-wrap: anywhere; }
    .actions { display: flex; gap: ${THEME.space.sm}px; justify-content: flex-end; }
    button {
      min-height: 32px;
      padding: 0 ${THEME.space.md}px;
      border-radius: ${THEME.radius.md}px;
      font: 600 ${THEME.fontSize.sm}px ${FONT_FAMILY};
      cursor: pointer;
    }
    .primary { background: ${LIGHT.brand}; color: ${LIGHT.onBrand}; border: 1px solid ${LIGHT.brand}; }
    .secondary { background: transparent; color: ${LIGHT.ink}; border: 1px solid ${LIGHT.border}; }
    button:focus-visible { outline: 2px solid ${LIGHT.brand}; outline-offset: 2px; }
    .status { color: ${LIGHT.ink}; }
  `;

  const section = doc.createElement('section');
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-labelledby', 'tkp-save-title');
  const header = doc.createElement('header');
  const title = doc.createElement('h2');
  title.id = 'tkp-save-title';
  title.textContent = pageText('saveTitle');
  header.append(brandMarkSvg(doc, 22), title);
  const body = doc.createElement('p');
  body.textContent =
    view.username.length > 0
      ? pageText('saveBody', { user: view.username, host: view.hostname })
      : pageText('saveBodyNoUser', { host: view.hostname });
  const actions = doc.createElement('div');
  actions.className = 'actions';
  const dismiss = doc.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'secondary';
  dismiss.textContent = pageText('saveDismiss');
  const accept = doc.createElement('button');
  accept.type = 'button';
  accept.className = 'primary';
  accept.textContent = pageText('saveAccept');
  actions.append(dismiss, accept);
  const status = doc.createElement('p');
  status.className = 'status';
  status.setAttribute('aria-live', 'polite');
  section.append(header, body, actions, status);
  shadow.append(style, section);

  let closeTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => handle.close(), SAVE_PROMPT_TTL_MS);
  const decide = (event: Event, decision: SavePromptDecision): void => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.isTrusted) {
      return;
    }
    onDecision(decision);
    if (decision === 'dismiss') {
      handle.close();
    }
  };
  accept.addEventListener('click', (event) => decide(event, 'save'));
  dismiss.addEventListener('click', (event) => decide(event, 'dismiss'));
  section.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      decide(event, 'dismiss');
    }
  });

  const handle: SavePromptHandle = {
    showStatus: (text) => {
      actions.remove();
      status.textContent = text;
      if (closeTimer) {
        clearTimeout(closeTimer);
      }
      closeTimer = setTimeout(() => handle.close(), 4_000);
    },
    close: () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      host.remove();
      if (activeSavePrompt === handle) {
        activeSavePrompt = null;
      }
    },
  };
  doc.body.append(host);
  activeSavePrompt = handle;
  return handle;
}

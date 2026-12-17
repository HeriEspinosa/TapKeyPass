/**
 * Avisos tipados de la aplicación móvil (independientes de idioma y de framework).
 * Autor: Ing. Heri Espinosa
 *
 * Las capas `core` e `infrastructure` nunca construyen textos visibles: emiten un `AppNotice`
 * con un código estable y parámetros opcionales. La capa de presentación lo traduce con i18n
 * (`notices.<código>`), garantizando que toda la interfaz sea bilingüe (es/en) desde el origen.
 */

import { TapKeyPassError, type TapKeyPassErrorCode } from '@tapkeypass/shared-types';

/** Resultado de la inyección reportado por la extensión (`injection_ack.status`). */
export type InjectionStatus = 'injected' | 'domain_mismatch_blocked' | 'no_fields_found' | 'error';

/** Códigos de aviso de flujo normal (éxito, progreso o información). */
export type FlowNoticeCode =
  | 'relay.connecting'
  | 'relay.verifyingPq'
  | 'relay.paired'
  | 'relay.closed'
  | 'relay.unreachable'
  | 'relay.rejectedFrame'
  | 'relay.serverError'
  | 'browser.ready'
  | `injection.${InjectionStatus}`
  | 'vault.locked'
  | 'vault.saved'
  | 'vault.updated'
  | 'vault.deleted'
  | 'vault.unlockFailed'
  | 'send.cancelledBiometric'
  | 'send.sent'
  | 'qr.invalid'
  | 'backup.exported'
  | 'backup.imported'
  | 'trust.confirmed'
  | 'trust.rejected'
  | 'trust.restored'
  | 'trust.revoked'
  | 'trust.revokedByBrowser'
  | 'privacy.copied'
  | 'privacy.revealCancelled'
  | 'workspace.created'
  | 'workspace.deleted'
  | 'item.moved'
  | 'breach.done'
  | 'breach.partial'
  | 'mailbox.revokeNotDelivered'
  | 'recovery.enabled'
  | 'recovery.disabled'
  | 'recovery.restored'
  | 'push.enabled'
  | 'push.disabled'
  | 'push.unavailable'
  | 'sync.linkRequest'
  | 'sync.linkSent'
  | 'sync.linkCompleted'
  | 'sync.phoneUnlinked'
  | 'sync.phoneRemoved'
  | 'sync.inviteSent'
  | 'sync.inviteReceived'
  | 'sync.inviteAccepted'
  | 'sync.inviteDeclined'
  | 'sync.workspaceReceived'
  | 'sync.workspaceRemoved'
  | 'sync.memberRemoved'
  | 'sync.workspaceLeft'
  | 'save.offered'
  | 'save.saved'
  | 'save.updated'
  | 'save.unchanged'
  | 'save.dismissed'
  | 'save.expired'
  | 'save.cancelledBiometric'
  | 'totp.sent'
  | 'signup.created'
  | 'passkey.requested'
  | 'passkey.created'
  | 'passkey.signedIn'
  | 'passkey.cancelled'
  | 'passkey.cancelledBiometric'
  | 'passkey.fallback'
  | 'passkey.excluded'
  | 'passkey.rejected'
  | 'passkey.expired'
  | 'org.joined'
  | 'org.left'
  | 'org.removed'
  | 'org.shared'
  | 'org.inviteCreated'
  | 'org.roleChanged'
  | 'org.memberRemoved'
  | 'org.auditTampered'
  | 'account.erased'
  | 'account.erasePartial'
  | 'account.eraseCancelled';

/** Códigos de error de dominio traducibles (`notices.error.<TapKeyPassErrorCode>`). */
export type ErrorNoticeCode = `error.${TapKeyPassErrorCode}`;

export type AppNoticeCode = FlowNoticeCode | ErrorNoticeCode;

export type NoticeParams = Readonly<Record<string, string | number>>;

export interface AppNotice {
  readonly code: AppNoticeCode;
  readonly params?: NoticeParams;
}

/**
 * Construye un aviso de flujo con parámetros opcionales de interpolación.
 */
export function createNotice(code: AppNoticeCode, params?: NoticeParams): AppNotice {
  return params ? { code, params } : { code };
}

/**
 * Convierte cualquier error capturado en un aviso traducible.
 * - Errores de dominio `TapKeyPassError` → `error.<código>` (texto bilingüe específico).
 * - Cualquier otro error → el aviso de respaldo indicado por el llamador.
 */
export function noticeFromError(err: unknown, fallback: AppNoticeCode): AppNotice {
  if (err instanceof TapKeyPassError) {
    return { code: `error.${err.code}` };
  }
  return { code: fallback };
}

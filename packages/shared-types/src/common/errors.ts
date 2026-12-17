/**
 * Jerarquía de errores tipados y seguros para TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Cada error posee un código determinista para manejo explícito sin exponer
 * contraseñas, claves privadas ni secretos internos en mensajes o trazas.
 */

export type TapKeyPassErrorCode =
  | 'VALIDATION_ERROR'
  | 'CRYPTO_ERROR'
  | 'DECRYPTION_FAILED'
  | 'PQ_KEY_PIN_MISMATCH'
  | 'KEY_CONFIRMATION_FAILED'
  | 'REPLAY_DETECTED'
  | 'TIMESTAMP_OUT_OF_WINDOW'
  | 'PAIRING_EXPIRED'
  | 'DOMAIN_MISMATCH'
  | 'SESSION_NOT_READY'
  | 'VAULT_LOCKED'
  | 'BIOMETRIC_FAILED'
  | 'RELAY_DISCONNECTED'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED_PEER'
  | 'IDENTITY_SIGNATURE_INVALID'
  | 'DEVICE_NOT_TRUSTED'
  | 'DEVICE_NOT_SECURED'
  | 'VAULT_INTEGRITY_FAILED'
  | 'VAULT_MIGRATION_FAILED'
  | 'WORKSPACE_NOT_EMPTY'
  | 'BREACH_CHECK_FAILED'
  | 'MAILBOX_UNAVAILABLE'
  | 'MAILBOX_AUTH_FAILED'
  | 'MAILBOX_QUOTA_EXCEEDED'
  | 'ENVELOPE_INVALID'
  | 'RECOVERY_PHRASE_INVALID'
  | 'RECOVERY_NOT_FOUND'
  | 'RECOVERY_OVERWRITE_REQUIRED'
  | 'CONTACT_CARD_INVALID'
  | 'LINK_OVERWRITE_REQUIRED'
  | 'WORKSPACE_READ_ONLY'
  | 'WORKSPACE_SHARE_DENIED'
  | 'DEVICE_PENDING_APPROVAL'
  | 'POLICY_DENIED'
  | 'PLAN_FEATURE_UNAVAILABLE'
  | 'ORG_INVITE_INVALID'
  | 'ORG_PERMISSION_DENIED'
  | 'ORG_ALREADY_MEMBER'
  | 'SSO_TOKEN_INVALID'
  | 'SSO_PROVIDER_UNAVAILABLE'
  | 'CONSOLE_SESSION_INVALID'
  | 'CONSOLE_ACCESS_DENIED';

export class TapKeyPassError extends Error {
  public readonly code: TapKeyPassErrorCode;
  public readonly details?: Record<string, string | number | boolean>;

  public constructor(
    code: TapKeyPassErrorCode,
    message: string,
    details?: Record<string, string | number | boolean>,
  ) {
    super(message);
    this.name = 'TapKeyPassError';
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class CryptoError extends TapKeyPassError {
  public constructor(
    code:
      | 'CRYPTO_ERROR'
      | 'DECRYPTION_FAILED'
      | 'PQ_KEY_PIN_MISMATCH'
      | 'KEY_CONFIRMATION_FAILED'
      | 'IDENTITY_SIGNATURE_INVALID'
      | 'VAULT_INTEGRITY_FAILED'
      | 'ENVELOPE_INVALID',
    message: string,
    details?: Record<string, string | number | boolean>,
  ) {
    super(code, message, details);
    this.name = 'CryptoError';
  }
}

export class ReplayAttackError extends TapKeyPassError {
  public constructor(
    code: 'REPLAY_DETECTED' | 'TIMESTAMP_OUT_OF_WINDOW',
    message: string,
    details?: Record<string, string | number | boolean>,
  ) {
    super(code, message, details);
    this.name = 'ReplayAttackError';
  }
}

export class PairingExpiredError extends TapKeyPassError {
  public constructor(message = 'El código QR de emparejamiento ha expirado.') {
    super('PAIRING_EXPIRED', message);
    this.name = 'PairingExpiredError';
  }
}

export class DomainMismatchError extends TapKeyPassError {
  public constructor(expectedDomain: string, activeDomain: string) {
    super(
      'DOMAIN_MISMATCH',
      `Dominio incompatible: se esperaba "${expectedDomain}" pero la pestaña activa es "${activeDomain}".`,
      { expectedDomain, activeDomain },
    );
    this.name = 'DomainMismatchError';
  }
}

export class ValidationError extends TapKeyPassError {
  public constructor(message: string, details?: Record<string, string | number | boolean>) {
    super('VALIDATION_ERROR', message, details);
    this.name = 'ValidationError';
  }
}

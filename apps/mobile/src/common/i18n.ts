/**
 * Configuración i18n nativa (Español / Inglés) para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * - El idioma inicial se detecta desde la configuración regional del dispositivo (API `Intl`,
 *   disponible en Hermes) sin dependencias adicionales: español si la región empieza por `es`,
 *   inglés en cualquier otro caso.
 * - `notices.*` traduce los avisos tipados (`AppNotice`) emitidos por core/infraestructura.
 * - `notices.error.*` traduce los códigos de error de dominio (`TapKeyPassErrorCode`).
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  es: {
    translation: {
      tabs: {
        vault: 'Bóveda',
        scanner: 'Escanear QR',
        sync: 'Sincronía',
      },
      unlock: {
        title: 'Bóveda Cifrada TapKeyPass',
        subtitle: 'Protegida con Keychain/Keystore, biometría y cifrado post-cuántico.',
        cta: 'Desbloquear con biometría',
      },
      biometric: {
        unlockPrompt: 'Desbloquear bóveda cifrada TapKeyPass',
        sendPrompt: 'Autorizar envío seguro de {{service}}',
        cancel: 'Cancelar',
        useDeviceCode: 'Usar código del dispositivo',
        revealPrompt: 'Mostrar la contraseña de {{service}}',
      },
      trust: {
        title: '¿Confías en este navegador?',
        body: '{{device}} quiere recordar este teléfono para conectarse sin código QR. Compara este código con el que muestra la ventana de TapKeyPass en el navegador.',
        codeA11y: 'Código de seguridad: {{code}}',
        hint: 'Si los 30 dígitos son idénticos, nadie se interpuso en la conexión. Si hay una sola diferencia, pulsa «No coinciden».',
        match: 'Los códigos coinciden',
        mismatch: 'No coinciden',
      },
      devices: {
        title: 'Navegadores de confianza',
        empty: 'Aún no hay navegadores de confianza. Vincula uno escaneando su código QR.',
        lastSeen: 'Última conexión: {{date}}',
        connected: 'Conectado',
        connect: 'Conectar ahora',
        revoke: 'Revocar',
        revokeTitle: '¿Revocar {{device}}?',
        revokeBody: 'Este navegador dejará de conectarse con tu teléfono y tendrá que volver a escanear un código QR.',
        revokeConfirm: 'Revocar',
        cancel: 'Cancelar',
      },
      privacy: {
        copyCode: 'Copiar código (se borra en 30 s)',
        copyPassword: 'Copiar contraseña (se borra en 30 s)',
      },
      status: {
        disconnected: 'Desconectado',
        connecting: 'Conectando',
        handshaking: 'Verificando',
        paired: 'Emparejado',
        error: 'Error',
      },
      vault: {
        searchPlaceholder: 'Buscar servicio, dominio o usuario...',
        emptyTitle: 'Tu bóveda está vacía',
        emptySubtitle: 'Agrega cuentas como AWS, Google, GitHub, Facebook u Outlook.',
        addButton: 'Nueva cuenta',
        readyBannerTitle: 'Navegador listo para rellenar',
        readyBannerHint: 'Toca la cuenta correspondiente para enviarla por canal PQ-E2EE.',
        tapToSend: 'Enviar al navegador',
        domainMatchBadge: 'Coincide con la pestaña',
        phishingTitle: 'Dominio distinto al del navegador',
        phishingBody:
          'Esta cuenta pertenece a {{credentialDomain}}, pero la extensión espera {{activeHost}}. ¿Deseas cancelar por seguridad?',
        phishingCancel: 'Cancelar (seguro)',
        phishingOverride: 'Enviar bajo mi responsabilidad',
      },
      detail: {
        title: 'Detalle de cuenta',
        notFound: 'Credencial no encontrada o bóveda bloqueada.',
        showPassword: 'Mostrar contraseña',
        hidePassword: 'Ocultar contraseña',
        deleteTitle: 'Eliminar cuenta',
        deleteBody: '¿Deseas eliminar permanentemente "{{service}}" de tu bóveda cifrada?',
        deleteConfirm: 'Eliminar',
        cancel: 'Cancelar',
      },
      totp: {
        title: 'Autenticación 2FA (TOTP · {{algorithm}})',
        a11yLabel: 'Código de verificación 2FA {{code}}, expira en {{seconds}} segundos',
      },
      scanner: {
        title: 'Vincular Extensión de Navegador',
        subtitle: 'Apunta la cámara al código QR mostrado en la extensión TapKeyPass.',
        permissionNeeded: 'Necesitamos acceso a la cámara para escanear códigos QR.',
        grantPermission: 'Conceder permiso de cámara',
        manualPlaceholder: 'O pega aquí un enlace tkp://pair?...',
        manualCta: 'Vincular manualmente',
      },
      sync: {
        title: 'Canal PQ-E2EE y Respaldos',
        sessionCard: 'Sesión con extensión',
        sessionStatus: 'Estado: {{state}} · Extensión: {{peer}} · Rev. #{{revision}}',
        peerOnline: 'Conectada',
        peerOffline: 'Sin conexión',
        disconnect: 'Desvincular extensión',
        backupTitle: 'Respaldo cifrado (.tkpv — Argon2id)',
        passphrasePlaceholder: 'Contraseña maestra de respaldo (mín. 8 caracteres)',
        exportCta: 'Exportar respaldo .tkpv',
        importCta: 'Importar respaldo .tkpv',
        weakPassphraseTitle: 'Contraseña débil',
        weakPassphraseBody: 'Usa una contraseña maestra de respaldo de al menos 8 caracteres.',
        passphraseRequiredTitle: 'Contraseña requerida',
        passphraseRequiredBody: 'Introduce la contraseña maestra del respaldo .tkpv.',
        exportErrorTitle: 'Error de exportación',
        importErrorTitle: 'Error de importación',
        importedTitle: 'Respaldo importado',
        importedBody: 'Bóveda actualizada con {{count}} credenciales cifradas.',
        lockNow: 'Bloquear bóveda ahora',
        languageLabel: 'Idioma de la aplicación',
        languageCurrent: 'Idioma actual: {{language}} (cambiar)',
      },
      form: {
        newTitle: 'Nueva credencial',
        editTitle: 'Editar credencial',
        serviceName: 'Nombre del servicio',
        domain: 'Dominio o URL',
        username: 'Correo electrónico o usuario',
        password: 'Contraseña',
        totpSecret: 'Secreto 2FA TOTP o URI otpauth:// (opcional)',
        totpPlaceholder: 'Base32 o otpauth://totp/...',
        notes: 'Notas opcionales',
        favicon: 'URL de favicon HTTPS (opcional)',
        generatePassword: 'Generar segura',
        save: 'Guardar cifrada',
        delete: 'Eliminar cuenta',
        selectBrand: 'Ícono / Servicio popular',
        validationTitle: 'Validación',
      },
      notices: {
        relay: {
          connecting: 'Conectando al servidor relay cifrado...',
          verifyingPq: 'Verificando clave post-cuántica {{suite}}...',
          paired: 'Canal PQ-E2EE verificado ({{suite}}).',
          closed: 'Sesión con la extensión cerrada.',
          unreachable: 'No se pudo establecer conexión con el servidor relay.',
          rejectedFrame: 'Mensaje rechazado por integridad o protección anti-replay.',
          serverError: 'El servidor relay respondió con un error ({{code}}).',
        },
        browser: {
          ready: 'Extensión lista en {{host}}. Toca la cuenta para autocompletar.',
        },
        injection: {
          injected: 'Credencial inyectada correctamente en {{host}}.',
          domain_mismatch_blocked: 'Inyección bloqueada: el dominio {{host}} no coincide con la cuenta.',
          no_fields_found: 'No se encontraron campos de inicio de sesión en {{host}}.',
          error: 'La extensión no pudo completar la inyección.',
        },
        vault: {
          locked: 'Bóveda bloqueada y claves eliminadas de memoria.',
          saved: 'Cuenta "{{service}}" cifrada y guardada.',
          updated: 'Cuenta "{{service}}" actualizada.',
          deleted: 'Credencial eliminada permanentemente.',
          unlockFailed: 'No se pudo desbloquear la bóveda.',
        },
        send: {
          cancelledBiometric: 'Envío cancelado: verificación biométrica no completada.',
          sent: 'Credencial de {{service}} cifrada y enviada al navegador.',
        },
        qr: {
          invalid: 'Código QR inválido o expirado.',
        },
        backup: {
          exported: 'Respaldo cifrado .tkpv generado con Argon2id + XChaCha20-Poly1305.',
          imported: 'Respaldo importado correctamente ({{count}} cuentas cifradas).',
        },
        trust: {
          confirmed: '{{device}} ahora es de confianza. Se conectará sin código QR.',
          rejected: 'Vínculo rechazado: los códigos no coincidían. Sesión cerrada por seguridad.',
          restored: 'Reconectado sin QR con {{device}} ({{suite}}).',
          revoked: '{{device}} fue revocado y ya no podrá conectarse.',
          revokedByBrowser: 'El navegador olvidó este teléfono. Vínculo eliminado.',
        },
        privacy: {
          copied: 'Copiado. Se borrará del portapapeles en {{seconds}} s.',
          revealCancelled: 'La contraseña sigue oculta: no se completó la verificación.',
        },
        error: {
          VALIDATION_ERROR: 'Los datos no superaron la validación. Revisa los campos.',
          CRYPTO_ERROR: 'Falló una operación criptográfica. Intenta de nuevo.',
          DECRYPTION_FAILED: 'No fue posible descifrar los datos: clave o contenido inválido.',
          PQ_KEY_PIN_MISMATCH:
            'La clave post-cuántica no coincide con el código QR. Se canceló por posible ataque.',
          KEY_CONFIRMATION_FAILED:
            'La confirmación criptográfica de la extensión falló. Sesión cancelada.',
          REPLAY_DETECTED: 'Se detectó un mensaje repetido y fue bloqueado.',
          TIMESTAMP_OUT_OF_WINDOW: 'Mensaje fuera de la ventana de tiempo permitida.',
          PAIRING_EXPIRED: 'El código QR expiró. Genera uno nuevo en la extensión.',
          DOMAIN_MISMATCH: 'El dominio no coincide con la cuenta seleccionada.',
          SESSION_NOT_READY: 'Primero vincula el teléfono con la extensión escaneando el código QR.',
          VAULT_LOCKED: 'La bóveda está bloqueada. Desbloquéala primero.',
          BIOMETRIC_FAILED: 'La verificación biométrica fue cancelada o falló.',
          RELAY_DISCONNECTED: 'Se perdió la conexión con el servidor relay.',
          RATE_LIMITED: 'Demasiadas solicitudes. Espera unos segundos.',
          UNAUTHORIZED_PEER: 'Dispositivo no autorizado para esta sesión.',
          IDENTITY_SIGNATURE_INVALID: 'La firma del navegador no es válida. Conexión rechazada.',
          DEVICE_NOT_TRUSTED: 'Este navegador no es de confianza. Vincúlalo de nuevo con el código QR.',
          DEVICE_NOT_SECURED: 'Tu teléfono no tiene bloqueo de pantalla. Configura un PIN, patrón o biometría para usar TapKeyPass.',
        },
      },
    },
  },
  en: {
    translation: {
      tabs: {
        vault: 'Vault',
        scanner: 'Scan QR',
        sync: 'Sync',
      },
      unlock: {
        title: 'TapKeyPass Encrypted Vault',
        subtitle: 'Protected by hardware Keychain/Keystore, biometrics, and post-quantum E2EE.',
        cta: 'Unlock with biometrics',
      },
      biometric: {
        unlockPrompt: 'Unlock your TapKeyPass encrypted vault',
        sendPrompt: 'Authorize secure delivery of {{service}}',
        cancel: 'Cancel',
        useDeviceCode: 'Use device passcode',
        revealPrompt: 'Show the password for {{service}}',
      },
      trust: {
        title: 'Do you trust this browser?',
        body: '{{device}} wants to remember this phone so it can connect without a QR code. Compare this code with the one shown in the TapKeyPass window in the browser.',
        codeA11y: 'Safety code: {{code}}',
        hint: 'If all 30 digits are identical, nobody intercepted the connection. If even one differs, tap “They do not match”.',
        match: 'The codes match',
        mismatch: 'They do not match',
      },
      devices: {
        title: 'Trusted browsers',
        empty: 'No trusted browsers yet. Link one by scanning its QR code.',
        lastSeen: 'Last connected: {{date}}',
        connected: 'Connected',
        connect: 'Connect now',
        revoke: 'Revoke',
        revokeTitle: 'Revoke {{device}}?',
        revokeBody: 'This browser will stop connecting to your phone and will need to scan a QR code again.',
        revokeConfirm: 'Revoke',
        cancel: 'Cancel',
      },
      privacy: {
        copyCode: 'Copy code (cleared in 30 s)',
        copyPassword: 'Copy password (cleared in 30 s)',
      },
      status: {
        disconnected: 'Disconnected',
        connecting: 'Connecting',
        handshaking: 'Verifying',
        paired: 'Paired',
        error: 'Error',
      },
      vault: {
        searchPlaceholder: 'Search service, domain, or username...',
        emptyTitle: 'Your vault is empty',
        emptySubtitle: 'Add accounts such as AWS, Google, GitHub, Facebook, or Outlook.',
        addButton: 'New account',
        readyBannerTitle: 'Browser ready to autofill',
        readyBannerHint: 'Tap the matching account to send it over PQ-E2EE.',
        tapToSend: 'Send to browser',
        domainMatchBadge: 'Matches active tab',
        phishingTitle: 'Domain differs from active browser tab',
        phishingBody:
          'This credential belongs to {{credentialDomain}}, while the browser tab is {{activeHost}}. Cancel to stay safe?',
        phishingCancel: 'Cancel (safe)',
        phishingOverride: 'Send at my own risk',
      },
      detail: {
        title: 'Account details',
        notFound: 'Credential not found or vault locked.',
        showPassword: 'Show password',
        hidePassword: 'Hide password',
        deleteTitle: 'Delete account',
        deleteBody: 'Permanently delete "{{service}}" from your encrypted vault?',
        deleteConfirm: 'Delete',
        cancel: 'Cancel',
      },
      totp: {
        title: '2FA authentication (TOTP · {{algorithm}})',
        a11yLabel: '2FA verification code {{code}}, expires in {{seconds}} seconds',
      },
      scanner: {
        title: 'Pair Browser Extension',
        subtitle: 'Point the camera at the QR code shown inside the TapKeyPass extension.',
        permissionNeeded: 'Camera permission is required to scan pairing QR codes.',
        grantPermission: 'Grant camera permission',
        manualPlaceholder: 'Or paste a tkp://pair?... URI',
        manualCta: 'Pair manually',
      },
      sync: {
        title: 'PQ-E2EE Channel & Backups',
        sessionCard: 'Extension session',
        sessionStatus: 'Status: {{state}} · Extension: {{peer}} · Rev. #{{revision}}',
        peerOnline: 'Connected',
        peerOffline: 'Offline',
        disconnect: 'Unpair extension',
        backupTitle: 'Encrypted backup (.tkpv — Argon2id)',
        passphrasePlaceholder: 'Backup master passphrase (min 8 chars)',
        exportCta: 'Export .tkpv backup',
        importCta: 'Import .tkpv backup',
        weakPassphraseTitle: 'Weak passphrase',
        weakPassphraseBody: 'Use a backup master passphrase of at least 8 characters.',
        passphraseRequiredTitle: 'Passphrase required',
        passphraseRequiredBody: 'Enter the master passphrase of the .tkpv backup.',
        exportErrorTitle: 'Export error',
        importErrorTitle: 'Import error',
        importedTitle: 'Backup imported',
        importedBody: 'Vault updated with {{count}} encrypted credentials.',
        lockNow: 'Lock vault now',
        languageLabel: 'Application language',
        languageCurrent: 'Current language: {{language}} (change)',
      },
      form: {
        newTitle: 'New credential',
        editTitle: 'Edit credential',
        serviceName: 'Service name',
        domain: 'Domain or URL',
        username: 'Email or username',
        password: 'Password',
        totpSecret: '2FA TOTP secret or otpauth:// URI (optional)',
        totpPlaceholder: 'Base32 or otpauth://totp/...',
        notes: 'Optional notes',
        favicon: 'HTTPS favicon URL (optional)',
        generatePassword: 'Generate strong',
        save: 'Save encrypted',
        delete: 'Delete account',
        selectBrand: 'Icon / Popular service',
        validationTitle: 'Validation',
      },
      notices: {
        relay: {
          connecting: 'Connecting to the encrypted relay server...',
          verifyingPq: 'Verifying post-quantum key {{suite}}...',
          paired: 'PQ-E2EE channel verified ({{suite}}).',
          closed: 'Extension session closed.',
          unreachable: 'Could not connect to the relay server.',
          rejectedFrame: 'Message rejected by integrity or anti-replay protection.',
          serverError: 'The relay server returned an error ({{code}}).',
        },
        browser: {
          ready: 'Extension ready on {{host}}. Tap the account to autofill.',
        },
        injection: {
          injected: 'Credential injected successfully on {{host}}.',
          domain_mismatch_blocked: 'Injection blocked: domain {{host}} does not match the account.',
          no_fields_found: 'No sign-in fields were found on {{host}}.',
          error: 'The extension could not complete the injection.',
        },
        vault: {
          locked: 'Vault locked and keys wiped from memory.',
          saved: 'Account "{{service}}" encrypted and saved.',
          updated: 'Account "{{service}}" updated.',
          deleted: 'Credential permanently deleted.',
          unlockFailed: 'Could not unlock the vault.',
        },
        send: {
          cancelledBiometric: 'Delivery cancelled: biometric verification not completed.',
          sent: '{{service}} credential encrypted and sent to the browser.',
        },
        qr: {
          invalid: 'Invalid or expired QR code.',
        },
        backup: {
          exported: 'Encrypted .tkpv backup created with Argon2id + XChaCha20-Poly1305.',
          imported: 'Backup imported successfully ({{count}} encrypted accounts).',
        },
        trust: {
          confirmed: '{{device}} is now trusted. It will connect without a QR code.',
          rejected: 'Link rejected: the codes did not match. Session closed for safety.',
          restored: 'Reconnected without QR to {{device}} ({{suite}}).',
          revoked: '{{device}} was revoked and can no longer connect.',
          revokedByBrowser: 'The browser forgot this phone. Link removed.',
        },
        privacy: {
          copied: 'Copied. It will be cleared from the clipboard in {{seconds}} s.',
          revealCancelled: 'The password stays hidden: verification was not completed.',
        },
        error: {
          VALIDATION_ERROR: 'The data did not pass validation. Please review the fields.',
          CRYPTO_ERROR: 'A cryptographic operation failed. Please try again.',
          DECRYPTION_FAILED: 'Could not decrypt the data: invalid key or content.',
          PQ_KEY_PIN_MISMATCH:
            'The post-quantum key does not match the QR code. Cancelled due to a possible attack.',
          KEY_CONFIRMATION_FAILED: 'The extension key confirmation failed. Session cancelled.',
          REPLAY_DETECTED: 'A repeated message was detected and blocked.',
          TIMESTAMP_OUT_OF_WINDOW: 'Message outside the allowed time window.',
          PAIRING_EXPIRED: 'The QR code expired. Generate a new one in the extension.',
          DOMAIN_MISMATCH: 'The domain does not match the selected account.',
          SESSION_NOT_READY: 'Pair your phone with the extension first by scanning the QR code.',
          VAULT_LOCKED: 'The vault is locked. Unlock it first.',
          BIOMETRIC_FAILED: 'Biometric verification was cancelled or failed.',
          RELAY_DISCONNECTED: 'Connection to the relay server was lost.',
          RATE_LIMITED: 'Too many requests. Please wait a few seconds.',
          UNAUTHORIZED_PEER: 'Device not authorized for this session.',
          IDENTITY_SIGNATURE_INVALID: 'The browser signature is not valid. Connection rejected.',
          DEVICE_NOT_TRUSTED: 'This browser is not trusted. Link it again with the QR code.',
          DEVICE_NOT_SECURED: 'Your phone has no screen lock. Set up a PIN, pattern, or biometrics to use TapKeyPass.',
        },
      },
    },
  },
} as const;

export type SupportedLanguage = keyof typeof resources;

/**
 * Detecta el idioma inicial desde la configuración regional del dispositivo.
 */
function detectInitialLanguage(): SupportedLanguage {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    return locale.startsWith('es') ? 'es' : 'en';
  } catch {
    return 'es';
  }
}

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: detectInitialLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
}

export default i18n;

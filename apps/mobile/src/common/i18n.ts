/**
 * Configuración i18n nativa (Español / Inglés) para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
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
        disconnect: 'Desvincular extensión',
        syncSnapshot: 'Sincronizar bóveda cifrada',
        backupTitle: 'Respaldo cifrado (.tkpv — Argon2id)',
        passphrasePlaceholder: 'Contraseña maestra de respaldo (mín. 8 caracteres)',
        exportCta: 'Exportar respaldo .tkpv',
        importCta: 'Importar respaldo .tkpv',
        lockNow: 'Bloquear bóveda ahora',
        languageLabel: 'Idioma de la aplicación',
      },
      form: {
        newTitle: 'Nueva credencial',
        editTitle: 'Editar credencial',
        serviceName: 'Nombre del servicio',
        domain: 'Dominio o URL',
        username: 'Correo electrónico o usuario',
        password: 'Contraseña',
        notes: 'Notas opcionales',
        favicon: 'URL de favicon HTTPS (opcional)',
        generatePassword: 'Generar segura',
        save: 'Guardar cifrada',
        delete: 'Eliminar cuenta',
        selectBrand: 'Ícono / Servicio popular',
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
        disconnect: 'Unpair extension',
        syncSnapshot: 'Sync encrypted vault',
        backupTitle: 'Encrypted backup (.tkpv — Argon2id)',
        passphrasePlaceholder: 'Backup master passphrase (min 8 chars)',
        exportCta: 'Export .tkpv backup',
        importCta: 'Import .tkpv backup',
        lockNow: 'Lock vault now',
        languageLabel: 'Application language',
      },
      form: {
        newTitle: 'New credential',
        editTitle: 'Edit credential',
        serviceName: 'Service name',
        domain: 'Domain or URL',
        username: 'Email or username',
        password: 'Password',
        notes: 'Optional notes',
        favicon: 'HTTPS favicon URL (optional)',
        generatePassword: 'Generate strong',
        save: 'Save encrypted',
        delete: 'Delete account',
        selectBrand: 'Icon / Popular service',
      },
    },
  },
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: 'es',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
}

export default i18n;

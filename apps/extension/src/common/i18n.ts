/**
 * Configuración i18n (Español / Inglés) para el Popup de la extensión TapKeyPass.
 * Autor: Ing. Heri Espinosa
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  es: {
    translation: {
      appTitle: 'TapKeyPass',
      subtitle: 'Sincronización PQ-E2EE (ML-KEM-768 + X25519)',
      status: {
        disconnected: 'Desconectado',
        connecting: 'Conectando...',
        awaiting_scan: 'Esperando escaneo QR',
        handshaking: 'Negociando clave PQ...',
        paired: 'Emparejado',
        error: 'Error de conexión',
      },
      actions: {
        detectFields: 'Detectar y resaltar campos',
        clearHighlights: 'Limpiar resaltado',
        pairMobile: 'Vincular app móvil (QR)',
        regenerateQr: 'Regenerar código QR',
        disconnect: 'Desvincular sesión',
        saveRelay: 'Guardar relay',
        cancelBlock: 'Bloquear y cancelar (Recomendado)',
        confirmOverride: 'Confiar e inyectar igualmente',
      },
      labels: {
        pairedWith: 'Dispositivo vinculado',
        online: 'En línea',
        offline: 'En espera',
        activePage: 'Pestaña preparada',
        usernameField: 'Usuario / Correo',
        passwordField: 'Contraseña',
        registrationBadge: 'Registro detectado',
        shadowDomBadge: 'Shadow DOM',
        qrTitle: 'Escanea desde TapKeyPass Móvil',
        qrSubtitle: 'Clave efímera con compromiso SHA-256 ML-KEM-768. Expira en',
        relayEndpoint: 'URL del servidor Relay seguro',
        phishingTitle: 'Advertencia Anti-Phishing',
        phishingBody:
          'El dominio de la credencial ({{expected}}) no coincide con la pestaña activa ({{active}}). Verifica que no sea un sitio clonado antes de continuar.',
      },
    },
  },
  en: {
    translation: {
      appTitle: 'TapKeyPass',
      subtitle: 'PQ-E2EE Sync (ML-KEM-768 + X25519)',
      status: {
        disconnected: 'Disconnected',
        connecting: 'Connecting...',
        awaiting_scan: 'Awaiting QR scan',
        handshaking: 'Negotiating PQ key...',
        paired: 'Paired',
        error: 'Connection error',
      },
      actions: {
        detectFields: 'Detect & highlight fields',
        clearHighlights: 'Clear highlight',
        pairMobile: 'Pair mobile app (QR)',
        regenerateQr: 'Regenerate QR code',
        disconnect: 'Unpair session',
        saveRelay: 'Save relay',
        cancelBlock: 'Block & cancel (Recommended)',
        confirmOverride: 'Trust & inject anyway',
      },
      labels: {
        pairedWith: 'Paired device',
        online: 'Online',
        offline: 'Standby',
        activePage: 'Prepared tab',
        usernameField: 'Username / Email',
        passwordField: 'Password',
        registrationBadge: 'Sign-up form',
        shadowDomBadge: 'Shadow DOM',
        qrTitle: 'Scan from TapKeyPass Mobile',
        qrSubtitle: 'Ephemeral key with SHA-256 ML-KEM-768 pin. Expires in',
        relayEndpoint: 'Secure Relay Server URL',
        phishingTitle: 'Anti-Phishing Warning',
        phishingBody:
          'The credential domain ({{expected}}) does not match the active tab ({{active}}). Verify this is not a cloned site before proceeding.',
      },
    },
  },
} as const;

void i18n.use(initReactI18next).init({
  resources,
  lng: 'es',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;

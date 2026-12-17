/**
 * Configuración i18n (Español / Inglés) para el Popup de la extensión TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * - `events.*` traduce los eventos tipados que publica el Service Worker (`ExtensionEvent`).
 * - `errors.*` traduce los códigos de error del Popup (`PopupErrorCode`).
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  es: {
    translation: {
      appTitle: 'TapKeyPass',
      footer: { license: 'AGPL-3.0', source: 'Código fuente' },
      subtitle: 'Sincronización PQ-E2EE ({{suite}})',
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
        forgetDevice: 'Olvidar este teléfono',
        pairOtherPhone: 'Vincular otro teléfono (QR)',
        saveRelay: 'Guardar relay',
        cancelBlock: 'Bloquear y cancelar (Recomendado)',
        confirmOverride: 'Confiar e inyectar igualmente',
        saveToPhone: 'Guardar en el teléfono',
        notNow: 'Ahora no',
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
        qrSubtitle: 'Clave efímera {{suite}} con compromiso SHA-256. Expira en',
        relayEndpoint: 'URL del servidor Relay seguro',
        safetyCodeTitle: 'Verifica el código de seguridad',
        safetyCodeHint:
          'Comprueba que {{device}} muestra exactamente este código y confírmalo en el teléfono. Si no coincide, recházalo allí.',
        safetyCodeA11y: 'Código de seguridad: {{code}}',
        trustedDevice: 'Teléfono de confianza: {{device}}',
        trustedAutoReconnect: 'Se reconecta solo, sin código QR, con firmas ML-DSA-87 + Ed25519.',
        reconnecting: 'Esperando a {{device}}… abre TapKeyPass en el teléfono.',
        otpField: 'Código 2FA',
        saveOfferTitle: 'Acceso nuevo en {{host}}',
        saveOfferBody: '¿Guardar {{user}} en tu teléfono? Te pedirá confirmar con biometría.',
        saveOfferBodyNoUser: '¿Guardar este acceso en tu teléfono? Te pedirá confirmar con biometría.',
        saveOfferQueued: 'Se enviará en cuanto el teléfono se conecte.',
        saveOfferSent: 'Enviado. Confírmalo en tu teléfono.',
        siteAccessTitle: 'TapKeyPass en este sitio',
        siteAccessHint:
          'Muestra el botón de TapKeyPass en los campos y ofrece guardar accesos sin pulsar «Detectar». Solo en {{host}}.',
        siteAccessUnsupported: 'Disponible solo en sitios HTTPS.',
        shortcutHint: 'Atajo: Alt+Shift+K. También en el menú del botón derecho.',
        passkeysTitle: 'Llaves de acceso con el teléfono',
        passkeysHint:
          'En los sitios activados, tu teléfono crea y usa las llaves de acceso (passkeys) con tu huella o rostro. Si no está conectado, el navegador usa su propio método.',
        phishingTitle: 'Advertencia Anti-Phishing',
        phishingBody:
          'El dominio de la credencial ({{expected}}) no coincide con la pestaña activa ({{active}}). Verifica que no sea un sitio clonado antes de continuar.',
      },
      events: {
        relay: {
          preparingQr: 'Conectando al relay seguro y preparando el código QR post-cuántico...',
          awaitingScan: 'Escanea el código QR desde tu app móvil TapKeyPass.',
          interrupted: 'Conexión con el relay interrumpida. Reconectando automáticamente...',
          unreachable: 'No se pudo conectar al servidor relay configurado.',
          serverError: 'El relay respondió con un error ({{code}}).',
        },
        peer: {
          connected: 'Dispositivo móvil conectado al canal cifrado.',
          disconnected: 'Dispositivo móvil desconectado temporalmente.',
        },
        pairing: {
          paired: 'Emparejado con {{device}} ({{suite}}).',
          failed: 'No se pudo completar el emparejamiento seguro ({{reason}}).',
        },
        trust: {
          pending: '{{device}} quiere recordar este navegador. Compara el código de seguridad.',
          confirmed: 'Vínculo confirmado con {{device}}. Ya no necesitarás el código QR.',
          rejected: 'El teléfono rechazó el código de seguridad. Sesión cerrada por precaución.',
          revoked: 'El teléfono revocó este navegador. Vínculo eliminado.',
        },
        reconnect: {
          waiting: 'Esperando al teléfono de confianza en el canal cifrado…',
          restored: 'Reconectado con {{device}} sin QR ({{suite}}).',
          failed: 'No se pudo verificar al teléfono de confianza ({{reason}}).',
        },
        org: {
          joined: 'Este navegador ya forma parte de {{organization}}, con tu teléfono.',
          joinFailed: 'No se pudo sumar este navegador a tu organización. Revisa el límite de dispositivos de tu plan.',
        },
        session: {
          closed: 'Sesión cerrada y claves efímeras borradas de memoria.',
        },
        frame: {
          rejected: 'Mensaje cifrado rechazado por validación criptográfica o anti-replay.',
        },
        tab: {
          notWeb: 'Abre una pestaña web (http/https) con un formulario para detectar campos.',
          prepared: 'Campos resaltados en {{host}}. Toca la cuenta en tu móvil para autocompletar.',
          noFields: 'No se detectaron campos de inicio de sesión visibles en {{host}}.',
        },
        phishing: {
          blocked: 'Alerta anti-phishing: el dominio "{{expected}}" no coincide con "{{active}}".',
          cancelled: 'Inyección cancelada por seguridad. Credenciales eliminadas de memoria.',
        },
        injection: {
          injected: 'Credencial de {{service}} inyectada de forma segura.',
          domain_mismatch_blocked: 'Inyección bloqueada: {{host}} no coincide con la cuenta.',
          no_fields_found: 'No se encontraron campos de inicio de sesión en {{host}}.',
          error: 'No se pudo acceder a la pestaña para inyectar la credencial.',
        },
        save: {
          offered: 'Acceso nuevo en {{host}}: decide si guardarlo en el teléfono.',
          sent: 'Acceso de {{host}} enviado al teléfono.',
          queued: 'El acceso de {{host}} se enviará cuando el teléfono se conecte.',
          saved: 'Acceso de {{host}} guardado en el teléfono.',
          updated: 'Contraseña de {{host}} actualizada en el teléfono.',
          dismissed: 'El teléfono no guardó el acceso de {{host}}.',
          expired: 'El acceso de {{host}} no se envió a tiempo y se borró de la memoria.',
        },
        site: {
          enabled: 'TapKeyPass activado en el sitio.',
          disabled: 'TapKeyPass desactivado en el sitio.',
        },
        passkey: {
          requested: '{{site}} pide una llave de acceso: confírmalo en tu teléfono.',
          created: 'Llave de acceso de {{site}} creada en tu teléfono.',
          asserted: 'Sesión iniciada en {{site}} con la llave de tu teléfono.',
          cancelled: 'Llave de acceso de {{site}} cancelada.',
          fallback: '{{site}} usará el método del navegador.',
          excluded: 'Tu teléfono ya guarda una llave de {{site}} para esa cuenta.',
        },
        passkeys: {
          enabled: 'Llaves de acceso con el teléfono activadas.',
          disabled: 'Llaves de acceso con el teléfono desactivadas.',
        },
      },
      errors: {
        loadFailed: 'No se pudo cargar el estado de la extensión.',
        swUnavailable: 'No hay comunicación con el Service Worker de la extensión.',
        pairingFailed: 'No se pudo generar el código QR de emparejamiento.',
        relayInvalid: 'La URL del servidor relay no es válida.',
        detectFailed: 'No se pudieron detectar campos en la pestaña activa.',
        siteAccessFailed: 'No se pudo cambiar el permiso del sitio.',
        passkeysFailed: 'No se pudo cambiar el ajuste de llaves de acceso.',
      },
    },
  },
  en: {
    translation: {
      appTitle: 'TapKeyPass',
      footer: { license: 'AGPL-3.0', source: 'Source code' },
      subtitle: 'PQ-E2EE Sync ({{suite}})',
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
        forgetDevice: 'Forget this phone',
        pairOtherPhone: 'Pair another phone (QR)',
        saveRelay: 'Save relay',
        cancelBlock: 'Block & cancel (Recommended)',
        confirmOverride: 'Trust & inject anyway',
        saveToPhone: 'Save to phone',
        notNow: 'Not now',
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
        qrSubtitle: 'Ephemeral {{suite}} key with SHA-256 pin. Expires in',
        relayEndpoint: 'Secure Relay Server URL',
        safetyCodeTitle: 'Verify the safety code',
        safetyCodeHint:
          'Check that {{device}} shows exactly this code and confirm it on the phone. If it does not match, reject it there.',
        safetyCodeA11y: 'Safety code: {{code}}',
        trustedDevice: 'Trusted phone: {{device}}',
        trustedAutoReconnect: 'Reconnects on its own, without a QR code, using ML-DSA-87 + Ed25519 signatures.',
        reconnecting: 'Waiting for {{device}}… open TapKeyPass on the phone.',
        otpField: '2FA code',
        saveOfferTitle: 'New sign-in on {{host}}',
        saveOfferBody: 'Save {{user}} to your phone? It will ask you to confirm with biometrics.',
        saveOfferBodyNoUser: 'Save this sign-in to your phone? It will ask you to confirm with biometrics.',
        saveOfferQueued: 'It will be sent as soon as your phone connects.',
        saveOfferSent: 'Sent. Confirm it on your phone.',
        siteAccessTitle: 'TapKeyPass on this site',
        siteAccessHint:
          'Shows the TapKeyPass button in fields and offers to save sign-ins without pressing “Detect”. Only on {{host}}.',
        siteAccessUnsupported: 'Only available on HTTPS sites.',
        shortcutHint: 'Shortcut: Alt+Shift+K. Also in the right-click menu.',
        passkeysTitle: 'Passkeys with your phone',
        passkeysHint:
          'On enabled sites, your phone creates and uses passkeys with your fingerprint or face. If it is not connected, the browser uses its own method.',
        phishingTitle: 'Anti-Phishing Warning',
        phishingBody:
          'The credential domain ({{expected}}) does not match the active tab ({{active}}). Verify this is not a cloned site before proceeding.',
      },
      events: {
        relay: {
          preparingQr: 'Connecting to the secure relay and preparing the post-quantum QR code...',
          awaitingScan: 'Scan the QR code from your TapKeyPass mobile app.',
          interrupted: 'Relay connection interrupted. Reconnecting automatically...',
          unreachable: 'Could not connect to the configured relay server.',
          serverError: 'The relay returned an error ({{code}}).',
        },
        peer: {
          connected: 'Mobile device connected to the encrypted channel.',
          disconnected: 'Mobile device temporarily disconnected.',
        },
        pairing: {
          paired: 'Paired with {{device}} ({{suite}}).',
          failed: 'Secure pairing could not be completed ({{reason}}).',
        },
        trust: {
          pending: '{{device}} wants to remember this browser. Compare the safety code.',
          confirmed: 'Link confirmed with {{device}}. You will not need the QR code anymore.',
          rejected: 'The phone rejected the safety code. Session closed as a precaution.',
          revoked: 'The phone revoked this browser. Link removed.',
        },
        reconnect: {
          waiting: 'Waiting for the trusted phone on the encrypted channel…',
          restored: 'Reconnected with {{device}} without QR ({{suite}}).',
          failed: 'Could not verify the trusted phone ({{reason}}).',
        },
        org: {
          joined: 'This browser is now part of {{organization}}, together with your phone.',
          joinFailed: 'Could not add this browser to your organization. Check your plan device limit.',
        },
        session: {
          closed: 'Session closed and ephemeral keys wiped from memory.',
        },
        frame: {
          rejected: 'Encrypted message rejected by cryptographic or anti-replay validation.',
        },
        tab: {
          notWeb: 'Open a web tab (http/https) with a form to detect fields.',
          prepared: 'Fields highlighted on {{host}}. Tap the account on your phone to autofill.',
          noFields: 'No visible sign-in fields were detected on {{host}}.',
        },
        phishing: {
          blocked: 'Anti-phishing alert: domain "{{expected}}" does not match "{{active}}".',
          cancelled: 'Injection cancelled for safety. Credentials wiped from memory.',
        },
        injection: {
          injected: '{{service}} credential injected securely.',
          domain_mismatch_blocked: 'Injection blocked: {{host}} does not match the account.',
          no_fields_found: 'No sign-in fields were found on {{host}}.',
          error: 'Could not access the tab to inject the credential.',
        },
        save: {
          offered: 'New sign-in on {{host}}: decide whether to save it to your phone.',
          sent: 'Sign-in for {{host}} sent to your phone.',
          queued: 'The sign-in for {{host}} will be sent when your phone connects.',
          saved: 'Sign-in for {{host}} saved on your phone.',
          updated: 'Password for {{host}} updated on your phone.',
          dismissed: 'Your phone did not save the sign-in for {{host}}.',
          expired: 'The sign-in for {{host}} was not sent in time and was wiped from memory.',
        },
        site: {
          enabled: 'TapKeyPass turned on for the site.',
          disabled: 'TapKeyPass turned off for the site.',
        },
        passkey: {
          requested: '{{site}} is asking for a passkey: confirm it on your phone.',
          created: '{{site}} passkey created on your phone.',
          asserted: 'Signed in to {{site}} with your phone’s passkey.',
          cancelled: '{{site}} passkey cancelled.',
          fallback: '{{site}} will use the browser’s method.',
          excluded: 'Your phone already stores a {{site}} passkey for that account.',
        },
        passkeys: {
          enabled: 'Passkeys with your phone turned on.',
          disabled: 'Passkeys with your phone turned off.',
        },
      },
      errors: {
        loadFailed: 'Could not load the extension state.',
        swUnavailable: 'Cannot reach the extension Service Worker.',
        pairingFailed: 'Could not generate the pairing QR code.',
        relayInvalid: 'The relay server URL is not valid.',
        detectFailed: 'Could not detect fields on the active tab.',
        siteAccessFailed: 'Could not change the site permission.',
        passkeysFailed: 'Could not change the passkey setting.',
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

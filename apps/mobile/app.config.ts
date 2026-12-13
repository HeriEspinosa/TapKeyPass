/**
 * Configuración dinámica de Expo SDK 58 por entorno para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 */

import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const appEnv = process.env['EXPO_PUBLIC_APP_ENV'] ?? 'development';
  const suffix = appEnv === 'production' ? '' : `.${appEnv}`;

  return {
    ...config,
    name: appEnv === 'production' ? 'TapKeyPass' : `TapKeyPass (${appEnv})`,
    slug: 'tapkeypass',
    version: '1.0.0',
    scheme: 'tapkeypass',
    orientation: 'portrait',
    // Claro u oscuro según el sistema; los colores llegan de @tapkeypass/design-tokens.
    userInterfaceStyle: 'automatic',
    // Pino (#0E1F1B) = THEME.color.dark.surface: fondo nocturno de la marca mientras carga la app.
    backgroundColor: '#0E1F1B',
    icon: './assets/icon.png',
    ios: {
      supportsTablet: false,
      bundleIdentifier: `dev.tapkeypass.mobile${suffix}`,
      infoPlist: {
        NSCameraUsageDescription:
          'TapKeyPass utiliza la cámara únicamente para escanear el código QR de emparejamiento cifrado con la extensión del navegador.',
        NSFaceIDUsageDescription:
          'TapKeyPass utiliza Face ID para desbloquear tu bóveda cifrada y autorizar el envío de credenciales.',
      },
    },
    android: {
      package: `dev.tapkeypass.mobile${suffix.replace(/-/g, '')}`,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#0E1F1B',
      },
      permissions: ['CAMERA', 'USE_BIOMETRIC', 'USE_FINGERPRINT', 'POST_NOTIFICATIONS'],
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      [
        'expo-camera',
        {
          cameraPermission:
            'Permite a TapKeyPass escanear el código QR de la extensión del navegador.',
        },
      ],
      // Avisos push SIN contenido del buzón cifrado (Fase 4); el usuario los activa en Sincronía.
      ['expo-notifications', { color: '#1F6B4A' }],
      [
        'expo-local-authentication',
        {
          faceIDPermission:
            'Permite a TapKeyPass usar autenticación biométrica para proteger tu bóveda.',
        },
      ],
    ],
    extra: {
      appEnv,
      relayUrl: process.env['EXPO_PUBLIC_RELAY_URL'] ?? 'ws://127.0.0.1:8787/ws',
      author: 'Ing. Heri Espinosa',
    },
  };
};

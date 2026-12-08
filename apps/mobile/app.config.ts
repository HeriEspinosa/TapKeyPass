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
    userInterfaceStyle: 'dark',
    backgroundColor: '#0B1120',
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
        backgroundColor: '#0B1120',
      },
      permissions: ['CAMERA', 'USE_BIOMETRIC', 'USE_FINGERPRINT'],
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

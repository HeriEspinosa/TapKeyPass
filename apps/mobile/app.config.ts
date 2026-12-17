/**
 * Configuración dinámica de Expo SDK 58 por entorno para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * Versión de tienda (`EXPO_PUBLIC_APP_ENV=production`, perfil `production` de `eas.json`): la
 * compilación se detiene si `EXPO_PUBLIC_RELAY_URL` no es un relay público con TLS. Así nunca
 * llega a las tiendas una app que apunte a `localhost` o a una red privada.
 */

import type { ConfigContext, ExpoConfig } from 'expo/config';

const PRIVATE_IPV4 = [/^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./];

/**
 * Mismas reglas que `releaseRelayUrlProblem` de `@tapkeypass/shared-types`. Se repiten aquí
 * porque el cargador de configuración de Expo usa `require` y ese paquete solo publica ESM; la
 * prueba `src/tests/app-config.test.ts` exige que ambas respuestas coincidan URL por URL.
 */
export function releaseRelayUrlProblem(raw: string): 'invalid' | 'insecure' | 'credentials' | 'local' | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'invalid';
  }
  if (url.search || url.hash) {
    return 'invalid';
  }
  if (url.protocol !== 'wss:') {
    return 'insecure';
  }
  if (url.username || url.password) {
    return 'credentials';
  }
  const host = url.hostname.toLowerCase();
  const isLocalName = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local');
  const isLocalIpv6 = host.startsWith('[') && (host === '[::1]' || /^\[f[cd]/.test(host) || host.startsWith('[fe80'));
  return isLocalName || isLocalIpv6 || PRIVATE_IPV4.some((pattern) => pattern.test(host)) ? 'local' : null;
}

/** Relay de la app: en producción es obligatorio y debe pasar `releaseRelayUrlProblem`. */
export function resolveAppRelayUrl(appEnv: string, configured: string | undefined): string {
  if (appEnv !== 'production') {
    return configured ?? 'ws://127.0.0.1:8787/ws';
  }
  const problem = configured ? releaseRelayUrlProblem(configured) : 'invalid';
  if (problem) {
    throw new Error(`EXPO_PUBLIC_RELAY_URL no sirve para la versión de tienda (${problem}): usa wss:// y un dominio público.`);
  }
  return configured ?? '';
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const appEnv = process.env['EXPO_PUBLIC_APP_ENV'] ?? 'development';
  const suffix = appEnv === 'production' ? '' : `.${appEnv}`;
  const relayUrl = resolveAppRelayUrl(appEnv, process.env['EXPO_PUBLIC_RELAY_URL']);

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
      relayUrl,
      author: 'Ing. Heri Espinosa',
    },
  };
};

/**
 * Layout raíz de Expo Router para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * Inicializa i18n, CSPRNG nativo (`expo-crypto`), bloqueo automático al pasar la app
 * a segundo plano (OWASP MASVS) y define la navegación principal.
 *
 * Privacidad: toda la app bloquea capturas y grabaciones de pantalla, y en iOS la vista de
 * apps recientes se difumina; además se monta la hoja global del código de seguridad.
 */

import { SECURITY_LIMITS } from '@tapkeypass/shared-types';
import { useFonts } from 'expo-font';
import * as ScreenCapture from 'expo-screen-capture';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../src/common/app-store.js';
import '../src/common/i18n.js';
import { useAppTheme } from '../src/common/hooks/use-app-theme.js';
import { SafetyCodeSheet } from '../src/components/organisms/SafetyCodeSheet.js';
import { BRAND_FONT_ASSETS } from '../src/infrastructure/brand-fonts.js';
import { ensureMobileCryptoBootstrap } from '../src/infrastructure/crypto-bootstrap.js';

ensureMobileCryptoBootstrap();

export default function RootLayout(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const [fontsLoaded, fontError] = useFonts(BRAND_FONT_ASSETS);
  ScreenCapture.usePreventScreenCapture();

  useEffect(() => {
    // Difumina la app en el selector de apps recientes de iOS (en Android lo cubre FLAG_SECURE).
    void ScreenCapture.enableAppSwitcherProtectionAsync().catch(() => undefined);
  }, []);
  const lockVault = useMobileAppStore((state) => state.lockVault);
  const unlocked = useMobileAppStore((state) => state.unlocked);
  const backgroundSinceRef = useRef<number | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        backgroundSinceRef.current = Date.now();
      } else if (nextState === 'active' && backgroundSinceRef.current !== null && unlocked) {
        const elapsed = Date.now() - backgroundSinceRef.current;
        backgroundSinceRef.current = null;
        if (elapsed >= SECURITY_LIMITS.VAULT_AUTO_LOCK_MS) {
          lockVault();
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [lockVault, unlocked]);

  // Mientras cargan las tipografías se mantiene la pantalla de inicio. Si fallan, la app
  // continúa con la fuente del sistema: la tipografía nunca bloquea el acceso a la bóveda.
  if (!fontsLoaded && !fontError) {
    return <></>;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.colors.surface },
          headerTintColor: theme.colors.ink,
          contentStyle: { backgroundColor: theme.colors.surface },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="credential/new"
          options={{ title: t('form.newTitle'), presentation: 'modal' }}
        />
        <Stack.Screen
          name="credential/[id]"
          options={{ title: t('detail.title') }}
        />
        <Stack.Screen name="item/[id]" options={{ title: t('items.detailTitle') }} />
        <Stack.Screen
          name="workspace/new"
          options={{ title: t('workspaces.newTitle'), presentation: 'modal' }}
        />
      </Stack>
      <SafetyCodeSheet />
    </SafeAreaProvider>
  );
}

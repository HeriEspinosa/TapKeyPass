/**
 * Layout raíz de Expo Router para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * Inicializa i18n, CSPRNG nativo (`expo-crypto`), bloqueo automático al pasar la app
 * a segundo plano (OWASP MASVS) y define la navegación principal.
 */

import { SECURITY_LIMITS } from '@tapkeypass/shared-types';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../src/common/app-store.js';
import '../src/common/i18n.js';
import { useAppTheme } from '../src/common/hooks/use-app-theme.js';
import { ensureMobileCryptoBootstrap } from '../src/infrastructure/crypto-bootstrap.js';

ensureMobileCryptoBootstrap();

export default function RootLayout(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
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
      </Stack>
    </SafeAreaProvider>
  );
}

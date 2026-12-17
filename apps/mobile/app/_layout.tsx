/**
 * Layout raíz de Expo Router para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * Inicializa i18n, CSPRNG nativo (`expo-crypto`), bloqueo automático al pasar la app
 * a segundo plano (OWASP MASVS) y define la navegación principal.
 *
 * Privacidad: toda la app bloquea capturas y grabaciones de pantalla, y en iOS la vista de
 * apps recientes se difumina; además se monta la hoja global del código de seguridad.
 *
 * Fase 5: también se monta la hoja global de ofertas de guardado que llegan del navegador, y se
 * registra la pantalla de registro asistido (`credential/signup`).
 *
 * Fase 5b: hoja global de peticiones de llaves de acceso y detalle de cada llave (`passkey/[id]`).
 *
 * Fase 7a: el bloqueo automático usa el menor entre el límite de la app y el que fije la política
 * del relay (`effectiveAutoLockMs`): una política solo puede acortarlo.
 *
 * Fase 7b: pantalla de administración de la organización (`organization/index`).
 */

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
import { effectiveAutoLockMs } from '../src/core/relay-policy.js';
import { useAppTheme } from '../src/common/hooks/use-app-theme.js';
import { SafetyCodeSheet } from '../src/components/organisms/SafetyCodeSheet.js';
import { PasskeySheet } from '../src/components/organisms/PasskeySheet.js';
import { SaveOfferSheet } from '../src/components/organisms/SaveOfferSheet.js';
import { BRAND_FONT_ASSETS } from '../src/infrastructure/brand-fonts.js';
import { ensureMobileCryptoBootstrap } from '../src/infrastructure/crypto-bootstrap.js';
import { listenForMailboxNotifications } from '../src/infrastructure/push-registration.adapter.js';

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
  const syncMailbox = useMobileAppStore((state) => state.syncMailbox);
  const relayPolicy = useMobileAppStore((state) => state.relayPolicy);
  const backgroundSinceRef = useRef<number | null>(null);

  // Un aviso push (sin contenido) solo significa «hay algo en el buzón»: se recoge al instante
  // si la bóveda está abierta; si no, se recogerá en el próximo desbloqueo.
  useEffect(() => listenForMailboxNotifications(() => void syncMailbox()), [syncMailbox]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        backgroundSinceRef.current = Date.now();
      } else if (nextState === 'active' && backgroundSinceRef.current !== null && unlocked) {
        const elapsed = Date.now() - backgroundSinceRef.current;
        backgroundSinceRef.current = null;
        if (elapsed >= effectiveAutoLockMs(relayPolicy)) {
          lockVault();
        } else {
          void syncMailbox();
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [lockVault, relayPolicy, syncMailbox, unlocked]);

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
          name="credential/signup"
          options={{ title: t('signup.title'), presentation: 'modal' }}
        />
        <Stack.Screen
          name="credential/[id]"
          options={{ title: t('detail.title') }}
        />
        <Stack.Screen name="item/[id]" options={{ title: t('items.detailTitle') }} />
        <Stack.Screen name="passkey/[id]" options={{ title: t('items.types.passkey') }} />
        <Stack.Screen
          name="recovery/restore"
          options={{ title: t('restore.title'), presentation: 'modal' }}
        />
        <Stack.Screen
          name="workspace/new"
          options={{ title: t('workspaces.newTitle'), presentation: 'modal' }}
        />
        <Stack.Screen name="workspace/[id]" options={{ title: t('members.manage') }} />
        <Stack.Screen name="sync/card" options={{ title: t('link.showTitle'), presentation: 'modal' }} />
        <Stack.Screen name="sync/join" options={{ title: t('link.joinTitle'), presentation: 'modal' }} />
        <Stack.Screen name="sync/invite" options={{ title: t('share.inviteTitle'), presentation: 'modal' }} />
        <Stack.Screen name="organization/index" options={{ title: t('organization.adminTitle') }} />
      </Stack>
      <SafetyCodeSheet />
      <SaveOfferSheet />
      <PasskeySheet />
    </SafeAreaProvider>
  );
}

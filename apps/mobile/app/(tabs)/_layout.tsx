/**
 * Navegación inferior de pestañas (Bóveda, Escáner QR, Sincronía y Respaldos).
 * Autor: Ing. Heri Espinosa
 */

import { Tabs } from 'expo-router';
import { QrCode, RefreshCw, Shield } from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { MOBILE_TOKENS } from '../../src/common/tokens.js';

export default function TabsLayout(): React.ReactElement {
  const { t } = useTranslation();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: MOBILE_TOKENS.colors.surface },
        headerTintColor: MOBILE_TOKENS.colors.ink,
        tabBarStyle: {
          backgroundColor: MOBILE_TOKENS.colors.panel,
          borderTopColor: MOBILE_TOKENS.colors.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: MOBILE_TOKENS.colors.brand,
        tabBarInactiveTintColor: MOBILE_TOKENS.colors.muted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.vault'),
          tabBarIcon: ({ color, size }) => <Shield color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="scanner"
        options={{
          title: t('tabs.scanner'),
          tabBarIcon: ({ color, size }) => <QrCode color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="sync"
        options={{
          title: t('tabs.sync'),
          tabBarIcon: ({ color, size }) => <RefreshCw color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}

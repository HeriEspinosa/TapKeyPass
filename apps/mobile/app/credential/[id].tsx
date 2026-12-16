/**
 * Pantalla de detalle, envío instantáneo PQ-E2EE y eliminación segura de una credencial.
 * Autor: Ing. Heri Espinosa
 *
 * Privacidad (Fase 2):
 * - Mostrar o copiar la contraseña exige biometría (o el PIN del sistema).
 * - La contraseña revelada se vuelve a ocultar sola a los 30 s y nunca es seleccionable.
 * - Copiar usa el portapapeles seguro, que se borra a los 30 s.
 *
 * Fase 5: si la cuenta tiene 2FA, «Enviar código al navegador» calcula el código vigente tras la
 * biometría y lo manda cifrado; la extensión solo lo escribe si el sitio de la pestaña coincide.
 */

import { router, useLocalSearchParams } from 'expo-router';
import { SECURITY_LIMITS, isLoginItem } from '@tapkeypass/shared-types';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { ServiceLogo } from '../../src/components/atoms/ServiceLogo.js';
import { TotpCodeCard } from '../../src/components/molecules/TotpCodeCard.js';

export default function CredentialDetailScreen(): React.ReactElement {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [revealPassword, setRevealPassword] = useState<boolean>(false);

  const entry = useMobileAppStore((s) => s.items.filter(isLoginItem).find((item) => item.id === id));
  const syncState = useMobileAppStore((s) => s.syncState);
  const sendCredentialToBrowser = useMobileAppStore((s) => s.sendCredentialToBrowser);
  const sendTotpToBrowser = useMobileAppStore((s) => s.sendTotpToBrowser);
  const deleteItem = useMobileAppStore((s) => s.deleteItem);
  const authorizeReveal = useMobileAppStore((s) => s.authorizeReveal);
  const copySecret = useMobileAppStore((s) => s.copySecret);

  // La contraseña revelada se oculta sola tras el mismo plazo que el portapapeles.
  useEffect(() => {
    if (!revealPassword) {
      return undefined;
    }
    const timer = setTimeout(() => setRevealPassword(false), SECURITY_LIMITS.CLIPBOARD_CLEAR_MS);
    return () => clearTimeout(timer);
  }, [revealPassword]);

  const handleToggleReveal = useCallback(() => {
    if (revealPassword) {
      setRevealPassword(false);
      return;
    }
    if (entry) {
      void authorizeReveal(entry.serviceName).then((ok) => setRevealPassword(ok));
    }
  }, [authorizeReveal, entry, revealPassword]);

  const handleCopyPassword = useCallback(() => {
    if (!entry) {
      return;
    }
    const copy = (): void => {
      void copySecret(entry.password);
    };
    if (revealPassword) {
      copy();
      return;
    }
    void authorizeReveal(entry.serviceName).then((ok) => {
      if (ok) {
        copy();
      }
    });
  }, [authorizeReveal, copySecret, entry, revealPassword]);

  const handleDelete = useCallback(() => {
    if (!entry) {
      return;
    }
    Alert.alert(
      t('detail.deleteTitle'),
      t('detail.deleteBody', { service: entry.serviceName }),
      [
        { text: t('detail.cancel'), style: 'cancel' },
        {
          text: t('detail.deleteConfirm'),
          style: 'destructive',
          onPress: () => {
            void deleteItem(entry.id).then(() => router.back());
          },
        },
      ],
    );
  }, [deleteItem, entry, t]);

  if (!entry) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.notFound}>{t('detail.notFound')}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <ServiceLogo iconKey={entry.iconKey} accentColor={entry.accentColor} size={62} />
          <View style={styles.headerText}>
            <Text style={styles.serviceName}>{entry.serviceName}</Text>
            <Text style={styles.domain}>{entry.domain}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.fieldLabel}>{t('form.username')}</Text>
          <Text style={styles.fieldValue} selectable>
            {entry.username}
          </Text>

          <Text style={styles.fieldLabel}>{t('form.password')}</Text>
          <Text style={styles.fieldValue} selectable={false}>
            {revealPassword ? entry.password : '••••••••••••••••••••'}
          </Text>

          {entry.notes ? (
            <>
              <Text style={styles.fieldLabel}>{t('form.notes')}</Text>
              <Text style={styles.fieldValue}>{entry.notes}</Text>
            </>
          ) : null}
        </View>

        {entry.totp ? (
          <View style={styles.totpBlock}>
            <TotpCodeCard config={entry.totp} onCopy={(code) => void copySecret(code)} />
            <PrimaryButton
              label={t('totp.sendToBrowser')}
              variant="secondary"
              disabled={syncState !== 'paired'}
              onPress={() => void sendTotpToBrowser(entry)}
            />
            <Text style={styles.totpHint}>{t('totp.sendHint')}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <PrimaryButton
            label={t('vault.tapToSend')}
            disabled={syncState !== 'paired'}
            onPress={() => void sendCredentialToBrowser(entry, false)}
          />
          <PrimaryButton
            label={revealPassword ? t('detail.hidePassword') : t('detail.showPassword')}
            variant="secondary"
            onPress={handleToggleReveal}
          />
          <PrimaryButton label={t('privacy.copyPassword')} variant="secondary" onPress={handleCopyPassword} />
          <PrimaryButton label={t('form.delete')} variant="danger" onPress={handleDelete} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  content: {
    padding: theme.spacing.lg,
    gap: theme.spacing.lg,
  },
  totpBlock: {
    gap: theme.spacing.sm,
  },
  totpHint: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: theme.fontSize.sm,
  },
  notFound: {
    color: theme.colors.muted,
    padding: 24,
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  headerText: {
    flex: 1,
  },
  serviceName: {
    fontFamily: theme.fonts.display,
    color: theme.colors.ink,
    fontSize: 22,
  },
  domain: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: 14,
  },
  card: {
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    gap: 6,
  },
  fieldLabel: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.muted,
    fontSize: 12,
    marginTop: 8,
  },
  fieldValue: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.ink,
    fontSize: 16,
  },
  actions: {
    gap: theme.spacing.sm,
  },
});

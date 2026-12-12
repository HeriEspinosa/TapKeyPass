/**
 * Pantalla de detalle, envío instantáneo PQ-E2EE y eliminación segura de una credencial.
 * Autor: Ing. Heri Espinosa
 */

import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { MOBILE_TOKENS } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { ServiceLogo } from '../../src/components/atoms/ServiceLogo.js';
import { TotpCodeCard } from '../../src/components/molecules/TotpCodeCard.js';

export default function CredentialDetailScreen(): React.ReactElement {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [revealPassword, setRevealPassword] = useState<boolean>(false);

  const entry = useMobileAppStore((s) => s.entries.find((item) => item.id === id));
  const syncState = useMobileAppStore((s) => s.syncState);
  const sendCredentialToBrowser = useMobileAppStore((s) => s.sendCredentialToBrowser);
  const deleteCredential = useMobileAppStore((s) => s.deleteCredential);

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
            void deleteCredential(entry.id).then(() => router.back());
          },
        },
      ],
    );
  }, [deleteCredential, entry, t]);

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
          <Text style={styles.fieldValue} selectable={revealPassword}>
            {revealPassword ? entry.password : '••••••••••••••••••••'}
          </Text>

          {entry.notes ? (
            <>
              <Text style={styles.fieldLabel}>{t('form.notes')}</Text>
              <Text style={styles.fieldValue}>{entry.notes}</Text>
            </>
          ) : null}
        </View>

        {entry.totp ? <TotpCodeCard config={entry.totp} /> : null}

        <View style={styles.actions}>
          <PrimaryButton
            label={t('vault.tapToSend')}
            disabled={syncState !== 'paired'}
            onPress={() => void sendCredentialToBrowser(entry, false)}
          />
          <PrimaryButton
            label={revealPassword ? t('detail.hidePassword') : t('detail.showPassword')}
            variant="secondary"
            onPress={() => setRevealPassword((prev) => !prev)}
          />
          <PrimaryButton label={t('form.delete')} variant="danger" onPress={handleDelete} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: MOBILE_TOKENS.colors.surface,
  },
  content: {
    padding: MOBILE_TOKENS.spacing.lg,
    gap: MOBILE_TOKENS.spacing.lg,
  },
  notFound: {
    color: MOBILE_TOKENS.colors.muted,
    padding: 24,
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: MOBILE_TOKENS.spacing.md,
  },
  headerText: {
    flex: 1,
  },
  serviceName: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 22,
    fontWeight: '800',
  },
  domain: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 14,
  },
  card: {
    backgroundColor: MOBILE_TOKENS.colors.panel,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.lg,
    padding: MOBILE_TOKENS.spacing.lg,
    gap: 6,
  },
  fieldLabel: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
  },
  fieldValue: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 16,
  },
  actions: {
    gap: MOBILE_TOKENS.spacing.sm,
  },
});

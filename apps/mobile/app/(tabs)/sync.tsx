/**
 * Pantalla de estado del canal PQ-E2EE con la extensión, respaldos cifrados `.tkpv` (Argon2id),
 * cambio de idioma ES/EN y bloqueo inmediato de la bóveda.
 *
 * Nota (protocolo v2): ya no existe el envío de la bóveda completa a la extensión; la extensión
 * solo recibe la credencial puntual que el usuario autoriza con biometría.
 * Autor: Ing. Heri Espinosa
 */

import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PROJECT } from '@tapkeypass/shared-types';
import { Alert, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { LinkedPhonesCard } from '../../src/components/organisms/LinkedPhonesCard.js';
import { OrganizationCard } from '../../src/components/organisms/OrganizationCard.js';
import { RecoveryKitCard } from '../../src/components/organisms/RecoveryKitCard.js';
import { RelayAccountCard } from '../../src/components/organisms/RelayAccountCard.js';
import { RelayPolicyCard } from '../../src/components/organisms/RelayPolicyCard.js';
import { SharedSpacesCard } from '../../src/components/organisms/SharedSpacesCard.js';
import { TrustedDevicesCard } from '../../src/components/organisms/TrustedDevicesCard.js';
import { noticeFromError } from '../../src/core/notices.js';

export default function SyncAndBackupScreen(): React.ReactElement {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const [passphrase, setPassphrase] = useState<string>('');
  const [working, setWorking] = useState<boolean>(false);

  const unlocked = useMobileAppStore((s) => s.unlocked);
  const revision = useMobileAppStore((s) => s.revision);
  const syncState = useMobileAppStore((s) => s.syncState);
  const peerOnline = useMobileAppStore((s) => s.peerOnline);
  const disconnectRelay = useMobileAppStore((s) => s.disconnectRelay);
  const exportVaultBackup = useMobileAppStore((s) => s.exportVaultBackup);
  const importVaultBackup = useMobileAppStore((s) => s.importVaultBackup);
  const lockVault = useMobileAppStore((s) => s.lockVault);

  const handleExport = useCallback(async () => {
    if (passphrase.length < 8) {
      Alert.alert(t('sync.weakPassphraseTitle'), t('sync.weakPassphraseBody'));
      return;
    }
    setWorking(true);
    try {
      await exportVaultBackup(passphrase);
      setPassphrase('');
    } catch (err: unknown) {
      Alert.alert(t('sync.exportErrorTitle'), noticeText(noticeFromError(err, 'error.CRYPTO_ERROR')));
    } finally {
      setWorking(false);
    }
  }, [exportVaultBackup, noticeText, passphrase, t]);

  const handleImport = useCallback(async () => {
    if (passphrase.length < 8) {
      Alert.alert(t('sync.passphraseRequiredTitle'), t('sync.passphraseRequiredBody'));
      return;
    }
    setWorking(true);
    try {
      const count = await importVaultBackup(passphrase, 'merge');
      setPassphrase('');
      if (count > 0) {
        Alert.alert(t('sync.importedTitle'), t('sync.importedBody', { count }));
      }
    } catch (err: unknown) {
      Alert.alert(
        t('sync.importErrorTitle'),
        noticeText(noticeFromError(err, 'error.DECRYPTION_FAILED')),
      );
    } finally {
      setWorking(false);
    }
  }, [importVaultBackup, noticeText, passphrase, t]);

  const toggleLanguage = useCallback(() => {
    const next = i18n.language === 'es' ? 'en' : 'es';
    void i18n.changeLanguage(next);
  }, [i18n]);

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.heading}>{t('sync.title')}</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('sync.sessionCard')}</Text>
          <Text style={styles.metaText}>
            {t('sync.sessionStatus', {
              state: t(`status.${syncState}`),
              peer: peerOnline ? t('sync.peerOnline') : t('sync.peerOffline'),
              revision,
            })}
          </Text>
          <View style={styles.buttonStack}>
            <PrimaryButton
              label={t('sync.disconnect')}
              variant="secondary"
              disabled={syncState === 'disconnected'}
              onPress={disconnectRelay}
            />
          </View>
        </View>

        <TrustedDevicesCard />

        <LinkedPhonesCard />

        <SharedSpacesCard />

        <RecoveryKitCard />

        <OrganizationCard />

        <RelayPolicyCard />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('sync.backupTitle')}</Text>
          <TextInput
            value={passphrase}
            onChangeText={setPassphrase}
            placeholder={t('sync.passphrasePlaceholder')}
            placeholderTextColor={theme.colors.muted}
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
          />
          <View style={styles.buttonStack}>
            <PrimaryButton
              label={t('sync.exportCta')}
              disabled={!unlocked || working}
              onPress={() => void handleExport()}
            />
            <PrimaryButton
              label={t('sync.importCta')}
              variant="secondary"
              disabled={!unlocked || working}
              onPress={() => void handleImport()}
            />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('sync.languageLabel')}</Text>
          <PrimaryButton
            label={t('sync.languageCurrent', { language: i18n.language.toUpperCase() })}
            variant="secondary"
            onPress={toggleLanguage}
          />
        </View>

        <RelayAccountCard />

        <PrimaryButton
          label={t('sync.lockNow')}
          variant="danger"
          disabled={!unlocked}
          onPress={lockVault}
        />

        <Text style={styles.footer}>TapKeyPass v1.0 · Ing. Heri Espinosa</Text>
        {/* Licencia AGPL: quien recibe la app puede obtener su código fuente. */}
        <Text style={styles.footer}>{t('sync.licenseNotice')}</Text>
        <Text
          style={[styles.footer, styles.footerLink]}
          accessibilityRole="link"
          onPress={() => void Linking.openURL(PROJECT.SOURCE_URL)}
        >
          {t('sync.sourceCode')}
        </Text>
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
  scrollContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    paddingBottom: 40,
  },
  heading: {
    fontFamily: theme.fonts.display,
    color: theme.colors.ink,
    fontSize: 20,
  },
  card: {
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  cardTitle: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.ink,
    fontSize: 15,
  },
  metaText: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: 13,
  },
  input: {
    fontFamily: theme.fonts.regular,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    color: theme.colors.ink,
    paddingHorizontal: theme.spacing.md,
    height: 46,
    fontSize: 14,
  },
  buttonStack: {
    gap: theme.spacing.sm,
  },
  footer: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 8,
  },
  footerLink: {
    fontFamily: theme.fonts.semibold,
    color: theme.colors.brandInk,
    textDecorationLine: 'underline',
    minHeight: theme.touchTarget,
    textAlignVertical: 'center',
  },
});

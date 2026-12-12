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
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { MOBILE_TOKENS } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { noticeFromError } from '../../src/core/notices.js';

export default function SyncAndBackupScreen(): React.ReactElement {
  const { t, i18n } = useTranslation();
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

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('sync.backupTitle')}</Text>
          <TextInput
            value={passphrase}
            onChangeText={setPassphrase}
            placeholder={t('sync.passphrasePlaceholder')}
            placeholderTextColor={MOBILE_TOKENS.colors.muted}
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

        <PrimaryButton
          label={t('sync.lockNow')}
          variant="danger"
          disabled={!unlocked}
          onPress={lockVault}
        />

        <Text style={styles.footer}>TapKeyPass v1.0 · Ing. Heri Espinosa</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: MOBILE_TOKENS.colors.surface,
  },
  scrollContent: {
    padding: MOBILE_TOKENS.spacing.lg,
    gap: MOBILE_TOKENS.spacing.md,
    paddingBottom: 40,
  },
  heading: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 20,
    fontWeight: '800',
  },
  card: {
    backgroundColor: MOBILE_TOKENS.colors.panel,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.lg,
    padding: MOBILE_TOKENS.spacing.lg,
    gap: MOBILE_TOKENS.spacing.md,
  },
  cardTitle: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  metaText: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 13,
  },
  input: {
    backgroundColor: MOBILE_TOKENS.colors.surface,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.md,
    color: MOBILE_TOKENS.colors.ink,
    paddingHorizontal: MOBILE_TOKENS.spacing.md,
    height: 46,
    fontSize: 14,
  },
  buttonStack: {
    gap: MOBILE_TOKENS.spacing.sm,
  },
  footer: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 8,
  },
});

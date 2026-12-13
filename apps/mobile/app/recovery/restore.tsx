/**
 * Pantalla para restaurar la bóveda en un teléfono nuevo con el código de 24 palabras.
 * Autor: Ing. Heri Espinosa
 *
 * Pasos:
 * 1. El usuario escribe las 24 palabras (mayúsculas, acentos y comas no importan).
 * 2. El teléfono descarga el respaldo del relay, recupera la Clave Raíz y comprueba que la
 *    bóveda abre ANTES de instalarla.
 * 3. Si ya había una bóveda en este teléfono, pide confirmación explícita para reemplazarla.
 * 4. Vuelve a la pantalla de desbloqueo: se abre con la biometría de este teléfono.
 */

import { TapKeyPassError } from '@tapkeypass/shared-types';
import { router } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { noticeFromError } from '../../src/core/notices.js';

export default function RestoreFromRecoveryScreen(): React.ReactElement {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const restoreFromRecovery = useMobileAppStore((s) => s.restoreFromRecovery);
  const [input, setInput] = useState<string>('');
  const [working, setWorking] = useState<boolean>(false);

  const run = useCallback(
    async (overwrite: boolean) => {
      setWorking(true);
      try {
        await restoreFromRecovery(input, overwrite);
        setInput('');
        router.back();
      } catch (err: unknown) {
        if (err instanceof TapKeyPassError && err.code === 'RECOVERY_OVERWRITE_REQUIRED') {
          Alert.alert(t('restore.overwriteTitle'), t('restore.overwriteBody'), [
            { text: t('detail.cancel'), style: 'cancel' },
            { text: t('restore.overwriteConfirm'), style: 'destructive', onPress: () => void run(true) },
          ]);
          return;
        }
        Alert.alert(t('restore.errorTitle'), noticeText(noticeFromError(err, 'relay.unreachable')));
      } finally {
        setWorking(false);
      }
    },
    [input, noticeText, restoreFromRecovery, t],
  );

  const wordCount = input.trim().split(/[\s,]+/).filter((word) => word.length > 0).length;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.body}>{t('restore.intro')}</Text>
        <TextInput
          value={input}
          onChangeText={setInput}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('restore.placeholder')}
          accessibilityLabel={t('restore.inputLabel')}
          style={styles.input}
        />
        <Text style={styles.counter} accessibilityLiveRegion="polite">
          {t('restore.counter', { count: wordCount })}
        </Text>
        <View style={styles.actions}>
          <PrimaryButton label={t('restore.cta')} disabled={wordCount !== 24 || working} onPress={() => void run(false)} />
        </View>
        <Text style={styles.hint}>{t('restore.privacy')}</Text>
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
      gap: theme.spacing.md,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: 14,
      lineHeight: 20,
    },
    input: {
      fontFamily: theme.fonts.mono,
      backgroundColor: theme.colors.panel,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.md,
      color: theme.colors.ink,
      padding: theme.spacing.md,
      minHeight: 180,
      fontSize: 15,
      textAlignVertical: 'top',
    },
    counter: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.muted,
      fontSize: 13,
    },
    actions: {
      gap: theme.spacing.sm,
    },
    hint: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: 12,
      lineHeight: 18,
    },
  });

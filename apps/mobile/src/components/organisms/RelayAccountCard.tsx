/**
 * Organismo: borrar los datos de este teléfono en el relay (pestaña Sincronía).
 * Autor: Ing. Heri Espinosa
 *
 * Cumple el requisito de Google Play y la App Store: quien crea una cuenta debe poder borrarla
 * desde la app. Flujo:
 * 1. La persona pulsa «Borrar mis datos del relay» y lee qué se borra y qué no.
 * 2. Confirma en el diálogo y después con biometría.
 * 3. El teléfono borra el respaldo en línea, avisa a sus navegadores y teléfonos vinculados y
 *    pide a cada relay que lo olvide. La bóveda del teléfono sigue intacta.
 * El resultado aparece en el aviso general de la app.
 */

import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

export const RelayAccountCard: React.FC = () => {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const eraseRelayAccount = useMobileAppStore((s) => s.eraseRelayAccount);
  const [working, setWorking] = useState<boolean>(false);

  const erase = useCallback(async () => {
    setWorking(true);
    try {
      await eraseRelayAccount();
    } catch {
      // El almacén ya mostró el aviso con la causa.
    } finally {
      setWorking(false);
    }
  }, [eraseRelayAccount]);

  const confirm = useCallback(() => {
    Alert.alert(t('relayAccount.confirmTitle'), t('relayAccount.confirmBody'), [
      { text: t('relayAccount.cancel'), style: 'cancel' },
      { text: t('relayAccount.confirmCta'), style: 'destructive', onPress: () => void erase() },
    ]);
  }, [erase, t]);

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {t('relayAccount.title')}
      </Text>
      <Text style={styles.body}>{t('relayAccount.body')}</Text>
      <Text style={styles.body}>{t('relayAccount.keeps')}</Text>
      <PrimaryButton
        label={working ? t('relayAccount.working') : t('relayAccount.cta')}
        variant="danger"
        disabled={!unlocked || working}
        onPress={confirm}
      />
    </View>
  );
};

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.colors.panel,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.lg,
      padding: theme.spacing.lg,
      gap: theme.spacing.md,
    },
    title: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.ink,
      fontSize: 15,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: 13,
      lineHeight: 19,
    },
  });

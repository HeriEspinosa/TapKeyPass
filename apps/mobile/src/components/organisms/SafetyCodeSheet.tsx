/**
 * Organismo modal de verificación del código de seguridad (ceremonia de confianza).
 * Autor: Ing. Heri Espinosa
 *
 * Aparece cuando un navegador recién vinculado por QR envía su identidad. El usuario compara
 * los 6 grupos de 5 dígitos con la ventana de la extensión y decide aquí, en el teléfono:
 * - «Los códigos coinciden» → el navegador queda de confianza y se reconectará sin QR.
 * - «No coinciden» → posible intermediario: se corta la sesión.
 */

import { Fingerprint } from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

export function SafetyCodeSheet(): React.ReactElement | null {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const request = useMobileAppStore((s) => s.trustRequest);
  const confirmTrust = useMobileAppStore((s) => s.confirmTrust);

  if (!request) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => void confirmTrust(false)}
      accessibilityViewIsModal
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityRole="alert">
          <View style={styles.titleRow}>
            <Fingerprint size={22} color={theme.colors.warningInk} />
            <Text style={styles.title}>{t('trust.title')}</Text>
          </View>
          <Text style={styles.body}>{t('trust.body', { device: request.label })}</Text>
          <Text
            style={styles.code}
            accessibilityLabel={t('trust.codeA11y', { code: request.safetyCode })}
            selectable={false}
          >
            {request.safetyCode}
          </Text>
          <Text style={styles.hint}>{t('trust.hint')}</Text>
          <View style={styles.actions}>
            <PrimaryButton label={t('trust.match')} onPress={() => void confirmTrust(true)} />
            <PrimaryButton label={t('trust.mismatch')} variant="danger" onPress={() => void confirmTrust(false)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      // Velo oscuro en ambos esquemas: Pino (tinta del QR, igual en claro y oscuro) al 70 %.
      backgroundColor: `${theme.colors.qrInk}B3`,
    },
    sheet: {
      backgroundColor: theme.colors.panel,
      borderTopLeftRadius: theme.radius.xl,
      borderTopRightRadius: theme.radius.xl,
      borderColor: theme.colors.warning,
      borderTopWidth: 2,
      padding: theme.spacing.xl,
      gap: theme.spacing.md,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    title: {
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: theme.fontSize.xl,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
      lineHeight: 22,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: theme.fontSize.xxl,
      letterSpacing: 2,
      textAlign: 'center',
      paddingVertical: theme.spacing.md,
      backgroundColor: theme.colors.warningSoft,
      borderRadius: theme.radius.lg,
    },
    hint: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      lineHeight: 19,
    },
    actions: {
      gap: theme.spacing.sm,
      marginTop: theme.spacing.sm,
    },
  });

/**
 * Organismo «Teléfonos vinculados»: otros teléfonos con la misma bóveda.
 * Autor: Ing. Heri Espinosa
 *
 * - «Vincular otro teléfono» abre el QR de este teléfono (`/sync/card?purpose=link`).
 * - «Unirme a una bóveda existente» explica que hay que escanear el QR del otro teléfono con
 *   la pestaña Escáner (el escáner reconoce la tarjeta y abre `/sync/join`).
 * - Desvincular pide confirmación: ese teléfono deja de recibir cambios y las claves rotan.
 */

import { router } from 'expo-router';
import { Smartphone } from 'lucide-react-native';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useNoticeText } from '../../common/hooks/use-notice-text.js';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { noticeFromError } from '../../core/notices.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

export function LinkedPhonesCard(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const phones = useMobileAppStore((s) => s.syncOverview?.linkedPhones ?? []);
  const unlinkPhone = useMobileAppStore((s) => s.unlinkPhone);

  const handleUnlink = useCallback(
    (deviceId: string, label: string) => {
      Alert.alert(t('link.unlinkTitle', { device: label }), t('link.unlinkBody'), [
        { text: t('link.cancel'), style: 'cancel' },
        {
          text: t('link.unlinkConfirm'),
          style: 'destructive',
          onPress: () => {
            unlinkPhone(deviceId).catch((err: unknown) => {
              Alert.alert(t('link.unlinkTitle', { device: label }), noticeText(noticeFromError(err, 'relay.unreachable')));
            });
          },
        },
      ]);
    },
    [noticeText, t, unlinkPhone],
  );

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('link.cardTitle')}</Text>
      <Text style={styles.meta}>{t('link.intro')}</Text>
      {phones.length === 0 ? <Text style={styles.meta}>{t('link.empty')}</Text> : null}
      {phones.map((phone) => (
        <View key={phone.deviceId} style={styles.row}>
          <View style={styles.rowHeader}>
            <Smartphone size={18} color={theme.colors.brandInk} />
            <Text style={styles.label}>{phone.label}</Text>
          </View>
          <Text style={styles.code} accessibilityLabel={t('trust.codeA11y', { code: phone.safetyCode })}>
            {phone.safetyCode}
          </Text>
          <PrimaryButton
            label={t('link.unlink')}
            variant="danger"
            disabled={!unlocked}
            onPress={() => handleUnlink(phone.deviceId, phone.label)}
          />
        </View>
      ))}
      <View style={styles.actions}>
        <PrimaryButton
          label={t('link.addPhone')}
          disabled={!unlocked}
          onPress={() => router.push({ pathname: '/sync/card', params: { purpose: 'link' } })}
        />
        <PrimaryButton
          label={t('link.joinExisting')}
          variant="secondary"
          disabled={!unlocked}
          onPress={() => Alert.alert(t('link.joinExisting'), t('link.joinHint'), [
            { text: t('link.cancel'), style: 'cancel' },
            { text: t('members.openScanner'), onPress: () => router.navigate('/(tabs)/scanner') },
          ])}
        />
      </View>
    </View>
  );
}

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
      fontSize: theme.fontSize.lg,
    },
    meta: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
    },
    row: {
      gap: theme.spacing.xs,
      paddingTop: theme.spacing.sm,
      borderTopColor: theme.colors.border,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    rowHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    label: {
      flex: 1,
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.muted,
      fontSize: theme.fontSize.xs,
      letterSpacing: 1,
    },
    actions: {
      gap: theme.spacing.sm,
    },
  });

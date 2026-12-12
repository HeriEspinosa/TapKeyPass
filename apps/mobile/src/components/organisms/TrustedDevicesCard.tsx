/**
 * Organismo «Navegadores de confianza»: lista, conexión manual y revocación.
 * Autor: Ing. Heri Espinosa
 *
 * Revocar borra el vínculo en el teléfono y, si el navegador está conectado, se lo avisa para
 * que también lo olvide. Después ese navegador tendrá que volver a escanear un QR.
 */

import type { TrustedDeviceRecord } from '@tapkeypass/shared-types';
import { BadgeCheck, Monitor } from 'lucide-react-native';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

function DeviceRow({ device }: { readonly device: TrustedDeviceRecord }): React.ReactElement {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const connected = useMobileAppStore((s) => s.connectedTrustedId === device.deviceId);
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const connectTrustedDevice = useMobileAppStore((s) => s.connectTrustedDevice);
  const revokeTrustedDevice = useMobileAppStore((s) => s.revokeTrustedDevice);

  const lastSeen = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    device.lastSeenAt,
  );

  const handleRevoke = useCallback(() => {
    Alert.alert(t('devices.revokeTitle', { device: device.label }), t('devices.revokeBody'), [
      { text: t('devices.cancel'), style: 'cancel' },
      {
        text: t('devices.revokeConfirm'),
        style: 'destructive',
        onPress: () => void revokeTrustedDevice(device.deviceId),
      },
    ]);
  }, [device.deviceId, device.label, revokeTrustedDevice, t]);

  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <Monitor size={18} color={theme.colors.brandInk} />
        <Text style={styles.label}>{device.label}</Text>
        {connected ? (
          <View style={styles.badge} accessibilityLabel={t('devices.connected')}>
            <BadgeCheck size={14} color={theme.colors.successInk} />
            <Text style={styles.badgeText}>{t('devices.connected')}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.meta}>{t('devices.lastSeen', { date: lastSeen })}</Text>
      <Text style={styles.code} accessibilityLabel={t('trust.codeA11y', { code: device.safetyCode })}>
        {device.safetyCode}
      </Text>
      <View style={styles.actions}>
        {!connected ? (
          <PrimaryButton
            label={t('devices.connect')}
            variant="secondary"
            disabled={!unlocked}
            onPress={() => void connectTrustedDevice(device.deviceId)}
          />
        ) : null}
        <PrimaryButton label={t('devices.revoke')} variant="danger" onPress={handleRevoke} />
      </View>
    </View>
  );
}

export function TrustedDevicesCard(): React.ReactElement {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const devices = useMobileAppStore((s) => s.trustedDevices);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('devices.title')}</Text>
      {devices.length === 0 ? (
        <Text style={styles.meta}>{t('devices.empty')}</Text>
      ) : (
        devices.map((device) => <DeviceRow key={device.deviceId} device={device} />)
      )}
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
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: theme.colors.successSoft,
      borderRadius: theme.radius.full,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: 2,
    },
    badgeText: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.successInk,
      fontSize: theme.fontSize.xs,
    },
    meta: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.muted,
      fontSize: theme.fontSize.xs,
      letterSpacing: 1,
    },
    actions: {
      gap: theme.spacing.sm,
      marginTop: theme.spacing.xs,
    },
  });

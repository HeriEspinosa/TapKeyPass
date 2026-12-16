/**
 * Organismo: políticas del relay de la empresa (pestaña Sincronía).
 * Autor: Ing. Heri Espinosa
 *
 * Fase 7a. Solo aparece si el relay de la app publica políticas y el teléfono ya usa ese relay.
 * Muestra, en lenguaje llano, qué exige la empresa: plan, cifrado ML-KEM-1024 obligatorio,
 * aprobación de dispositivos nuevos, redes permitidas, franja horaria y bloqueo automático.
 * Es informativo: las reglas las hace cumplir el relay y el teléfono solo endurece las suyas.
 */

import type { RelayPolicyDocument, Weekday } from '@tapkeypass/shared-types';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { effectiveAutoLockMs } from '../../core/relay-policy.js';

interface PolicyRow {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

function usePolicyRows(policy: RelayPolicyDocument): PolicyRow[] {
  const { t } = useTranslation();
  const yesNo = (value: boolean): string => (value ? t('relayPolicy.yes') : t('relayPolicy.no'));
  const days = (list: readonly Weekday[]): string => list.map((day) => t(`relayPolicy.days.${day}`)).join(', ');

  return [
    { key: 'plan', label: t('relayPolicy.plan'), value: t(`relayPolicy.plans.${policy.plan}`) },
    { key: 'kem', label: t('relayPolicy.requireKem1024'), value: yesNo(policy.requireKem1024) },
    { key: 'approval', label: t('relayPolicy.deviceApproval'), value: yesNo(policy.deviceApproval) },
    { key: 'network', label: t('relayPolicy.networkRestricted'), value: yesNo(policy.networkRestricted) },
    {
      key: 'hours',
      label: t('relayPolicy.accessHours'),
      value: policy.accessHours
        ? t('relayPolicy.accessHoursValue', {
            start: policy.accessHours.start,
            end: policy.accessHours.end,
            timeZone: policy.accessHours.timeZone,
            days: days(policy.accessHours.days),
          })
        : t('relayPolicy.anyTime'),
    },
    {
      key: 'autoLock',
      label: t('relayPolicy.autoLock'),
      value: t('relayPolicy.seconds', { count: Math.round(effectiveAutoLockMs(policy) / 1000) }),
    },
  ];
}

const PolicyRows: React.FC<{ readonly policy: RelayPolicyDocument }> = ({ policy }) => {
  const styles = useThemedStyles(createStyles);
  const rows = usePolicyRows(policy);
  return (
    <>
      {rows.map((row) => (
        <View
          key={row.key}
          style={styles.row}
          accessible
          accessibilityLabel={`${row.label}: ${row.value}`}
        >
          <Text style={styles.label}>{row.label}</Text>
          <Text style={styles.value}>{row.value}</Text>
        </View>
      ))}
    </>
  );
};

export const RelayPolicyCard: React.FC = () => {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const policy = useMobileAppStore((s) => s.relayPolicy);

  if (!policy) {
    return null;
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {t('relayPolicy.title')}
      </Text>
      <Text style={styles.body}>{t('relayPolicy.intro')}</Text>
      <PolicyRows policy={policy} />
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
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: theme.spacing.md,
    },
    label: {
      flex: 1,
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: 12,
    },
    value: {
      flex: 1,
      textAlign: 'right',
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: 13,
    },
  });

/**
 * Molécula de visualización de código 2FA TOTP en vivo con barra regresiva de 30 s.
 * Autor: Ing. Heri Espinosa
 */

import { generateTotpToken } from '@tapkeypass/shared-crypto';
import type { TotpConfig } from '@tapkeypass/shared-types';
import { ShieldCheck } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';

interface TotpCodeCardProps {
  readonly config: TotpConfig;
}

function formatCodeGroups(code: string): string {
  return code.length === 6
    ? `${code.slice(0, 3)} ${code.slice(3)}`
    : `${code.slice(0, 4)} ${code.slice(4)}`;
}

export const TotpCodeCard: React.FC<TotpCodeCardProps> = React.memo(({ config }) => {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [snapshot, setSnapshot] = useState(() => generateTotpToken(config));

  useEffect(() => {
    setSnapshot(generateTotpToken(config));
    const timer = setInterval(() => {
      setSnapshot(generateTotpToken(config));
    }, 1_000);
    return () => clearInterval(timer);
  }, [config]);

  const widthPercent = `${Math.max(0, Math.min(100, Math.round(snapshot.progressRatio * 100)))}%` as const;
  const urgent = snapshot.remainingSeconds <= 5;

  return (
    <View
      accessible
      accessibilityLabel={t('totp.a11yLabel', {
        code: snapshot.code,
        seconds: snapshot.remainingSeconds,
      })}
      style={styles.card}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <ShieldCheck size={16} color={theme.colors.brandInk} />
          <Text style={styles.title}>{t('totp.title', { algorithm: config.algorithm })}</Text>
        </View>
        <Text style={[styles.timerText, urgent && styles.timerUrgent]}>
          {snapshot.remainingSeconds}s
        </Text>
      </View>

      <Text style={styles.code} selectable>
        {formatCodeGroups(snapshot.code)}
      </Text>

      <View style={styles.track}>
        <View
          style={[
            styles.bar,
            { width: widthPercent },
            urgent && styles.barUrgent,
          ]}
        />
      </View>
    </View>
  );
});

TotpCodeCard.displayName = 'TotpCodeCard';

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
  card: {
    backgroundColor: theme.colors.panelElevated,
    borderColor: theme.colors.brand,
    borderWidth: 1,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: theme.colors.brandInk,
    fontSize: 12,
    fontWeight: '700',
  },
  timerText: {
    color: theme.colors.brandInk,
    fontSize: 13,
    fontWeight: '800',
  },
  timerUrgent: {
    color: theme.colors.dangerInk,
  },
  code: {
    color: theme.colors.ink,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 4,
    textAlign: 'center',
    paddingVertical: 4,
  },
  track: {
    height: 6,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
  },
  bar: {
    height: '100%',
    backgroundColor: theme.colors.brand,
    borderRadius: theme.radius.full,
  },
  barUrgent: {
    backgroundColor: theme.colors.danger,
  },
});

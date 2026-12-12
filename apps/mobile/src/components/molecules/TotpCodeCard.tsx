/**
 * Molécula de visualización de código 2FA TOTP en vivo con barra regresiva de 30 s.
 * Autor: Ing. Heri Espinosa
 *
 * El código no es seleccionable: se copia con el botón dedicado, que borra el portapapeles a
 * los 30 s (así no queda un código o secreto olvidado en el portapapeles del sistema).
 */

import { generateTotpToken } from '@tapkeypass/shared-crypto';
import type { TotpConfig } from '@tapkeypass/shared-types';
import { Copy, ShieldCheck } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';

interface TotpCodeCardProps {
  readonly config: TotpConfig;
  /** Copia el código vigente con borrado automático del portapapeles. */
  readonly onCopy?: (code: string) => void;
}

function formatCodeGroups(code: string): string {
  return code.length === 6
    ? `${code.slice(0, 3)} ${code.slice(3)}`
    : `${code.slice(0, 4)} ${code.slice(4)}`;
}

export const TotpCodeCard: React.FC<TotpCodeCardProps> = React.memo(({ config, onCopy }) => {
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
    <View style={styles.card}>
      <View
        accessible
        accessibilityLabel={t('totp.a11yLabel', {
          code: snapshot.code,
          seconds: snapshot.remainingSeconds,
        })}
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

        <Text style={styles.code} selectable={false}>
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

      {onCopy ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('privacy.copyCode')}
          onPress={() => onCopy(snapshot.code)}
          style={({ pressed }) => [styles.copyButton, pressed && styles.copyPressed]}
        >
          <Copy size={16} color={theme.colors.brandInk} />
          <Text style={styles.copyText}>{t('privacy.copyCode')}</Text>
        </Pressable>
      ) : null}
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
    fontFamily: theme.fonts.bold,
    color: theme.colors.brandInk,
    fontSize: 12,
  },
  timerText: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.brandInk,
    fontSize: 13,
  },
  timerUrgent: {
    color: theme.colors.dangerInk,
  },
  code: {
    fontFamily: theme.fonts.mono,
    color: theme.colors.ink,
    fontSize: 30,
    letterSpacing: 4,
    textAlign: 'center',
    paddingVertical: 4,
  },
  copyButton: {
    minHeight: theme.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radius.md,
    borderColor: theme.colors.border,
    borderWidth: 1,
    marginTop: theme.spacing.sm,
  },
  copyPressed: {
    opacity: 0.8,
  },
  copyText: {
    fontFamily: theme.fonts.semibold,
    color: theme.colors.brandInk,
    fontSize: theme.fontSize.sm,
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

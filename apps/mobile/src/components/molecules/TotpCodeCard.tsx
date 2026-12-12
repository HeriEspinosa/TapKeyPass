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
import { MOBILE_TOKENS } from '../../common/tokens.js';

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
          <ShieldCheck size={16} color="#5EEAD4" />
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

const styles = StyleSheet.create({
  card: {
    backgroundColor: MOBILE_TOKENS.colors.panelElevated,
    borderColor: MOBILE_TOKENS.colors.brand,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.lg,
    padding: MOBILE_TOKENS.spacing.lg,
    gap: MOBILE_TOKENS.spacing.sm,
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
    color: '#99F6E4',
    fontSize: 12,
    fontWeight: '700',
  },
  timerText: {
    color: '#5EEAD4',
    fontSize: 13,
    fontWeight: '800',
  },
  timerUrgent: {
    color: '#FCA5A5',
  },
  code: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 4,
    textAlign: 'center',
    paddingVertical: 4,
  },
  track: {
    height: 6,
    borderRadius: MOBILE_TOKENS.radius.full,
    backgroundColor: MOBILE_TOKENS.colors.surface,
    overflow: 'hidden',
  },
  bar: {
    height: '100%',
    backgroundColor: MOBILE_TOKENS.colors.brand,
    borderRadius: MOBILE_TOKENS.radius.full,
  },
  barUrgent: {
    backgroundColor: MOBILE_TOKENS.colors.danger,
  },
});

/**
 * Pestaña "Salud": revisión de la bóveda hecha por completo en el teléfono.
 * Autor: Ing. Heri Espinosa
 *
 * Muestra:
 * - Una puntuación de 0 a 100 con su banda (excelente, buena, mejorable, en riesgo).
 * - Las acciones sugeridas, de la más grave a la menos grave, con las cuentas afectadas.
 * - Una consulta opcional de filtraciones: solo se inicia si el usuario la pide y solo envía
 *   un prefijo de 5 caracteres del hash de cada contraseña (anonimato k).
 */

import { isLoginItem, type LoginItem } from '@tapkeypass/shared-types';
import { router } from 'expo-router';
import { Activity } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import type { HealthSeverity } from '../../src/core/vault-health.js';

const MAX_LISTED_ACCOUNTS = 5;

type ScoreBand = 'excellent' | 'good' | 'fair' | 'poor';

function scoreBand(score: number): ScoreBand {
  if (score >= 90) {
    return 'excellent';
  }
  if (score >= 70) {
    return 'good';
  }
  if (score >= 50) {
    return 'fair';
  }
  return 'poor';
}

export default function VaultHealthScreen(): React.ReactElement {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const items = useMobileAppStore((s) => s.items);
  const evaluateHealth = useMobileAppStore((s) => s.evaluateHealth);
  const checkBreaches = useMobileAppStore((s) => s.checkBreaches);
  const breachScan = useMobileAppStore((s) => s.breachScan);
  const statusBanner = useMobileAppStore((s) => s.statusBanner);

  // El informe se recalcula cada vez que cambia la bóveda.
  const report = useMemo(() => (unlocked ? evaluateHealth(items) : null), [evaluateHealth, items, unlocked]);
  const loginsById = useMemo(
    () => new Map<string, LoginItem>(items.filter(isLoginItem).map((login) => [login.id, login])),
    [items],
  );

  const severityStyle = (severity: HealthSeverity) =>
    severity === 'critical' || severity === 'high' ? styles.badgeDanger : styles.badgeWarning;

  if (!unlocked || !report) {
    return (
      <SafeAreaView style={styles.centered}>
        <Text style={styles.muted}>{t('health.locked')}</Text>
      </SafeAreaView>
    );
  }

  const band = scoreBand(report.score);

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View
          style={styles.scoreCard}
          accessible
          accessibilityLabel={t('health.scoreA11y', { score: report.score, band: t(`health.bands.${band}`) })}
        >
          <View style={styles.scoreRow}>
            <Activity size={28} color={theme.colors.brandInk} />
            <Text style={styles.scoreValue}>{report.score}</Text>
            <Text style={styles.scoreMax}>/100</Text>
          </View>
          <Text style={styles.scoreBand}>{t(`health.bands.${band}`)}</Text>
          <View style={styles.meterTrack}>
            <View style={[styles.meterFill, { width: `${report.score}%` }]} />
          </View>
          <Text style={styles.muted}>{t('health.summary', { count: report.loginCount })}</Text>
        </View>

        {report.loginCount > 0 && report.actions.length === 0 ? (
          <Text style={styles.allGood}>{t('health.allGood')}</Text>
        ) : null}

        {report.actions.map((action) => {
          const listed = action.itemIds.slice(0, MAX_LISTED_ACCOUNTS);
          const remaining = action.itemIds.length - listed.length;
          return (
            <View key={action.kind} style={styles.actionCard}>
              <View style={styles.actionHeader}>
                <Text style={[styles.badge, severityStyle(action.severity)]}>
                  {t(`health.severity.${action.severity}`)}
                </Text>
                <Text style={styles.actionTitle}>
                  {t(`health.issues.${action.kind}.title`, { count: action.itemIds.length })}
                </Text>
              </View>
              <Text style={styles.actionBody}>{t(`health.issues.${action.kind}.action`)}</Text>
              {listed.map((itemId) => {
                const login = loginsById.get(itemId);
                if (!login) {
                  return null;
                }
                return (
                  <Pressable
                    key={itemId}
                    accessibilityRole="button"
                    accessibilityHint={t('health.openAccountHint')}
                    onPress={() => router.push({ pathname: '/credential/[id]', params: { id: itemId } })}
                    style={styles.accountRow}
                  >
                    <Text style={styles.accountName} numberOfLines={1}>
                      {login.serviceName}
                    </Text>
                    <Text style={styles.accountUser} numberOfLines={1}>
                      {login.username}
                    </Text>
                  </Pressable>
                );
              })}
              {remaining > 0 ? <Text style={styles.muted}>{t('health.andMore', { count: remaining })}</Text> : null}
            </View>
          );
        })}

        <View style={styles.breachCard}>
          <Text style={styles.actionTitle}>{t('health.breach.title')}</Text>
          <Text style={styles.actionBody}>{t('health.breach.explainer')}</Text>
          <Text style={styles.muted}>
            {report.oldestBreachCheck
              ? t('health.breach.lastCheck', {
                  date: new Date(report.oldestBreachCheck).toLocaleDateString(i18n.language),
                })
              : t('health.breach.never')}
          </Text>
          <PrimaryButton
            label={
              breachScan.running
                ? t('health.breach.running', { done: breachScan.done, total: breachScan.total })
                : t('health.breach.cta')
            }
            variant="secondary"
            disabled={breachScan.running || report.loginCount === 0}
            onPress={() => void checkBreaches()}
          />
          {statusBanner && statusBanner.code.startsWith('breach.') ? (
            <Text style={styles.muted} accessibilityLiveRegion="polite">
              {noticeText(statusBanner)}
            </Text>
          ) : null}
        </View>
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
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: theme.spacing.xl,
      backgroundColor: theme.colors.surface,
    },
    content: {
      padding: theme.spacing.lg,
      gap: theme.spacing.md,
      paddingBottom: 40,
    },
    scoreCard: {
      padding: theme.spacing.lg,
      gap: theme.spacing.sm,
      borderRadius: theme.radius.lg,
      backgroundColor: theme.colors.panel,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    scoreRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: theme.spacing.sm,
    },
    scoreValue: {
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: 48,
    },
    scoreMax: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: 18,
    },
    scoreBand: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.brandInk,
      fontSize: 16,
    },
    meterTrack: {
      height: 10,
      borderRadius: 5,
      overflow: 'hidden',
      backgroundColor: theme.colors.border,
    },
    meterFill: {
      height: 10,
      borderRadius: 5,
      backgroundColor: theme.colors.brand,
    },
    muted: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: 13,
    },
    allGood: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.successInk,
      fontSize: 14,
    },
    actionCard: {
      padding: theme.spacing.lg,
      gap: theme.spacing.sm,
      borderRadius: theme.radius.lg,
      backgroundColor: theme.colors.panel,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    actionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      flexWrap: 'wrap',
    },
    badge: {
      fontFamily: theme.fonts.bold,
      fontSize: 11,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: theme.radius.sm,
      overflow: 'hidden',
    },
    badgeDanger: {
      color: theme.colors.dangerInk,
      backgroundColor: theme.colors.dangerSoft,
    },
    badgeWarning: {
      color: theme.colors.warningInk,
      backgroundColor: theme.colors.warningSoft,
    },
    actionTitle: {
      flexShrink: 1,
      fontFamily: theme.fonts.bold,
      color: theme.colors.ink,
      fontSize: 15,
    },
    actionBody: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: 13,
      lineHeight: 19,
    },
    accountRow: {
      minHeight: 44,
      justifyContent: 'center',
      paddingVertical: 6,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    accountName: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: 14,
    },
    accountUser: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: 12,
    },
    breachCard: {
      padding: theme.spacing.lg,
      gap: theme.spacing.sm,
      borderRadius: theme.radius.lg,
      backgroundColor: theme.colors.panelElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
  });

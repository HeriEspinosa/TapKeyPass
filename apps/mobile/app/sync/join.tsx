/**
 * Pantalla «Unirme a una bóveda»: se abre al escanear la tarjeta `link` de otro teléfono.
 * Autor: Ing. Heri Espinosa
 *
 * 1. Muestra de quién es la bóveda y avisa si este teléfono ya tiene elementos (se reemplazarán).
 * 2. Al unirse, muestra el código de seguridad que debe coincidir con el del otro teléfono.
 * 3. Revisa el buzón cada 3 segundos hasta que llega la bóveda.
 */

import { parseContactUri } from '@tapkeypass/shared-crypto';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { createNotice, noticeFromError, type AppNotice } from '../../src/core/notices.js';

const POLL_INTERVAL_MS = 3_000;

export default function JoinVaultScreen(): React.ReactElement {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const { uri } = useLocalSearchParams<{ uri?: string }>();
  const itemCount = useMobileAppStore((s) => s.items.length);
  const joining = useMobileAppStore((s) => s.syncOverview?.joining ?? null);
  const linkedCount = useMobileAppStore((s) => s.syncOverview?.linkedPhones.length ?? 0);
  const joinVaultFromCard = useMobileAppStore((s) => s.joinVaultFromCard);
  const syncMailbox = useMobileAppStore((s) => s.syncMailbox);

  const [started, setStarted] = useState<{ label: string; safetyCode: string } | null>(null);
  const [error, setError] = useState<AppNotice | null>(null);
  const [working, setWorking] = useState<boolean>(false);

  const ownerLabel = useMemo(() => {
    try {
      return parseContactUri(uri ?? '', Date.now(), 'link').label;
    } catch {
      return null;
    }
  }, [uri]);

  const done = started !== null && joining === null && linkedCount > 0;

  useEffect(() => {
    if (!started || done) {
      return undefined;
    }
    const timer = setInterval(() => void syncMailbox(), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [done, started, syncMailbox]);

  const handleJoin = useCallback(async () => {
    setWorking(true);
    setError(null);
    try {
      setStarted(await joinVaultFromCard(uri ?? '', itemCount > 0));
    } catch (err: unknown) {
      setError(noticeFromError(err, 'relay.unreachable'));
    } finally {
      setWorking(false);
    }
  }, [itemCount, joinVaultFromCard, uri]);

  const invalid = ownerLabel === null ? createNotice('error.CONTACT_CARD_INVALID') : null;
  const shownError = error ?? invalid;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t('link.joinTitle') }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          {done ? (
            <>
              <Text style={styles.title} accessibilityLiveRegion="polite">
                {t('link.joinDone')}
              </Text>
              <PrimaryButton label={t('link.close')} onPress={() => router.navigate('/(tabs)')} />
            </>
          ) : started ? (
            <>
              <Text style={styles.body}>{t('link.joinCompare', { device: started.label })}</Text>
              <Text style={styles.code} accessibilityLabel={t('trust.codeA11y', { code: started.safetyCode })}>
                {started.safetyCode}
              </Text>
              <Text style={styles.meta} accessibilityLiveRegion="polite">
                {t('link.joinWaiting', { device: started.label })}
              </Text>
              <PrimaryButton label={t('link.cancel')} variant="secondary" onPress={() => router.back()} />
            </>
          ) : (
            <>
              {ownerLabel ? <Text style={styles.body}>{t('link.joinBody', { device: ownerLabel })}</Text> : null}
              {itemCount > 0 ? <Text style={styles.warning}>{t('link.joinOverwrite')}</Text> : null}
              {shownError ? (
                <Text style={styles.warning} accessibilityRole="alert">
                  {noticeText(shownError)}
                </Text>
              ) : null}
              <PrimaryButton
                label={t(itemCount > 0 ? 'link.joinOverwriteCta' : 'link.joinCta')}
                variant={itemCount > 0 ? 'danger' : 'primary'}
                disabled={working || ownerLabel === null}
                onPress={() => void handleJoin()}
              />
              <PrimaryButton label={t('link.cancel')} variant="secondary" onPress={() => router.back()} />
            </>
          )}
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
    content: {
      padding: theme.spacing.lg,
    },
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
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
    },
    warning: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.dangerInk,
      fontSize: theme.fontSize.sm,
    },
    meta: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: theme.fontSize.lg,
      letterSpacing: 1,
      textAlign: 'center',
    },
  });

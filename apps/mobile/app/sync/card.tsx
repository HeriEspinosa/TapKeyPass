/**
 * Pantalla «QR de este teléfono» para vincular otro teléfono (`purpose=link`) o para recibir un
 * espacio compartido (`purpose=share`).
 * Autor: Ing. Heri Espinosa
 *
 * Mientras está abierta, revisa el buzón cada 3 segundos:
 * - `link`: cuando el teléfono nuevo escribe, muestra su código de seguridad y pide aprobar
 *   (con biometría). Al aprobar, se le envía la bóveda cifrada.
 * - `share`: las invitaciones que lleguen aparecen aquí mismo para aceptarlas o rechazarlas.
 * Al salir, el código del QR se descarta.
 */

import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { ContactQrCode } from '../../src/components/molecules/ContactQrCode.js';
import { SharedSpacesCard } from '../../src/components/organisms/SharedSpacesCard.js';
import { noticeFromError } from '../../src/core/notices.js';

const POLL_INTERVAL_MS = 3_000;
const QR_SIZE = 260;

interface ShownCard {
  readonly uri: string;
  readonly code: string;
  readonly expiresAt: number;
}

export default function ContactCardScreen(): React.ReactElement {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const params = useLocalSearchParams<{ purpose?: string }>();
  const purpose = params.purpose === 'share' ? 'share' : 'link';

  const createContactCard = useMobileAppStore((s) => s.createContactCard);
  const discardContactCard = useMobileAppStore((s) => s.discardContactCard);
  const syncMailbox = useMobileAppStore((s) => s.syncMailbox);
  const answerLinkRequest = useMobileAppStore((s) => s.answerLinkRequest);
  const linkRequest = useMobileAppStore((s) => s.syncOverview?.linkRequests[0] ?? null);

  const [card, setCard] = useState<ShownCard | null>(null);
  const [now, setNow] = useState<number>(Date.now());
  const [working, setWorking] = useState<boolean>(false);
  const [linkedLabel, setLinkedLabel] = useState<string | null>(null);

  const generate = useCallback(async () => {
    try {
      setCard(await createContactCard(purpose));
    } catch (err: unknown) {
      Alert.alert(t(purpose === 'link' ? 'link.showTitle' : 'share.receiveTitle'), noticeText(noticeFromError(err, 'relay.unreachable')));
    }
  }, [createContactCard, noticeText, purpose, t]);

  useEffect(() => {
    void generate();
  }, [generate]);

  useEffect(() => {
    const code = card?.code;
    return () => {
      if (code) {
        discardContactCard(code);
      }
    };
  }, [card?.code, discardContactCard]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      void syncMailbox();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [syncMailbox]);

  const handleAnswer = useCallback(
    async (approve: boolean) => {
      if (!linkRequest) {
        return;
      }
      setWorking(true);
      try {
        await answerLinkRequest(linkRequest.peer.deviceId, approve);
        if (approve) {
          setLinkedLabel(linkRequest.peer.label);
        }
      } catch (err: unknown) {
        Alert.alert(t('link.showTitle'), noticeText(noticeFromError(err, 'relay.unreachable')));
      } finally {
        setWorking(false);
      }
    },
    [answerLinkRequest, linkRequest, noticeText, t],
  );

  const expired = card !== null && card.expiresAt < now;
  const expiresAtText = card
    ? new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short' }).format(card.expiresAt)
    : '';

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t(purpose === 'link' ? 'link.showTitle' : 'share.receiveTitle') }} />
      <ScrollView contentContainerStyle={styles.content}>
        {linkedLabel ? (
          <View style={styles.card}>
            <Text style={styles.title} accessibilityLiveRegion="polite">
              {t('link.approved', { device: linkedLabel })}
            </Text>
            <PrimaryButton label={t('link.close')} onPress={() => router.back()} />
          </View>
        ) : purpose === 'link' && linkRequest ? (
          <View style={styles.card}>
            <Text style={styles.title}>{t('link.requestTitle', { device: linkRequest.peer.label })}</Text>
            <Text style={styles.body}>{t('link.requestBody')}</Text>
            <Text style={styles.code} accessibilityLabel={t('trust.codeA11y', { code: linkRequest.safetyCode })}>
              {linkRequest.safetyCode}
            </Text>
            <PrimaryButton label={t('link.approve')} disabled={working} onPress={() => void handleAnswer(true)} />
            <PrimaryButton label={t('link.reject')} variant="danger" disabled={working} onPress={() => void handleAnswer(false)} />
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.body}>{t(purpose === 'link' ? 'link.showHint' : 'share.receiveHint')}</Text>
            <View style={styles.qrFrame}>
              {card && !expired ? (
                <ContactQrCode
                  value={card.uri}
                  size={QR_SIZE}
                  accessibilityLabel={t(purpose === 'link' ? 'link.qrA11y' : 'share.qrA11y')}
                />
              ) : null}
            </View>
            {expired ? (
              <>
                <Text style={styles.body}>{t('link.expired')}</Text>
                <PrimaryButton label={t('link.regenerate')} onPress={() => void generate()} />
              </>
            ) : (
              <>
                <Text style={styles.meta}>{t('link.expiresAt', { time: expiresAtText })}</Text>
                <Text style={styles.meta} accessibilityLiveRegion="polite">
                  {t(purpose === 'link' ? 'link.waiting' : 'share.waiting')}
                </Text>
              </>
            )}
          </View>
        )}
        {purpose === 'share' ? <SharedSpacesCard showReceiveButton={false} /> : null}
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
      gap: theme.spacing.lg,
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
    meta: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      textAlign: 'center',
    },
    qrFrame: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: QR_SIZE,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: theme.fontSize.lg,
      letterSpacing: 1,
      textAlign: 'center',
    },
  });

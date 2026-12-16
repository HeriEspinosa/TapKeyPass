/**
 * Organismo «Espacios compartidos»: invitaciones recibidas y QR para recibir espacios.
 * Autor: Ing. Heri Espinosa
 *
 * Cada invitación muestra quién invita, el espacio, el rol y el código de seguridad para
 * compararlo con esa persona. Aceptar no trae nada todavía: la clave y los elementos llegan
 * cuando el dueño recibe la respuesta.
 */

import { router } from 'expo-router';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useNoticeText } from '../../common/hooks/use-notice-text.js';
import { useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { noticeFromError } from '../../core/notices.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

interface SharedSpacesCardProps {
  /** Oculta el botón para abrir el QR (cuando ya se está mostrando). */
  readonly showReceiveButton?: boolean;
}

export function SharedSpacesCard({ showReceiveButton = true }: SharedSpacesCardProps): React.ReactElement {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const invites = useMobileAppStore((s) => s.syncOverview?.invitesIn ?? []);
  const answerInvite = useMobileAppStore((s) => s.answerInvite);

  const handleAnswer = useCallback(
    (inviteId: string, accept: boolean) => {
      answerInvite(inviteId, accept).catch((err: unknown) => {
        Alert.alert(t('share.cardTitle'), noticeText(noticeFromError(err, 'relay.unreachable')));
      });
    },
    [answerInvite, noticeText, t],
  );

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('share.cardTitle')}</Text>
      <Text style={styles.meta}>{t('share.intro')}</Text>
      {invites.length === 0 ? <Text style={styles.meta}>{t('share.empty')}</Text> : null}
      {invites.map((invite) => (
        <View key={invite.inviteId} style={styles.row}>
          <Text style={styles.label}>
            {t('share.inviteFrom', {
              device: invite.from,
              workspace: invite.workspaceName,
              role: t(`share.roles.${invite.role}`),
            })}
          </Text>
          <Text style={styles.meta}>{t('share.codeLabel')}</Text>
          <Text style={styles.code} accessibilityLabel={t('trust.codeA11y', { code: invite.safetyCode })}>
            {invite.safetyCode}
          </Text>
          {invite.accepted ? (
            <Text style={styles.meta}>{t('share.acceptedWaiting', { device: invite.from })}</Text>
          ) : (
            <View style={styles.actions}>
              <PrimaryButton label={t('share.accept')} disabled={!unlocked} onPress={() => handleAnswer(invite.inviteId, true)} />
              <PrimaryButton
                label={t('share.decline')}
                variant="secondary"
                disabled={!unlocked}
                onPress={() => handleAnswer(invite.inviteId, false)}
              />
            </View>
          )}
        </View>
      ))}
      {showReceiveButton ? (
        <PrimaryButton
          label={t('share.receive')}
          variant="secondary"
          disabled={!unlocked}
          onPress={() => router.push({ pathname: '/sync/card', params: { purpose: 'share' } })}
        />
      ) : null}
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
    label: {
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

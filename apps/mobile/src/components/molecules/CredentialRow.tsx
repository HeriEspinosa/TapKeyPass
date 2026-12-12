/**
 * Molécula optimizada con React.memo para renderizado a 60/120 fps dentro de FlashList.
 * Autor: Ing. Heri Espinosa
 */

import type { CredentialEntry } from '@tapkeypass/shared-types';
import { Send, Star } from 'lucide-react-native';
import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { ServiceLogo } from '../atoms/ServiceLogo.js';

interface CredentialRowProps {
  readonly entry: CredentialEntry;
  readonly matchesActiveBrowser: boolean;
  readonly isPaired: boolean;
  readonly matchBadgeText: string;
  readonly sendLabel: string;
  readonly onOpenDetail: (entry: CredentialEntry) => void;
  readonly onSendToBrowser: (entry: CredentialEntry) => void;
}

export const CredentialRow: React.FC<CredentialRowProps> = React.memo(
  ({
    entry,
    matchesActiveBrowser,
    isPaired,
    matchBadgeText,
    sendLabel,
    onOpenDetail,
    onSendToBrowser,
  }) => {
    const theme = useAppTheme();
    const styles = useThemedStyles(createStyles);
    const handleDetail = useCallback(() => onOpenDetail(entry), [entry, onOpenDetail]);
    const handleSend = useCallback(() => onSendToBrowser(entry), [entry, onSendToBrowser]);

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${entry.serviceName}, ${entry.username}`}
        onPress={isPaired && matchesActiveBrowser ? handleSend : handleDetail}
        onLongPress={handleDetail}
        style={({ pressed }) => [
          styles.card,
          matchesActiveBrowser && styles.cardMatched,
          pressed && styles.cardPressed,
        ]}
      >
        <ServiceLogo iconKey={entry.iconKey} accentColor={entry.accentColor} size={46} />

        <View style={styles.content}>
          <View style={styles.titleRow}>
            <Text style={styles.serviceName} numberOfLines={1}>
              {entry.serviceName}
            </Text>
            {entry.favorite ? (
              <Star size={14} color={theme.colors.warning} fill={theme.colors.warning} />
            ) : null}
          </View>

          <Text style={styles.username} numberOfLines={1}>
            {entry.username}
          </Text>

          <View style={styles.metaRow}>
            <Text style={styles.domain} numberOfLines={1}>
              {entry.domain}
            </Text>
            {matchesActiveBrowser ? (
              <View style={styles.matchPill}>
                <Text style={styles.matchPillText}>{matchBadgeText}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {isPaired ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${sendLabel}: ${entry.serviceName}`}
            onPress={handleSend}
            style={({ pressed }) => [styles.sendButton, pressed && styles.cardPressed]}
          >
            <Send size={18} color={theme.colors.onBrand} />
          </Pressable>
        ) : null}
      </Pressable>
    );
  },
);

CredentialRow.displayName = 'CredentialRow';

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  cardMatched: {
    borderColor: theme.colors.brand,
    backgroundColor: theme.colors.panelElevated,
  },
  cardPressed: {
    opacity: 0.85,
  },
  content: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  serviceName: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.ink,
    fontSize: 16,
    flexShrink: 1,
  },
  username: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: 13,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  domain: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: 12,
    flexShrink: 1,
  },
  matchPill: {
    backgroundColor: theme.colors.brandSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.full,
  },
  matchPillText: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.brandInk,
    fontSize: 11,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

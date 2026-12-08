/**
 * Molécula optimizada con React.memo para renderizado a 60/120 fps dentro de FlashList.
 * Autor: Ing. Heri Espinosa
 */

import type { CredentialEntry } from '@tapkeypass/shared-types';
import { Send, Star } from 'lucide-react-native';
import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MOBILE_TOKENS } from '../../common/tokens.js';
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
              <Star size={14} color="#FBBF24" fill="#FBBF24" />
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
            <Send size={18} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </Pressable>
    );
  },
);

CredentialRow.displayName = 'CredentialRow';

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: MOBILE_TOKENS.spacing.md,
    backgroundColor: MOBILE_TOKENS.colors.panel,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.lg,
    padding: MOBILE_TOKENS.spacing.md,
    marginBottom: MOBILE_TOKENS.spacing.sm,
  },
  cardMatched: {
    borderColor: MOBILE_TOKENS.colors.brand,
    backgroundColor: MOBILE_TOKENS.colors.panelElevated,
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
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  username: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 13,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  domain: {
    color: '#64748B',
    fontSize: 12,
    flexShrink: 1,
  },
  matchPill: {
    backgroundColor: MOBILE_TOKENS.colors.brandSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: MOBILE_TOKENS.radius.full,
  },
  matchPillText: {
    color: '#5EEAD4',
    fontSize: 11,
    fontWeight: '700',
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: MOBILE_TOKENS.radius.md,
    backgroundColor: MOBILE_TOKENS.colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

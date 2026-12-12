/**
 * Pantalla principal de la Bóveda Cifrada TapKeyPass con FlashList a 60/120 fps,
 * desbloqueo biométrico, coincidencia en vivo con la pestaña del navegador y anti-phishing.
 * Autor: Ing. Heri Espinosa
 */

import { FlashList } from '@shopify/flash-list';
import { evaluateDomainMatch, type CredentialEntry } from '@tapkeypass/shared-types';
import { router } from 'expo-router';
import { Lock, Plus, Search, ShieldCheck } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { MOBILE_TOKENS } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { CredentialRow } from '../../src/components/molecules/CredentialRow.js';

export default function VaultHomeScreen(): React.ReactElement {
  const { t } = useTranslation();
  const noticeText = useNoticeText();
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const entries = useMobileAppStore((s) => s.entries);
  const syncState = useMobileAppStore((s) => s.syncState);
  const readyTab = useMobileAppStore((s) => s.readyTab);
  const statusBanner = useMobileAppStore((s) => s.statusBanner);
  const busy = useMobileAppStore((s) => s.busy);
  const unlockVault = useMobileAppStore((s) => s.unlockVault);
  const sendCredentialToBrowser = useMobileAppStore((s) => s.sendCredentialToBrowser);
  const clearBanner = useMobileAppStore((s) => s.clearBanner);

  const [query, setQuery] = useState<string>('');

  const isPaired = syncState === 'paired';
  const activeBrowserHost = readyTab?.tabHostname ?? null;

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list =
      q.length === 0
        ? [...entries]
        : entries.filter((item) =>
            `${item.serviceName} ${item.domain} ${item.username} ${item.tags.join(' ')}`
              .toLowerCase()
              .includes(q),
          );

    return list.sort((a, b) => {
      if (activeBrowserHost) {
        const matchA = evaluateDomainMatch(a.domain, activeBrowserHost).isSafeForAutoInject ? 1 : 0;
        const matchB = evaluateDomainMatch(b.domain, activeBrowserHost).isSafeForAutoInject ? 1 : 0;
        if (matchA !== matchB) {
          return matchB - matchA;
        }
      }
      if (a.favorite !== b.favorite) {
        return a.favorite ? -1 : 1;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [entries, query, activeBrowserHost]);

  const handleOpenDetail = useCallback((entry: CredentialEntry) => {
    router.push({ pathname: '/credential/[id]', params: { id: entry.id } });
  }, []);

  const handleSend = useCallback(
    (entry: CredentialEntry) => {
      if (activeBrowserHost) {
        const match = evaluateDomainMatch(entry.domain, activeBrowserHost);
        if (!match.isSafeForAutoInject) {
          Alert.alert(
            t('vault.phishingTitle'),
            t('vault.phishingBody', {
              credentialDomain: entry.domain,
              activeHost: activeBrowserHost,
            }),
            [
              { text: t('vault.phishingCancel'), style: 'cancel' },
              {
                text: t('vault.phishingOverride'),
                style: 'destructive',
                onPress: () => {
                  void sendCredentialToBrowser(entry, true);
                },
              },
            ],
          );
          return;
        }
      }
      void sendCredentialToBrowser(entry, false);
    },
    [activeBrowserHost, sendCredentialToBrowser, t],
  );

  const renderItem = useCallback(
    ({ item }: { item: CredentialEntry }) => {
      const matches = Boolean(
        activeBrowserHost &&
          evaluateDomainMatch(item.domain, activeBrowserHost).isSafeForAutoInject,
      );
      return (
        <CredentialRow
          entry={item}
          matchesActiveBrowser={matches}
          isPaired={isPaired}
          matchBadgeText={t('vault.domainMatchBadge')}
          sendLabel={t('vault.tapToSend')}
          onOpenDetail={handleOpenDetail}
          onSendToBrowser={handleSend}
        />
      );
    },
    [activeBrowserHost, handleOpenDetail, handleSend, isPaired, t],
  );

  const keyExtractor = useCallback((item: CredentialEntry) => item.id, []);

  if (!unlocked) {
    return (
      <SafeAreaView style={styles.lockContainer}>
        <View style={styles.lockBadge}>
          <Lock size={42} color="#5EEAD4" />
        </View>
        <Text style={styles.lockTitle}>{t('unlock.title')}</Text>
        <Text style={styles.lockSubtitle}>{t('unlock.subtitle')}</Text>
        <View style={styles.lockActions}>
          <PrimaryButton
            label={t('unlock.cta')}
            disabled={busy}
            onPress={() => void unlockVault()}
          />
        </View>
        {statusBanner ? <Text style={styles.lockNotice}>{noticeText(statusBanner)}</Text> : null}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      {readyTab ? (
        <View style={styles.readyBanner}>
          <ShieldCheck size={20} color="#5EEAD4" />
          <View style={styles.readyBannerText}>
            <Text style={styles.readyTitle}>
              {t('vault.readyBannerTitle')}: {readyTab.tabHostname}
            </Text>
            <Text style={styles.readySubtitle}>{t('vault.readyBannerHint')}</Text>
          </View>
        </View>
      ) : null}

      {statusBanner ? (
        <Pressable onPress={clearBanner} style={styles.toastBanner}>
          <Text style={styles.toastText}>{noticeText(statusBanner)}</Text>
        </Pressable>
      ) : null}

      <View style={styles.searchBox}>
        <Search size={18} color={MOBILE_TOKENS.colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('vault.searchPlaceholder')}
          placeholderTextColor={MOBILE_TOKENS.colors.muted}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      <View style={styles.listWrapper}>
        {filteredEntries.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>{t('vault.emptyTitle')}</Text>
            <Text style={styles.emptySubtitle}>{t('vault.emptySubtitle')}</Text>
            <PrimaryButton
              label={t('vault.addButton')}
              onPress={() => router.push('/credential/new')}
            />
          </View>
        ) : (
          <FlashList
            data={filteredEntries}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            contentContainerStyle={styles.listContent}
          />
        )}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('vault.addButton')}
        onPress={() => router.push('/credential/new')}
        style={styles.fab}
      >
        <Plus size={26} color="#FFFFFF" />
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: MOBILE_TOKENS.colors.surface,
    paddingHorizontal: MOBILE_TOKENS.spacing.lg,
    paddingTop: MOBILE_TOKENS.spacing.md,
  },
  lockContainer: {
    flex: 1,
    backgroundColor: MOBILE_TOKENS.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: MOBILE_TOKENS.spacing.xl,
    gap: MOBILE_TOKENS.spacing.md,
  },
  lockBadge: {
    width: 86,
    height: 86,
    borderRadius: 28,
    backgroundColor: MOBILE_TOKENS.colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockTitle: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  lockSubtitle: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  lockActions: {
    width: '100%',
    marginTop: MOBILE_TOKENS.spacing.md,
  },
  lockNotice: {
    color: '#FCD34D',
    fontSize: 13,
    textAlign: 'center',
  },
  readyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: MOBILE_TOKENS.colors.brandSoft,
    borderColor: MOBILE_TOKENS.colors.brand,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.md,
    padding: MOBILE_TOKENS.spacing.md,
    marginBottom: MOBILE_TOKENS.spacing.sm,
  },
  readyBannerText: {
    flex: 1,
  },
  readyTitle: {
    color: '#CCFBF1',
    fontSize: 14,
    fontWeight: '700',
  },
  readySubtitle: {
    color: '#99F6E4',
    fontSize: 12,
  },
  toastBanner: {
    backgroundColor: MOBILE_TOKENS.colors.panelElevated,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.md,
    padding: MOBILE_TOKENS.spacing.sm,
    marginBottom: MOBILE_TOKENS.spacing.sm,
  },
  toastText: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: MOBILE_TOKENS.colors.panel,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.md,
    paddingHorizontal: MOBILE_TOKENS.spacing.md,
    height: 46,
    marginBottom: MOBILE_TOKENS.spacing.md,
  },
  searchInput: {
    flex: 1,
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 15,
  },
  listWrapper: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 90,
  },
  emptyBox: {
    marginTop: 48,
    alignItems: 'center',
    gap: MOBILE_TOKENS.spacing.md,
    paddingHorizontal: MOBILE_TOKENS.spacing.lg,
  },
  emptyTitle: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 18,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 14,
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: MOBILE_TOKENS.colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
});

/**
 * Pantalla principal de la Bóveda Cifrada TapKeyPass con FlashList a 60/120 fps,
 * desbloqueo biométrico, coincidencia en vivo con la pestaña del navegador y anti-phishing.
 * Autor: Ing. Heri Espinosa
 *
 * Fase 3: filtro por espacio de trabajo y lista con los tres tipos de elemento. Las
 * credenciales web van primero (son las que se envían al navegador con un toque).
 */

import { FlashList } from '@shopify/flash-list';
import {
  evaluateDomainMatch,
  isLoginItem,
  type ApiSecretItem,
  type PasskeyItem,
  type LoginItem,
  type SecureNoteItem,
  type VaultItem,
} from '@tapkeypass/shared-types';
import { router } from 'expo-router';
import { Lock, Plus, Search, ShieldCheck } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { CredentialRow } from '../../src/components/molecules/CredentialRow.js';
import { VaultItemRow } from '../../src/components/molecules/VaultItemRow.js';
import { WorkspacePicker } from '../../src/components/molecules/WorkspacePicker.js';

function matchesQuery(item: VaultItem, query: string): boolean {
  if (query.length === 0) {
    return true;
  }
  const haystack =
    item.type === 'login'
      ? `${item.serviceName} ${item.domain} ${item.username}`
      : item.type === 'secure_note'
        ? item.title
        : item.type === 'passkey'
          ? `${item.rpId} ${item.rpName ?? ''} ${item.userName}`
          : `${item.name} ${item.endpoint ?? ''}`;
  return `${haystack} ${item.tags.join(' ')}`.toLowerCase().includes(query);
}

export default function VaultHomeScreen(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const items = useMobileAppStore((s) => s.items);
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const activeWorkspaceId = useMobileAppStore((s) => s.activeWorkspaceId);
  const setActiveWorkspace = useMobileAppStore((s) => s.setActiveWorkspace);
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

  const visibleItems = useMemo((): VaultItem[] => {
    const q = query.trim().toLowerCase();
    const inScope = items.filter(
      (item) => (activeWorkspaceId === null || item.workspaceId === activeWorkspaceId) && matchesQuery(item, q),
    );
    const logins = inScope.filter(isLoginItem).sort((a, b) => {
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
    const others = inScope
      .filter((item) => !isLoginItem(item))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return [...logins, ...others];
  }, [items, query, activeBrowserHost, activeWorkspaceId]);

  const workspaceById = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);

  const handleOpenItem = useCallback(
    (itemId: string) => {
      // Las llaves de acceso tienen su propia pantalla: no hay secreto que mostrar ni copiar.
      if (items.find((item) => item.id === itemId)?.type === 'passkey') {
        router.push({ pathname: '/passkey/[id]', params: { id: itemId } });
        return;
      }
      router.push({ pathname: '/item/[id]', params: { id: itemId } });
    },
    [items],
  );

  const handleOpenDetail = useCallback((entry: LoginItem) => {
    router.push({ pathname: '/credential/[id]', params: { id: entry.id } });
  }, []);

  const handleSend = useCallback(
    (entry: LoginItem) => {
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

  const otherItemSubtitle = useCallback(
    (item: SecureNoteItem | ApiSecretItem | PasskeyItem): string => {
      const workspaceName = workspaceById.get(item.workspaceId)?.name ?? '';
      if (item.type === 'secure_note') {
        return `${t('items.types.secure_note')} · ${workspaceName}`;
      }
      if (item.type === 'passkey') {
        return `${t('items.types.passkey')} · ${item.userName} · ${workspaceName}`;
      }
      const environment = item.environment ? ` · ${t(`items.environments.${item.environment}`)}` : '';
      return `${t('items.types.api_secret')}${environment} · ${workspaceName}`;
    },
    [t, workspaceById],
  );

  const renderItem = useCallback(
    ({ item }: { item: VaultItem }) => {
      if (item.type !== 'login') {
        return (
          <VaultItemRow
            item={item}
            workspace={workspaceById.get(item.workspaceId)}
            subtitle={otherItemSubtitle(item)}
            onOpen={handleOpenItem}
          />
        );
      }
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
    [activeBrowserHost, handleOpenDetail, handleOpenItem, handleSend, isPaired, otherItemSubtitle, t, workspaceById],
  );

  const keyExtractor = useCallback((item: VaultItem) => item.id, []);
  const getItemType = useCallback((item: VaultItem) => item.type, []);

  if (!unlocked) {
    return (
      <SafeAreaView style={styles.lockContainer}>
        <View style={styles.lockBadge}>
          <Lock size={42} color={theme.colors.brandInk} />
        </View>
        <Text style={styles.lockTitle}>{t('unlock.title')}</Text>
        <Text style={styles.lockSubtitle}>{t('unlock.subtitle')}</Text>
        <View style={styles.lockActions}>
          <PrimaryButton
            label={t('unlock.cta')}
            disabled={busy}
            onPress={() => void unlockVault()}
          />
          <PrimaryButton
            label={t('restore.entry')}
            variant="secondary"
            disabled={busy}
            onPress={() => router.push('/recovery/restore')}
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
          <ShieldCheck size={20} color={theme.colors.brandInk} />
          <View style={styles.readyBannerText}>
            <Text style={styles.readyTitle}>
              {t('vault.readyBannerTitle')}: {readyTab.tabHostname}
            </Text>
            <Text style={styles.readySubtitle}>
              {readyTab.fields.isRegistrationForm
                ? t('signup.banner', { host: readyTab.tabHostname })
                : t('vault.readyBannerHint')}
            </Text>
            {readyTab.fields.isRegistrationForm ? (
              <View style={styles.readyAction}>
                <PrimaryButton label={t('signup.bannerCta')} onPress={() => router.push('/credential/signup')} />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {statusBanner ? (
        <Pressable onPress={clearBanner} style={styles.toastBanner}>
          <Text style={styles.toastText}>{noticeText(statusBanner)}</Text>
        </Pressable>
      ) : null}

      <View style={styles.searchBox}>
        <Search size={18} color={theme.colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('vault.searchPlaceholder')}
          placeholderTextColor={theme.colors.muted}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      <View style={styles.workspaceRow}>
        <WorkspacePicker
          workspaces={workspaces}
          selectedId={activeWorkspaceId}
          onSelect={setActiveWorkspace}
          allLabel={t('workspaces.all')}
          createLabel={t('workspaces.create')}
          onCreate={() => router.push('/workspace/new')}
          accessibilityLabel={t('workspaces.label')}
        />
      </View>
      {activeWorkspaceId ? (
        <PrimaryButton
          label={t('members.manage')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/workspace/[id]', params: { id: activeWorkspaceId } })}
        />
      ) : null}

      <View style={styles.listWrapper}>
        {visibleItems.length === 0 ? (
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
            data={visibleItems}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            getItemType={getItemType}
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
        <Plus size={26} color={theme.colors.onBrand} />
      </Pressable>
    </SafeAreaView>
  );
}

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
  },
  lockContainer: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  lockBadge: {
    width: 86,
    height: 86,
    borderRadius: 28,
    backgroundColor: theme.colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockTitle: {
    fontFamily: theme.fonts.display,
    color: theme.colors.ink,
    fontSize: 22,
    textAlign: 'center',
  },
  lockSubtitle: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  lockActions: {
    width: '100%',
    marginTop: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  lockNotice: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.warningInk,
    fontSize: 13,
    textAlign: 'center',
  },
  readyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.brandSoft,
    borderColor: theme.colors.brand,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  readyBannerText: {
    flex: 1,
  },
  readyAction: {
    marginTop: theme.spacing.sm,
  },
  readyTitle: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.ink,
    fontSize: 14,
  },
  readySubtitle: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.brandInk,
    fontSize: 12,
  },
  toastBanner: {
    backgroundColor: theme.colors.panelElevated,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  toastText: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.ink,
    fontSize: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.md,
    height: 46,
    marginBottom: theme.spacing.md,
  },
  searchInput: {
    fontFamily: theme.fonts.regular,
    flex: 1,
    color: theme.colors.ink,
    fontSize: 15,
  },
  workspaceRow: {
    marginBottom: theme.spacing.md,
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
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
  },
  emptyTitle: {
    fontFamily: theme.fonts.display,
    color: theme.colors.ink,
    fontSize: 18,
  },
  emptySubtitle: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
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
    backgroundColor: theme.colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
});

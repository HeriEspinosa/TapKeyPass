/**
 * Pantalla «Compartir un espacio»: se abre al escanear la tarjeta `share` de otra persona.
 * Autor: Ing. Heri Espinosa
 *
 * El dueño elige el espacio (nunca el personal) y el permiso: editor (ve y modifica) o lector
 * (solo ve). Al invitar (con biometría) se muestra el código de seguridad para compararlo con
 * la otra persona. La clave y los elementos solo viajan cuando ella acepta.
 */

import { parseContactUri } from '@tapkeypass/shared-crypto';
import type { InviteRole } from '@tapkeypass/shared-types';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { WorkspacePicker } from '../../src/components/molecules/WorkspacePicker.js';
import { createNotice, noticeFromError, type AppNotice } from '../../src/core/notices.js';

const ROLES: readonly InviteRole[] = ['viewer', 'editor'];

export default function InviteToWorkspaceScreen(): React.ReactElement {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const { uri } = useLocalSearchParams<{ uri?: string }>();
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const activeWorkspaceId = useMobileAppStore((s) => s.activeWorkspaceId);
  const roles = useMobileAppStore((s) => s.syncOverview?.roles);
  const inviteToWorkspace = useMobileAppStore((s) => s.inviteToWorkspace);

  const shareable = useMemo(
    () =>
      workspaces.filter(
        (workspace) => workspace.kind !== 'personal' && (roles?.[workspace.id] ?? 'owner') === 'owner',
      ),
    [roles, workspaces],
  );
  const [workspaceId, setWorkspaceId] = useState<string | null>(
    shareable.some((workspace) => workspace.id === activeWorkspaceId) ? activeWorkspaceId : (shareable[0]?.id ?? null),
  );
  const [role, setRole] = useState<InviteRole>('viewer');
  const [sent, setSent] = useState<{ label: string; safetyCode: string } | null>(null);
  const [error, setError] = useState<AppNotice | null>(null);
  const [working, setWorking] = useState<boolean>(false);

  const recipient = useMemo(() => {
    try {
      return parseContactUri(uri ?? '', Date.now(), 'share').label;
    } catch {
      return null;
    }
  }, [uri]);

  const handleInvite = useCallback(async () => {
    if (!workspaceId) {
      return;
    }
    setWorking(true);
    setError(null);
    try {
      const result = await inviteToWorkspace(uri ?? '', workspaceId, role);
      if (result) {
        setSent(result);
      }
    } catch (err: unknown) {
      setError(noticeFromError(err, 'relay.unreachable'));
    } finally {
      setWorking(false);
    }
  }, [inviteToWorkspace, role, uri, workspaceId]);

  const shownError = error ?? (recipient === null ? createNotice('error.CONTACT_CARD_INVALID') : null);

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t('share.inviteTitle') }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          {sent ? (
            <>
              <Text style={styles.body} accessibilityLiveRegion="polite">
                {t('share.inviteSentBody', { device: sent.label })}
              </Text>
              <Text style={styles.code} accessibilityLabel={t('trust.codeA11y', { code: sent.safetyCode })}>
                {sent.safetyCode}
              </Text>
              <Text style={styles.meta}>{t('share.inviteSentHint')}</Text>
              <PrimaryButton label={t('share.close')} onPress={() => router.back()} />
            </>
          ) : (
            <>
              {recipient ? <Text style={styles.title}>{t('share.inviteWith', { device: recipient })}</Text> : null}
              {shareable.length === 0 ? (
                <Text style={styles.body}>{t('share.noShareable')}</Text>
              ) : (
                <>
                  <Text style={styles.label}>{t('share.pickWorkspace')}</Text>
                  <WorkspacePicker
                    workspaces={shareable}
                    selectedId={workspaceId}
                    onSelect={(id) => setWorkspaceId(id)}
                    accessibilityLabel={t('share.pickWorkspace')}
                  />
                  <Text style={styles.label}>{t('share.roleLabel')}</Text>
                  <View accessibilityRole="radiogroup" style={styles.roles}>
                    {ROLES.map((candidate) => {
                      const selected = candidate === role;
                      return (
                        <Pressable
                          key={candidate}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: selected }}
                          onPress={() => setRole(candidate)}
                          style={[styles.roleOption, selected && styles.roleSelected]}
                        >
                          <Text style={[styles.roleText, selected && styles.roleTextSelected]}>
                            {t(candidate === 'editor' ? 'share.roleEditor' : 'share.roleViewer')}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}
              {shownError ? (
                <Text style={styles.warning} accessibilityRole="alert">
                  {noticeText(shownError)}
                </Text>
              ) : null}
              <PrimaryButton
                label={t('share.inviteCta')}
                disabled={working || recipient === null || workspaceId === null}
                onPress={() => void handleInvite()}
              />
              <PrimaryButton label={t('share.close')} variant="secondary" onPress={() => router.back()} />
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
    label: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: theme.fontSize.sm,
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
    },
    warning: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.dangerInk,
      fontSize: theme.fontSize.sm,
    },
    roles: {
      gap: theme.spacing.sm,
    },
    roleOption: {
      minHeight: theme.touchTarget,
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      paddingHorizontal: theme.spacing.md,
    },
    roleSelected: {
      borderColor: theme.colors.brand,
      backgroundColor: theme.colors.brandSoft,
    },
    roleText: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
    },
    roleTextSelected: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.brandInk,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: theme.fontSize.lg,
      letterSpacing: 1,
      textAlign: 'center',
    },
  });

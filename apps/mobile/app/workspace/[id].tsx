/**
 * Pantalla «Gestionar espacio»: miembros, compartir, sacar miembros y salir.
 * Autor: Ing. Heri Espinosa
 *
 * - Dueño: ve a cada miembro con su rol y su código de seguridad, puede compartir (si el espacio
 *   no es el personal) y sacar a alguien (la clave del espacio rota).
 * - Editor o lector: ve los miembros y puede salir; el espacio se borra de este teléfono.
 */

import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Lock } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { WorkspaceGlyph } from '../../src/components/atoms/WorkspaceGlyph.js';
import { noticeFromError } from '../../src/core/notices.js';
import type { WorkspaceMemberView } from '../../src/core/vault-sync-service.js';

export default function WorkspaceDetailScreen(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const workspace = useMobileAppStore((s) => s.workspaces.find((candidate) => candidate.id === id) ?? null);
  const role = useMobileAppStore((s) => (id ? (s.syncOverview?.roles[id] ?? null) : null));
  const overview = useMobileAppStore((s) => s.syncOverview);
  const workspaceMembers = useMobileAppStore((s) => s.workspaceMembers);
  const removeWorkspaceMember = useMobileAppStore((s) => s.removeWorkspaceMember);
  const leaveWorkspace = useMobileAppStore((s) => s.leaveWorkspace);
  const setActiveWorkspace = useMobileAppStore((s) => s.setActiveWorkspace);
  const [members, setMembers] = useState<WorkspaceMemberView[]>([]);

  useEffect(() => {
    if (!id) {
      return;
    }
    let cancelled = false;
    workspaceMembers(id)
      .then((list) => {
        if (!cancelled) {
          setMembers(list);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, overview, workspaceMembers]);

  const isOwner = role === null || role === 'owner';
  const canShare = isOwner && workspace?.kind !== 'personal';

  const showError = useCallback(
    (err: unknown) => Alert.alert(t('members.title'), noticeText(noticeFromError(err, 'relay.unreachable'))),
    [noticeText, t],
  );

  const handleRemove = useCallback(
    (member: WorkspaceMemberView) => {
      if (!id) {
        return;
      }
      Alert.alert(t('members.removeTitle', { device: member.label }), t('members.removeBody'), [
        { text: t('members.cancel'), style: 'cancel' },
        {
          text: t('members.removeConfirm'),
          style: 'destructive',
          onPress: () => void removeWorkspaceMember(id, member.deviceId).catch(showError),
        },
      ]);
    },
    [id, removeWorkspaceMember, showError, t],
  );

  const handleLeave = useCallback(() => {
    if (!id || !workspace) {
      return;
    }
    Alert.alert(t('members.leaveTitle', { workspace: workspace.name }), t('members.leaveBody'), [
      { text: t('members.cancel'), style: 'cancel' },
      {
        text: t('members.leaveConfirm'),
        style: 'destructive',
        onPress: () => {
          leaveWorkspace(id)
            .then(() => router.back())
            .catch(showError);
        },
      },
    ]);
  }, [id, leaveWorkspace, showError, t, workspace]);

  const openScanner = useCallback(() => {
    if (id) {
      setActiveWorkspace(id);
    }
    router.navigate('/(tabs)/scanner');
  }, [id, setActiveWorkspace]);

  if (!workspace) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.meta}>{t('members.solo')}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: workspace.name }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <WorkspaceGlyph icon={workspace.icon} color={workspace.color} size={28} />
          <Text style={styles.title}>{workspace.name}</Text>
          {role === 'viewer' ? (
            <View style={styles.badge}>
              <Lock size={14} color={theme.colors.muted} />
              <Text style={styles.badgeText}>{t('members.readOnly')}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('members.title')}</Text>
          {members.length === 0 ? <Text style={styles.meta}>{t('members.solo')}</Text> : null}
          {members.map((member) => (
            <View key={member.deviceId} style={styles.row}>
              <Text style={styles.label}>
                {member.isSelf ? t('members.you') : member.label} · {t(`share.roles.${member.role}`)}
              </Text>
              {member.safetyCode ? (
                <Text style={styles.code} accessibilityLabel={t('trust.codeA11y', { code: member.safetyCode })}>
                  {member.safetyCode}
                </Text>
              ) : null}
              {isOwner && !member.isSelf && member.role !== 'owner' ? (
                <PrimaryButton label={t('members.remove')} variant="danger" onPress={() => handleRemove(member)} />
              ) : null}
            </View>
          ))}
        </View>

        {canShare ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('members.share')}</Text>
            <Text style={styles.meta}>{t('members.shareHint')}</Text>
            <PrimaryButton label={t('members.openScanner')} onPress={openScanner} />
          </View>
        ) : workspace.kind === 'personal' ? (
          <Text style={styles.meta}>{t('members.personal')}</Text>
        ) : null}

        {role === 'editor' || role === 'viewer' ? (
          <PrimaryButton label={t('members.leave')} variant="danger" onPress={handleLeave} />
        ) : null}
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    title: {
      flex: 1,
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: theme.fontSize.xl,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.full,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: 2,
    },
    badgeText: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.muted,
      fontSize: theme.fontSize.xs,
    },
    card: {
      backgroundColor: theme.colors.panel,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.lg,
      padding: theme.spacing.lg,
      gap: theme.spacing.md,
    },
    cardTitle: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.ink,
      fontSize: theme.fontSize.lg,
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
    meta: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.muted,
      fontSize: theme.fontSize.xs,
      letterSpacing: 1,
    },
  });

/**
 * Pantalla «Administrar organización» (solo dueños y administradores). Fase 7b.
 * Autor: Ing. Heri Espinosa
 *
 * Flujo:
 * 1. Invitar: se elige el rol (solo los que el rol propio puede asignar), se crea el código y se
 *    muestra UNA vez con un botón para copiarlo (el portapapeles se borra a los 30 s).
 * 2. Invitaciones vigentes: rol y caducidad; se pueden anular.
 * 3. Miembros: nombre, rol y número de dispositivos. A quien se puede gestionar se le cambia el
 *    rol o se le quita (con confirmación: sus dispositivos se dan de baja en el relay).
 *
 * El relay vuelve a comprobar cada permiso: esta pantalla solo evita ofrecer lo que rechazaría.
 */

import type { OrgMember, OrgRole } from '@tapkeypass/shared-types';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { noticeFromError } from '../../src/core/notices.js';
import { assignableRoles, canAdminister, canManageMember } from '../../src/core/organization.js';

interface RoleChipsProps {
  readonly roles: readonly OrgRole[];
  readonly selected: OrgRole | null;
  readonly onSelect: (role: OrgRole) => void;
}

const RoleChips: React.FC<RoleChipsProps> = ({ roles, selected, onSelect }) => {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.chips}>
      {roles.map((role) => (
        <Pressable
          key={role}
          accessibilityRole="button"
          accessibilityState={{ selected: role === selected }}
          onPress={() => onSelect(role)}
          style={[styles.chip, role === selected && styles.chipSelected]}
        >
          <Text style={styles.chipText}>{t(`organization.roles.${role}`)}</Text>
        </Pressable>
      ))}
    </View>
  );
};

export default function OrganizationAdminScreen(): React.ReactElement {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const organization = useMobileAppStore((s) => s.organization);
  const members = useMobileAppStore((s) => s.orgMembers);
  const invites = useMobileAppStore((s) => s.orgInvites);
  const loadOrganizationAdmin = useMobileAppStore((s) => s.loadOrganizationAdmin);
  const createOrgInvite = useMobileAppStore((s) => s.createOrgInvite);
  const revokeOrgInvite = useMobileAppStore((s) => s.revokeOrgInvite);
  const setOrgMemberRole = useMobileAppStore((s) => s.setOrgMemberRole);
  const removeOrgMember = useMobileAppStore((s) => s.removeOrgMember);
  const copySecret = useMobileAppStore((s) => s.copySecret);

  const roles = useMemo(() => (organization ? assignableRoles(organization.member.role) : []), [organization]);
  const [inviteRole, setInviteRole] = useState<OrgRole | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [working, setWorking] = useState<boolean>(false);

  const showError = useCallback(
    (err: unknown) => Alert.alert(t('organization.adminTitle'), noticeText(noticeFromError(err, 'relay.unreachable'))),
    [noticeText, t],
  );

  useEffect(() => {
    loadOrganizationAdmin().catch(showError);
  }, [loadOrganizationAdmin, showError]);

  useEffect(() => {
    setInviteRole((current) => current ?? (roles.includes('member') ? 'member' : (roles[0] ?? null)));
  }, [roles]);

  const handleCreate = useCallback(() => {
    if (!inviteRole) {
      return;
    }
    setWorking(true);
    createOrgInvite(inviteRole)
      .then((created) => setCreatedCode(created.code))
      .catch(showError)
      .finally(() => setWorking(false));
  }, [createOrgInvite, inviteRole, showError]);

  const handleRemove = useCallback(
    (member: OrgMember) => {
      Alert.alert(t('organization.removeTitle', { member: member.label }), t('organization.removeBody'), [
        { text: t('organization.cancel'), style: 'cancel' },
        {
          text: t('organization.removeConfirm'),
          style: 'destructive',
          onPress: () => void removeOrgMember(member.memberId).catch(showError),
        },
      ]);
    },
    [removeOrgMember, showError, t],
  );

  const formatDate = useCallback(
    (ms: number) => new Date(ms).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    [i18n.language],
  );

  if (!organization || !canAdminister(organization)) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.meta}>{t('organization.loadFailed')}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          {organization.organization.name}
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {t('organization.inviteTitle')}
          </Text>
          <Text style={styles.meta}>{t('organization.inviteHint')}</Text>
          <RoleChips roles={roles} selected={inviteRole} onSelect={setInviteRole} />
          <PrimaryButton label={t('organization.inviteCreate')} disabled={!inviteRole || working} onPress={handleCreate} />
          {createdCode ? (
            <View style={styles.codeBox}>
              <Text style={styles.code} selectable accessibilityLabel={t('organization.inviteCodeA11y', { code: createdCode })}>
                {createdCode}
              </Text>
              <PrimaryButton label={t('organization.copyCode')} variant="secondary" onPress={() => void copySecret(createdCode)} />
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {t('organization.pendingInvites')}
          </Text>
          {invites.length === 0 ? <Text style={styles.meta}>{t('organization.noInvites')}</Text> : null}
          {invites.map((invite) => (
            <View key={invite.inviteId} style={styles.row}>
              <Text style={styles.label}>
                {t('organization.inviteRow', { role: t(`organization.roles.${invite.role}`), date: formatDate(invite.expiresAt) })}
              </Text>
              {roles.includes(invite.role) ? (
                <PrimaryButton
                  label={t('organization.revokeInvite')}
                  variant="secondary"
                  onPress={() => void revokeOrgInvite(invite.inviteId).catch(showError)}
                />
              ) : null}
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {t('organization.membersTitle')}
          </Text>
          {members.map((member) => {
            const isSelf = member.memberId === organization.member.memberId;
            const activeDevices = member.devices.filter((device) => device.revokedAt === null).length;
            return (
              <View key={member.memberId} style={styles.row}>
                <Text style={styles.label}>
                  {isSelf ? t('organization.you') : member.label} · {t(`organization.roles.${member.role}`)}
                </Text>
                <Text style={styles.meta}>{t('organization.memberDevices', { count: activeDevices })}</Text>
                {canManageMember(organization, member) ? (
                  <>
                    <Text style={styles.meta}>{t('organization.changeRole')}</Text>
                    <RoleChips
                      roles={roles}
                      selected={member.role}
                      onSelect={(role) => {
                        if (role !== member.role) {
                          void setOrgMemberRole(member.memberId, role).catch(showError);
                        }
                      }}
                    />
                    <PrimaryButton label={t('organization.remove')} variant="danger" onPress={() => handleRemove(member)} />
                  </>
                ) : null}
              </View>
            );
          })}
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
      gap: theme.spacing.lg,
    },
    title: {
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: theme.fontSize.xl,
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
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
    chip: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    chipSelected: {
      borderColor: theme.colors.brand,
      borderWidth: 2,
    },
    chipText: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: 13,
    },
    codeBox: {
      gap: theme.spacing.sm,
    },
    code: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: theme.fontSize.lg,
      letterSpacing: 1,
    },
  });

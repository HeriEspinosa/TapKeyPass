/**
 * Organismo: organización del teléfono (pestaña Sincronía). Fase 7b.
 * Autor: Ing. Heri Espinosa
 *
 * Dos estados:
 * 1. Sin organización: la persona pega el código de invitación y escribe su nombre visible. El
 *    teléfono firma la petición con su identidad; el código sirve una sola vez.
 * 2. Con organización: muestra el nombre, el plan, el rol y cuántos dispositivos tiene a su
 *    nombre. «Sumar mis dispositivos» entrega la atestación al navegador conectado y a los
 *    teléfonos vinculados; dueños y administradores abren la pantalla de administración.
 * 3. Testigo de auditoría (Fase 7c, dueños y administradores): hasta qué evento comprobó este
 *    teléfono la cadena, o una alerta visible si el relay reescribió algo ya visto.
 *
 * Errores: el texto lo traduce `useNoticeText` desde el código del relay (por ejemplo,
 * `ORG_INVITE_INVALID`), sin mostrar detalles internos.
 */

import { router } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { useNoticeText } from '../../common/hooks/use-notice-text.js';
import { type MobileTheme } from '../../common/tokens.js';
import { noticeFromError } from '../../core/notices.js';
import { canAdminister } from '../../core/organization.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

export const OrganizationCard: React.FC = () => {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const organization = useMobileAppStore((s) => s.organization);
  const joinOrganization = useMobileAppStore((s) => s.joinOrganization);
  const shareOrganizationWithMyDevices = useMobileAppStore((s) => s.shareOrganizationWithMyDevices);
  const leaveOrganization = useMobileAppStore((s) => s.leaveOrganization);
  const auditWitness = useMobileAppStore((s) => s.auditWitness);
  const [code, setCode] = useState<string>('');
  const [label, setLabel] = useState<string>('');
  const [working, setWorking] = useState<boolean>(false);

  const showError = useCallback(
    (err: unknown) => Alert.alert(t('organization.title'), noticeText(noticeFromError(err, 'relay.unreachable'))),
    [noticeText, t],
  );

  const handleJoin = useCallback(() => {
    setWorking(true);
    joinOrganization(code, label)
      .then(() => {
        setCode('');
        setLabel('');
      })
      .catch(showError)
      .finally(() => setWorking(false));
  }, [code, joinOrganization, label, showError]);

  const handleShare = useCallback(() => {
    setWorking(true);
    shareOrganizationWithMyDevices()
      .catch(showError)
      .finally(() => setWorking(false));
  }, [shareOrganizationWithMyDevices, showError]);

  const handleLeave = useCallback(() => {
    if (!organization) {
      return;
    }
    Alert.alert(t('organization.leaveTitle', { organization: organization.organization.name }), t('organization.leaveBody'), [
      { text: t('organization.cancel'), style: 'cancel' },
      { text: t('organization.leaveConfirm'), style: 'destructive', onPress: () => void leaveOrganization().catch(showError) },
    ]);
  }, [leaveOrganization, organization, showError, t]);

  if (!unlocked) {
    return null;
  }

  if (!organization) {
    const canJoin = code.trim().length > 0 && label.trim().length > 0 && !working;
    return (
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">
          {t('organization.title')}
        </Text>
        <Text style={styles.body}>{t('organization.joinIntro')}</Text>
        <Text style={styles.label}>{t('organization.codeLabel')}</Text>
        <TextInput
          value={code}
          onChangeText={setCode}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('organization.codePlaceholder')}
          placeholderTextColor={theme.colors.muted}
          accessibilityLabel={t('organization.codeLabel')}
          style={styles.input}
        />
        <Text style={styles.label}>{t('organization.nameLabel')}</Text>
        <TextInput
          value={label}
          onChangeText={setLabel}
          autoCapitalize="words"
          maxLength={64}
          placeholder={t('organization.namePlaceholder')}
          placeholderTextColor={theme.colors.muted}
          accessibilityLabel={t('organization.nameLabel')}
          style={styles.input}
        />
        <PrimaryButton label={t('organization.join')} disabled={!canJoin} onPress={handleJoin} />
      </View>
    );
  }

  const { member } = organization;
  const activeDevices = member.devices.filter((device) => device.revokedAt === null).length;

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {organization.organization.name}
      </Text>
      <View style={styles.row} accessible accessibilityLabel={`${t('organization.plan')}: ${t(`relayPolicy.plans.${organization.organization.plan}`)}`}>
        <Text style={styles.label}>{t('organization.plan')}</Text>
        <Text style={styles.value}>{t(`relayPolicy.plans.${organization.organization.plan}`)}</Text>
      </View>
      <View style={styles.row} accessible accessibilityLabel={`${t('organization.role')}: ${t(`organization.roles.${member.role}`)}`}>
        <Text style={styles.label}>{t('organization.role')}</Text>
        <Text style={styles.value}>{t(`organization.roles.${member.role}`)}</Text>
      </View>
      <Text style={styles.body}>{t('organization.devices', { count: activeDevices })}</Text>
      <Text style={styles.body}>{t('organization.shareHint')}</Text>
      {auditWitness ? (
        <Text
          style={auditWitness.state === 'tampered' ? styles.alert : styles.witness}
          accessibilityRole={auditWitness.state === 'tampered' ? 'alert' : 'text'}
        >
          {auditWitness.state === 'tampered'
            ? t('organization.auditTampered', { seq: auditWitness.seq })
            : t('organization.auditIntact', { seq: auditWitness.seq })}
        </Text>
      ) : null}
      <PrimaryButton label={t('organization.shareDevices')} disabled={working} onPress={handleShare} />
      {canAdminister(organization) ? (
        <PrimaryButton label={t('organization.manage')} variant="secondary" onPress={() => router.push('/organization')} />
      ) : null}
      <PrimaryButton label={t('organization.leave')} variant="danger" onPress={handleLeave} />
    </View>
  );
};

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
      fontSize: 15,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: 13,
      lineHeight: 19,
    },
    label: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: 12,
    },
    witness: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.successInk,
      fontSize: 13,
      lineHeight: 19,
    },
    alert: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.dangerInk,
      backgroundColor: theme.colors.dangerSoft,
      borderRadius: theme.radius.md,
      padding: theme.spacing.md,
      fontSize: 13,
      lineHeight: 19,
    },
    value: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: 13,
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: theme.spacing.md,
    },
    input: {
      fontFamily: theme.fonts.regular,
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.md,
      color: theme.colors.ink,
      paddingHorizontal: theme.spacing.md,
      minHeight: 46,
      fontSize: 15,
    },
  });

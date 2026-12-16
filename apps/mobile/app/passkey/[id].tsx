/**
 * Pantalla de detalle de una llave de acceso (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Muestra el sitio, la cuenta, cuándo se creó y cuándo se usó por última vez. No hay nada que
 * revelar ni copiar: la clave privada nunca se muestra y solo se usa para firmar tras la biometría.
 * Permite mover la llave a otro espacio y eliminarla.
 */

import { isPasskeyItem } from '@tapkeypass/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { KeySquare } from 'lucide-react-native';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { WorkspacePicker } from '../../src/components/molecules/WorkspacePicker.js';

export default function PasskeyDetailScreen(): React.ReactElement {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const passkey = useMobileAppStore((s) => s.items.filter(isPasskeyItem).find((item) => item.id === id));
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const moveItem = useMobileAppStore((s) => s.moveItem);
  const deleteItem = useMobileAppStore((s) => s.deleteItem);

  const formatDate = useCallback(
    (iso: string | undefined) => (iso ? new Date(iso).toLocaleString(i18n.language) : t('passkey.detailNever')),
    [i18n.language, t],
  );

  const handleDelete = useCallback(() => {
    if (!passkey) {
      return;
    }
    Alert.alert(t('passkey.deleteConfirmTitle'), t('passkey.deleteConfirmBody', { site: passkey.rpId }), [
      { text: t('detail.cancel'), style: 'cancel' },
      {
        text: t('detail.deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          void deleteItem(passkey.id).then(() => router.back());
        },
      },
    ]);
  }, [deleteItem, passkey, t]);

  if (!passkey) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.notFound}>{t('detail.notFound')}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.iconBox}>
            <KeySquare size={30} color={theme.colors.brandInk} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>{passkey.rpName ?? passkey.rpId}</Text>
            <Text style={styles.subtitle}>{t('items.types.passkey')}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.fieldLabel}>{t('passkey.detailSite')}</Text>
          <Text style={styles.fieldValue}>{passkey.rpId}</Text>
          <Text style={styles.fieldLabel}>{t('passkey.detailUser')}</Text>
          <Text style={styles.fieldValue}>
            {passkey.userDisplayName && passkey.userDisplayName !== passkey.userName
              ? `${passkey.userDisplayName} · ${passkey.userName}`
              : passkey.userName}
          </Text>
          <Text style={styles.fieldLabel}>{t('passkey.detailCreated')}</Text>
          <Text style={styles.fieldValue}>{formatDate(passkey.createdAt)}</Text>
          <Text style={styles.fieldLabel}>{t('passkey.detailLastUsed')}</Text>
          <Text style={styles.fieldValue}>{formatDate(passkey.lastUsedAt)}</Text>
        </View>

        <Text style={styles.hint}>{t('passkey.detailHint')}</Text>

        {workspaces.length > 1 ? (
          <View style={styles.moveBox}>
            <Text style={styles.fieldLabel}>{t('passkey.moveLabel')}</Text>
            <WorkspacePicker
              workspaces={workspaces}
              selectedId={passkey.workspaceId}
              onSelect={(workspaceId) => {
                if (workspaceId && workspaceId !== passkey.workspaceId) {
                  void moveItem(passkey.id, workspaceId);
                }
              }}
              accessibilityLabel={t('passkey.moveLabel')}
            />
          </View>
        ) : null}

        <PrimaryButton label={t('form.delete')} variant="danger" onPress={handleDelete} />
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
    notFound: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      padding: theme.spacing.xl,
      textAlign: 'center',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
    },
    iconBox: {
      width: 62,
      height: 62,
      borderRadius: theme.radius.lg,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.brandSoft,
    },
    headerText: {
      flex: 1,
    },
    title: {
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: theme.fontSize.xl,
    },
    subtitle: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
    },
    card: {
      backgroundColor: theme.colors.panel,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.lg,
      padding: theme.spacing.lg,
      gap: 6,
    },
    fieldLabel: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      marginTop: theme.spacing.sm,
    },
    fieldValue: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
    },
    hint: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      lineHeight: 19,
    },
    moveBox: {
      gap: theme.spacing.sm,
    },
  });

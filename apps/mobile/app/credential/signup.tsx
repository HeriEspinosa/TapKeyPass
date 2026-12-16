/**
 * Pantalla de registro asistido (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Flujo para el usuario:
 * 1. En el navegador abre un formulario de registro y pulsa el icono de TapKeyPass; la bóveda
 *    del teléfono muestra el aviso «tiene un formulario de registro».
 * 2. Pulsa «Crear cuenta», escribe el usuario o correo de la cuenta y elige el espacio.
 * 3. Pulsa «Generar, guardar y enviar» y confirma con la huella o el rostro.
 * 4. El teléfono genera una contraseña fuerte de 24 caracteres, la guarda en la bóveda y la
 *    envía cifrada a la pestaña, que rellena la contraseña y su confirmación.
 * 5. El usuario solo envía el formulario en el navegador. La contraseña nunca se teclea.
 */

import { router } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { WorkspacePicker } from '../../src/components/molecules/WorkspacePicker.js';
import { noticeFromError } from '../../src/core/notices.js';

export default function AssistedSignupScreen(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const readyTab = useMobileAppStore((s) => s.readyTab);
  const syncState = useMobileAppStore((s) => s.syncState);
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const syncOverview = useMobileAppStore((s) => s.syncOverview);
  const activeWorkspaceId = useMobileAppStore((s) => s.activeWorkspaceId);
  const createAccountForBrowser = useMobileAppStore((s) => s.createAccountForBrowser);

  const editableWorkspaces = useMemo(
    () => workspaces.filter((workspace) => syncOverview?.roles[workspace.id] !== 'viewer'),
    [syncOverview, workspaces],
  );
  const [username, setUsername] = useState('');
  const [workspaceId, setWorkspaceId] = useState<string | null>(
    () =>
      editableWorkspaces.find((workspace) => workspace.id === activeWorkspaceId)?.id ??
      editableWorkspaces.find((workspace) => workspace.kind === 'personal')?.id ??
      editableWorkspaces[0]?.id ??
      null,
  );
  const [busy, setBusy] = useState(false);

  const handleCreate = useCallback(async () => {
    setBusy(true);
    try {
      const done = await createAccountForBrowser({ username, workspaceId: workspaceId ?? undefined });
      if (done) {
        router.back();
      }
    } catch (err: unknown) {
      Alert.alert(t('signup.title'), noticeText(noticeFromError(err, 'error.VALIDATION_ERROR')));
    } finally {
      setBusy(false);
    }
  }, [createAccountForBrowser, noticeText, t, username, workspaceId]);

  if (!readyTab?.fields.isRegistrationForm) {
    return (
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        <Text style={styles.empty}>{t('signup.noTab')}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.host}>{readyTab.tabHostname}</Text>
        <Text style={styles.body}>{t('signup.body', { host: readyTab.tabHostname })}</Text>

        <Text style={styles.label} nativeID="signup-username">
          {t('signup.usernameLabel')}
        </Text>
        <TextInput
          value={username}
          onChangeText={setUsername}
          placeholder={t('signup.usernamePlaceholder')}
          placeholderTextColor={theme.colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          accessibilityLabelledBy="signup-username"
          style={styles.input}
        />

        <Text style={styles.label}>{t('signup.workspaceLabel')}</Text>
        <WorkspacePicker
          workspaces={editableWorkspaces}
          selectedId={workspaceId}
          onSelect={(id) => setWorkspaceId(id)}
          accessibilityLabel={t('signup.workspaceLabel')}
        />

        <PrimaryButton
          label={t('signup.create')}
          disabled={busy || syncState !== 'paired' || username.trim().length === 0}
          onPress={() => void handleCreate()}
        />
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
      gap: theme.spacing.sm,
    },
    empty: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.md,
      padding: theme.spacing.xl,
      textAlign: 'center',
    },
    host: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: theme.fontSize.lg,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
      lineHeight: 22,
    },
    label: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      marginTop: theme.spacing.sm,
    },
    input: {
      fontFamily: theme.fonts.regular,
      backgroundColor: theme.colors.panel,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.md,
      color: theme.colors.ink,
      paddingHorizontal: theme.spacing.md,
      minHeight: 46,
      fontSize: theme.fontSize.md,
    },
  });

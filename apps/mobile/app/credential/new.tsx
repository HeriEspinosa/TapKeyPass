/**
 * Pantalla modal de creación de elementos de la bóveda.
 * Autor: Ing. Heri Espinosa
 *
 * - Selector de tipo: credencial web, nota segura o secreto de API (Fase 3).
 * - Selector de espacio: el elemento queda cifrado con la Clave de ese espacio.
 * - Credencial web: catálogo de logos populares, color de marca personalizable,
 *   favicon HTTPS opcional y generador CSPRNG.
 */

import { parseOtpAuthUri } from '@tapkeypass/shared-crypto';
import {
  SERVICE_CATALOG,
  type CreateApiSecretInput,
  type CreateSecureNoteInput,
  type ServiceIconKey,
  type TotpConfig,
  type VaultItemType,
} from '@tapkeypass/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { ServiceLogo } from '../../src/components/atoms/ServiceLogo.js';
import { ItemTypeSwitch } from '../../src/components/molecules/ItemTypeSwitch.js';
import { WorkspacePicker } from '../../src/components/molecules/WorkspacePicker.js';
import { ApiSecretForm } from '../../src/components/organisms/ApiSecretForm.js';
import { SecureNoteForm } from '../../src/components/organisms/SecureNoteForm.js';
import { noticeFromError } from '../../src/core/notices.js';
import { generateStrongPassword } from '../../src/core/password-generator.js';

export default function NewCredentialScreen(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const params = useLocalSearchParams<{
    prefillTotp?: string;
    prefillService?: string;
    prefillUser?: string;
  }>();
  const addCredential = useMobileAppStore((s) => s.addCredential);
  const addSecureNote = useMobileAppStore((s) => s.addSecureNote);
  const addApiSecret = useMobileAppStore((s) => s.addApiSecret);
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const activeWorkspaceId = useMobileAppStore((s) => s.activeWorkspaceId);

  const [itemType, setItemType] = useState<VaultItemType>('login');
  const [workspaceId, setWorkspaceId] = useState<string | null>(
    activeWorkspaceId ?? workspaces.find((w) => w.kind === 'personal')?.id ?? workspaces[0]?.id ?? null,
  );

  const [iconKey, setIconKey] = useState<ServiceIconKey>('google');
  const [accentColor, setAccentColor] = useState<string>('#4285F4');
  const [serviceName, setServiceName] = useState<string>(params.prefillService ?? 'Google');
  const [domain, setDomain] = useState<string>('accounts.google.com');
  const [username, setUsername] = useState<string>(params.prefillUser ?? '');
  const [password, setPassword] = useState<string>('');
  const [totpInput, setTotpInput] = useState<string>(params.prefillTotp ?? '');
  const [notes, setNotes] = useState<string>('');
  const [faviconUrl, setFaviconUrl] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const handleSelectPreset = useCallback((key: ServiceIconKey) => {
    const preset = SERVICE_CATALOG.find((item) => item.key === key);
    if (!preset) {
      return;
    }
    setIconKey(preset.key);
    setAccentColor(preset.accentColor);
    if (preset.key !== 'custom') {
      setServiceName(preset.displayName);
      setDomain(preset.defaultDomain);
    }
  }, []);

  const handleGenerate = useCallback(() => {
    setPassword(generateStrongPassword({ length: 22, includeSymbols: true }));
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      let totp: TotpConfig | undefined;
      const trimmedTotp = totpInput.trim();
      if (trimmedTotp.length > 0) {
        if (trimmedTotp.toLowerCase().startsWith('otpauth://')) {
          totp = parseOtpAuthUri(trimmedTotp).config;
        } else {
          totp = {
            secret: trimmedTotp,
            algorithm: 'SHA1',
            digits: 6,
            period: 30,
          };
        }
      }

      await addCredential(
        {
          serviceName: serviceName.trim(),
          iconKey,
          accentColor,
          faviconUrl: faviconUrl.trim().length > 0 ? faviconUrl.trim() : undefined,
          domain: domain.trim(),
          username: username.trim(),
          password,
          totp,
          notes: notes.trim().length > 0 ? notes.trim() : undefined,
          tags: [],
          favorite: false,
        },
        workspaceId ?? undefined,
      );
      router.back();
    } catch (err: unknown) {
      Alert.alert(t('form.validationTitle'), noticeText(noticeFromError(err, 'error.VALIDATION_ERROR')));
    } finally {
      setSaving(false);
    }
  }, [
    accentColor,
    addCredential,
    workspaceId,
    domain,
    faviconUrl,
    iconKey,
    noticeText,
    notes,
    password,
    serviceName,
    t,
    totpInput,
    username,
  ]);

  /** Guarda una nota o un secreto de API con el mismo manejo de errores que la credencial. */
  const saveOtherItem = useCallback(
    async (save: () => Promise<unknown>) => {
      setSaving(true);
      try {
        await save();
        router.back();
      } catch (err: unknown) {
        Alert.alert(t('form.validationTitle'), noticeText(noticeFromError(err, 'error.VALIDATION_ERROR')));
      } finally {
        setSaving(false);
      }
    },
    [noticeText, t],
  );

  const handleSaveNote = useCallback(
    (input: CreateSecureNoteInput) => void saveOtherItem(() => addSecureNote(input, workspaceId ?? undefined)),
    [addSecureNote, saveOtherItem, workspaceId],
  );

  const handleSaveApiSecret = useCallback(
    (input: CreateApiSecretInput) => void saveOtherItem(() => addApiSecret(input, workspaceId ?? undefined)),
    [addApiSecret, saveOtherItem, workspaceId],
  );

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ItemTypeSwitch
          value={itemType}
          onChange={setItemType}
          accessibilityLabel={t('items.typeLabel')}
          options={[
            { type: 'login', label: t('items.types.login') },
            { type: 'secure_note', label: t('items.types.secure_note') },
            { type: 'api_secret', label: t('items.types.api_secret') },
          ]}
        />

        <Text style={styles.label}>{t('workspaces.label')}</Text>
        <WorkspacePicker
          workspaces={workspaces}
          selectedId={workspaceId}
          onSelect={(id) => setWorkspaceId(id)}
          accessibilityLabel={t('workspaces.label')}
        />

        {itemType === 'secure_note' ? <SecureNoteForm saving={saving} onSubmit={handleSaveNote} /> : null}
        {itemType === 'api_secret' ? <ApiSecretForm saving={saving} onSubmit={handleSaveApiSecret} /> : null}

        {itemType === 'login' ? (
          <>
            <Text style={styles.label}>{t('form.selectBrand')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catalogRow}>
              {SERVICE_CATALOG.map((preset) => {
                const selected = preset.key === iconKey;
                return (
                  <Pressable
                    key={preset.key}
                    onPress={() => handleSelectPreset(preset.key)}
                    style={[styles.presetItem, selected && styles.presetItemSelected]}
                  >
                    <ServiceLogo iconKey={preset.key} accentColor={preset.accentColor} size={42} />
                    <Text style={styles.presetText} numberOfLines={1}>
                      {preset.displayName}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>{t('form.serviceName')}</Text>
            <TextInput value={serviceName} onChangeText={setServiceName} style={styles.input} />

            <Text style={styles.label}>{t('form.domain')}</Text>
            <TextInput
              value={domain}
              onChangeText={setDomain}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />

            <Text style={styles.label}>{t('form.username')}</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              style={styles.input}
            />

            <View style={styles.passwordHeader}>
              <Text style={styles.label}>{t('form.password')}</Text>
              <Pressable onPress={handleGenerate}>
                <Text style={styles.generateLink}>{t('form.generatePassword')}</Text>
              </Pressable>
            </View>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.label}>{t('form.totpSecret')}</Text>
            <TextInput
              value={totpInput}
              onChangeText={setTotpInput}
              placeholder={t('form.totpPlaceholder')}
              placeholderTextColor={theme.colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />

            <Text style={styles.label}>{t('form.favicon')}</Text>
            <TextInput
              value={faviconUrl}
              onChangeText={setFaviconUrl}
              placeholder="https://example.com/favicon.ico"
              placeholderTextColor={theme.colors.muted}
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.label}>{t('form.notes')}</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={3}
              style={[styles.input, styles.multiline]}
            />

            <View style={styles.submitWrapper}>
              <PrimaryButton label={t('form.save')} disabled={saving} onPress={() => void handleSave()} />
            </View>
          </>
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
    gap: theme.spacing.sm,
    paddingBottom: 40,
  },
  label: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.muted,
    fontSize: 12,
    marginTop: 6,
  },
  catalogRow: {
    marginVertical: 6,
  },
  presetItem: {
    width: 78,
    alignItems: 'center',
    gap: 4,
    padding: 6,
    marginRight: 8,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.panel,
  },
  presetItemSelected: {
    borderColor: theme.colors.brand,
    backgroundColor: theme.colors.panelElevated,
  },
  presetText: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.ink,
    fontSize: 11,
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
    fontSize: 15,
  },
  multiline: {
    minHeight: 84,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  passwordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  generateLink: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.brandInk,
    fontSize: 12,
  },
  submitWrapper: {
    marginTop: theme.spacing.md,
  },
});

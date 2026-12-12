/**
 * Pantalla modal de creación de credenciales con catálogo de logos populares,
 * color de marca personalizable, favicon HTTPS opcional y generador CSPRNG.
 * Autor: Ing. Heri Espinosa
 */

import { parseOtpAuthUri } from '@tapkeypass/shared-crypto';
import { SERVICE_CATALOG, type ServiceIconKey, type TotpConfig } from '@tapkeypass/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { MOBILE_TOKENS } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { ServiceLogo } from '../../src/components/atoms/ServiceLogo.js';
import { noticeFromError } from '../../src/core/notices.js';
import { generateStrongPassword } from '../../src/core/password-generator.js';

export default function NewCredentialScreen(): React.ReactElement {
  const { t } = useTranslation();
  const noticeText = useNoticeText();
  const params = useLocalSearchParams<{
    prefillTotp?: string;
    prefillService?: string;
    prefillUser?: string;
  }>();
  const addCredential = useMobileAppStore((s) => s.addCredential);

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

      await addCredential({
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
      });
      router.back();
    } catch (err: unknown) {
      Alert.alert(t('form.validationTitle'), noticeText(noticeFromError(err, 'error.VALIDATION_ERROR')));
    } finally {
      setSaving(false);
    }
  }, [
    accentColor,
    addCredential,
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

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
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
          placeholderTextColor={MOBILE_TOKENS.colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <Text style={styles.label}>{t('form.favicon')}</Text>
        <TextInput
          value={faviconUrl}
          onChangeText={setFaviconUrl}
          placeholder="https://example.com/favicon.ico"
          placeholderTextColor={MOBILE_TOKENS.colors.muted}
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: MOBILE_TOKENS.colors.surface,
  },
  content: {
    padding: MOBILE_TOKENS.spacing.lg,
    gap: MOBILE_TOKENS.spacing.sm,
    paddingBottom: 40,
  },
  label: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 12,
    fontWeight: '700',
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
    borderRadius: MOBILE_TOKENS.radius.md,
    borderWidth: 1,
    borderColor: MOBILE_TOKENS.colors.border,
    backgroundColor: MOBILE_TOKENS.colors.panel,
  },
  presetItemSelected: {
    borderColor: MOBILE_TOKENS.colors.brand,
    backgroundColor: MOBILE_TOKENS.colors.panelElevated,
  },
  presetText: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 11,
  },
  input: {
    backgroundColor: MOBILE_TOKENS.colors.panel,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.md,
    color: MOBILE_TOKENS.colors.ink,
    paddingHorizontal: MOBILE_TOKENS.spacing.md,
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
    color: '#5EEAD4',
    fontSize: 12,
    fontWeight: '700',
  },
  submitWrapper: {
    marginTop: MOBILE_TOKENS.spacing.md,
  },
});

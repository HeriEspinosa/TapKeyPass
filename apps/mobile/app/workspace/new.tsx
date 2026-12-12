/**
 * Pantalla modal para crear un espacio de trabajo (por ejemplo, uno por cliente).
 * Autor: Ing. Heri Espinosa
 *
 * Cada espacio recibe su propia Clave de Espacio de 256 bits, generada en el teléfono y
 * guardada envuelta con la Clave Raíz. El color y el icono solo ayudan a reconocerlo.
 */

import {
  DEFAULT_WORKSPACE_COLOR,
  WORKSPACE_ICON_KEYS,
  WorkspaceKindSchema,
  type WorkspaceIcon,
  type WorkspaceKind,
} from '@tapkeypass/shared-types';
import { router } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { WorkspaceGlyph } from '../../src/components/atoms/WorkspaceGlyph.js';
import { createFormStyles } from '../../src/components/organisms/SecureNoteForm.js';
import { noticeFromError } from '../../src/core/notices.js';

/** Paleta propia para distinguir espacios (Bosque y Lima de la marca más tonos de apoyo). */
const WORKSPACE_COLORS = [
  DEFAULT_WORKSPACE_COLOR,
  '#C8F03C',
  '#2D6CDF',
  '#B4457F',
  '#D9822B',
  '#6B5BD2',
  '#0E7C86',
  '#8A8F98',
] as const;

export default function NewWorkspaceScreen(): React.ReactElement {
  const { t } = useTranslation();
  const styles = useThemedStyles(createFormStyles);
  const local = useThemedStyles(createLocalStyles);
  const noticeText = useNoticeText();
  const createWorkspace = useMobileAppStore((s) => s.createWorkspace);

  const [name, setName] = useState<string>('');
  const [kind, setKind] = useState<WorkspaceKind>('client');
  const [color, setColor] = useState<string>(WORKSPACE_COLORS[2]);
  const [icon, setIcon] = useState<WorkspaceIcon>('briefcase');
  const [saving, setSaving] = useState<boolean>(false);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await createWorkspace({ name: name.trim(), kind, color, icon });
      router.back();
    } catch (err: unknown) {
      Alert.alert(t('form.validationTitle'), noticeText(noticeFromError(err, 'error.VALIDATION_ERROR')));
    } finally {
      setSaving(false);
    }
  }, [color, createWorkspace, icon, kind, name, noticeText, t]);

  return (
    <SafeAreaView style={local.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={local.content}>
        <View style={local.preview}>
          <WorkspaceGlyph icon={icon} color={color} size={56} />
          <Text style={local.previewName} numberOfLines={1}>
            {name.trim().length > 0 ? name : t('workspaces.namePlaceholder')}
          </Text>
        </View>

        <Text style={styles.label}>{t('workspaces.name')}</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={60}
          style={styles.input}
          accessibilityLabel={t('workspaces.name')}
        />

        <Text style={styles.label}>{t('workspaces.kind')}</Text>
        <View style={styles.chips}>
          {WorkspaceKindSchema.options.map((option) => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected: option === kind }}
              onPress={() => setKind(option)}
              style={[styles.chip, option === kind && styles.chipSelected]}
            >
              <Text style={styles.chipText}>{t(`workspaces.kinds.${option}`)}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>{t('workspaces.color')}</Text>
        <View style={styles.chips}>
          {WORKSPACE_COLORS.map((option, index) => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={t('workspaces.colorOption', { index: index + 1 })}
              accessibilityState={{ selected: option === color }}
              onPress={() => setColor(option)}
              style={[local.swatchRing, option === color && local.swatchRingSelected]}
            >
              <View style={[local.swatch, { backgroundColor: option }]} />
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>{t('workspaces.icon')}</Text>
        <View style={styles.chips}>
          {WORKSPACE_ICON_KEYS.map((option) => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={t(`workspaces.icons.${option}`)}
              accessibilityState={{ selected: option === icon }}
              onPress={() => setIcon(option)}
              style={[local.swatchRing, option === icon && local.swatchRingSelected]}
            >
              <WorkspaceGlyph icon={option} color={color} size={36} />
            </Pressable>
          ))}
        </View>

        <Text style={styles.hint}>{t('workspaces.keyHint')}</Text>

        <View style={styles.submit}>
          <PrimaryButton label={t('workspaces.save')} disabled={saving} onPress={() => void handleSave()} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createLocalStyles = (theme: MobileTheme) =>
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
    preview: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      padding: theme.spacing.md,
      borderRadius: theme.radius.lg,
      backgroundColor: theme.colors.panel,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    previewName: {
      flex: 1,
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: 18,
    },
    swatchRing: {
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    swatchRingSelected: {
      borderColor: theme.colors.ink,
    },
    swatch: {
      width: 34,
      height: 34,
      borderRadius: 12,
    },
  });

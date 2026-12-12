/**
 * Pantalla de detalle de una nota segura o un secreto de API.
 * Autor: Ing. Heri Espinosa
 *
 * Privacidad (mismas reglas que las contraseñas):
 * - El contenido secreto (cuerpo de la nota o valor del secreto) se muestra solo tras biometría
 *   y se vuelve a ocultar a los 30 s; nunca es seleccionable.
 * - Copiar usa el portapapeles seguro, que se borra a los 30 s.
 * Además permite mover el elemento a otro espacio y eliminarlo.
 */

import { SECURITY_LIMITS, type ApiSecretItem, type SecureNoteItem } from '@tapkeypass/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyRound, StickyNote } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { WorkspacePicker } from '../../src/components/molecules/WorkspacePicker.js';

const MASK = '••••••••••••••••••••';

function isOtherItem(item: { readonly type: string }): item is SecureNoteItem | ApiSecretItem {
  return item.type === 'secure_note' || item.type === 'api_secret';
}

export default function VaultItemDetailScreen(): React.ReactElement {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [revealed, setRevealed] = useState<boolean>(false);

  const item = useMobileAppStore((s) => s.items.filter(isOtherItem).find((candidate) => candidate.id === id));
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const authorizeReveal = useMobileAppStore((s) => s.authorizeReveal);
  const copySecret = useMobileAppStore((s) => s.copySecret);
  const moveItem = useMobileAppStore((s) => s.moveItem);
  const deleteItem = useMobileAppStore((s) => s.deleteItem);

  useEffect(() => {
    if (!revealed) {
      return undefined;
    }
    const timer = setTimeout(() => setRevealed(false), SECURITY_LIMITS.CLIPBOARD_CLEAR_MS);
    return () => clearTimeout(timer);
  }, [revealed]);

  const title = item ? (item.type === 'secure_note' ? item.title : item.name) : '';
  const secretValue = item ? (item.type === 'secure_note' ? item.body : item.secret) : '';

  const expiry = useMemo(() => {
    if (!item || item.type !== 'api_secret' || !item.expiresAt) {
      return null;
    }
    const date = new Date(item.expiresAt);
    return {
      label: date.toLocaleDateString(i18n.language),
      expired: date.getTime() < Date.now(),
    };
  }, [i18n.language, item]);

  const handleToggleReveal = useCallback(() => {
    if (revealed) {
      setRevealed(false);
      return;
    }
    void authorizeReveal(title).then((ok) => setRevealed(ok));
  }, [authorizeReveal, revealed, title]);

  const handleCopy = useCallback(() => {
    const copy = (): void => {
      void copySecret(secretValue);
    };
    if (revealed) {
      copy();
      return;
    }
    void authorizeReveal(title).then((ok) => {
      if (ok) {
        copy();
      }
    });
  }, [authorizeReveal, copySecret, revealed, secretValue, title]);

  const handleDelete = useCallback(() => {
    if (!item) {
      return;
    }
    Alert.alert(t('detail.deleteTitle'), t('detail.deleteBody', { service: title }), [
      { text: t('detail.cancel'), style: 'cancel' },
      {
        text: t('detail.deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          void deleteItem(item.id).then(() => router.back());
        },
      },
    ]);
  }, [deleteItem, item, t, title]);

  if (!item) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.notFound}>{t('detail.notFound')}</Text>
      </SafeAreaView>
    );
  }

  const Icon = item.type === 'secure_note' ? StickyNote : KeyRound;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.iconBox}>
            <Icon size={30} color={theme.colors.brandInk} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{t(`items.types.${item.type}`)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          {item.type === 'api_secret' && item.environment ? (
            <>
              <Text style={styles.fieldLabel}>{t('items.apiEnvironment')}</Text>
              <Text style={styles.fieldValue}>{t(`items.environments.${item.environment}`)}</Text>
            </>
          ) : null}
          {item.type === 'api_secret' && item.endpoint ? (
            <>
              <Text style={styles.fieldLabel}>{t('items.apiEndpoint')}</Text>
              <Text style={styles.fieldValue} selectable>
                {item.endpoint}
              </Text>
            </>
          ) : null}
          {expiry ? (
            <>
              <Text style={styles.fieldLabel}>{t('items.apiExpires')}</Text>
              <Text style={[styles.fieldValue, expiry.expired && styles.expired]}>
                {expiry.expired ? t('items.expiredOn', { date: expiry.label }) : expiry.label}
              </Text>
            </>
          ) : null}

          <Text style={styles.fieldLabel}>
            {item.type === 'secure_note' ? t('items.noteBody') : t('items.apiSecret')}
          </Text>
          <Text style={[styles.fieldValue, styles.secret]} selectable={false}>
            {revealed ? secretValue : MASK}
          </Text>

          {item.type === 'api_secret' && item.notes ? (
            <>
              <Text style={styles.fieldLabel}>{t('form.notes')}</Text>
              <Text style={styles.fieldValue}>{item.notes}</Text>
            </>
          ) : null}
        </View>

        <View style={styles.actions}>
          <PrimaryButton
            label={revealed ? t('items.hide') : t('items.reveal')}
            variant="secondary"
            onPress={handleToggleReveal}
          />
          <PrimaryButton label={t('items.copy')} variant="secondary" onPress={handleCopy} />
        </View>

        {workspaces.length > 1 ? (
          <View style={styles.moveBox}>
            <Text style={styles.fieldLabel}>{t('workspaces.moveTo')}</Text>
            <WorkspacePicker
              workspaces={workspaces}
              selectedId={item.workspaceId}
              onSelect={(workspaceId) => {
                if (workspaceId && workspaceId !== item.workspaceId) {
                  void moveItem(item.id, workspaceId);
                }
              }}
              accessibilityLabel={t('workspaces.moveTo')}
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
      padding: 24,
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
      borderRadius: 18,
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
      fontSize: 22,
    },
    subtitle: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: 14,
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
      fontSize: 12,
      marginTop: 8,
    },
    fieldValue: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: 16,
    },
    secret: {
      fontFamily: theme.fonts.mono,
    },
    expired: {
      color: theme.colors.dangerInk,
    },
    actions: {
      gap: theme.spacing.sm,
    },
    moveBox: {
      gap: theme.spacing.sm,
    },
  });
